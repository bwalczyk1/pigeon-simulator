import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { MapConfig } from "../../maps/map-config.ts";
import { wantedMaps } from "../../maps/maps.ts";
import type { ClearedTile, MapManifest, TileInfo } from "../../src/world/tile-format.ts";
import { fetchSheets } from "./fetch.ts";
import { outputDirectory, run, tileKey } from "./sheets.ts";
import { buildSquare, buildSquareTexture, writeProps } from "./square.ts";
import { buildStreets } from "./streets.ts";
import { buildTextures } from "./textures.ts";

/** Each of them needs about 1 GB of memory and one core. */
const PARALLEL_PROCESSES = 4;

/** Runs a script once per sheet, several at the same time. */
async function forEachSheet(config: MapConfig, step: string, script: string): Promise<void> {
  const queue = [...config.sheets];
  const started = performance.now();

  const worker = async () => {
    for (let sheet = queue.shift(); sheet; sheet = queue.shift()) {
      await run(process.execPath, [script, config.id, sheet]);
      console.log(`${step} ${sheet}: ${((performance.now() - started) / 1000).toFixed(0)} s`);
    }
  };

  await Promise.all(Array.from({ length: PARALLEL_PROCESSES }, worker));
}

async function writeManifest(config: MapConfig, others: Pick<MapManifest, "square" | "shore" | "props">): Promise<void> {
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

async function buildMap(config: MapConfig, geometryOnly: boolean): Promise<void> {
  await fetchSheets(config);
  const square = config.square && (await buildSquare(config, config.square));
  await forEachSheet(config, "top view", "tools/map/reduce-sheet.ts");
  const { layout, shore } = await buildStreets(config, square?.space ?? null);
  await mkdir(outputDirectory(config), { recursive: true });
  const props = await writeProps(config, square?.props ?? null, layout);

  // Tiles are cut along the outlines found above.
  await forEachSheet(config, "tile", "tools/map/build-tile.ts");
  await writeManifest(config, { square: square?.info, shore, props });

  if (geometryOnly) {
    return;
  }

  if (square) {
    await buildSquareTexture(config);
  }

  await buildTextures(config);
}

for (const config of wantedMaps(process.argv)) {
  await buildMap(config, process.argv.includes("--geometry-only"));
}
