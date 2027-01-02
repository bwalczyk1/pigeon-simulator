import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import type { MapConfig } from "../../maps/map-config.ts";
import { mapNamed } from "../../maps/maps.ts";
import { pointSun, SUN_DIRECTION } from "../../src/world/sun.ts";
import { type ClearedTile, POSITION_STEP, type TexturedLevel, type TileCenter, type TileInfo } from "../../src/world/tile-format.ts";
import { cornersOf, type FoundCar } from "./cars.ts";
import { cutMesh } from "./cut.ts";
import { flattenWalls } from "./flatten.ts";
import {
  encodeCollision,
  encodeColored,
  encodeTextured,
  groupByMaterial,
  simplify,
  simplifyTextured,
  surface,
  weld,
} from "./geometry.ts";
import { Grid } from "./grid.ts";
import { encodeLayers } from "./layers.ts";
import type { ObjMesh } from "./obj.ts";
import { cutValue, eavesFoot, FIELD_STEP, loadField, loadOpenSpace, type OpenSpace, wallFoot, workDirectory } from "./open-space.ts";
import { loadOsm, type Point } from "./osm.ts";
import { cleanPhoto, drawShadow, hull } from "./photo.ts";
import { clearPiste, clearTrack, findPiste, findTrack } from "./rails.ts";
import { cutWater, DEEPEST } from "./sea.ts";
import { loadSheet, outputDirectory, sheetTextures, tileBounds, tileCenter, tileKey, unpackSheet } from "./sheets.ts";
import { buildSurface, SURFACE_ERROR } from "./square.ts";
import { type District, districtOf, loadCityView } from "./streets.ts";
import { encode, photographFiles } from "./textures.ts";
import { renderTopView } from "./top-view.ts";
import { sampleVertexColors } from "./vertex-colors.ts";

/** Removes the parts of a sheet that are replaced by the smooth surfaces of the square and the streets. */
function cutOpenSpaces(mesh: ObjMesh, spaces: OpenSpace[], footOf: typeof eavesFoot): ObjMesh {
  const cuts = (x: number, y: number, z: number) => spaces.map((space) => cutValue(space, x, y, z));

  return cutMesh(
    mesh,
    (x, y, z) => Math.max(...cuts(x, y, z)),
    (x, y, z, lean) => {
      const values = cuts(x, y, z);

      return footOf(spaces[values.indexOf(Math.max(...values))], x, y, z, lean);
    },
  );
}

/** Shadows of everything that may reach into a tile from its neighbours. */
const SURROUNDINGS = 20;
const STREET_TEXTURE_STEP = FIELD_STEP / 3;
const STREET_TEXTURE = { quality: 160, flatten: 3, mipmaps: 8 };

/** Ground plan of a car together with its shadow. */
function carShadow(car: FoundCar): Point[] {
  const corners = cornersOf(car);
  const reach = (car.height * 0.8) / SUN_DIRECTION.y;

  return hull([
    ...corners,
    ...corners.map(([x, z]): Point => [x - SUN_DIRECTION.x * reach, z - SUN_DIRECTION.z * reach]),
  ]);
}

/** Leaves some room below and above for what the game or a smooth surface adds. */
const HIGHEST = 32767 * POSITION_STEP - 8;

/** In the mountains heights do not fit into the numbers of a tile unless they are measured from the middle of the tile. */
function middleOf(config: MapConfig, key: string, { positions, cornerPositions }: ObjMesh): TileCenter {
  const center = tileCenter(config, key);
  let lowest = Infinity;
  let highest = -Infinity;

  for (const point of cornerPositions) {
    lowest = Math.min(lowest, positions[point * 3 + 1]);
    highest = Math.max(highest, positions[point * 3 + 1]);
  }

  return Math.max(-lowest, highest) < HIGHEST ? center : { ...center, y: Math.round((lowest + highest) / 2) };
}

async function buildStreet(
  config: MapConfig,
  key: string,
  center: TileCenter,
  target: string,
  map: OpenSpace,
  district: District,
): Promise<TileInfo["street"]> {
  const bounds = tileBounds(config, key);

  const around = {
    minX: bounds.minX - SURROUNDINGS,
    maxX: bounds.maxX + SURROUNDINGS,
    minZ: bounds.minZ - SURROUNDINGS,
    maxZ: bounds.maxZ + SURROUNDINGS,
  };

  const space = { inside: map.inside.crop(around), ground: map.ground.crop(around) };
  const lowest = config.sea ? config.sea.level - DEEPEST : -Infinity;
  const mesh = weld(buildSurface(bounds, space, lowest), center);

  if (mesh.indices.length === 0) {
    return null;
  }

  const surface = encodeTextured(mesh, simplify(mesh, { share: 0, maxError: SURFACE_ERROR }));
  await writeFile(join(target, "street.bin"), surface.bytes);

  const directory = workDirectory(config, "streets");
  const { buffer, byteOffset, byteLength } = await readFile(join(directory, `${district.name}clutter.f32`));
  const heights = new Grid(map.inside, new Float32Array(buffer.slice(byteOffset, byteOffset + byteLength))).crop(around);
  const view = await renderTopView(config, bounds, STREET_TEXTURE_STEP);
  const photo = cleanPhoto(view, space, { heights, colors: new Float32Array() }, []);

  for (const car of JSON.parse(await readFile(join(directory, "cars.json"), "utf8")) as FoundCar[]) {
    drawShadow(photo, view.heights, carShadow(car), 0.18);
  }

  const { width, height } = view.heights;
  const picture = join(directory, `${key}.png`);
  await sharp(photo, { raw: { width, height, channels: 3 } }).png({ compressionLevel: 1 }).toFile(picture);
  await encode(picture, join(target, "street.ktx2"), STREET_TEXTURE);

  return {
    surface: {
      file: `${key}/street.bin`,
      vertices: surface.vertices,
      indices: surface.indices,
      vertexBytes: surface.vertexBytes,
    },
    texture: `${key}/street.ktx2`,
  };
}

/** Metres around the middle of a slope for snowboards whose heights are of interest. */
const BESIDE = 20;

/** Takes away what hangs over a railway and stands on a slope for snowboards. */
async function clearWays(config: MapConfig, mesh: ObjMesh, { bounds }: District): Promise<ObjMesh> {
  const { railway, piste } = config;
  let cleared = mesh;

  if (railway) {
    const { low } = await loadCityView(config, bounds);
    const rails = (await loadOsm(config)).filter(({ id }) => railway.ways.includes(id)).map(({ points }) => points);
    cleared = clearTrack(cleared, findTrack(rails, low), railway);
  }

  if (piste) {
    const [xs, zs] = [0, 1].map((axis) => piste.way.map((place) => place[axis]));
    const around = { minX: Math.min(...xs) - BESIDE, maxX: Math.max(...xs) + BESIDE, minZ: Math.min(...zs) - BESIDE, maxZ: Math.max(...zs) + BESIDE };
    const isNear = around.minX < bounds.maxX && around.maxX > bounds.minX && around.minZ < bounds.maxZ && around.maxZ > bounds.minZ;

    // All tiles look at the whole slope, so that they agree about it.
    cleared = isNear ? clearPiste(cleared, findPiste(piste, (await loadCityView(config, around)).low)) : cleared;
  }

  return cleared;
}

/** Converts one source sheet into all geometry files of a tile. Returns null when nothing is left of it. */
export async function buildTile(config: MapConfig, sheet: string): Promise<TileInfo | ClearedTile | null> {
  const key = tileKey(sheet);
  const target = join(outputDirectory(config), key);
  await mkdir(target, { recursive: true });

  const save = async <T>(file: string, { bytes, ...info }: T & { bytes: Uint8Array }) => {
    await writeFile(join(target, file), bytes);

    return { file: `${key}/${file}`, ...info };
  };

  const textures = await sheetTextures(await unpackSheet(config, sheet));
  const textureFiles = new Map(textures.map(({ material, file }) => [material, file]));
  const scan = await loadSheet(config, sheet);
  const center = middleOf(config, key, scan);
  const straight = flattenWalls(scan, config.slopes !== undefined);
  const district = districtOf(config, key);
  const streets = await loadOpenSpace(config, "streets", district.bounds, district.name);
  const { square, sea } = config;
  const detail = config.lean?.sheets.includes(key) ? config.lean.detail : config.detail;
  const spaces = square ? [await loadOpenSpace(config, "square", square.bounds), streets] : [streets];
  const land = cutOpenSpaces(straight, spaces, config.slopes ? eavesFoot : wallFoot);
  const free = await clearWays(config, land, district);
  const field = (name: string) => loadField(config, "streets", name, district.bounds);
  const mesh = sea ? cutWater(free, await field("offshore"), await field("waterline"), sea.level) : free;
  const street = await buildStreet(config, key, center, target, streets, district);

  if (mesh.cornerPositions.length === 0) {
    return street && { key, center, street };
  }

  const textureOrder = new Map(textures.map(({ material }, index) => [material, index]));
  const welded = weld(mesh, center);
  const bare = surface(mesh, center);
  const levels = detail.textured.map((simplification) => groupByMaterial(simplifyTextured(welded, simplification), welded.materials));
  const [half, rest] = encodeLayers(welded, levels[0].indices, levels[1].indices);
  const layers = [await save("half.bin", half), await save("rest.bin", rest)];

  const textured = levels.map(({ groups }, level): TexturedLevel => {
    const files = layers.length - level;

    return {
      layers: layers.slice(0, files),

      groups: groups.map(({ material, start, count }) => ({
        start,
        count,
        texture: photographFiles(textureOrder.get(mesh.groups[material].material)!).slice(0, files).map((file) => `${key}/${file}`),
      })),
    };
  });

  const colors = await sampleVertexColors(mesh, textureFiles);
  const coloredIndices = simplify(bare, detail.colored);
  const collisionIndices = simplify(bare, detail.collision);
  let minY = Infinity;
  let maxY = -Infinity;

  // What was cut off is still among the positions, but no triangle uses it.
  for (const point of bare.indices) {
    minY = Math.min(minY, bare.positions[point * 3 + 1]);
    maxY = Math.max(maxY, bare.positions[point * 3 + 1]);
  }

  const { y = 0 } = center;

  return {
    key,
    center,
    minY: minY + y,
    maxY: maxY + y,
    textured,
    street,
    colored: await save("far.bin", encodeColored(bare.positions, colors, coloredIndices)),
    collision: await save("collision.bin", encodeCollision(bare.positions, collisionIndices)),
  };
}

// Runs as a child process of build.ts, so that several tiles are built at once.
if (import.meta.main) {
  const config = mapNamed(process.argv[2]);
  pointSun(config.sun);
  const info = await buildTile(config, process.argv[3]);
  await writeFile(join(outputDirectory(config), tileKey(process.argv[3]), "tile.json"), JSON.stringify(info, null, 2));
}
