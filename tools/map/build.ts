import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { krakowRynek } from "../../maps/krakow-rynek/map.config.ts";
import type { MapConfig } from "../../maps/map-config.ts";
import type { MapManifest, TileInfo } from "../../src/world/tile-format.ts";
import { fetchSheets } from "./fetch.ts";
import { outputDirectory, run, tileKey } from "./sheets.ts";
import { buildTextures } from "./textures.ts";

/** Each build needs about 1 GB of memory and one core. */
const PARALLEL_TILES = 4;

async function buildGeometry(config: MapConfig): Promise<void> {
  const queue = [...config.sheets];

  const worker = async () => {
    for (let sheet = queue.shift(); sheet; sheet = queue.shift()) {
      const started = performance.now();
      await run(process.execPath, ["tools/map/build-tile.ts", sheet]);
      console.log(`geometry ${sheet}: ${((performance.now() - started) / 1000).toFixed(1)} s`);
    }
  };

  await Promise.all(Array.from({ length: PARALLEL_TILES }, worker));
}

async function writeManifest(config: MapConfig): Promise<void> {
  const directory = outputDirectory(config);

  const tiles = await Promise.all(
    config.sheets.map(async (sheet): Promise<TileInfo> => {
      return JSON.parse(await readFile(join(directory, tileKey(sheet), "tile.json"), "utf8"));
    }),
  );

  const manifest: MapManifest = { id: config.id, name: config.name, tileSize: config.sheetSize, tiles };
  await writeFile(join(directory, "manifest.json"), JSON.stringify(manifest));
}

const geometryOnly = process.argv.includes("--geometry-only");

await fetchSheets(krakowRynek);
await buildGeometry(krakowRynek);
await writeManifest(krakowRynek);

if (!geometryOnly) {
  await buildTextures(krakowRynek);
}
