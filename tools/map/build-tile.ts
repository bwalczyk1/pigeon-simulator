import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import type { MapConfig } from "../../maps/map-config.ts";
import { mapNamed } from "../../maps/maps.ts";
import { SUN_DIRECTION } from "../../src/world/sun.ts";
import type { ClearedTile, GeometryInfo, TexturedLevel, TileInfo } from "../../src/world/tile-format.ts";
import { cornersOf, type FoundCar } from "./cars.ts";
import { cutMesh } from "./cut.ts";
import { flattenWalls } from "./flatten.ts";
import {
  type EncodedGeometry,
  encodeCollision,
  encodeColored,
  encodeTextured,
  groupByMaterial,
  simplify,
  surface,
  weld,
} from "./geometry.ts";
import { Grid } from "./grid.ts";
import type { ObjMesh } from "./obj.ts";
import { cutValue, FIELD_STEP, loadField, loadOpenSpace, type OpenSpace, wallFoot, workDirectory } from "./open-space.ts";
import type { Point } from "./osm.ts";
import { cleanPhoto, drawShadow, hull } from "./photo.ts";
import { cutWater, DEEPEST } from "./sea.ts";
import { loadSheet, outputDirectory, sheetTextures, tileBounds, tileCenter, tileKey, unpackSheet } from "./sheets.ts";
import { buildSurface, SURFACE_ERROR } from "./square.ts";
import { mapBounds } from "./streets.ts";
import { encode, textureName } from "./textures.ts";
import { renderTopView } from "./top-view.ts";
import { sampleVertexColors } from "./vertex-colors.ts";

/** Share of the source triangles and the largest allowed surface error in metres. */
const TEXTURED_LEVELS = [
  { share: 0, maxError: 0.02 },
  { share: 0.3, maxError: 0.25 },
];

const COLORED_LEVEL = { share: 0.25, maxError: 0.5 };
const COLLISION_LEVEL = { share: 0, maxError: 0.05 };

/** Removes the parts of a sheet that are replaced by the smooth surfaces of the square and the streets. */
function cutOpenSpaces(mesh: ObjMesh, spaces: OpenSpace[]): ObjMesh {
  const cuts = (x: number, y: number, z: number) => spaces.map((space) => cutValue(space, x, y, z));

  return cutMesh(
    mesh,
    (x, y, z) => Math.max(...cuts(x, y, z)),
    (x, y, z) => {
      const values = cuts(x, y, z);

      return wallFoot(spaces[values.indexOf(Math.max(...values))], x, y, z);
    },
  );
}

/** Shadows of everything that may reach into a tile from its neighbours. */
const SURROUNDINGS = 20;
const STREET_TEXTURE_STEP = FIELD_STEP / 3;
const STREET_TEXTURE = { divisor: 1, quality: 160, flatten: 3, mipmaps: 8 };

/** Ground plan of a car together with its shadow. */
function carShadow(car: FoundCar): Point[] {
  const corners = cornersOf(car);
  const reach = (car.height * 0.8) / SUN_DIRECTION.y;

  return hull([
    ...corners,
    ...corners.map(([x, z]): Point => [x - SUN_DIRECTION.x * reach, z - SUN_DIRECTION.z * reach]),
  ]);
}

async function buildStreet(config: MapConfig, key: string, target: string, map: OpenSpace): Promise<TileInfo["street"]> {
  const bounds = tileBounds(config, key);
  const { x, z } = tileCenter(config, key);

  const around = {
    minX: bounds.minX - SURROUNDINGS,
    maxX: bounds.maxX + SURROUNDINGS,
    minZ: bounds.minZ - SURROUNDINGS,
    maxZ: bounds.maxZ + SURROUNDINGS,
  };

  const space = { inside: map.inside.crop(around), ground: map.ground.crop(around) };
  const lowest = config.sea ? config.sea.level - DEEPEST : -Infinity;
  const mesh = weld(buildSurface(bounds, space, lowest), { x, z });

  if (mesh.indices.length === 0) {
    return null;
  }

  const surface = encodeTextured(mesh, simplify(mesh, 0, SURFACE_ERROR));
  await writeFile(join(target, "street.bin"), surface.bytes);

  const directory = workDirectory(config, "streets");
  const { buffer, byteOffset, byteLength } = await readFile(join(directory, "clutter.f32"));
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

/** Converts one source sheet into all geometry files of a tile. Returns null when nothing is left of it. */
export async function buildTile(config: MapConfig, sheet: string): Promise<TileInfo | ClearedTile | null> {
  const key = tileKey(sheet);
  const center = tileCenter(config, key);
  const target = join(outputDirectory(config), key);
  await mkdir(target, { recursive: true });

  const save = async (file: string, geometry: EncodedGeometry): Promise<GeometryInfo> => {
    await writeFile(join(target, file), geometry.bytes);

    return {
      file: `${key}/${file}`,
      vertices: geometry.vertices,
      indices: geometry.indices,
      vertexBytes: geometry.vertexBytes,
    };
  };

  const textures = await sheetTextures(await unpackSheet(config, sheet));
  const textureFiles = new Map(textures.map(({ material, file }) => [material, file]));
  const straight = flattenWalls(await loadSheet(config, sheet));
  const streets = await loadOpenSpace(config, "streets", mapBounds(config));
  const { square, sea } = config;
  const land = cutOpenSpaces(straight, square ? [await loadOpenSpace(config, "square", square.bounds), streets] : [streets]);
  const mesh = sea ? cutWater(land, await loadField(config, "streets", "offshore", mapBounds(config)), sea.level) : land;
  const street = await buildStreet(config, key, target, streets);

  if (mesh.cornerPositions.length === 0) {
    return street && { key, center, street };
  }

  const textureOrder = new Map(textures.map(({ material }, index) => [material, index]));
  const welded = weld(mesh, center);
  const bare = surface(mesh, center);
  const textured: TexturedLevel[] = [];

  for (const [level, { share, maxError }] of TEXTURED_LEVELS.entries()) {
    const { indices, groups } = groupByMaterial(simplify(welded, share, maxError), welded.materials);
    const info = await save(`g${level}.bin`, encodeTextured(welded, indices));

    textured.push({
      ...info,
      groups: groups.map(({ material, start, count }) => ({
        start,
        count,
        texture: `${key}/${textureName(textureOrder.get(mesh.groups[material].material)!, level)}`,
      })),
    });
  }

  const colors = await sampleVertexColors(mesh, textureFiles);
  const coloredIndices = simplify(bare, COLORED_LEVEL.share, COLORED_LEVEL.maxError);
  const collisionIndices = simplify(bare, COLLISION_LEVEL.share, COLLISION_LEVEL.maxError);
  let minY = Infinity;
  let maxY = -Infinity;

  for (let i = 1; i < bare.positions.length; i += 3) {
    minY = Math.min(minY, bare.positions[i]);
    maxY = Math.max(maxY, bare.positions[i]);
  }

  return {
    key,
    center,
    minY,
    maxY,
    textured,
    street,
    colored: await save("far.bin", encodeColored(bare.positions, colors, coloredIndices)),
    collision: await save("collision.bin", encodeCollision(bare.positions, collisionIndices)),
  };
}

// Runs as a child process of build.ts, so that several tiles are built at once.
if (import.meta.main) {
  const config = mapNamed(process.argv[2]);
  const info = await buildTile(config, process.argv[3]);
  await writeFile(join(outputDirectory(config), tileKey(process.argv[3]), "tile.json"), JSON.stringify(info, null, 2));
}
