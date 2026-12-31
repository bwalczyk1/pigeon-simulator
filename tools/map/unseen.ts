/** The texture formats of graphics cards store pictures in blocks of 4 x 4 texels. */
const BLOCK = 4;

/** Blocks around the seen ones that are kept as well, because a tilted or distant surface blurs over its edge. */
const MARGIN = 1;

/** Texels around a point from which its colour is mixed. */
const REACH = 0.5;

/** One colour per block, or per square of blocks. The fourth number is 1 where the colour is known, otherwise 0. */
interface Colors {
  columns: number;
  rows: number;
  data: Float32Array;
}

/** Marks all blocks that the triangles touch. `uvs` are the corners of all triangles as in the tile format. */
export function findSeenBlocks(uvs: ArrayLike<number>, width: number, height: number): Uint8Array {
  const columns = Math.ceil(width / BLOCK);
  const rows = Math.ceil(height / BLOCK);
  const seen = new Uint8Array(columns * rows);
  const half = BLOCK / 2 + REACH;
  const blockAt = (texel: number, count: number) => Math.max(0, Math.min(count - 1, Math.floor(texel / BLOCK)));

  for (let triangle = 0; triangle < uvs.length; triangle += 6) {
    const corners = [0, 2, 4].map((k) => [(uvs[triangle + k] / 65535) * width, (uvs[triangle + k + 1] / 65535) * height]);
    const [[ax, ay], [bx, by], [cx, cy]] = corners;
    const side = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay) < 0 ? -1 : 1;

    // A block is outside if all of it lies beyond one of the edges.
    const edges = corners.map(([fromX, fromY], k) => {
      const [toX, toY] = corners[(k + 1) % 3];
      const dx = (toX - fromX) * side;
      const dy = (toY - fromY) * side;

      return [-dy, dx, dy * fromX - dx * fromY + (Math.abs(dx) + Math.abs(dy)) * half];
    });

    const left = blockAt(Math.min(ax, bx, cx) - REACH, columns);
    const right = blockAt(Math.max(ax, bx, cx) + REACH, columns);
    const top = blockAt(Math.min(ay, by, cy) - REACH, rows);
    const bottom = blockAt(Math.max(ay, by, cy) + REACH, rows);

    for (let row = top; row <= bottom; row++) {
      for (let column = left; column <= right; column++) {
        const x = (column + 0.5) * BLOCK;
        const y = (row + 0.5) * BLOCK;

        if (edges.every(([a, b, c]) => a * x + b * y + c >= 0)) {
          seen[row * columns + column] = 1;
        }
      }
    }
  }

  return seen;
}

function grow(blocks: Uint8Array, columns: number, rows: number): Uint8Array {
  const grown = new Uint8Array(blocks.length);

  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      if (!blocks[row * columns + column]) {
        continue;
      }

      for (let y = Math.max(0, row - MARGIN); y <= Math.min(rows - 1, row + MARGIN); y++) {
        grown.fill(1, y * columns + Math.max(0, column - MARGIN), y * columns + Math.min(columns - 1, column + MARGIN) + 1);
      }
    }
  }

  return grown;
}

/** Turns sums of colours and their number into averages. */
function average(data: Float32Array): void {
  for (let at = 0; at < data.length; at += 4) {
    const count = Math.max(1, data[at + 3]);

    for (let channel = 0; channel < 4; channel++) {
      data[at + channel] /= count;
    }
  }
}

/** Halves the resolution; a colour is the average of those that are known. */
function reduce({ columns, rows, data }: Colors): Colors {
  const half = { columns: Math.ceil(columns / 2), rows: Math.ceil(rows / 2) };
  const reduced = new Float32Array(half.columns * half.rows * 4);

  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const from = (row * columns + column) * 4;
      const to = ((row >> 1) * half.columns + (column >> 1)) * 4;

      if (data[from + 3]) {
        for (let channel = 0; channel < 4; channel++) {
          reduced[to + channel] += data[from + channel];
        }
      }
    }
  }

  average(reduced);

  return { ...half, data: reduced };
}

/** Gives all unknown places the average colour of the nearest known ones. */
function spread(colors: Colors): void {
  const { columns, rows, data } = colors;

  if (columns * rows === 1) {
    return;
  }

  const coarse = reduce(colors);
  spread(coarse);

  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const at = (row * columns + column) * 4;

      if (!data[at + 3]) {
        const from = ((row >> 1) * coarse.columns + (column >> 1)) * 4;
        data.set(coarse.data.subarray(from, from + 4), at);
      }
    }
  }
}

/**
 * Most of a photograph lies between the pieces that the triangles show. Makes that smooth, so that the encoder spends
 * nothing on it. Everything seen stays exactly as it is; `pixels` have three bytes each.
 */
export function smoothUnseen(pixels: Uint8Array, width: number, height: number, uvs: ArrayLike<number>): Uint8Array {
  const columns = Math.ceil(width / BLOCK);
  const rows = Math.ceil(height / BLOCK);
  const kept = grow(findSeenBlocks(uvs, width, height), columns, rows);
  const colors = { columns, rows, data: new Float32Array(columns * rows * 4) };
  const { data } = colors;
  const blockOf = (x: number, y: number) => Math.floor(y / BLOCK) * columns + Math.floor(x / BLOCK);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const block = blockOf(x, y);

      if (kept[block]) {
        for (let channel = 0; channel < 3; channel++) {
          data[block * 4 + channel] += pixels[(y * width + x) * 3 + channel];
        }

        data[block * 4 + 3]++;
      }
    }
  }

  average(data);
  spread(colors);
  const smooth = Uint8Array.from(pixels);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const block = blockOf(x, y);

      if (!kept[block]) {
        for (let channel = 0; channel < 3; channel++) {
          smooth[(y * width + x) * 3 + channel] = Math.round(data[block * 4 + channel]);
        }
      }
    }
  }

  return smooth;
}
