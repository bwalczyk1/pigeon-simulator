import { existsSync } from "node:fs";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { cpus } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import type { MapConfig } from "../../maps/map-config.ts";
import { wantedMaps } from "../../maps/maps.ts";
import { splitTexture } from "../../src/world/split-texture.ts";
import { TEXTURE_MIPMAPS } from "../../src/world/tile-format.ts";
import { outputDirectory, run, sheetTextures, tileCenter, tileKey, unpackSheet } from "./sheets.ts";

const KTX = "tools/bin/ktx-4.4.2/bin/ktx";

/** One encoder keeps only about four cores busy, so two of them share the machine. */
const PARALLEL_SHEETS = 2;
const THREADS = Math.max(1, Math.floor(cpus().length / PARALLEL_SHEETS));

export interface TextureSettings {
  quality: number;
  /** Median filter size in pixels; gives the photographs a slightly painted look. */
  flatten: number;
  mipmaps: number;
}

const PHOTOGRAPH: TextureSettings = { quality: 160, flatten: 3, mipmaps: TEXTURE_MIPMAPS };

/** Names of the two files of a photograph, whose first one is the picture in half the size. */
export function photographFiles(index: number): [half: string, rest: string] {
  return [`t${index}.half.bin`, `t${index}.rest.bin`];
}

export async function encode(source: string, target: string, { quality, flatten, mipmaps }: TextureSettings): Promise<void> {
  const partial = `${target}.part`;
  const original = sharp(source, { limitInputPixels: false }).removeAlpha().raw();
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

    await writeFile(file, pixels);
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

/** Whether the finished tile has a clean surface only. */
async function isCleared(target: string): Promise<boolean> {
  return !JSON.parse(await readFile(join(target, "tile.json"), "utf8"))?.textured;
}

/** Encodes the photographs of a tile whose geometry is finished. */
async function buildSheetTextures(config: MapConfig, sheet: string): Promise<void> {
  const target = join(outputDirectory(config), tileKey(sheet));

  if (await isCleared(target)) {
    return;
  }

  for (const [index, { file }] of (await sheetTextures(await unpackSheet(config, sheet))).entries()) {
    const [half, rest] = photographFiles(index).map((name) => join(target, name));

    // The first one is written last.
    if (existsSync(half)) {
      continue;
    }

    const whole = join(target, `t${index}.ktx2`);
    await encode(file, whole, PHOTOGRAPH);
    const parts = splitTexture(new Uint8Array(await readFile(whole)).buffer);
    await writeFile(rest, new Uint8Array(parts[1]));
    await writeFile(half, new Uint8Array(parts[0]));
    await rm(whole);
  }
}

function distanceFromOrigin(config: MapConfig, sheet: string): number {
  const { x, z } = tileCenter(config, tileKey(sheet));

  return Math.hypot(x, z);
}

/** Encodes the photographs of all tiles; finished files are skipped. The middle of the map goes first. */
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
