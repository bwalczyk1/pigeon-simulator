import type { SquareConfig } from "../../maps/map-config.ts";
import { SUN_DIRECTION } from "../../src/world/sun.ts";
import { fillHoles, Grid, highest } from "./grid.ts";
import { type Clutter, FIELD_STEP, type OpenSpace } from "./open-space.ts";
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
  const ratio = Math.round(FIELD_STEP / heights.step);
  const shadows = highest(castShadows(clutter.heights), 1);

  const holes = heights.map((height, i) => {
    const column = i % width;
    const row = Math.floor(i / width);
    const x = heights.x(column);
    const z = heights.z(row);

    if (inside.sample(x, z) < 0.15 || Math.abs(height - ground.sample(x, z)) > CLUTTER_HEIGHT) {
      return 1;
    }

    const cell = Math.floor(row / ratio) * inside.width + Math.floor(column / ratio);

    return shadows.data[cell] > 0 && luminance(colors, i) < SHADE_LUMINANCE ? 1 : 0;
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
