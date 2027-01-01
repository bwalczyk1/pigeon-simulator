import { blur, fillHoles, Grid, highest, lowest } from "./grid.ts";
import { distanceToMarked } from "./open-space.ts";
import type { Point } from "./osm.ts";

/** Metres that the ground may rise from one cell to the next, and between all cells around one; cars and walls are steeper. */
const STEP = 0.1;
const UNEVEN = 0.11;
/** Square metres of an even surface from which on it is ground, a terrace or a roof, and no part of a car or a tree. */
const SMALLEST = 30;
/** Half of the longest thing that stands in the middle of a road, like a car. */
const VEHICLE = 6;
const ON_ROAD = 0.12;
/** Share of a square or a car park that its ground covers at least. */
const MAIN_SHARE = 0.25;
/** A surface this close to the height of the ground around it belongs to it, even if something separates them. */
const SAME_LEVEL = { large: 0.35, small: 0.12 };
/** Where no ground is known within this distance, as on very steep ways, everything stays as scanned. */
const LOST = 3;
const ROUNDS = 3;
/** Metres around the edge of a bridge or a terrace, where the ground jumps by more than that. */
const EDGE = { reach: 0.75, height: 0.7 };

export interface Levels {
  ground: Grid;
  /** Cells of terraces and roofs that no road leads to, of edges where the ground falls, and where it is not known. */
  isOther: Uint8Array;
}

/** Numbers all even surfaces; cells that belong to none have -1. */
function findSurfaces(heights: Grid, isOpen: (index: number) => boolean): { labels: Int32Array; sizes: number[] } {
  const { data, width, height, step } = heights;
  const top = highest(heights.map((value) => (Number.isFinite(value) ? value : 1e6)), 1);
  const bottom = lowest(heights, 1);
  // Scans melt cars together with the ground, so a way around a steep place is not enough.
  const isEven = (index: number) => isOpen(index) && top.data[index] - bottom.data[index] < UNEVEN;
  const labels = new Int32Array(data.length).fill(-1);
  const sizes: number[] = [];
  const stack: number[] = [];

  for (let start = 0; start < data.length; start++) {
    if (labels[start] >= 0 || !isEven(start)) {
      continue;
    }

    const label = sizes.length;
    let size = 0;
    labels[start] = label;
    stack.push(start);

    for (let at = stack.pop(); at !== undefined; at = stack.pop()) {
      size++;
      const column = at % width;

      for (const next of [column > 0 ? at - 1 : -1, column < width - 1 ? at + 1 : -1, at - width, at + width]) {
        if (next >= 0 && next < width * height && labels[next] < 0 && isEven(next) && Math.abs(data[next] - data[at]) <= STEP) {
          labels[next] = label;
          stack.push(next);
        }
      }
    }

    sizes.push(size * step ** 2);
  }

  return { labels, sizes };
}

/** Cells in the middle of a road where nothing stands on it. */
function walkAlong(heights: Grid, line: Point[]): number[] {
  const cells: number[] = [];

  for (const [i, [bx, bz]] of line.slice(1).entries()) {
    const [ax, az] = line[i];
    const count = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / heights.step));

    for (let k = 0; k < count; k++) {
      const [x, z] = [ax + ((bx - ax) * k) / count, az + ((bz - az) * k) / count];

      if (heights.contains(x, z)) {
        cells.push(heights.indexAt(x, z));
      }
    }
  }

  if (cells.length < 2) {
    return [];
  }

  // Cars disappear when the lowest heights within their length are followed by the highest of these.
  const profile = new Grid({ minX: 0, minZ: 0, step: heights.step, width: cells.length, height: 1 }, Float32Array.from(cells, (cell) => heights.data[cell]));
  const radius = Math.round(VEHICLE / heights.step);
  const bare = highest(lowest(profile, radius), radius);

  return cells.filter((_, i) => Math.abs(profile.data[i] - bare.data[i]) < ON_ROAD);
}

/**
 * Finds the ground of streets that run on bridges, along terraces and below them: everything that can be reached from
 * the middle of a road without a jump. `places` are the cells of every square and car park.
 */
export function findLevels(heights: Grid, isOpen: (index: number) => boolean, roads: Point[][], places: number[][]): Levels {
  const { labels, sizes } = findSurfaces(heights, isOpen);
  const isLarge = sizes.map((size) => size >= SMALLEST);
  const isGround = new Uint8Array(sizes.length);

  for (const cell of roads.flatMap((road) => walkAlong(heights, road))) {
    if (labels[cell] >= 0 && isLarge[labels[cell]]) {
      isGround[labels[cell]] = 1;
    }
  }

  for (const cells of places) {
    const counts = new Map<number, number>();

    for (const cell of cells) {
      counts.set(labels[cell], (counts.get(labels[cell]) ?? 0) + 1);
    }

    for (const [label, count] of counts) {
      if (label >= 0 && isLarge[label] && count > cells.length * MAIN_SHARE) {
        isGround[label] = 1;
      }
    }
  }

  let ground = heights;

  for (let round = 0; round < ROUNDS; round++) {
    ground = fillHoles(heights, (i) => labels[i] < 0 || !isGround[labels[i]]);
    const fitting = new Int32Array(sizes.length);
    const cells = new Int32Array(sizes.length);

    for (const [i, label] of labels.entries()) {
      if (label >= 0 && !isGround[label]) {
        cells[label]++;
        fitting[label] += Number(Math.abs(heights.data[i] - ground.data[i]) < (isLarge[label] ? SAME_LEVEL.large : SAME_LEVEL.small));
      }
    }

    for (const [label, count] of cells.entries()) {
      // Also small ones, like the paving between parked cars.
      if (count > 0 && fitting[label] > count * 0.6) {
        isGround[label] = 1;
      }
    }
  }

  ground = fillHoles(heights, (i) => labels[i] < 0 || !isGround[labels[i]]);
  const radius = Math.round(EDGE.reach / heights.step);
  const isKnown = (i: number) => labels[i] >= 0 && isGround[labels[i]] > 0;
  const known = (missing: number) => heights.map((height, i) => (isKnown(i) ? height : missing));
  const distance = distanceToMarked(heights, isKnown, LOST);
  const top = highest(known(-Infinity), radius);
  const bottom = lowest(known(Infinity), radius);

  const isOther = Uint8Array.from(labels, (label, i) => {
    const isTerrace = label >= 0 && isLarge[label] && !isGround[label];

    return Number(isTerrace || (isOpen(i) && (distance.data[i] >= LOST || top.data[i] - bottom.data[i] > EDGE.height)));
  });

  return { ground: blur(ground, radius), isOther };
}
