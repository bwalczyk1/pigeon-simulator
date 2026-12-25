import { mkdir, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import type { MapConfig } from "../../maps/map-config.ts";
import type { GeometryInfo, TexturedLevel, TileInfo } from "../../src/world/tile-format.ts";
import { cutMesh } from "./cut.ts";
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
import type { ObjMesh } from "./obj.ts";
import { cutValue, loadOpenSpace, wallFoot } from "./open-space.ts";
import { loadSheet, outputDirectory, sheetTextures, tileCenter, tileKey, unpackSheet } from "./sheets.ts";
import { textureName } from "./textures.ts";
import { sampleVertexColors } from "./vertex-colors.ts";

/** Share of the source triangles and the largest allowed surface error in metres. */
const TEXTURED_LEVELS = [
  { share: 0, maxError: 0.02 },
  { share: 0.3, maxError: 0.25 },
];

const COLORED_LEVEL = { share: 0.25, maxError: 0.5 };
const COLLISION_LEVEL = { share: 0, maxError: 0.05 };

/** The scanned sheet without the part that is replaced by the smooth surface of the square. */
async function loadCleanSheet(config: MapConfig, sheet: string, center: { x: number; z: number }): Promise<ObjMesh> {
  const mesh = await loadSheet(config, sheet);
  const { square } = config;
  const half = config.sheetSize / 2;

  const isAffected =
    square &&
    center.x + half > square.bounds.minX &&
    center.x - half < square.bounds.maxX &&
    center.z + half > square.bounds.minZ &&
    center.z - half < square.bounds.maxZ;

  if (!isAffected) {
    return mesh;
  }

  const space = await loadOpenSpace(config, square);

  return cutMesh(
    mesh,
    (x, y, z) => cutValue(space, x, y, z),
    (x, y, z) => wallFoot(space, x, y, z),
  );
}

/** Converts one source sheet into all geometry files of a tile. */
export async function buildTile(config: MapConfig, sheet: string): Promise<TileInfo> {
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

  const mesh = await loadCleanSheet(config, sheet, center);
  const textures = await sheetTextures(await unpackSheet(config, sheet));
  const textureFiles = new Map(textures.map(({ material, file }) => [material, file]));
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
    colored: await save("far.bin", encodeColored(bare.positions, colors, coloredIndices)),
    collision: await save("collision.bin", encodeCollision(bare.positions, collisionIndices)),
  };
}

// Runs as a child process of build.ts, so that several tiles are built at once.
if (import.meta.main) {
  const { krakowRynek } = await import("../../maps/krakow-rynek/map.config.ts");
  const sheet = process.argv[2];
  const info = await buildTile(krakowRynek, sheet);
  await writeFile(join(outputDirectory(krakowRynek), basename(info.key), "tile.json"), JSON.stringify(info, null, 2));
}
