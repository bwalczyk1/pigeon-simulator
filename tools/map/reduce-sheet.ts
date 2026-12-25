import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { krakowRynek } from "../../maps/krakow-rynek/map.config.ts";
import type { MapConfig } from "../../maps/map-config.ts";
import { Grid } from "./grid.ts";
import { FIELD_STEP, workDirectory } from "./open-space.ts";
import { tileBounds, tileKey } from "./sheets.ts";
import { NOTHING, renderTopView } from "./top-view.ts";

const RATIO = 2;

/** Writes the lowest and highest surface and the average colour of every cell of a sheet, seen from above. */
export async function reduceSheet(config: MapConfig, sheet: string): Promise<void> {
  const bounds = tileBounds(config, tileKey(sheet));
  const { heights, colors } = await renderTopView(config, bounds, FIELD_STEP / RATIO);
  const low = Grid.covering(bounds, FIELD_STEP);
  low.data.fill(Infinity);
  const high = low.map(() => -Infinity);
  const average = new Float32Array(low.data.length * 3);

  for (let row = 0; row < heights.height; row++) {
    for (let column = 0; column < heights.width; column++) {
      const at = row * heights.width + column;
      const cell = Math.floor(row / RATIO) * low.width + Math.floor(column / RATIO);
      const height = heights.data[at];

      if (height > NOTHING) {
        low.data[cell] = Math.min(low.data[cell], height);
        high.data[cell] = Math.max(high.data[cell], height);
      }

      for (let channel = 0; channel < 3; channel++) {
        average[cell * 3 + channel] += colors[at * 3 + channel] / RATIO ** 2;
      }
    }
  }

  const directory = workDirectory(config, "streets");
  await mkdir(directory, { recursive: true });

  for (const [name, data] of Object.entries({ low: low.data, high: high.data, colors: average })) {
    await writeFile(join(directory, `${tileKey(sheet)}.${name}`), new Uint8Array(data.buffer));
  }
}

// Runs as a child process of build.ts, so that several sheets are read at once.
if (import.meta.main) {
  await reduceSheet(krakowRynek, process.argv[2]);
}
