import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import type { MapConfig } from "../../maps/map-config.ts";
import { type ObjMesh, parseMtl, parseObj } from "./obj.ts";

export const run = promisify(execFile);

/** "7125_74238_55478" -> "74238_55478" */
export function tileKey(sheet: string): string {
  return sheet.slice(sheet.indexOf("_") + 1);
}

/** Middle of a tile in game space. */
export function tileCenter(config: MapConfig, key: string): { x: number; z: number } {
  const [e, n] = key.split("_").map((part) => Number(part) * 100);
  const half = config.sheetSize / 2;

  return { x: e + half - config.origin.e, z: config.origin.n - (n + half) };
}

export function tileBounds(config: MapConfig, key: string) {
  const { x, z } = tileCenter(config, key);
  const half = config.sheetSize / 2;

  return { minX: x - half, maxX: x + half, minZ: z - half, maxZ: z + half };
}

export function outputDirectory(config: MapConfig): string {
  return join("public/maps", config.id);
}

export function archivePath(config: MapConfig, sheet: string): string {
  return join("data/raw", config.id, `${sheet}.zip`);
}

/** Unpacks a downloaded sheet into its own directory and returns that directory. */
export async function unpackSheet(config: MapConfig, sheet: string): Promise<string> {
  const directory = join("data/work", config.id, sheet);

  if (!existsSync(directory)) {
    const partial = `${directory}.partial`;
    await rm(partial, { recursive: true, force: true });
    await mkdir(partial, { recursive: true });
    await run("unzip", ["-q", archivePath(config, sheet), "-d", partial]);
    await rename(partial, directory);
  }

  return directory;
}

async function findFile(directory: string, extension: string): Promise<string> {
  const name = (await readdir(directory)).find((file) => file.endsWith(extension));

  if (!name) {
    throw new Error(`no ${extension} file in ${directory}`);
  }

  return join(directory, name);
}

/** Texture files in material order, so that their index identifies them across build steps. */
export async function sheetTextures(directory: string): Promise<{ material: string; file: string }[]> {
  const textures = parseMtl(await readFile(await findFile(directory, ".mtl"), "utf8"));

  return [...textures].map(([material, file]) => ({ material, file: join(directory, file) }));
}

export async function loadSheet(config: MapConfig, sheet: string): Promise<ObjMesh> {
  const directory = await unpackSheet(config, sheet);

  return parseObj(await readFile(await findFile(directory, ".obj")), config.origin);
}
