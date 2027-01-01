import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { MapConfig, SquareConfig } from "../../maps/map-config.ts";
import { blur, fillHoles, Grid, highest, lowest } from "./grid.ts";
import type { OsmObject, Point } from "./osm.ts";
import { NOTHING, type TopView } from "./top-view.ts";

export interface Bounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** Resolution of the fields below in metres. */
export const FIELD_STEP = 0.25;

/** Distances are only needed close to the outline. */
const MAX_DISTANCE = 5;

/** Anything this high next to the outline belongs to a building, whatever the outline says. */
const WALL_HEIGHT = 4;
const WALL_ZONE = 1.5;

/** Half of the widest group of umbrellas or trees that has to be recognised as standing on the ground. */
const CLUTTER_RADIUS = 6;

/** Half of the widest pit that is covered up. */
const PIT_RADIUS = 4;
const GROUND_TOLERANCE = 0.1;

export interface OpenSpace {
  /** Metres to the edge of the open space, positive inside, limited to MAX_DISTANCE. */
  inside: Grid;
  /** Height of the bare ground. */
  ground: Grid;
}

/** What stands in the open space, seen from above. */
export interface Clutter {
  /** Height above the ground, 0 outside of the open space. */
  heights: Grid;
  /** Average colour, three sRGB values per cell. */
  colors: Float32Array;
}

/** Calls `visit` for every cell within MAX_DISTANCE of an outline with its signed distance, positive inside. */
function visitDistances(shape: Grid, outline: Point[], visit: (index: number, distance: number) => void): void {
  const { minX, minZ, step, width, height } = shape;
  const xs = outline.map(([x]) => x);
  const zs = outline.map(([, z]) => z);
  const column = (x: number) => Math.max(0, Math.min(width - 1, Math.floor((x - minX) / step)));
  const row = (z: number) => Math.max(0, Math.min(height - 1, Math.floor((z - minZ) / step)));
  const left = column(Math.min(...xs) - MAX_DISTANCE);
  const right = column(Math.max(...xs) + MAX_DISTANCE);
  const top = row(Math.min(...zs) - MAX_DISTANCE);
  const bottom = row(Math.max(...zs) + MAX_DISTANCE);
  const columns = right - left + 1;
  const distances = new Float32Array(columns * (bottom - top + 1)).fill(MAX_DISTANCE);

  const edges = outline.map((from, i) => [from, outline[(i + 1) % outline.length]]);

  for (const [[ax, az], [bx, bz]] of edges) {
    const length2 = Math.max(1e-9, (bx - ax) ** 2 + (bz - az) ** 2);

    for (let r = row(Math.min(az, bz) - MAX_DISTANCE); r <= row(Math.max(az, bz) + MAX_DISTANCE); r++) {
      for (let c = column(Math.min(ax, bx) - MAX_DISTANCE); c <= column(Math.max(ax, bx) + MAX_DISTANCE); c++) {
        const x = shape.x(c);
        const z = shape.z(r);
        const along = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / length2));
        const distance = Math.hypot(x - ax - along * (bx - ax), z - az - along * (bz - az));
        const at = (r - top) * columns + c - left;
        distances[at] = Math.min(distances[at], distance);
      }
    }
  }

  for (let r = top; r <= bottom; r++) {
    const z = shape.z(r);

    const crossings = edges
      .filter(([[, az], [, bz]]) => az > z !== bz > z)
      .map(([[ax, az], [bx, bz]]) => ax + ((z - az) / (bz - az)) * (bx - ax));

    for (let c = left; c <= right; c++) {
      const x = shape.x(c);
      const isInside = crossings.filter((crossing) => crossing > x).length % 2 === 1;
      const distance = distances[(r - top) * columns + c - left];
      visit(r * width + c, isInside ? distance : -distance);
    }
  }
}

/** Signed distance to the edge of all outlines together, positive inside, limited to MAX_DISTANCE. */
export function distanceField(shape: Grid, outlines: Point[][]): Grid {
  const result = shape.map(() => -MAX_DISTANCE);

  for (const outline of outlines) {
    visitDistances(shape, outline, (at, distance) => {
      result.data[at] = Math.max(result.data[at], distance);
    });
  }

  return result;
}

/** Distance to the nearest line, up to `limit` metres. */
export function distanceToLines(shape: Grid, lines: Point[][], limit: number): Grid {
  const result = shape.map(() => limit);
  const { minX, minZ, step, width, height } = shape;

  for (const line of lines) {
    for (const [i, [bx, bz]] of line.slice(1).entries()) {
      const [ax, az] = line[i];
      const length2 = Math.max(1e-9, (bx - ax) ** 2 + (bz - az) ** 2);
      const left = Math.max(0, Math.floor((Math.min(ax, bx) - limit - minX) / step));
      const right = Math.min(width - 1, Math.ceil((Math.max(ax, bx) + limit - minX) / step));
      const top = Math.max(0, Math.floor((Math.min(az, bz) - limit - minZ) / step));
      const bottom = Math.min(height - 1, Math.ceil((Math.max(az, bz) + limit - minZ) / step));

      for (let row = top; row <= bottom; row++) {
        const z = shape.z(row);

        for (let column = left; column <= right; column++) {
          const x = shape.x(column);
          const along = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / length2));
          const dx = x - ax - along * (bx - ax);
          const dz = z - az - along * (bz - az);
          const distance = Math.sqrt(dx * dx + dz * dz);
          const at = row * width + column;

          if (distance < result.data[at]) {
            result.data[at] = distance;
          }
        }
      }
    }
  }

  return result;
}

/** Distance to the nearest marked cell, up to `limit` metres. */
export function distanceToMarked(shape: Grid, isMarked: (index: number) => boolean, limit: number): Grid {
  const result = shape.map(() => limit);
  const reach = Math.ceil(limit / shape.step);
  const { width, height, step } = shape;

  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      const at = row * width + column;

      if (!isMarked(at)) {
        continue;
      }

      const surrounded =
        column > 0 && column < width - 1 && row > 0 && row < height - 1 &&
        isMarked(at - 1) && isMarked(at + 1) && isMarked(at - width) && isMarked(at + width);

      result.data[at] = 0;

      if (surrounded) {
        continue;
      }

      for (let r = Math.max(0, row - reach); r <= Math.min(height - 1, row + reach); r++) {
        for (let c = Math.max(0, column - reach); c <= Math.min(width - 1, column + reach); c++) {
          const distance = Math.hypot(r - row, c - column) * step;
          const near = r * width + c;
          result.data[near] = Math.min(result.data[near], distance);
        }
      }
    }
  }

  return result;
}

/** Lowest height of the top view within every cell of `shape`. */
export function reduceHeights(view: TopView, shape: Grid): Grid {
  const result = shape.map(() => Infinity);
  const ratio = Math.round(shape.step / view.heights.step);

  for (let row = 0; row < view.heights.height; row++) {
    for (let column = 0; column < view.heights.width; column++) {
      const value = view.heights.data[row * view.heights.width + column];
      const at = Math.floor(row / ratio) * shape.width + Math.floor(column / ratio);

      if (value > NOTHING) {
        result.data[at] = Math.min(result.data[at], value);
      }
    }
  }

  return result;
}

/** Bare ground under umbrellas, trees, stalls and people, which the scan has melted together with it. */
export function findGround(heights: Grid, isOpen: (index: number) => boolean): Grid {
  const radius = Math.round(CLUTTER_RADIUS / heights.step);
  const low = lowest(heights.map((value, i) => (isOpen(i) ? value : Infinity)), radius);
  const opened = highest(low.map((value, i) => (isOpen(i) && Number.isFinite(value) ? value : -Infinity)), radius);
  const pit = Math.round(PIT_RADIUS / heights.step);
  const level = lowest(highest(opened, pit).map((value) => (Number.isFinite(value) ? value : Infinity)), pit);

  const bare = fillHoles(heights, (i) => {
    return !isOpen(i) || !(Math.abs(heights.data[i] - level.data[i]) <= GROUND_TOLERANCE);
  });

  return blur(bare, Math.round(0.75 / heights.step));
}

/** Planes that follow a slope: metres between their middles, and from there to the heights that they are fitted to. */
const PLANES = { step: 4, reach: 11, passes: 10, fewest: 8 };
/** Only the lowest height in every square with sides this long is looked at. */
const SAMPLE = 2;
/** Metres above and below a plane from which on heights hardly count; what stands on the ground is always above. */
const DOUBT = { above: 0.15, below: 0.5 };

/** Height and slopes of the plane that lies below most of the samples, seen from a place among them. */
function fitPlane(xs: number[], ys: number[], zs: number[]): [height: number, alongX: number, alongZ: number] {
  let plane: [number, number, number] = [0, 0, 0];
  const nears = xs.map((x, i) => Math.exp(-(x * x + zs[i] * zs[i]) / (PLANES.reach / 2) ** 2 / 2));

  for (let pass = 0; pass < PLANES.passes; pass++) {
    // Begins with rather tolerant doubts, or the first plane would decide everything.
    const patience = Math.max(1, 8 * 0.6 ** pass);
    let [n, x, z, xx, xz, zz, y, xy, zy] = [0, 0, 0, 0, 0, 0, 0, 0, 0];

    for (let i = 0; i < xs.length; i++) {
      const miss = ys[i] - plane[0] - plane[1] * xs[i] - plane[2] * zs[i];
      const doubt = miss / ((miss > 0 ? DOUBT.above : DOUBT.below) * patience);
      const weight = nears[i] * (pass === 0 ? 1 : 1 / (1 + doubt * doubt));
      const [alongX, alongZ] = [xs[i] * weight, zs[i] * weight];
      n += weight;
      x += alongX;
      z += alongZ;
      xx += alongX * xs[i];
      xz += alongX * zs[i];
      zz += alongZ * zs[i];
      y += ys[i] * weight;
      xy += alongX * ys[i];
      zy += alongZ * ys[i];
    }

    // Keeps planes flat in the direction in which there are no samples.
    const [a, b] = [xx + n * 0.05, zz + n * 0.05];
    const det = n * (a * b - xz * xz) - x * (x * b - xz * z) + z * (x * xz - a * z);

    plane = [
      (y * (a * b - xz * xz) - x * (xy * b - xz * zy) + z * (xy * xz - a * zy)) / det,
      (n * (xy * b - xz * zy) - y * (x * b - xz * z) + z * (x * zy - xy * z)) / det,
      (n * (a * zy - xy * xz) - x * (x * zy - xy * z) + y * (x * xz - a * z)) / det,
    ];
  }

  return plane;
}

/** Roughly the height of the ground, made of planes that blend into each other. */
function findSlopes(heights: Grid, isOpen: (index: number) => boolean): Grid {
  const { minX, minZ, step, width, height } = heights;
  const bounds = { minX, maxX: minX + width * step, minZ, maxZ: minZ + height * step };
  const lowest = Grid.covering(bounds, SAMPLE).map(() => Infinity);

  for (const [i, value] of heights.data.entries()) {
    if (isOpen(i)) {
      const at = lowest.indexAt(heights.x(i % width), heights.z(Math.floor(i / width)));
      lowest.data[at] = Math.min(lowest.data[at], value);
    }
  }

  const nodes = Grid.covering(bounds, PLANES.step);
  const reach = Math.ceil(PLANES.reach / SAMPLE);
  const planes = [0, 1, 2].map(() => nodes.map(() => NaN));

  for (let node = 0; node < nodes.data.length; node++) {
    const x = nodes.x(node % nodes.width);
    const z = nodes.z(Math.floor(node / nodes.width));
    const middle = lowest.indexAt(x, z);
    const column = middle % lowest.width;
    const row = Math.floor(middle / lowest.width);
    const [xs, ys, zs]: number[][] = [[], [], []];

    for (let r = Math.max(0, row - reach); r <= Math.min(lowest.height - 1, row + reach); r++) {
      for (let c = Math.max(0, column - reach); c <= Math.min(lowest.width - 1, column + reach); c++) {
        const value = lowest.data[r * lowest.width + c];

        if (Number.isFinite(value)) {
          xs.push(lowest.x(c) - x);
          ys.push(value);
          zs.push(lowest.z(r) - z);
        }
      }
    }

    if (xs.length >= PLANES.fewest) {
      for (const [i, value] of fitPlane(xs, ys, zs).entries()) {
        planes[i].data[node] = value;
      }
    }
  }

  const [level, alongX, alongZ] = planes.map((values) => fillHoles(values, (i) => Number.isNaN(values.data[i])));

  return heights.map((_, i) => {
    const x = heights.x(i % width);
    const z = heights.z(Math.floor(i / width));
    const column = Math.max(0, Math.min(nodes.width - 2, Math.floor((x - minX) / PLANES.step - 0.5)));
    const row = Math.max(0, Math.min(nodes.height - 2, Math.floor((z - minZ) / PLANES.step - 0.5)));
    const u = Math.max(0, Math.min(1, (x - nodes.x(column)) / PLANES.step));
    const v = Math.max(0, Math.min(1, (z - nodes.z(row)) / PLANES.step));
    let sum = 0;

    for (const [c, r, share] of [[0, 0, (1 - u) * (1 - v)], [1, 0, u * (1 - v)], [0, 1, (1 - u) * v], [1, 1, u * v]]) {
      const node = (row + r) * nodes.width + column + c;
      sum += share * (level.data[node] + alongX.data[node] * (x - nodes.x(column + c)) + alongZ.data[node] * (z - nodes.z(row + r)));
    }

    return sum;
  });
}

/** The same on a slope, whose upper end would count as clutter unless all heights are measured from the slope. */
export function findSlopingGround(heights: Grid, isOpen: (index: number) => boolean): Grid {
  const slopes = findSlopes(heights, isOpen);
  const level = findGround(heights.map((height, i) => height - slopes.data[i]), isOpen);

  return level.map((height, i) => height + slopes.data[i]);
}

export function findOpenSpace(config: MapConfig, square: SquareConfig, osm: OsmObject[], view: TopView): OpenSpace {
  const shape = Grid.covering(square.bounds, FIELD_STEP);
  const byId = new Map(osm.map((object) => [object.id, object]));

  const outlines = square.outlines.map((id) => {
    const outline = byId.get(id);

    if (!outline) {
      throw new Error(`OpenStreetMap data of ${config.id} has no outline ${id}`);
    }

    return outline.points;
  });

  let inside = distanceField(shape, outlines);

  const { minX, maxX, minZ, maxZ } = square.bounds;

  const buildings = osm.filter(
    ({ tags, points }) =>
      ((tags.building && tags.building !== "roof") || tags["building:part"]) &&
      points.length > 3 &&
      points.some(([x, z]) => x > minX && x < maxX && z > minZ && z < maxZ),
  );

  const occupied = distanceField(shape, [...buildings.map(({ points }) => points), ...square.keep]);
  inside = inside.map((distance, i) => Math.min(distance, -occupied.data[i]));

  const heights = reduceHeights(view, shape);
  const roughGround = findGround(heights, (i) => inside.data[i] > 0.5);

  const walls = distanceToMarked(
    shape,
    (i) => inside.data[i] > 0 && inside.data[i] < WALL_ZONE && heights.data[i] - roughGround.data[i] > WALL_HEIGHT,
    1,
  );

  inside = inside.map((distance, i) => (walls.data[i] < 1 ? Math.min(distance, walls.data[i] - 0.25) : distance));

  return { inside: blur(inside, 1), ground: findGround(heights, (i) => inside.data[i] > 0.3) };
}

export function findClutter(view: TopView, { inside, ground }: OpenSpace): Clutter {
  const heights = inside.map(() => 0);
  const colors = new Float32Array(heights.data.length * 3);
  const { width, height, step, data } = view.heights;
  const ratio = Math.round(inside.step / step);

  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      const cell = Math.floor(row / ratio) * inside.width + Math.floor(column / ratio);
      const at = row * width + column;

      if (inside.data[cell] > 0.15) {
        heights.data[cell] = Math.max(heights.data[cell], data[at] - ground.data[cell]);
      }

      for (let channel = 0; channel < 3; channel++) {
        colors[cell * 3 + channel] += view.colors[at * 3 + channel] / ratio ** 2;
      }
    }
  }

  return { heights, colors };
}

/** Part of the facades up to this height is cut off right at the outline, higher parts may overhang the square. */
const OVERHANG_HEIGHT = 2.3;
const CUT_MARGIN = 0.1;

/** Edges of the cut closer than this to the outline are the feet of walls. */
const WALL_FOOT = 0.4;

/** Positive where the scan is replaced by the smooth surface; changes by at most one per metre. */
export function cutValue({ inside, ground }: OpenSpace, x: number, y: number, z: number): number {
  if (!inside.contains(x, z)) {
    return -MAX_DISTANCE;
  }

  const distance = inside.sample(x, z);
  const height = y - ground.sample(x, z);

  return Math.max(Math.min(distance - CUT_MARGIN, OVERHANG_HEIGHT - height), distance - WALL_ZONE);
}

/** Where a wall whose foot has been cut off has to be continued down to, or null for any other edge of the cut. */
export function wallFoot({ inside, ground }: OpenSpace, x: number, y: number, z: number): number | null {
  const height = y - ground.sample(x, z);

  return inside.sample(x, z) < WALL_FOOT && height < OVERHANG_HEIGHT - 0.05 ? ground.sample(x, z) - 0.1 : null;
}

/** The square and the streets around it are cleaned separately. */
export type SpaceName = "square" | "streets";

export const workDirectory = (config: MapConfig, name: SpaceName) => join("data/work", config.id, name);

/** `part` is the beginning of the names of its files, if the space is saved in parts. */
export async function saveOpenSpace(config: MapConfig, name: SpaceName, space: OpenSpace, part = ""): Promise<void> {
  const directory = workDirectory(config, name);
  await mkdir(directory, { recursive: true });

  for (const field of ["inside", "ground"] as const) {
    await saveField(config, name, part + field, space[field]);
  }
}

export async function saveField(config: MapConfig, name: SpaceName, field: string, { data }: Grid): Promise<void> {
  const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  await writeFile(join(workDirectory(config, name), `${field}.f32`), bytes);
}

/** `bounds` have to be the ones it was saved with. */
export async function loadField(config: MapConfig, name: SpaceName, field: string, bounds: Bounds): Promise<Grid> {
  const bytes = await readFile(join(workDirectory(config, name), `${field}.f32`));
  const data = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));

  return new Grid(Grid.covering(bounds, FIELD_STEP), data);
}

export async function loadOpenSpace(config: MapConfig, name: SpaceName, bounds: Bounds, part = ""): Promise<OpenSpace> {
  return { inside: await loadField(config, name, `${part}inside`, bounds), ground: await loadField(config, name, `${part}ground`, bounds) };
}
