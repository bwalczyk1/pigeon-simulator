import { type BufferGeometry, Color, ExtrudeGeometry, Shape } from "three";
import { paint } from "../engine/paint.ts";
import { box, column, join, limb, type Vector } from "./parts.ts";
import type { PropModel } from "./prop-model.ts";

/** Lengths of the models along x; instances are stretched to the length of the real car. */
export const CAR_LENGTH = 4.1;
export const VAN_LENGTH = 5.2;

const WHITE = "#ffffff";
const GLASS = "#3f5668";
const GLASS_LIGHT = "#8fb0c0";
const TYRE = "#2c2f38";
const PLASTIC = "#4b505c";

type Outline = [x: number, y: number][];

/** Side view stretched across the car, with rounded edges. */
function hull(outline: Outline, width: number, bevel: number, color: string): BufferGeometry {
  const shape = new Shape();

  for (const [i, [x, y]] of outline.entries()) {
    shape[i === 0 ? "moveTo" : "lineTo"](x, y);
  }

  const depth = width - bevel * 2;
  const geometry = new ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.7,
    bevelSegments: 1,
  });

  return paint(geometry.translate(0, 0, -depth / 2), new Color(color));
}

function wheels(positions: number[], radius: number, halfWidth: number): BufferGeometry[] {
  return positions.flatMap((x) =>
    [-1, 1].flatMap((side) => [
      column({ bottom: radius, height: 0.22, sides: 12 }, TYRE)
        .translate(0, -0.11, 0)
        .rotateX(Math.PI / 2)
        .translate(x, radius, side * (halfWidth - 0.08)),
      column({ bottom: radius * 0.55, height: 0.02, sides: 9 }, "#d5dae0")
        .rotateX((side * Math.PI) / 2)
        .translate(x, radius, side * (halfWidth + 0.03)),
    ]),
  );
}

/** Lamps, bumpers and number plates at both ends; the front is at positive x. */
function ends(front: number, back: number, halfWidth: number, height: number): BufferGeometry[] {
  return [
    ...[-1, 1].flatMap((side) => [
      column({ bottom: 0.13, height: 0.06, sides: 9 }, "#fff4cf")
        .rotateZ(-Math.PI / 2)
        .translate(front - 0.02, height, side * (halfWidth - 0.28)),
      box([0.06, 0.2, 0.24], "#e04a3f", [back + 0.02, height - 0.06, side * (halfWidth - 0.22)]),
    ]),
    box([0.12, 0.16, halfWidth * 2 - 0.1], PLASTIC, [front, 0.3, 0]),
    box([0.12, 0.16, halfWidth * 2 - 0.1], PLASTIC, [back, 0.3, 0]),
    box([0.03, 0.12, 0.5], "#f7f7f2", [front + 0.07, 0.33, 0]),
    box([0.03, 0.12, 0.5], "#f7f7f2", [back - 0.07, 0.33, 0]),
  ];
}

/** Sloping bars of the roof on both sides. */
const pillars = (lines: [Vector, Vector][], halfWidth: number, radius: number) =>
  lines.flatMap(([from, to]) =>
    [-1, 1].map((side) =>
      limb([from[0], from[1], side * halfWidth], [to[0], to[1], side * (halfWidth - 0.1)], radius, WHITE, 5),
    ),
  );

/** The painted parts are white and get their colour per instance; everything else keeps its own. */
export interface CarModel {
  body: PropModel;
  details: BufferGeometry;
}

/** Small hatchback, the most common car in the old town. */
export function createCar(): CarModel {
  const half = 0.84;

  const lower: Outline = [
    [-1.92, 0.3], [-1.98, 0.62], [-1.86, 0.86], [-1.1, 0.92], [0.85, 0.9], [1.6, 0.8], [1.93, 0.62], [1.95, 0.32],
  ];

  const cabin: Outline = [[-1.72, 0.84], [-1.42, 1.33], [0.12, 1.36], [0.86, 0.86]];

  return {
    body: {
      geometry: join([
        hull(lower, half * 2, 0.1, WHITE),
        hull([[-1.42, 1.32], [-1.3, 1.44], [-0.02, 1.45], [0.14, 1.35]], 1.32, 0.05, WHITE),
        ...pillars([[[0.84, 0.88, 0], [0.12, 1.37, 0]], [[-0.42, 0.9, 0], [-0.46, 1.38, 0]], [[-1.7, 0.88, 0], [-1.4, 1.36, 0]]], 0.75, 0.045),
        ...[-1, 1].map((side) => box([0.12, 0.14, 0.2], WHITE, [0.62, 0.92, side * 0.92])),
      ]),
      collision: join([
        box([CAR_LENGTH, 0.88, half * 2], WHITE),
        hull([[-1.75, 0.8], [-1.42, 1.47], [0.12, 1.47], [0.88, 0.85]], 1.5, 0.02, WHITE),
      ]),
    },

    details: join([
      hull(cabin, 1.46, 0.04, GLASS),
      ...wheels([-1.2, 1.24], 0.31, half),
      ...ends(2, -2, half, 0.64),
      ...[-1, 1].map((side) => box([0.2, 0.04, 0.02], PLASTIC, [-0.3, 0.72, side * (half + 0.01)])),
    ]),
  };
}

/** Delivery van. */
export function createVan(): CarModel {
  const half = 0.95;

  const side: Outline = [
    [-2.5, 0.34], [-2.54, 1.95], [-2.4, 2.08], [1.05, 2.08], [1.35, 1.95], [2.02, 1.12], [2.44, 0.98], [2.5, 0.36],
  ];

  return {
    body: {
      geometry: join([
        hull(side, half * 2, 0.1, WHITE),
        ...[-1, 1].map((end) => box([0.12, 0.26, 0.2], WHITE, [1.62, 1.1, end * 1.05])),
      ]),
      collision: join([
        box([3.9, 2.15, half * 2], WHITE, [-0.6, 0, 0]),
        box([VAN_LENGTH, 1.05, half * 2], WHITE),
      ]),
    },

    details: join([
      // Windscreen and side windows lie just outside of the body.
      box([0.03, 0.92, 1.56], GLASS_LIGHT).translate(0, -0.46, 0).rotateZ(0.68).translate(1.76, 1.6, 0),
      ...[-1, 1].map((end) =>
        hull([[0.62, 1.18], [0.62, 1.78], [1.22, 1.78], [1.68, 1.18]], 0.03, 0.01, GLASS).translate(0, 0, end * (half + 0.01)),
      ),
      ...wheels([-1.6, 1.62], 0.35, half),
      ...ends(2.53, -2.55, half, 0.72),
      box([0.02, 1.5, 0.03], PLASTIC, [-2.62, 0.45, 0]),
    ]),
  };
}
