import { mkdir, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import type { MapConfig } from "../../maps/map-config.ts";
import type { GeometryInfo, TexturedLevel, TileInfo } from "../../src/world/tile-format.ts";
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
import { loadSheet, outputDirectory, sheetTextures, tileKey, unpackSheet } from "./sheets.ts";
import { textureName } from "./textures.ts";
import { sampleVertexColors } from "./vertex-colors.ts";

/** Share of the source triangles and the largest allowed surface error in metres. */
const TEXTURED_LEVELS = [
  { share: 0, maxError: 0.02 },
  { share: 0.3, maxError: 0.25 },
];

const COLORED_LEVEL = { share: 0.25, maxError: 0.5 };
const COLLISION_LEVEL = { share: 0, maxError: 0.05 };

function tileCenter(config: MapConfig, key: string): { x: number; z: number } {
  const [e, n] = key.split("_").map((part) => Number(part) * 100);
  const half = config.sheetSize / 2;

  return { x: e + half - config.origin.e, z: config.origin.n - (n + half) };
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

  const mesh = await loadSheet(config, sheet);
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
