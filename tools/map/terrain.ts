import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import type { MapConfig, SurroundingsConfig } from "../../maps/map-config.ts";
import { SUN_DIRECTION } from "../../src/world/sun.ts";
import { TERRAIN_STEP, type TerrainInfo, type TerrainPatch } from "../../src/world/tile-format.ts";
import { blur, fillHoles, Grid } from "./grid.ts";
import { heightBetween, loadHeights } from "./heights.ts";
import { findNeighbourhood, findWoods } from "./neighbourhood.ts";
import { type Bounds, FIELD_STEP, workDirectory } from "./open-space.ts";
import { loadOsm } from "./osm.ts";
import { outputDirectory, sheetBounds, tileBounds, tileKey } from "./sheets.ts";
import { mapBounds } from "./streets.ts";

/**
 * Metres between the points of the ground close to the tiles and of the mountains, how far the former reaches, and over
 * which distance from the scan it becomes what was measured.
 */
const NEAR = { step: 20, reach: 600, fade: 360 };
const FAR = { step: 65 };
const LANDMARK = { step: 16, edge: 140 };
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

/** Metres in which the measured heights may have missed a peak, and how much lower they are there at most. */
const PEAK = { reach: 150, step: 25, lift: 90, width: 170 };
/** Metres between two places along a sharp ridge, and how wide it is. */
const RIDGE = { step: 20, width: 120 };

/** How much higher the ground is in the middle of a peak than measured, and how wide the peak is. */
interface Lift {
  x: number;
  z: number;
  height: number;
  width: number;
}

/** Peaks are put on top of the highest place nearby, and a ridge on whatever is below it. */
export function findLifts({ origin }: Pick<MapConfig, "origin">, peaks: SurroundingsConfig["peaks"], ridge: SurroundingsConfig["peaks"], measuredAt: (x: number, z: number) => number): Lift[] {
  const lifts: Lift[] = [];

  const add = (x: number, z: number, height: number, width: number) => {
    const lift = height - origin.h - measuredAt(x, z);

    // Anything more is no top that was missed, but somewhere else.
    if (lift > 0 && lift < PEAK.lift) {
      lifts.push({ x, z, height: lift, width });
    }
  };

  for (const [e, n, height] of peaks) {
    let top = { x: e - origin.e, z: origin.n - n, measured: -Infinity };

    for (let dx = -PEAK.reach; dx <= PEAK.reach; dx += PEAK.step) {
      for (let dz = -PEAK.reach; dz <= PEAK.reach; dz += PEAK.step) {
        const [x, z] = [e - origin.e + dx, origin.n - n + dz];
        const measured = measuredAt(x, z);
        top = Number.isFinite(measured) && measured > top.measured ? { x, z, measured } : top;
      }
    }

    add(top.x, top.z, height, PEAK.width);
  }

  for (const [i, [e, n, height]] of ridge.slice(1).entries()) {
    const [fromE, fromN, fromHeight] = ridge[i];
    const count = Math.ceil(Math.hypot(e - fromE, n - fromN) / RIDGE.step);

    for (let k = 0; k < count; k++) {
      const share = k / count;
      add(fromE + (e - fromE) * share - origin.e, origin.n - fromN - (n - fromN) * share, fromHeight + (height - fromHeight) * share, RIDGE.width);
    }
  }

  return lifts;
}

/** Steep on top and flat at its foot, like a tent. */
export const raise = (lifts: Lift[], x: number, z: number) =>
  lifts.reduce((most, lift) => Math.max(most, lift.height * Math.max(0, 1 - Math.hypot(x - lift.x, z - lift.z) / lift.width) ** 2), 0);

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

/** Not along the lattice of the ground, which one would see otherwise. */
const turnedNoise = (x: number, z: number, size: number) => noise((x * 0.8 + z * 0.6) / size, (z * 0.8 - x * 0.6) / size);

/** What grows at a place above the sea, where the ground rises by `slope` metres on every metre; `woods` from 0 to 1. */
function coverAt(x: number, z: number, height: number, slope: number, woods: number): number[] {
  const shade = noise(x / 31, z / 27);
  const pick = (colors: number[][]) => mix(colors[0], colors[1], shade);
  const ragged = (noise(x / 210 + 40, z / 210) - 0.5) * 190;
  const wood = Math.max(between(height + ragged, 1000, 1060), between(slope, 0.28, 0.4), between(woods, 0.55, 0.62)) * between(woods, 0, 0.1);
  const low = mix(mix(pick(MEADOW), MEADOW[2], noise(x / 60, z / 90)), pick(FOREST), wood);
  const high = mix(mix(low, pick(PINES), between(height + ragged, 1500, 1580)), pick(GRASS), between(height + ragged, 1780, 1880));
  const bare = Math.max(between(slope + (noise(x / 70, z / 110) - 0.5) * 0.45, 0.78, 0.92), between(height + ragged, 1850, 2000));
  const strata = turnedNoise(x, z, 170) * 0.45 + turnedNoise(z, -x, 80) * 0.35 + noise((x + z) / 47, height / 60) * 0.2;

  return mix(high, strata > 0.5 ? mix(ROCK[0], ROCK[2], between(strata, 0.5, 0.8)) : mix(ROCK[1], ROCK[0], between(strata, 0.25, 0.5)), bare * between(height, 1250, 1400));
}

/** Sunlight on a slope that rises by so many metres on a metre to the east and to the south; 1 on flat ground. */
const lightOn = (east: number, south: number) => {
  const { x, y, z } = SUN_DIRECTION;

  return 0.62 + 0.38 * Math.max(0, (y - east * x - south * z) / (y * Math.hypot(east, south, 1)));
};

/** On slopes; level ground in the valleys belongs to farmers. */
const madeUpWoods = (x: number, z: number, slope: number) => (noise(x / 330, z / 260) * 0.9 + 0.1) * between(slope, 0.05, 0.12);

/**
 * Gives the ground its colours: those of the scan where it ends, and further away what grows there. `woodsAt` tells where
 * forests are, from 0 to 1.
 */
function colorGround(ground: Ground, known: Grid, originHeight: number, woodsAt: (x: number, z: number, slope: number, index: number) => number = madeUpWoods): Uint8Array {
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
    const slope = Math.hypot(east, south);
    const cover = coverAt(x, z, data[at] + originHeight, slope, woodsAt(x, z, slope, at)).map((value) => value * light);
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

/** Metres from a place to the nearest edge of a grid. */
const inside = ({ minX, minZ, step, width, height }: Grid, x: number, z: number) => Math.min(x - minX, z - minZ, minX + width * step - x, minZ + height * step - z);

/** The mountain that everybody knows, in more detail than the ones around it. */
function carveLandmark({ origin }: MapConfig, shape: Grid, distant: Grid, groundAt: (x: number, z: number) => number): Grid {
  const { step, width } = shape;

  return shape.map((_, i) => {
    const [x, z] = [shape.x(i % width), shape.z(Math.floor(i / width))];
    const ground = groundAt(x, z);
    const slope = Math.hypot(groundAt(x + step, z) - groundAt(x - step, z), groundAt(x, z + step) - groundAt(x, z - step)) / (2 * step);
    const rock = between(slope, 0.55, 1.1) * between(ground + origin.h, 1250, 1450);
    // Gullies and pillars, which run down the walls on both sides of the ridge.
    const [along, down] = [x * 0.92 - z * 0.39, x * 0.39 + z * 0.92];
    const rugged = ((crests(along / 190, down / 620) - 0.45) * 84 + (noise(along / 62, down / 120) - 0.5) * 30) * rock;
    // Towards its edge it becomes the same as the mountains around it.
    const share = between(inside(shape, x, z), step, LANDMARK.edge);

    return distant.sample(x, z) * (1 - share) + (ground + rugged) * share;
  });
}

/** Makes the ground around the tiles and the mountains on the horizon. All sheets have to be reduced before. */
export async function buildTerrain(config: MapConfig, { heights, peaks, lines, bounds, landmark }: SurroundingsConfig): Promise<TerrainInfo> {
  const { origin } = config;
  const osm = await loadOsm(config);
  const tiles = mapBounds(config);
  const measured = await loadHeights(config, heights, bounds);
  const measuredAt = (x: number, z: number) => heightBetween(measured, x, z);
  const lifts = findLifts(config, peaks, landmark.ridge, measuredAt);
  const groundAt = (x: number, z: number) => measuredAt(x, z) + raise(lifts, x, z);

  // The mountains first, which pull the ground close to the tiles into the right direction.
  const far = latticeOf(bounds, FAR.step);
  const distant = await readScan(config, far);
  const scanned = distant.heights.map((height) => (Number.isFinite(height) ? 1 : 0));
  const ground = far.map((_, i) => groundAt(far.x(i % far.width), far.z(Math.floor(i / far.width))));
  const abroad = distances(far, (i) => Number.isFinite(ground.data[i]));
  const ridges = far.map(() => Infinity);
  drawLines(ridges, config, lines);
  // Close to the border the measured heights know better where a ridge is.
  const marks = ground.map((height, i) => (abroad.data[i] > PEAK.reach ? ridges.data[i] : height));

  // Some peaks stand on the border itself, a few steps behind the last measured place.
  for (const [e, n, height] of peaks) {
    const at = far.indexAt(e - origin.e, origin.n - n);
    marks.data[at] = Number.isFinite(ground.data[at]) ? ground.data[at] : height - origin.h;
  }

  const isMarked = (i: number) => Number.isFinite(marks.data[i]);
  const rough = stretch(marks, isMarked);
  const reach = distances(far, isMarked);

  distant.heights = rough.map((height, i) => {
    const above = height + origin.h;
    const [x, z] = [far.x(i % far.width), far.z(Math.floor(i / far.width))];
    const madeUp = between(abroad.data[i], 0, 500);
    const wild = (between(above, 1000, 1700) * 170 * between(reach.data[i], 0, 260) + 14 * between(reach.data[i], 0, 200)) * madeUp;
    // The highest ridges are jagged, and not as straight as the lines; the measured ones are only a little too smooth.
    const jagged = between(above, 1700, 2150) * (36 + 94 * madeUp);

    return height + (crests(x / 700, z / 700) - 0.45) * wild + (crests(x / 260 + 31, z / 260) - 0.5) * jagged;
  });

  const near = latticeOf(
    { minX: tiles.minX - NEAR.reach, maxX: tiles.maxX + NEAR.reach, minZ: tiles.minZ - NEAR.reach, maxZ: tiles.maxZ + NEAR.reach },
    NEAR.step,
  );

  const close = await readScan(config, near);
  const isScanned = (i: number) => Number.isFinite(close.heights.data[i]);
  const placeOf = (i: number): [x: number, z: number] => [near.x(i % near.width), near.z(Math.floor(i / near.width))];

  // Meets the mountains at its edge.
  const around = near.map((_, i) => {
    const [x, z] = placeOf(i);
    const share = between(inside(near, x, z), NEAR.step, 160);

    return distant.heights.sample(x, z) * (1 - share) + groundAt(x, z) * share;
  });

  const beyond = distances(near, isScanned);
  // The scan and the measured heights differ a little, which fades away from the border of the scan on.
  const difference = stretch(close.heights.map((height, i) => (isScanned(i) ? height - around.data[i] : 0)), (i) => isScanned(i) || beyond.data[i] > NEAR.fade);
  close.heights = around.map((height, i) => height + difference.data[i]);

  const woods = findWoods(osm, near);

  const nearWoods = (x: number, z: number, slope: number, i: number) => {
    const share = between(inside(near, x, z), 0, 240);

    return woods[i] * share + madeUpWoods(x, z, slope) * (1 - share);
  };

  const farColors = colorGround(distant, distances(far, (i) => scanned.data[i] > 0), origin.h);
  const nearColors = colorGround(close, beyond, origin.h, nearWoods);
  const shape = latticeOf(landmark, LANDMARK.step);
  const peak = { heights: carveLandmark(config, shape, distant.heights, groundAt), colors: new Float32Array(shape.data.length * 3).fill(-1) };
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
