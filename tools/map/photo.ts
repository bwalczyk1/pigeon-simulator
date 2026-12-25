import type { SquareConfig } from "../../maps/map-config.ts";
import { SUN_DIRECTION } from "../../src/world/sun.ts";
import { fillHoles, Grid, highest } from "./grid.ts";
import type { Clutter, OpenSpace } from "./open-space.ts";
import type { TopView } from "./top-view.ts";

/** Anything standing higher above the ground has left its picture in the photograph. */
const CLUTTER_HEIGHT = 0.1;
const CLUTTER_MARGIN = 0.3;

/** Shadows of anything up to this height are searched for. */
const TALLEST_CLUTTER = 12;

/** Only shadows on sunlit paving are painted over; darker pixels than this lie in one, in sRGB. */
const SHADE_LUMINANCE = 112;

const luminance = (colors: Uint8Array, at: number) =>
  colors[at * 3] * 0.3 + colors[at * 3 + 1] * 0.59 + colors[at * 3 + 2] * 0.11;

/** Cells of the ground that `clutter`, given as heights above it, keeps from the sun. */
export function castShadows(clutter: Grid): Grid {
  const horizontal = Math.hypot(SUN_DIRECTION.x, SUN_DIRECTION.z);
  const dx = SUN_DIRECTION.x / horizontal;
  const dz = SUN_DIRECTION.z / horizontal;
  const slope = SUN_DIRECTION.y / horizontal;
  const { width, height, step } = clutter;
  const steps = Math.ceil(TALLEST_CLUTTER / slope / step);

  return clutter.map((_, at) => {
    const column = at % width;
    const row = Math.floor(at / width);

    for (let i = 1; i <= steps; i++) {
      const c = Math.round(column + dx * i);
      const r = Math.round(row + dz * i);

      if (c < 0 || r < 0 || c >= width || r >= height) {
        return 0;
      }

      if (clutter.data[r * width + c] > i * step * slope) {
        return 1;
      }
    }

    return 0;
  });
}

/** Marks pixels that do not show the ground: objects, their shadows and everything outside of the open space. */
function findHoles({ heights, colors }: TopView, { inside, ground }: OpenSpace, clutter: Clutter): Float32Array {
  const { width } = heights;
  const shadows = highest(castShadows(clutter.heights), 1);

  const holes = heights.map((height, i) => {
    const column = i % width;
    const row = Math.floor(i / width);
    const x = heights.x(column);
    const z = heights.z(row);

    if (inside.sample(x, z) < 0.15 || Math.abs(height - ground.sample(x, z)) > CLUTTER_HEIGHT) {
      return 1;
    }

    return shadows.data[shadows.indexAt(x, z)] > 0 && luminance(colors, i) < SHADE_LUMINANCE ? 1 : 0;
  });

  return highest(holes, Math.round(CLUTTER_MARGIN / heights.step)).data;
}

/** Repairs an ornament with its own copies turned by 90, 180 and 270 degrees. */
export function repairRosette(
  { heights, colors }: TopView,
  holes: Float32Array,
  { x: centerX, z: centerZ, radius }: SquareConfig["rosettes"][number],
): void {
  const { width, step } = heights;
  const source = colors.slice();
  const wasHole = holes.slice();
  const middleColumn = (centerX - heights.minX) / step - 0.5;
  const middleRow = (centerZ - heights.minZ) / step - 0.5;
  const reach = Math.ceil(radius / step);

  for (let row = Math.floor(middleRow) - reach; row <= middleRow + reach; row++) {
    for (let column = Math.floor(middleColumn) - reach; column <= middleColumn + reach; column++) {
      const dx = column - middleColumn;
      const dz = row - middleRow;

      if (Math.hypot(dx, dz) > reach) {
        continue;
      }

      const copies = [[dx, dz], [-dz, dx], [-dx, -dz], [dz, -dx]]
        .map(([u, v]) => Math.round(middleRow + v) * width + Math.round(middleColumn + u))
        .filter((at) => wasHole[at] === 0 && luminance(source, at) > SHADE_LUMINANCE)
        .sort((a, b) => luminance(source, a) - luminance(source, b));

      if (copies.length > 0) {
        const at = row * width + column;
        const from = copies[copies.length >> 1];
        colors.set(source.subarray(from * 3, from * 3 + 3), at * 3);
        holes[at] = 0;
      }
    }
  }
}

/** The photograph of the ground with everything that stood on it painted over. */
export function cleanPhoto(
  view: TopView,
  space: OpenSpace,
  clutter: Clutter,
  rosettes: SquareConfig["rosettes"],
): Uint8Array {
  const holes = findHoles(view, space, clutter);

  for (const rosette of rosettes) {
    repairRosette(view, holes, rosette);
  }

  const result = new Uint8Array(view.colors.length);

  for (let channel = 0; channel < 3; channel++) {
    const values = view.heights.map((_, i) => view.colors[i * 3 + channel]);
    const filled = fillHoles(values, (i) => holes[i] > 0);

    for (let i = 0; i < holes.length; i++) {
      result[i * 3 + channel] = Math.round(filled.data[i]);
    }
  }

  return result;
}

const toLinear = (value: number) => {
  const share = value / 255;

  return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
};

const toSrgb = (value: number) => 255 * (value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055);

/** What is left of red, green and blue when the sun does not reach the ground. */
const SHADE = [0.13, 0.19, 0.32];

/** Draws a shadow into the photograph; whatever is dark already stays as it is. `soft` metres of the edge fade out. */
export function drawShadow(
  colors: Uint8Array,
  { minX, minZ, step, width, height }: Grid,
  outline: [x: number, z: number][],
  soft: number,
): void {
  const xs = outline.map(([x]) => x);
  const zs = outline.map(([, z]) => z);
  const left = Math.max(0, Math.floor((Math.min(...xs) - minX) / step));
  const right = Math.min(width - 1, Math.ceil((Math.max(...xs) - minX) / step));
  const top = Math.max(0, Math.floor((Math.min(...zs) - minZ) / step));
  const bottom = Math.min(height - 1, Math.ceil((Math.max(...zs) - minZ) / step));

  for (let row = top; row <= bottom; row++) {
    for (let column = left; column <= right; column++) {
      const x = minX + (column + 0.5) * step;
      const z = minZ + (row + 0.5) * step;
      let depth = Infinity;

      // The outline is convex and clockwise as seen from above.
      for (const [i, [ax, az]] of outline.entries()) {
        const [bx, bz] = outline[(i + 1) % outline.length];
        depth = Math.min(depth, ((bx - ax) * (z - az) - (bz - az) * (x - ax)) / Math.hypot(bx - ax, bz - az));
      }

      if (depth <= 0) {
        continue;
      }

      const at = (row * width + column) * 3;
      const color = [0, 1, 2].map((channel) => toLinear(colors[at + channel]));
      const light = color[0] * 0.2126 + color[1] * 0.7152 + color[2] * 0.0722;
      const amount = Math.min(1, depth / soft) * Math.max(0, Math.min(1, (light - 0.1) / 0.16));

      for (const [channel, value] of color.entries()) {
        colors[at + channel] = Math.round(toSrgb(value * (1 - amount) + value * SHADE[channel] * amount));
      }
    }
  }
}

/** Convex outline around points, clockwise as seen from above. */
export function hull(points: [x: number, z: number][]): [x: number, z: number][] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);

  const half = (list: typeof points) => {
    const chain: typeof points = [];

    for (const point of list) {
      while (chain.length > 1) {
        const [a, b] = chain.slice(-2);

        if ((b[0] - a[0]) * (point[1] - a[1]) - (b[1] - a[1]) * (point[0] - a[0]) > 0) {
          break;
        }

        chain.pop();
      }

      chain.push(point);
    }

    return chain.slice(0, -1);
  };

  return [...half(sorted), ...half(sorted.reverse())];
}
