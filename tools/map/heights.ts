import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { HeightsConfig, MapConfig } from "../../maps/map-config.ts";
import { download } from "./fetch.ts";
import { Grid } from "./grid.ts";
import type { Bounds } from "./open-space.ts";
import { run } from "./sheets.ts";

/** Metres between two measured heights. */
const STEP = 100;
/** Bytes of a whole province as text. */
const LONGEST = 2 ** 27;

/** Lines with easting, northing and height above the sea, as far as they lie within some bounds; Infinity where nothing was measured. */
export function parseHeights(text: string, origin: MapConfig["origin"], { minX, maxX, minZ, maxZ }: Bounds): Grid {
  // Every place is the middle of a cell.
  const edge = (value: number) => Math.floor(value / STEP) * STEP - STEP / 2;
  const grid = Grid.covering({ minX: edge(minX), maxX: edge(maxX) + 2 * STEP, minZ: edge(minZ), maxZ: edge(maxZ) + 2 * STEP }, STEP);
  grid.data.fill(Infinity);

  // The file begins with a mark of its encoding.
  for (const line of text.replace(/^\uFEFF/, "").split("\n")) {
    const [e, n, height] = line.trim().split(/\s+/).map(Number);
    const [x, z] = [e - origin.e, origin.n - n];

    if (Number.isFinite(height) && grid.contains(x, z)) {
      grid.data[grid.indexAt(x, z)] = height - origin.h;
    }
  }

  return grid;
}

/** Official heights of the bare ground around a map, downloaded once. */
export async function loadHeights({ origin }: MapConfig, { archive, url }: HeightsConfig, bounds: Bounds): Promise<Grid> {
  const path = join("data/raw", archive);

  if (!existsSync(path)) {
    await mkdir(dirname(path), { recursive: true });
    await download(url, path);
  }

  const { stdout } = await run("unzip", ["-p", path], { maxBuffer: LONGEST });

  return parseHeights(stdout, origin, bounds);
}

/** Smooth curve through four values, between the middle two of them. */
const curve = (a: number, b: number, c: number, d: number, t: number) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));

/** Height between the measured places, without the edges that straight lines between them would have; Infinity beyond them. */
export function heightBetween({ minX, minZ, step, width, height, data }: Grid, x: number, z: number): number {
  const [column, row] = [(x - minX) / step - 0.5, (z - minZ) / step - 0.5];
  const [left, top] = [Math.floor(column), Math.floor(row)];
  const [u, v] = [column - left, row - top];
  const at = (c: number, r: number) => (c >= 0 && r >= 0 && c < width && r < height ? data[r * width + c] : Infinity);
  const corners = [at(left, top), at(left + 1, top), at(left, top + 1), at(left + 1, top + 1)];

  if (!corners.every(Number.isFinite)) {
    return Infinity;
  }

  const rows = [-1, 0, 1, 2].map((r) => curve(at(left - 1, top + r), at(left, top + r), at(left + 1, top + r), at(left + 2, top + r), u));
  const smooth = curve(rows[0], rows[1], rows[2], rows[3], v);

  return Number.isFinite(smooth) ? smooth : (corners[0] * (1 - u) + corners[1] * u) * (1 - v) + (corners[2] * (1 - u) + corners[3] * u) * v;
}
