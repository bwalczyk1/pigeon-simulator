import { mkdir } from "node:fs/promises";
import type { MapConfig } from "../../maps/map-config.ts";
import { wantedMaps } from "../../maps/maps.ts";
import { pointSun } from "../../src/world/sun.ts";
import { fetchSheets } from "./fetch.ts";
import { writeManifest } from "./manifest.ts";
import { outputDirectory, run } from "./sheets.ts";
import { buildSquare, buildSquareTexture, writeProps } from "./square.ts";
import { buildStreets } from "./streets.ts";
import { buildTerrain } from "./terrain.ts";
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

async function buildMap(config: MapConfig, geometryOnly: boolean): Promise<void> {
  await fetchSheets(config);
  pointSun(config.sun);
  const square = config.square && (await buildSquare(config, config.square));
  await forEachSheet(config, "top view", "tools/map/reduce-sheet.ts");

  if (config.slopes) {
    await forEachSheet(config, "streets", "tools/map/clean-sheet.ts");
  }

  const { layout, shore } = await buildStreets(config, square?.space ?? null);
  await mkdir(outputDirectory(config), { recursive: true });
  const props = await writeProps(config, square?.props ?? null, layout);

  // Tiles are cut along the outlines found above.
  await forEachSheet(config, "tile", "tools/map/build-tile.ts");
  const terrain = config.surroundings && (await buildTerrain(config, config.surroundings));
  await writeManifest(config, { sun: config.sun, square: square?.info, shore, terrain, props });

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
