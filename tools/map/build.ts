import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { krakowRynek } from "../../maps/krakow-rynek/map.config.ts";
import type { MapConfig } from "../../maps/map-config.ts";
import type { MapManifest, SquareInfo, TileInfo } from "../../src/world/tile-format.ts";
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
      await run(process.execPath, [script, sheet]);
      console.log(`${step} ${sheet}: ${((performance.now() - started) / 1000).toFixed(0)} s`);
    }
  };

  await Promise.all(Array.from({ length: PARALLEL_PROCESSES }, worker));
}

async function writeManifest(config: MapConfig, square?: SquareInfo): Promise<void> {
  const directory = outputDirectory(config);

  const tiles = await Promise.all(
    config.sheets.map(async (sheet): Promise<TileInfo> => {
      return JSON.parse(await readFile(join(directory, tileKey(sheet), "tile.json"), "utf8"));
    }),
  );

  const manifest: MapManifest = { id: config.id, name: config.name, tileSize: config.sheetSize, tiles, square };
  await writeFile(join(directory, "manifest.json"), JSON.stringify(manifest));
}

const geometryOnly = process.argv.includes("--geometry-only");

await fetchSheets(krakowRynek);
const square = krakowRynek.square && (await buildSquare(krakowRynek, krakowRynek.square));
await forEachSheet(krakowRynek, "top view", "tools/map/reduce-sheet.ts");
const streets = await buildStreets(krakowRynek, square?.space ?? null);

if (square) {
  await writeProps(krakowRynek, square.props, streets);
}

// Tiles are cut along the outlines found above.
await forEachSheet(krakowRynek, "tile", "tools/map/build-tile.ts");
await writeManifest(krakowRynek, square?.info);

if (!geometryOnly) {
  if (square) {
    await buildSquareTexture(krakowRynek);
  }

  await buildTextures(krakowRynek);
}
