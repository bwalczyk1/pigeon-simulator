import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { MapConfig } from "../../maps/map-config.ts";
import type { ClearedTile, MapManifest, TileInfo } from "../../src/world/tile-format.ts";
import { outputDirectory, tileKey } from "./sheets.ts";

/** Puts what is known about all tiles into the one file that the game loads first. */
export async function writeManifest(config: MapConfig, others: Pick<MapManifest, "sun" | "square" | "shore" | "terrain" | "props">): Promise<void> {
  const directory = outputDirectory(config);

  const all = await Promise.all(
    config.sheets.map(async (sheet): Promise<TileInfo | ClearedTile | null> => {
      return JSON.parse(await readFile(join(directory, tileKey(sheet), "tile.json"), "utf8"));
    }),
  );

  const tiles = all.filter((tile): tile is TileInfo => tile !== null && "textured" in tile);
  const cleared = all.filter((tile): tile is ClearedTile => tile !== null && !("textured" in tile));

  const manifest: MapManifest = { id: config.id, name: config.name, tileSize: Math.max(config.grid.size.e, config.grid.size.n), tiles, cleared, ...others };
  await writeFile(join(directory, "manifest.json"), JSON.stringify(manifest));
}
