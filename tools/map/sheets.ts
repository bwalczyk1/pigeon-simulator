import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import type { MapConfig } from "../../maps/map-config.ts";
import { joinPieces, type ObjMesh, parseMtl, parseObj } from "./obj.ts";
import type { Bounds } from "./open-space.ts";

export const run = promisify(execFile);

/** Column and row of a sheet: "7125_74238_55478" -> "74238_55478", "116273_Tile-154-52-1-1" -> "154_52" */
export function tileKey(sheet: string): string {
  const [, column, row] = /^\d+_(?:Tile-)?(\d+)[_-](\d+)/.exec(sheet) ?? [];

  if (!row) {
    throw new Error(`"${sheet}" is not the id of a sheet`);
  }

  return `${column}_${row}`;
}

/**
 * The part of the map that belongs to a tile, in game space. Its sides are whole metres, so that the grids of all tiles
 * fit together, whatever the size of the sheets is.
 */
export function tileBounds({ grid, origin }: MapConfig, key: string): Bounds {
  const [column, row] = key.split("_").map(Number);
  const west = grid.start.e + column * grid.step.e - origin.e;
  const south = origin.n - grid.start.n - row * grid.step.n;

  return {
    minX: Math.round(west),
    maxX: Math.round(west + grid.size.e),
    minZ: Math.round(south - grid.size.n),
    maxZ: Math.round(south),
  };
}

/** Middle of a tile in game space. */
export function tileCenter(config: MapConfig, key: string): { x: number; z: number } {
  const { minX, maxX, minZ, maxZ } = tileBounds(config, key);

  return { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 };
}

/** Everything a sheet may cover, which is more than its tile where the grid of the sheets is turned. */
export function sheetBounds(config: MapConfig, sheet: string): Bounds {
  const { minX, maxX, minZ, maxZ } = tileBounds(config, tileKey(sheet));
  const { overhang } = config.grid;

  return { minX: minX - overhang, maxX: maxX + overhang, minZ: minZ - overhang, maxZ: maxZ + overhang };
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

/** Some sheets are one model, others consist of several, each in a directory of its own. */
async function findFiles(directory: string, extension: string): Promise<string[]> {
  const files = (await readdir(directory, { recursive: true })).filter((file) => file.endsWith(extension)).sort();

  if (files.length === 0) {
    throw new Error(`no ${extension} file in ${directory}`);
  }

  return files.map((file) => join(directory, file));
}

/** Texture files in material order, so that their index identifies them across build steps. */
export async function sheetTextures(directory: string): Promise<{ material: string; file: string }[]> {
  const libraries = await findFiles(directory, ".mtl");

  const textures = await Promise.all(
    libraries.map(async (library) => {
      return [...parseMtl(await readFile(library, "utf8"))].map(([material, file]) => ({ material, file: join(dirname(library), file) }));
    }),
  );

  return textures.flat();
}

export async function loadSheet(config: MapConfig, sheet: string): Promise<ObjMesh> {
  const directory = await unpackSheet(config, sheet);

  const models = await findFiles(directory, ".obj");

  return joinPieces(await Promise.all(models.map(async (model) => parseObj(await readFile(model), config.origin))));
}
