import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { cpus } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { MeshoptDecoder } from "meshoptimizer";
import sharp, { type Sharp } from "sharp";
import type { MapConfig } from "../../maps/map-config.ts";
import { wantedMaps } from "../../maps/maps.ts";
import { decodeLayers } from "../../src/world/geometry-decoder.ts";
import { splitTexture } from "../../src/world/split-texture.ts";
import { type ClearedTile, TEXTURE_MIPMAPS, type TileInfo } from "../../src/world/tile-format.ts";
import { outputDirectory, run, sheetTextures, tileCenter, tileKey, unpackSheet } from "./sheets.ts";
import { smoothUnseen } from "./unseen.ts";

const KTX = "tools/bin/ktx-4.4.2/bin/ktx";

/** One encoder keeps only about four cores busy, so two of them share the machine. */
const PARALLEL_SHEETS = 2;
const THREADS = Math.max(1, Math.floor(cpus().length / PARALLEL_SHEETS));

export interface TextureSettings {
  quality: number;
  /** Median filter size in pixels; gives the photographs a slightly painted look. */
  flatten: number;
  mipmaps: number;
  /** Width and height compared with the source. */
  scale?: number;
}

const PHOTOGRAPH: TextureSettings = { quality: 160, flatten: 3, mipmaps: TEXTURE_MIPMAPS };

/** Tells for every finished photograph of a tile which triangles it was made for. */
const RECORD = "textures.json";

/** Names of the two files of a photograph, whose first one is the picture in half the size. */
export function photographFiles(index: number): [half: string, rest: string] {
  return [`t${index}.half.bin`, `t${index}.rest.bin`];
}

async function shrunk(picture: Sharp, scale: number): Promise<Sharp> {
  const { width, height } = await picture.metadata();
  // The formats of graphics cards need whole blocks of 4 x 4 texels, also in the picture of half the size.
  const size = (side: number) => Math.max(8, Math.round((side * scale) / 8) * 8);

  return picture.resize({ width: size(width), height: size(height), fit: "fill" });
}

/** `seen` are the uvs of all triangles that show the picture, if they show only parts of it. */
export async function encode(source: string, target: string, settings: TextureSettings, seen?: number[]): Promise<void> {
  const { quality, flatten, mipmaps, scale = 1 } = settings;
  const partial = `${target}.part`;
  const picture = sharp(source, { limitInputPixels: false }).removeAlpha();
  const original = (scale === 1 ? picture : await shrunk(picture, scale)).raw();
  const { data, info } = await original.toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const raw = { width, height, channels: 3 as const };
  const painted = await sharp(data, { raw, limitInputPixels: false }).median(flatten).raw().toBuffer();
  const levels = Math.min(mipmaps, Math.floor(Math.log2(Math.max(width, height))) + 1);
  const files = Array.from({ length: levels }, (_, mipmap) => `${target}.${mipmap}.raw`);

  for (const [mipmap, file] of files.entries()) {
    const size = { width: Math.max(1, width >> mipmap), height: Math.max(1, height >> mipmap) };

    const pixels =
      mipmap === 0
        ? painted
        : await sharp(painted, { raw, limitInputPixels: false }).resize({ ...size, fit: "fill" }).raw().toBuffer();

    await writeFile(file, seen ? smoothUnseen(pixels, size.width, size.height, seen) : pixels);
  }

  await run(KTX, [
    "create",
    ...["--raw", "--width", String(width), "--height", String(height), "--levels", String(levels)],
    ...["--format", "R8G8B8_SRGB", "--assign-tf", "srgb"],
    ...["--encode", "basis-lz", "--clevel", "1", "--qlevel", String(quality)],
    ...["--threads", String(THREADS)],
    ...files,
    partial,
  ]);

  await Promise.all(files.map((file) => rm(file)));
  await rename(partial, target);
}

/** Uvs of all triangles in the levels of a tile, by the picture that they show. */
async function findSeen(config: MapConfig, { textured }: TileInfo): Promise<Map<string, number[]>> {
  const seen = new Map<string, number[]>();
  await MeshoptDecoder.ready;

  for (const { layers, groups } of textured) {
    const files = await Promise.all(layers.map(({ file }) => readFile(join(outputDirectory(config), file))));
    const { vertices, indices } = decodeLayers(files.map((file) => gunzipSync(file)), layers);
    const packed = new Uint16Array(vertices);

    for (const { start, count, texture } of groups) {
      const uvs = seen.get(texture[0]) ?? [];
      seen.set(texture[0], uvs);

      for (const vertex of indices.subarray(start, start + count)) {
        uvs.push(packed[vertex * 6 + 4], packed[vertex * 6 + 5]);
      }
    }
  }

  return seen;
}

async function readJson<T>(file: string): Promise<T | null> {
  return existsSync(file) ? JSON.parse(await readFile(file, "utf8")) : null;
}

/** Encodes the photographs of a tile whose geometry is finished. */
async function buildSheetTextures(config: MapConfig, sheet: string): Promise<void> {
  const key = tileKey(sheet);
  const target = join(outputDirectory(config), key);
  const tile = JSON.parse(await readFile(join(target, "tile.json"), "utf8")) as TileInfo | ClearedTile | null;

  if (!tile || !("textured" in tile)) {
    return;
  }

  const record = (await readJson<Record<string, string>>(join(target, RECORD))) ?? {};
  const seen = await findSeen(config, tile);
  const scale = config.lean?.sheets.includes(key) ? config.lean.pictures : 1;

  for (const [index, { file }] of (await sheetTextures(await unpackSheet(config, sheet))).entries()) {
    const [half, rest] = photographFiles(index);
    const uvs = seen.get(`${key}/${half}`);

    // Everything that showed it may have been cut off.
    if (!uvs) {
      continue;
    }

    const size = scale === 1 ? "" : ` x ${scale}`;
    const triangles = createHash("sha256").update(Uint16Array.from(uvs)).digest("hex").slice(0, 16) + size;

    if (record[half] === triangles && existsSync(join(target, half)) && existsSync(join(target, rest))) {
      continue;
    }

    const whole = join(target, `t${index}.ktx2`);
    await encode(file, whole, { ...PHOTOGRAPH, scale }, uvs);
    const parts = splitTexture(new Uint8Array(await readFile(whole)).buffer);
    await writeFile(join(target, half), new Uint8Array(parts[0]));
    await writeFile(join(target, rest), new Uint8Array(parts[1]));
    await rm(whole);
    record[half] = triangles;
    await writeFile(join(target, RECORD), JSON.stringify(record));
  }
}

function distanceFromOrigin(config: MapConfig, sheet: string): number {
  const { x, z } = tileCenter(config, tileKey(sheet));

  return Math.hypot(x, z);
}

/**
 * Encodes the photographs of all tiles; finished files are skipped as long as the triangles that show them stay the same.
 * The middle of the map goes first.
 */
export async function buildTextures(config: MapConfig): Promise<void> {
  const pending = [...config.sheets].sort((a, b) => distanceFromOrigin(config, a) - distanceFromOrigin(config, b));

  const worker = async () => {
    for (let sheet = pending.shift(); sheet; sheet = pending.shift()) {
      const started = performance.now();
      await buildSheetTextures(config, sheet);
      const seconds = ((performance.now() - started) / 1000).toFixed(0);
      console.log(`textures ${sheet}: ${seconds} s, ${pending.length} waiting`);
    }
  };

  await Promise.all(Array.from({ length: PARALLEL_SHEETS }, worker));
}

if (import.meta.main) {
  for (const config of wantedMaps(process.argv)) {
    await buildTextures(config);
  }
}
