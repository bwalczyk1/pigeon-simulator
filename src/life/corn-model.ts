import { BufferAttribute, BufferGeometry, Color, MathUtils, SphereGeometry } from "three";
import { paint } from "../engine/paint.ts";
import { join, limb, turnedShape, type Vector } from "../props/parts.ts";

const KERNELS = [new Color("#ffd426"), new Color("#ffc414"), new Color("#ffdc4a")];
const GROOVE = "#e39a14";
const LEAVES = [new Color("#5fae3a"), new Color("#86cc4e")];
const STALK = "#b9d27a";

export interface CobShape {
  /** From the lowest kernels to the tip. */
  length: number;
  /** Where it is thickest. */
  radius: number;
  /** Rows of kernels around the cob, and kernels in each of them. */
  rows: number;
  kernels: number;
  leaves: number;
}

/** Share of the largest radius from the lowest kernels (0) to the tip (1). */
const girth = (along: number) => (0.86 + 0.14 * Math.sin(Math.min(1, along / 0.3) * (Math.PI / 2))) * Math.sqrt(1 - MathUtils.clamp((along - 0.22) / 0.8, 0, 1) ** 2.1);

const around = (radius: number, angle: number, height: number): Vector => [Math.cos(angle) * radius, height, Math.sin(angle) * radius];

function shell(corners: Vector[], indices: number[], color: Color): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(corners.flat()), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  return paint(geometry, color);
}

/** Rounded block on the surface of the cob, between two heights (as shares of the length) and two angles. */
function kernel({ length, radius }: CobShape, [from, to]: [number, number], [left, right]: [number, number], color: Color): BufferGeometry {
  const corners: Vector[] = [];
  const [middle, center] = [(from + to) / 2, (left + right) / 2];

  // Two rectangles above each other; the upper one is smaller and swells out of the cob.
  for (const [size, lift] of [[1, 0.86], [0.62, 1.13]]) {
    for (const [along, angle] of [[from, left], [from, right], [to, right], [to, left]]) {
      const height = middle + (along - middle) * size;
      corners.push(around(radius * girth(height) * lift, center + (angle - center) * size, height * length));
    }
  }

  const sides = [0, 1, 2, 3].flatMap((i) => {
    const next = (i + 1) % 4;

    return [i, i + 4, next, next, i + 4, next + 4];
  });

  return shell(corners, [...sides, 4, 7, 5, 5, 7, 6], color);
}

/** Pointed leaf that hugs the lower half of the cob and bends away from it with its tip. */
function leaf({ length, radius }: CobShape, angle: number, reach: number, color: Color): BufferGeometry {
  const steps = 6;
  const corners: Vector[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= steps; i++) {
    const along = i / steps;
    const distance = radius * (0.45 + 0.85 * Math.min(1, along * 6) + 1.9 * Math.max(0, along - 0.4) ** 1.6);
    const height = length * (-0.13 + reach * Math.sin(along * 1.8));
    const half = (radius * 0.85 * Math.sin(Math.PI * (0.16 + 0.84 * along)) ** 0.9) / distance;
    // Left edge, outside, right edge, inside.
    corners.push(
      around(distance, angle - half, height),
      around(distance + radius * 0.16, angle, height),
      around(distance, angle + half, height),
      around(distance - radius * 0.08, angle, height),
    );

    if (i > 0) {
      const [low, high] = [(i - 1) * 4, i * 4];

      for (let side = 0; side < 4; side++) {
        const next = (side + 1) % 4;
        indices.push(low + side, high + side, low + next, low + next, high + side, high + next);
      }
    }
  }

  return shell(corners, indices, color);
}

/** Corn on the cob, standing on its stalk with the lowest kernels at y = 0 and the tip up. */
export function createCob(shape: CobShape): BufferGeometry {
  const { length, radius, rows, kernels, leaves } = shape;
  const parts: BufferGeometry[] = [];
  const width = (Math.PI * 2) / rows;

  const core = Array.from({ length: 8 }, (_, i): [number, number] => [radius * girth(i / 7) * 0.93, (i / 7) * length]);

  parts.push(
    turnedShape([[0.001, 0], ...core], GROOVE, rows),
    paint(new SphereGeometry(radius * 0.3, 6, 4).translate(0, length * 0.985, 0), KERNELS[0]),
    limb([0, -length * 0.2, 0], [0, 0, 0], radius * 0.36, STALK, 6),
  );

  for (let row = 0; row < rows; row++) {
    // Every other row begins half a kernel higher.
    const shift = row % 2 === 0 ? 0 : 0.5;

    for (let i = 0; i < kernels; i++) {
      const [from, to] = [(i + shift) / (kernels + 0.5), (i + shift + 1) / (kernels + 0.5)];
      parts.push(kernel(shape, [from, to], [row * width, (row + 1) * width], KERNELS[(row * 2 + i * 3 + (row % 3)) % KERNELS.length]));
    }
  }

  for (let i = 0; i < leaves; i++) {
    // Whoever looks from -z sees the kernels between two of them.
    const angle = Math.PI / 2 + ((i + (leaves % 2 === 0 ? 0.5 : 0)) / leaves) * Math.PI * 2;
    parts.push(leaf(shape, angle, i % 2 === 0 ? 0.6 : 0.5, LEAVES[i % LEAVES.length]));
  }

  return join(parts);
}
