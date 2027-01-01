import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import type { MapConfig, SurroundingsConfig } from "../../maps/map-config.ts";
import { SUN_DIRECTION } from "../../src/world/sun.ts";
import { TERRAIN_STEP, type TerrainInfo, type TerrainPatch } from "../../src/world/tile-format.ts";
import { blur, fillHoles, Grid } from "./grid.ts";
import { findNeighbourhood, findWoods } from "./neighbourhood.ts";
import { type Bounds, FIELD_STEP, workDirectory } from "./open-space.ts";
import { loadOsm } from "./osm.ts";
import { outputDirectory, sheetBounds, tileBounds, tileKey } from "./sheets.ts";
import { mapBounds } from "./streets.ts";

/** Metres between the points of the ground close to the tiles and of the mountains, and how far the former reaches. */
const NEAR = { step: 20, reach: 600 };
const FAR = { step: 65 };
const LANDMARK = { step: 24 };
/** Rounds in which the ground between ridges and valleys finds its height, in every resolution from the coarsest up. */
const ROUNDS = 400;
const MODELS = "neighbourhood.json";

interface Ground {
  heights: Grid;
  /** Three sRGB values per cell, negative where the scan shows nothing. */
  colors: Float32Array;
}

/** Repeatable numbers from 0 to 1 for the corners of a lattice, blended in between. */
function noise(x: number, z: number): number {
  const corner = (i: number, j: number) => {
    const value = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;

    return value - Math.floor(value);
  };

  const [i, j] = [Math.floor(x), Math.floor(z)];
  const [u, v] = [x - i, z - j].map((t) => t * t * (3 - 2 * t));

  return (corner(i, j) * (1 - u) + corner(i + 1, j) * u) * (1 - v) + (corner(i, j + 1) * (1 - u) + corner(i + 1, j + 1) * u) * v;
}

/** Sharp crests with round valleys between them, from 0 to 1. */
const crests = (x: number, z: number) =>
  [1, 0.5, 0.25].reduce((sum, share) => sum + (1 - Math.abs(noise(x / share + share * 91, z / share) * 2 - 1)) ** 2 * share, 0) / 1.75;

/** Lowest height and average colour of everything scanned in every cell. */
async function readScan(config: MapConfig, shape: Grid): Promise<Ground> {
  const heights = shape.map(() => Infinity);
  const colors = new Float32Array(heights.data.length * 3);
  const counts = new Float32Array(heights.data.length);

  for (const sheet of config.sheets) {
    const part = Grid.covering(sheetBounds(config, sheet), FIELD_STEP);

    const load = async (name: string) => {
      const { buffer, byteOffset, byteLength } = await readFile(join(workDirectory(config, "streets"), `${tileKey(sheet)}.${name}`));

      return new Float32Array(buffer.slice(byteOffset, byteOffset + byteLength));
    };

    const [low, seen] = await Promise.all([load("low"), load("colors")]);

    for (let i = 0; i < part.data.length; i++) {
      const x = part.x(i % part.width);
      const z = part.z(Math.floor(i / part.width));

      if (!Number.isFinite(low[i]) || !heights.contains(x, z)) {
        continue;
      }

      const at = heights.indexAt(x, z);
      heights.data[at] = Math.min(heights.data[at], low[i]);
      counts[at]++;

      for (let channel = 0; channel < 3; channel++) {
        colors[at * 3 + channel] += seen[i * 3 + channel];
      }
    }
  }

  // A cell that is hardly covered shows a tree on the border at best.
  const enough = (shape.step / FIELD_STEP) ** 2 / 3;

  for (const [at, count] of counts.entries()) {
    for (let channel = 0; channel < 3; channel++) {
      colors[at * 3 + channel] = count > enough ? colors[at * 3 + channel] / count : -1;
    }

    heights.data[at] = count > enough ? heights.data[at] : Infinity;
  }

  return { heights, colors };
}

/** Writes the heights of lines into the cells that they cross. */
function drawLines(heights: Grid, { origin }: MapConfig, lines: SurroundingsConfig["lines"]): void {
  for (const line of lines) {
    for (const [i, [e, n, height]] of line.slice(1).entries()) {
      const [fromE, fromN, fromHeight] = line[i];
      const count = Math.ceil((Math.hypot(e - fromE, n - fromN) / heights.step) * 2);

      for (let k = 0; k <= count; k++) {
        const share = k / count;
        const x = fromE + (e - fromE) * share - origin.e;
        const z = origin.n - fromN - (n - fromN) * share;

        if (heights.contains(x, z)) {
          heights.data[heights.indexAt(x, z)] = fromHeight + (height - fromHeight) * share - origin.h;
        }
      }
    }
  }
}

/** What is known in cells of twice the size. */
function coarsen(heights: Grid, isFixed: (index: number) => boolean): Grid {
  const { minX, minZ, step, width, height } = heights;
  const coarse = new Grid({ minX, minZ, step: step * 2, width: Math.ceil(width / 2), height: Math.ceil(height / 2) });
  const counts = new Uint8Array(coarse.data.length);

  for (const [i, value] of heights.data.entries()) {
    if (isFixed(i)) {
      const at = (Math.floor(i / width) >> 1) * coarse.width + ((i % width) >> 1);
      coarse.data[at] += value;
      counts[at]++;
    }
  }

  return coarse.map((sum, at) => (counts[at] > 0 ? sum / counts[at] : Infinity));
}

/** Lets the height of every other cell become the average of its neighbours, which makes even slopes. */
export function stretch(heights: Grid, isFixed: (index: number) => boolean): Grid {
  const { width, height } = heights;
  let { data } = fillHoles(heights, (i) => !isFixed(i));

  if (Math.min(width, height) > 4) {
    const known = coarsen(heights, isFixed);
    const coarse = stretch(known, (i) => Number.isFinite(known.data[i]));
    data = heights.data.map((value, i) => (isFixed(i) ? value : coarse.sample(heights.x(i % width), heights.z(Math.floor(i / width)))));
  }

  for (let round = 0; round < ROUNDS; round++) {
    const next = data.slice();

    for (let row = 0; row < height; row++) {
      for (let column = 0; column < width; column++) {
        const at = row * width + column;

        if (!isFixed(at)) {
          const left = data[column > 0 ? at - 1 : at + 1];
          const right = data[column < width - 1 ? at + 1 : at - 1];
          const above = data[row > 0 ? at - width : at + width];
          const below = data[row < height - 1 ? at + width : at - width];
          next[at] = (left + right + above + below) / 4;
        }
      }
    }

    data = next;
  }

  return new Grid(heights, data);
}

/** Metres between every cell and the nearest known one, roughly. */
function distances(shape: Grid, isKnown: (index: number) => boolean): Grid {
  const { width, height, step } = shape;
  const result = shape.map((_, i) => (isKnown(i) ? 0 : Infinity));
  const { data } = result;

  const pass = (order: number[], [dc, dr]: [number, number]) => {
    for (const at of order) {
      const column = at % width;
      const row = Math.floor(at / width);

      for (const [c, r] of [[dc, 0], [0, dr], [dc, dr], [-dc, dr]]) {
        if (column + c >= 0 && column + c < width && row + r >= 0 && row + r < height) {
          data[at] = Math.min(data[at], data[at + c + r * width] + Math.hypot(c, r) * step);
        }
      }
    }
  };

  const order = Array.from(data, (_, i) => i);
  pass(order, [-1, -1]);
  pass(order.reverse(), [1, 1]);

  return result;
}

const MEADOW = [[112, 124, 76], [130, 134, 84], [98, 116, 68]];
const FOREST = [[46, 64, 50], [58, 77, 56]];
const PINES = [[84, 98, 66], [98, 108, 72]];
const GRASS = [[128, 128, 92], [142, 137, 102]];
const ROCK = [[150, 150, 152], [112, 114, 122], [186, 184, 180]];

const mix = (a: number[], b: number[], share: number) => a.map((value, i) => value + (b[i] - value) * share);
const between = (value: number, from: number, to: number) => Math.max(0, Math.min(1, (value - from) / (to - from)));

/** What grows at a place above the sea, where the ground rises by `slope` metres on every metre; `woods` from 0 to 1. */
function coverAt(x: number, z: number, height: number, slope: number, woods: number): number[] {
  const shade = noise(x / 31, z / 27);
  const pick = (colors: number[][]) => mix(colors[0], colors[1], shade);
  const ragged = (noise(x / 210 + 40, z / 210) - 0.5) * 190;
  const wood = Math.max(between(height + ragged, 1000, 1060), between(slope, 0.28, 0.4), between(woods, 0.55, 0.62)) * between(woods, 0, 0.1);
  const low = mix(mix(pick(MEADOW), MEADOW[2], noise(x / 60, z / 90)), pick(FOREST), wood);
  const high = mix(mix(low, pick(PINES), between(height + ragged, 1500, 1580)), pick(GRASS), between(height + ragged, 1780, 1880));
  const bare = Math.max(between(slope + (noise(x / 70, z / 110) - 0.5) * 0.45, 0.78, 0.92), between(height + ragged, 1850, 2000));
  // Gullies run down the walls.
  const strata = noise(x / 46, z / 300) * 0.6 + noise(x / 19, height / 35) * 0.4;

  return mix(high, strata > 0.5 ? mix(ROCK[0], ROCK[2], between(strata, 0.5, 0.8)) : mix(ROCK[1], ROCK[0], between(strata, 0.25, 0.5)), bare * between(height, 1250, 1400));
}

/** Sunlight on a slope that rises by so many metres on a metre to the east and to the south; 1 on flat ground. */
const lightOn = (east: number, south: number) => {
  const { x, y, z } = SUN_DIRECTION;

  return 0.62 + 0.38 * Math.max(0, (y - east * x - south * z) / (y * Math.hypot(east, south, 1)));
};

/**
 * Gives the ground its colours: those of the scan where it ends, and further away what grows there. `woods` tells where
 * forests are; otherwise they are made up.
 */
function colorGround(ground: Ground, known: Grid, originHeight: number, woods?: Uint8Array): Uint8Array {
  const { heights, colors } = ground;
  const { width, height, step, data } = heights;
  const result = new Uint8Array(data.length * 3);

  const border = [0, 1, 2].map((channel) =>
    blur(fillHoles(heights.map((_, i) => colors[i * 3 + channel]), (i) => colors[i * 3] < 0), 1),
  );

  for (let at = 0; at < data.length; at++) {
    const column = at % width;
    const row = Math.floor(at / width);
    const east = (data[row * width + Math.min(width - 1, column + 1)] - data[row * width + Math.max(0, column - 1)]) / (2 * step);
    const south = (data[Math.min(height - 1, row + 1) * width + column] - data[Math.max(0, row - 1) * width + column]) / (2 * step);
    const x = heights.x(column);
    const z = heights.z(row);
    const light = lightOn(east, south);
    const cover = coverAt(x, z, data[at] + originHeight, Math.hypot(east, south), woods ? woods[at] : noise(x / 330, z / 260) * 0.9 + 0.1).map((value) => value * light);
    const share = between(known.data[at], 20, 220);

    for (const [channel, value] of mix(border.map((grid) => grid.data[at]), cover, share).entries()) {
      result[at * 3 + channel] = Math.max(0, Math.min(255, Math.round(value)));
    }
  }

  return result;
}

/** Heights as differences from cell to cell, which gzip makes much smaller, followed by the colours. */
export function packTerrain(heights: Grid, colors: Uint8Array): Uint8Array {
  const differences = new Int16Array(heights.data.length);
  let previous = 0;

  for (const [i, height] of heights.data.entries()) {
    const value = Math.round(height / TERRAIN_STEP);
    differences[i] = value - previous;
    previous = value;
  }

  return gzipSync(Buffer.concat([new Uint8Array(differences.buffer), colors]), { level: 9 });
}

/** Cells whose middles lie on a lattice that the corners of all tiles belong to. */
function latticeOf({ minX, maxX, minZ, maxZ }: Bounds, step: number): Grid {
  return Grid.covering({ minX: minX - step / 2, maxX: maxX + step / 2, minZ: minZ - step / 2, maxZ: maxZ + step / 2 }, step);
}

async function savePatch(config: MapConfig, name: string, { heights, colors }: { heights: Grid; colors: Uint8Array }): Promise<TerrainPatch> {
  const file = `${name}.bin`;
  await writeFile(join(outputDirectory(config), file), packTerrain(heights, colors));

  return { file, minX: heights.x(0), minZ: heights.z(0), step: heights.step, columns: heights.width, rows: heights.height };
}

/** The mountain that everybody knows, with its ridge as sharp and its walls as steep as the lines say. */
function carveLandmark(config: MapConfig, lines: SurroundingsConfig["lines"], shape: Grid, distant: Grid): Ground {
  const marks = shape.map(() => Infinity);
  drawLines(marks, config, lines);
  const { width, height } = shape;
  const isMarked = (i: number) => Number.isFinite(marks.data[i]);

  const isEdge = (i: number) => {
    const column = i % width;
    const row = Math.floor(i / width);

    return column < 3 || row < 3 || column >= width - 3 || row >= height - 3;
  };

  // Towards its edge it becomes the same as the mountains around it.
  const frame = marks.map((value, i) => (isEdge(i) ? distant.sample(shape.x(i % width), shape.z(Math.floor(i / width))) : value));
  const smooth = stretch(frame, (i) => isMarked(i) || isEdge(i));
  const reach = distances(shape, (i) => isMarked(i) || isEdge(i));

  const heights = smooth.map((value, i) => {
    const x = shape.x(i % width);
    const z = shape.z(Math.floor(i / width));
    const wild = between(value + config.origin.h, 1150, 1500) * between(reach.data[i], 0, 190);

    // Gullies and pillars, which run down the walls in the north and south.
    return value + ((crests(x / 260, z / 900) - 0.45) * 95 + (noise(x / 45, z / 60) - 0.5) * 34) * wild;
  });

  return { heights, colors: new Float32Array(heights.data.length * 3).fill(-1) };
}

/** Makes the ground around the tiles and the mountains on the horizon. All sheets have to be reduced before. */
export async function buildTerrain(config: MapConfig, { lines, bounds, landmark }: SurroundingsConfig): Promise<TerrainInfo> {
  const { origin } = config;
  const osm = await loadOsm(config);
  const tiles = mapBounds(config);

  // The mountains first, which pull the ground close to the tiles into the right direction.
  const far = latticeOf(bounds, FAR.step);
  const distant = await readScan(config, far);
  const scanned = distant.heights.map((height) => (Number.isFinite(height) ? 1 : 0));
  const marks = distant.heights.map((height) => height);
  drawLines(marks, config, lines);
  const isMarked = (i: number) => Number.isFinite(marks.data[i]);
  const rough = stretch(marks, isMarked);
  const reach = distances(far, isMarked);

  distant.heights = rough.map((height, i) => {
    const above = height + origin.h;
    const [x, z] = [far.x(i % far.width), far.z(Math.floor(i / far.width))];
    const wild = between(above, 1000, 1700) * 170 * between(reach.data[i], 0, 260) + 14 * between(reach.data[i], 0, 200);
    // The highest ridges are jagged, and not as straight as the lines.
    const jagged = between(above, 1850, 2150) * 130;

    return height + (crests(x / 700, z / 700) - 0.45) * wild + (crests(x / 260 + 31, z / 260) - 0.5) * jagged;
  });

  const near = latticeOf(
    { minX: tiles.minX - NEAR.reach, maxX: tiles.maxX + NEAR.reach, minZ: tiles.minZ - NEAR.reach, maxZ: tiles.maxZ + NEAR.reach },
    NEAR.step,
  );

  const close = await readScan(config, near);
  const isScanned = (i: number) => Number.isFinite(close.heights.data[i]);

  const isBorder = (i: number) => {
    const column = i % near.width;
    const row = Math.floor(i / near.width);

    return column === 0 || row === 0 || column === near.width - 1 || row === near.height - 1;
  };

  const frame = close.heights.map((height, i) => {
    return isScanned(i) ? height : distant.heights.sample(near.x(i % near.width), near.z(Math.floor(i / near.width)));
  });

  const beyond = distances(near, isScanned);
  // Further away the mountains decide, and close to the scan its own border.
  close.heights = stretch(frame, (i) => isScanned(i) || isBorder(i) || beyond.data[i] > 360);

  const farColors = colorGround(distant, distances(far, (i) => scanned.data[i] > 0), origin.h);
  const nearColors = colorGround(close, beyond, origin.h, findWoods(osm, near));
  const peak = carveLandmark(config, lines, latticeOf(landmark, LANDMARK.step), distant.heights);
  const boxes = config.sheets.map((sheet) => tileBounds(config, tileKey(sheet)));
  await writeFile(join(outputDirectory(config), MODELS), JSON.stringify(findNeighbourhood(osm, close.heights, boxes)));

  return {
    patches: [
      await savePatch(config, "terrain-near", { heights: close.heights, colors: nearColors }),
      await savePatch(config, "terrain-landmark", { heights: peak.heights, colors: colorGround(peak, peak.heights.map(() => Infinity), origin.h) }),
      await savePatch(config, "terrain-far", { heights: distant.heights, colors: farColors }),
    ],
    models: MODELS,
  };
}
