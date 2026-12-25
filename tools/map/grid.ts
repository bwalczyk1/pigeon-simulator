/** Regular raster of values covering a rectangle of the ground; every value belongs to the middle of its cell. */
export class Grid {
  readonly minX: number;
  readonly minZ: number;
  readonly step: number;
  readonly width: number;
  readonly height: number;
  readonly data: Float32Array;

  constructor(area: { minX: number; minZ: number; step: number; width: number; height: number }, data?: Float32Array) {
    this.minX = area.minX;
    this.minZ = area.minZ;
    this.step = area.step;
    this.width = area.width;
    this.height = area.height;
    this.data = data ?? new Float32Array(area.width * area.height);
  }

  static covering(bounds: { minX: number; maxX: number; minZ: number; maxZ: number }, step: number): Grid {
    const width = Math.round((bounds.maxX - bounds.minX) / step);
    const height = Math.round((bounds.maxZ - bounds.minZ) / step);

    return new Grid({ minX: bounds.minX, minZ: bounds.minZ, step, width, height });
  }

  /** A grid of the same shape with new values. */
  map(value: (current: number, index: number) => number): Grid {
    const result = new Grid(this);

    for (let i = 0; i < this.data.length; i++) {
      result.data[i] = value(this.data[i], i);
    }

    return result;
  }

  x(column: number): number {
    return this.minX + (column + 0.5) * this.step;
  }

  z(row: number): number {
    return this.minZ + (row + 0.5) * this.step;
  }

  contains(x: number, z: number): boolean {
    const column = (x - this.minX) / this.step;
    const row = (z - this.minZ) / this.step;

    return column >= 0 && row >= 0 && column < this.width && row < this.height;
  }

  /** Index of the cell at a position, which has to lie within the grid. */
  indexAt(x: number, z: number): number {
    const column = Math.max(0, Math.min(this.width - 1, Math.floor((x - this.minX) / this.step)));
    const row = Math.max(0, Math.min(this.height - 1, Math.floor((z - this.minZ) / this.step)));

    return row * this.width + column;
  }

  /** The part within some bounds, which have to fall on the borders of cells. */
  crop(bounds: { minX: number; maxX: number; minZ: number; maxZ: number }): Grid {
    const part = Grid.covering(
      {
        minX: Math.max(bounds.minX, this.minX),
        maxX: Math.min(bounds.maxX, this.minX + this.width * this.step),
        minZ: Math.max(bounds.minZ, this.minZ),
        maxZ: Math.min(bounds.maxZ, this.minZ + this.height * this.step),
      },
      this.step,
    );

    const from = this.indexAt(part.x(0), part.z(0));

    for (let row = 0; row < part.height; row++) {
      const start = from + row * this.width;
      part.data.set(this.data.subarray(start, start + part.width), row * part.width);
    }

    return part;
  }

  /** Bilinear interpolation; positions outside use the nearest cell. */
  sample(x: number, z: number): number {
    const column = Math.max(0, Math.min(this.width - 1, (x - this.minX) / this.step - 0.5));
    const row = Math.max(0, Math.min(this.height - 1, (z - this.minZ) / this.step - 0.5));
    const left = Math.min(this.width - 2, Math.floor(column));
    const top = Math.min(this.height - 2, Math.floor(row));
    const u = column - left;
    const v = row - top;
    const at = top * this.width + left;
    const { data, width } = this;

    return (
      (data[at] * (1 - u) + data[at + 1] * u) * (1 - v) + (data[at + width] * (1 - u) + data[at + width + 1] * u) * v
    );
  }
}

/** Fills cells marked as holes smoothly from their surroundings, using coarser and coarser averages. */
export function fillHoles(grid: Grid, isHole: (index: number) => boolean): Grid {
  const values = grid.data.slice();
  const weights = new Float32Array(values.length);

  for (let i = 0; i < values.length; i++) {
    weights[i] = isHole(i) ? 0 : 1;

    if (weights[i] === 0) {
      values[i] = 0;
    }
  }

  fillLevel(values, weights, grid.width, grid.height);

  return new Grid(grid, values);
}

function fillLevel(values: Float32Array, weights: Float32Array, width: number, height: number): void {
  if (width <= 1 && height <= 1) {
    return;
  }

  const halfWidth = Math.ceil(width / 2);
  const halfHeight = Math.ceil(height / 2);
  const coarse = new Float32Array(halfWidth * halfHeight);
  const coarseWeights = new Float32Array(halfWidth * halfHeight);
  let holes = 0;

  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      const at = row * width + column;
      const target = (row >> 1) * halfWidth + (column >> 1);
      coarse[target] += values[at] * weights[at];
      coarseWeights[target] += weights[at];
      holes += weights[at] < 1 ? 1 : 0;
    }
  }

  if (holes === 0) {
    return;
  }

  for (let i = 0; i < coarse.length; i++) {
    if (coarseWeights[i] > 0) {
      coarse[i] /= coarseWeights[i];
      coarseWeights[i] = Math.min(1, coarseWeights[i]);
    }
  }

  fillLevel(coarse, coarseWeights, halfWidth, halfHeight);
  const area = { minX: 0, minZ: 0, step: 2, width: halfWidth, height: halfHeight };
  const smooth = halfWidth > 1 && halfHeight > 1 ? new Grid(area, coarse) : null;

  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      const at = row * width + column;

      if (weights[at] < 1) {
        const guess = smooth
          ? smooth.sample(column + 0.5, row + 0.5)
          : coarse[(row >> 1) * halfWidth + (column >> 1)];

        values[at] = values[at] * weights[at] + guess * (1 - weights[at]);
      }
    }
  }
}

/** Runs `pick` over a sliding square window of 2 * radius + 1 cells, first along rows and then along columns. */
function slide(grid: Grid, radius: number, pick: (a: number, b: number) => number): Grid {
  const { width, height } = grid;
  const across = slideLines(grid.data, width, 1, height, width, radius, pick);

  return new Grid(grid, slideLines(across, height, width, width, 1, radius, pick));
}

/**
 * The window is covered by the end of one block and the beginning of the next, whose results are known in advance.
 * The time does not depend on the size of the window (van Herk and Gil-Werman).
 */
function slideLines(
  source: Float32Array,
  length: number,
  stride: number,
  lines: number,
  lineStride: number,
  radius: number,
  pick: (a: number, b: number) => number,
): Float32Array {
  const target = new Float32Array(source.length);
  const size = 2 * radius + 1;
  const forward = new Float32Array(length);
  const backward = new Float32Array(length);

  for (let line = 0; line < lines; line++) {
    const start = line * lineStride;

    for (let i = 0; i < length; i++) {
      const value = source[start + i * stride];
      forward[i] = i % size === 0 ? value : pick(forward[i - 1], value);
    }

    for (let i = length - 1; i >= 0; i--) {
      const value = source[start + i * stride];
      backward[i] = i === length - 1 || i % size === size - 1 ? value : pick(backward[i + 1], value);
    }

    for (let i = 0; i < length; i++) {
      const from = i - radius;
      const to = i + radius;
      let value: number;

      if (from < 0 && to >= length) {
        value = forward[0];

        for (let k = 1; k < length; k++) {
          value = pick(value, source[start + k * stride]);
        }
      } else if (from < 0) {
        // Everything up to `to`, which may reach into the second block.
        value = to < size ? forward[to] : pick(forward[size - 1], forward[to]);
      } else if (to >= length) {
        value = backward[from];
        const next = (Math.floor(from / size) + 1) * size;

        if (next < length) {
          value = pick(value, backward[next]);
        }
      } else {
        value = pick(backward[from], forward[to]);
      }

      target[start + i * stride] = value;
    }
  }

  return target;
}

export const lowest = (grid: Grid, radius: number): Grid => slide(grid, radius, Math.min);
export const highest = (grid: Grid, radius: number): Grid => slide(grid, radius, Math.max);

export function blur(grid: Grid, radius: number): Grid {
  const { width, height } = grid;
  let data = grid.data;

  // Three passes of a box filter are close to a Gaussian.
  for (let pass = 0; pass < 3; pass++) {
    data = average(average(data, width, 1, height, width, radius), height, width, width, 1, radius);
  }

  return new Grid(grid, data);
}

function average(
  source: Float32Array,
  length: number,
  stride: number,
  lines: number,
  lineStride: number,
  radius: number,
): Float32Array {
  const target = new Float32Array(source.length);
  const sums = new Float64Array(length + 1);

  for (let line = 0; line < lines; line++) {
    const start = line * lineStride;

    for (let i = 0; i < length; i++) {
      sums[i + 1] = sums[i] + source[start + i * stride];
    }

    for (let i = 0; i < length; i++) {
      const from = Math.max(0, i - radius);
      const to = Math.min(length, i + radius + 1);
      target[start + i * stride] = (sums[to] - sums[from]) / (to - from);
    }
  }

  return target;
}
