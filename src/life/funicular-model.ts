import type { BufferGeometry } from "three";
import { box, column, hull, join, type Outline } from "../props/parts.ts";

/** Size of a car in metres; it looks along -z, and its origin lies on the rails in its middle. */
export const CAR = { length: 13, width: 2.7, floor: 0.75, roof: 3.55 };

const GLASS = "#4b6a86";
const CREAM = "#f7f0e2";
const STEEL = "#4a4d58";
const PANES = 6;

/** Side view of the body: both fronts lean back a little. */
function outline(inset: number, bottom: number, top: number): Outline {
  const half = CAR.length / 2 - inset;

  return [[-half, bottom], [half, bottom], [half - 0.12 * (top - bottom), top], [-half + 0.12 * (top - bottom), top]];
}

/** Car of the funicular in its own colour, with large windows all around. */
export function createFunicularCar(paint: string): BufferGeometry {
  const { length, width, floor, roof } = CAR;
  const side = (shape: Outline, wide: number, color: string) => hull(shape, wide, 0.05, color).rotateY(Math.PI / 2);
  const pane = (length - 1.3) / PANES;

  const windows = Array.from({ length: PANES }, (_, i) =>
    [-1, 1].map((end) => box([0.05, 1.25, pane - 0.22], GLASS, [end * (width / 2 + 0.005), floor + 1.1, (i - (PANES - 1) / 2) * pane])),
  ).flat();

  const fronts = [-1, 1].flatMap((end) => [
    box([width - 0.5, 1.2, 0.06], GLASS).rotateX(end * -0.12).translate(0, floor + 1.15, end * (length / 2 - 0.16)),
    box([width - 0.3, 0.2, 0.3], STEEL, [0, floor - 0.1, end * (length / 2 - 0.05)]),
    ...[-0.85, 0.85].map((x) => column({ bottom: 0.13, height: 0.06, sides: 12 }, "#fff3c4").rotateX(end * (Math.PI / 2)).translate(x, floor + 0.5, end * (length / 2 + 0.03))),
  ]);

  const wheels = [-1, 1].flatMap((end) => [
    box([1.7, 0.35, 1.9], STEEL, [0, 0.35, end * length * 0.33]),
    ...[-0.62, 0.62].flatMap((x) =>
      [-0.6, 0.6].map((z) => column({ bottom: 0.3, height: 0.16, sides: 14 }, "#2f313a").rotateZ(Math.PI / 2).translate(x + 0.08, 0.3, end * length * 0.33 + z)),
    ),
  ]);

  return join([
    side(outline(0, floor, floor + 1.02), width, paint),
    side(outline(0.1, floor + 1, roof - 0.22), width - 0.06, CREAM),
    side(outline(0.3, roof - 0.24, roof), width - 0.1, "#dfe3e8"),
    box([width + 0.03, 0.12, length - 0.9], CREAM, [0, floor + 0.62, 0]),
    ...windows,
    ...fronts,
    ...wheels,
  ]);
}

/** What one bumps into and sits on. */
export const createFunicularCollision = (): BufferGeometry => {
  const { length, width, floor, roof } = CAR;

  return join([box([width, roof - floor, length - 0.6], CREAM, [0, floor, 0]), box([1.7, floor, length * 0.8], STEEL)]);
};
