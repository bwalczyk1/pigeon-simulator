import { existsSync } from "node:fs";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { cpus } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import sharp from "sharp";
import type { MapConfig } from "../../maps/map-config.ts";
import { wantedMaps } from "../../maps/maps.ts";
import { TEXTURE_MIPMAPS } from "../../src/world/tile-format.ts";
import { archivePath, outputDirectory, run, sheetTextures, tileCenter, tileKey, unpackSheet } from "./sheets.ts";

const KTX = "tools/bin/ktx-4.4.2/bin/ktx";

/** One encoder keeps only about four cores busy, so two of them share the machine. */
const PARALLEL_SHEETS = 2;
const THREADS = Math.max(1, Math.floor(cpus().length / PARALLEL_SHEETS));

export interface TextureLevel {
  /** Divides the original resolution. */
  divisor: number;
  quality: number;
  /** Median filter size in pixels; gives the photographs a slightly painted look. None when missing. */
  flatten?: number;
  /** TEXTURE_MIPMAPS when missing. */
  mipmaps?: number;
}

export const TEXTURE_LEVELS: TextureLevel[] = [
  { divisor: 1, quality: 160, flatten: 3 },
  // Halving the photographs smooths them just as much.
  { divisor: 2, quality: 160 },
];

export function textureName(index: number, level: number): string {
  return `t${index}.l${level}.ktx2`;
}

export async function encode(source: string, target: string, level: TextureLevel): Promise<void> {
  const { divisor, quality, flatten, mipmaps = TEXTURE_MIPMAPS } = level;
  const partial = `${target}.part`;
  const { width, height } = await sharp(source, { limitInputPixels: false }).metadata();
  const base = { width: Math.max(4, width / divisor), height: Math.max(4, height / divisor) };
  const levels = Math.min(mipmaps, Math.floor(Math.log2(Math.max(base.width, base.height))) + 1);
  const files = Array.from({ length: levels }, (_, mipmap) => `${target}.${mipmap}.raw`);

  const scaled = await sharp(source, { limitInputPixels: false })
    .resize({ ...base, fit: "fill" })
    .removeAlpha()
    .raw()
    .toBuffer();

  const raw = { ...base, channels: 3 as const };
  const painted = flatten ? await sharp(scaled, { raw, limitInputPixels: false }).median(flatten).raw().toBuffer() : scaled;

  for (const [mipmap, file] of files.entries()) {
    const size = { width: Math.max(1, base.width >> mipmap), height: Math.max(1, base.height >> mipmap) };

    const pixels =
      mipmap === 0
        ? painted
        : await sharp(painted, { raw, limitInputPixels: false }).resize({ ...size, fit: "fill" }).raw().toBuffer();

    await writeFile(file, pixels);
  }

  await run(KTX, [
    "create",
    ...["--raw", "--width", String(base.width), "--height", String(base.height), "--levels", String(levels)],
    ...["--format", "R8G8B8_SRGB", "--assign-tf", "srgb"],
    ...["--encode", "basis-lz", "--clevel", "1", "--qlevel", String(quality)],
    ...["--threads", String(THREADS)],
    ...files,
    partial,
  ]);

  await Promise.all(files.map((file) => rm(file)));
  await rename(partial, target);
}

/** Whether the finished tile has a clean surface only. Until it is built, nobody knows. */
async function isCleared(target: string): Promise<boolean> {
  const file = join(target, "tile.json");

  return existsSync(file) && !JSON.parse(await readFile(file, "utf8"))?.textured;
}

async function buildSheetTextures(config: MapConfig, sheet: string, level: number): Promise<void> {
  const target = join(outputDirectory(config), tileKey(sheet));

  if (await isCleared(target)) {
    return;
  }

  const directory = await unpackSheet(config, sheet);
  await mkdir(target, { recursive: true });

  for (const [index, { file }] of (await sheetTextures(directory)).entries()) {
    const output = join(target, textureName(index, level));

    if (!existsSync(output)) {
      await encode(file, output, TEXTURE_LEVELS[level]);
    }
  }
}

function distanceFromOrigin(config: MapConfig, sheet: string): number {
  const { x, z } = tileCenter(config, tileKey(sheet));

  return Math.hypot(x, z);
}

/**
 * Encodes sheets as soon as they are downloaded; finished files are skipped.
 * The light level and the middle of the map go first, so that the game is playable early on.
 */
export async function buildTextures(config: MapConfig): Promise<void> {
  const pending = TEXTURE_LEVELS.flatMap((_, level) => config.sheets.map((sheet) => ({ sheet, level }))).sort(
    (a, b) => b.level - a.level || distanceFromOrigin(config, a.sheet) - distanceFromOrigin(config, b.sheet),
  );

  const worker = async () => {
    while (pending.length > 0) {
      const ready = pending.findIndex(({ sheet }) => existsSync(archivePath(config, sheet)));

      if (ready < 0) {
        await sleep(3000);

        continue;
      }

      const [{ sheet, level }] = pending.splice(ready, 1);
      const started = performance.now();
      await buildSheetTextures(config, sheet, level);
      const seconds = ((performance.now() - started) / 1000).toFixed(0);
      console.log(`textures ${sheet} level ${level}: ${seconds} s, ${pending.length} waiting`);
    }
  };

  await Promise.all(Array.from({ length: PARALLEL_SHEETS }, worker));
}

if (import.meta.main) {
  for (const config of wantedMaps(process.argv)) {
    await buildTextures(config);
  }
}
