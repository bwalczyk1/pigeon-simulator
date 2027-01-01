import { BufferAttribute, BufferGeometry, Color, type Vector3 } from "three";
import { paint } from "../engine/paint.ts";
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
    box([width - 0.5, 1.2, 0.06], GLASS).rotateX(end * -0.12).translate(0, floor + 1.15, end * (length / 2 - 0.06)),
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

/** Cross-section of the track: pairs of places to the side and above the ground, and the colours of the strips between them. */
const BED: { from: [aside: number, up: number]; to: [aside: number, up: number]; color: string }[] = [
  { from: [-1.75, -0.35], to: [-1.25, 0.12], color: "#8f8b86" },
  { from: [-1.25, 0.12], to: [1.25, 0.12], color: "#a39e97" },
  { from: [1.25, 0.12], to: [1.75, -0.35], color: "#8f8b86" },
  ...[-0.62, 0.54].flatMap((x): typeof BED => [
    { from: [x, 0.12], to: [x, 0.3], color: "#5d5a60" },
    { from: [x, 0.3], to: [x + 0.08, 0.3], color: "#c9ced6" },
    { from: [x + 0.08, 0.3], to: [x + 0.08, 0.12], color: "#5d5a60" },
  ]),
];
const SLEEPER = { length: 2, width: 0.24, up: 0.17, color: "#6f5a4a" };

/** Ballast, sleepers and rails through points that lie about two metres apart. */
export function createTrack(points: readonly Vector3[]): BufferGeometry {
  const positions: number[] = [];
  const colors: Color[] = [];

  const sides = points.map((_, i) => {
    const before = points[Math.max(0, i - 1)];
    const after = points[Math.min(points.length - 1, i + 1)];
    const length = Math.hypot(after.x - before.x, after.z - before.z);

    return { x: -(after.z - before.z) / length, z: (after.x - before.x) / length };
  });

  const corner = (i: number, [aside, up]: [number, number], ahead = 0) => {
    const { x, y, z } = points[i];
    const next = points[Math.min(points.length - 1, i + 1)];
    const side = sides[i];

    return [x + side.x * aside + (next.x - x) * ahead, y + up + (next.y - y) * ahead, z + side.z * aside + (next.z - z) * ahead];
  };

  const quad = (a: number[], b: number[], c: number[], d: number[], color: Color) => {
    positions.push(...a, ...c, ...b, ...b, ...c, ...d);
    colors.push(...Array.from({ length: 6 }, () => color));
  };

  const strips = BED.map(({ color, ...strip }) => ({ ...strip, color: new Color(color) }));
  const wood = new Color(SLEEPER.color);

  for (let i = 0; i < points.length - 1; i++) {
    for (const { from, to, color } of strips) {
      quad(corner(i, from), corner(i + 1, from), corner(i, to), corner(i + 1, to), color);
    }

    for (const at of [0.1, 0.43, 0.76]) {
      const half = SLEEPER.length / 2;
      const end = at + SLEEPER.width / 2;
      quad(corner(i, [-half, SLEEPER.up], at), corner(i, [-half, SLEEPER.up], end), corner(i, [half, SLEEPER.up], at), corner(i, [half, SLEEPER.up], end), wood);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.computeVertexNormals();
  let vertex = 0;

  return paint(geometry, () => colors[vertex++]);
}

/** What one bumps into and sits on. */
export const createFunicularCollision = (): BufferGeometry => {
  const { length, width, floor, roof } = CAR;

  return join([box([width, roof - floor, length - 0.6], CREAM, [0, floor, 0]), box([1.7, floor, length * 0.8], STEEL)]);
};
