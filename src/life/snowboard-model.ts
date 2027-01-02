import { BufferAttribute, BufferGeometry, Color } from "three";
import { box, join, type Vector } from "../props/parts.ts";

export const SNOWBOARD = { length: 1.25, width: 0.3, thickness: 0.03 };
/** Height of its top above the snow. */
export const DECK_HEIGHT = 0.05;

const DECK = new Color("#e2473c");
const STRIPE = new Color("#fff3dc");
const DIAMOND = new Color("#2f7fd6");
const BASE = new Color("#2b2f42");

/** Long board with round ends that bend up; its nose points to -z. */
export function createSnowboard(): BufferGeometry {
  const { length, width, thickness } = SNOWBOARD;
  const [rows, columns] = [36, 8];
  const positions: number[] = [];
  const colors: number[] = [];

  /** `along` runs from the nose (-1) to the tail (1), `across` from the left (-1) to the right edge (1). */
  const surface = (along: number, across: number, side: number): Vector => {
    // Narrower in the middle, as boards are that turn on their edges.
    const half = (width / 2) * (1 - 0.12 * (1 - along ** 2)) * Math.sqrt(Math.max(0, 1 - Math.abs(along) ** 9));
    const bend = Math.max(0, Math.abs(along) - 0.72) ** 2 * 1.5;

    return [across * half, DECK_HEIGHT - thickness / 2 + bend + (side * thickness) / 2, (along * length) / 2];
  };

  const colorAt = (along: number, across: number) => {
    // A diamond in its middle, as on the trousers of highlanders, and a stripe at each end.
    if (Math.abs(along) * 2.2 + Math.abs(across) < 0.95) {
      return DIAMOND;
    }

    return Math.abs(Math.abs(along) - 0.66) < 0.05 ? STRIPE : DECK;
  };

  const quad = (corners: [Vector, Vector, Vector, Vector], color: Color) => {
    const [a, b, c, d] = corners;

    for (const corner of [a, b, c, c, b, d]) {
      positions.push(...corner);
      colors.push(color.r, color.g, color.b);
    }
  };

  for (let row = 0; row < rows; row++) {
    const [a0, a1] = [row, row + 1].map((i) => (i / rows) * 2 - 1);

    for (let column = 0; column < columns; column++) {
      const [c0, c1] = [column, column + 1].map((i) => (i / columns) * 2 - 1);
      quad([surface(a0, c0, 1), surface(a1, c0, 1), surface(a0, c1, 1), surface(a1, c1, 1)], colorAt((a0 + a1) / 2, (c0 + c1) / 2));
      quad([surface(a0, c0, -1), surface(a0, c1, -1), surface(a1, c0, -1), surface(a1, c1, -1)], BASE);
    }

    quad([surface(a0, -1, -1), surface(a1, -1, -1), surface(a0, -1, 1), surface(a1, -1, 1)], BASE);
    quad([surface(a0, 1, 1), surface(a1, 1, 1), surface(a0, 1, -1), surface(a1, 1, -1)], BASE);
  }

  const shell = new BufferGeometry();
  shell.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  shell.setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
  shell.computeVertexNormals();
  // In front of and behind the feet.
  const bindings = [-0.15, 0.15].map((z) => box([width * 0.72, 0.03, 0.045], "#2b2f42", [0, DECK_HEIGHT, z]));

  return join([shell, ...bindings]);
}
