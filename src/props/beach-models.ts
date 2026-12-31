import { type BufferGeometry, Color, CylinderGeometry } from "three";
import { paint } from "../engine/paint.ts";
import { ball, box, column, facet, join, limb, lump, randomFrom, ring, turnedShape } from "./parts.ts";
import type { PropModel } from "./prop-model.ts";

const WHITE = "#fbf8f0";
const WOOD = "#e8dcc4";
const POLE = "#d8cfc0";
const WICKER = "#e3c48d";
const WICKER_DARK = "#c49f63";
const GLASS = "#9fd3e0";

export type Treat = "waffle" | "iceCream" | "fries";

const COLORS: Record<Treat, [awning: string, trim: string]> = {
  waffle: ["#ef8fae", "#f7c5d5"],
  iceCream: ["#45b5aa", "#a9e0d8"],
  fries: ["#f2b632", "#e4574c"],
};

/** What stands on the roof, larger than life, so that everybody can see from far away what is sold. */
const SIGNS: Record<Treat, () => BufferGeometry[]> = {
  waffle: () => [
    box([1, 0.16, 0.84], "#d9984a", [0, 0, 0]),
    ...[-0.3, 0, 0.3].flatMap((at) => [box([1.02, 0.05, 0.07], "#b87832", [0, 0.15, at * 0.85]), box([0.07, 0.05, 0.86], "#b87832", [at, 0.15, 0])]),
    ball(0.33, "#fffaf2", [0.04, 0.26, 0], [1.2, 0.6, 1.1]),
    ball(0.21, "#fffaf2", [0.08, 0.45, 0.02]),
    ball(0.12, "#e23b3b", [0.08, 0.68, 0.02]),
  ],

  iceCream: () => [
    column({ bottom: 0.03, top: 0.25, height: 0.8, sides: 14 }, "#dba25a"),
    ball(0.3, "#fbe3ea", [0, 0.9, 0]),
    ball(0.26, "#8a5a3c", [0.03, 1.24, 0]),
    ball(0.21, "#c9ecc4", [0, 1.54, 0.02]),
  ],

  fries: () => [
    column({ bottom: 0.2, top: 0.34, height: 0.62, sides: 10 }, "#e5433a"),
    ...Array.from({ length: 16 }, (_, i) => {
      const angle = i * 2.4;
      const reach = 0.08 + (i % 4) * 0.05;
      const [x, z] = [Math.cos(angle) * reach, Math.sin(angle) * reach];

      return limb([x, 0.45, z], [x * 1.7, 0.95 + (i % 5) * 0.06, z * 1.7], 0.042, i % 2 === 0 ? "#f7cf57" : "#eab53a", 5);
    }),
  ],
};

export const KIOSK = { width: 2.6, depth: 1.9, height: 2.3 };

/** White booth with a striped awning, open to +z. */
export function createKiosk(treat: Treat): PropModel {
  const { width, depth, height } = KIOSK;
  const [color, trim] = COLORS[treat];
  const front = depth / 2;
  const stripes = 8;

  const awning = Array.from({ length: stripes }, (_, i) =>
    box([(width + 0.3) / stripes, 0.05, 0.95], i % 2 === 0 ? color : WHITE, [((i + 0.5) / stripes - 0.5) * (width + 0.3), 0, 0.475])
      .rotateX(0.38)
      .translate(0, height - 0.08, front - 0.05));

  return {
    geometry: join([
      box([width, 1.05, depth], WHITE),
      box([width + 0.12, 0.07, 0.5], WOOD, [0, 1.05, front - 0.12]),
      box([width, height, 0.1], WHITE, [0, 0, 0.05 - front]),
      ...[-1, 1].map((side) => box([0.1, height, depth], WHITE, [side * (width / 2 - 0.05), 0, 0])),
      box([width - 0.2, height - 1.1, 0.04], "#5a4a55", [0, 1.1, -front + 0.14]),
      box([width + 0.2, 0.14, depth + 0.2], trim, [0, height, 0]),
      ...[0.2, 0.5, 0.8].map((y) => box([width + 0.02, 0.09, 0.02], color, [0, y, front])),
      ...awning,
      ...SIGNS[treat]().map((part) => part.translate(0, height + 0.14, 0)),
      // Somebody has to sell it.
      ball(0.2, "#f2c49f", [0.5, 1.62, -0.25]),
      turnedShape([[0.01, 1], [0.24, 1], [0.21, 1.4], [0.01, 1.46]], color, 10).translate(0.5, 0, -0.25),
      ball(0.21, WHITE, [0.5, 1.74, -0.26], [1, 0.6, 1]),
    ]),
    collision: join([
      box([width, 1.12, depth], WHITE),
      box([width, height, 0.1], WHITE, [0, 0, 0.05 - front]),
      ...[-1, 1].map((side) => box([0.1, height, depth], WHITE, [side * (width / 2 - 0.05), 0, 0])),
      box([width + 0.3, 0.2, depth + 0.9], WHITE, [0, height - 0.06, 0.35]),
      box([0.6, 0.9, 0.6], WHITE, [0, height + 0.14, 0]),
    ]),
  };
}

const PARASOL = { height: 2.05, radius: 1.15 };
const TOWEL = { width: 0.85, length: 1.95, thickness: 0.045 };

/** Where the towel beside a parasol lies, with its longer side along z before it is turned. */
export function towelPlace(seed: number): { x: number; y: number; z: number; yaw: number } {
  const random = randomFrom(seed);
  const beside = 1.15 + random() * 0.2;
  const yaw = random() * 0.5 - 0.25;

  return { x: beside * Math.cos(yaw), y: TOWEL.thickness, z: -beside * Math.sin(yaw), yaw };
}

/** Parasol stuck into the sand at an angle, with a towel, a ball and a bag below. */
export function createParasol(seed: number, [main, second]: [string, string]): PropModel {
  const random = randomFrom(seed);
  const { height, radius } = PARASOL;
  const lean = 0.16;
  const fields = 8;

  const canopy = Array.from({ length: fields }, (_, i) => {
    const angle = (Math.PI * 2) / fields;
    // Closed wedges, which have a lower side, too.
    const lower = new CylinderGeometry(radius * 0.52, radius, 0.24, 2, 1, false, i * angle, angle).translate(0, 0.12, 0);
    const upper = new CylinderGeometry(0.02, radius * 0.52, 0.13, 2, 1, false, i * angle, angle).translate(0, 0.305, 0);

    return [lower, upper].map((part) => paint(facet(part), new Color(i % 2 === 0 ? main : second)));
  }).flat();

  const top = join([...canopy, ball(0.045, WHITE, [0, 0.39, 0])]);
  const pole = column({ bottom: 0.025, height: height + 0.3, sides: 8 }, POLE);
  const place = towelPlace(seed);

  const towel = [
    box([TOWEL.width, 0.025, TOWEL.length], second, [0, TOWEL.thickness - 0.025, 0]),
    ...[-1, 1].map((end) => box([TOWEL.width + 0.02, 0.01, 0.16], WHITE, [0, TOWEL.thickness - 0.005, end * 0.8])),
  ].map((part) => part.rotateY(place.yaw).translate(place.x, 0, place.z));

  return {
    geometry: join([
      pole.rotateZ(lean),
      top.translate(0, height, 0).rotateZ(lean),
      ...towel,
      ball(0.16, main, [-0.7 - random() * 0.3, 0.15, 0.7]),
      ball(0.05, WHITE, [-0.75, 0.3, 0.72]),
      lump(0.2, second, [0.35, 0.14, -0.75], 1),
      ring(0.1, 0.018, POLE, 10).translate(0.35, 0.3, -0.75),
    ]),
    collision: join([
      column({ bottom: 0.03, height, sides: 5 }, POLE).rotateZ(lean),
      column({ bottom: radius, top: radius * 0.4, height: 0.34, sides: 10 }, main, [0, height, 0]).rotateZ(lean),
    ]),
  };
}

/** Roofed wicker chair for two, as they stand on the beaches of the Baltic Sea; open to +z. */
export function createWickerChair(stripe: string): PropModel {
  const width = 1.25;
  const hood = turnedShape([[0.74, 0], [0.76, 0.35], [0.66, 0.66], [0.42, 0.84], [0.01, 0.9]], WICKER, 14).scale(0.86, 1, 0.62);

  return {
    geometry: join([
      box([width, 0.5, 0.8], WICKER, [0, 0, 0]),
      ...[0.1, 0.25, 0.4].map((y) => box([width + 0.02, 0.03, 0.82], WICKER_DARK, [0, y, 0])),
      box([width - 0.14, 0.1, 0.62], stripe, [0, 0.5, 0.1]),
      box([width - 0.14, 0.62, 0.1], stripe, [0, 0.55, -0.26]),
      box([width, 0.82, 0.1], WICKER, [0, 0.5, -0.36]),
      ...[-1, 1].map((side) => box([0.09, 0.78, 0.7], WICKER, [side * (width / 2 - 0.045), 0.5, -0.03])),
      hood.translate(0, 1.16, -0.05),
      ...[-1, 1].map((side) => box([0.13, 0.05, 0.3], WICKER_DARK, [side * 0.35, 0, 0.5])),
    ]),
    collision: join([box([width, 0.6, 0.8], WICKER), box([width, 1.9, 0.3], WICKER, [0, 0, -0.3]), box([width, 0.5, 0.75], WICKER, [0, 1.45, -0.05])]),
  };
}

/** High white chair of a lifeguard with a red flag. */
export function createLifeguardTower(): PropModel {
  const floor = 2.1;
  const legs = [-1, 1].flatMap((x) => [-1, 1].map((z) => limb([x * 0.85, 0, z * 0.85], [x * 0.6, floor, z * 0.6], 0.055, WHITE, 6)));

  return {
    geometry: join([
      ...legs,
      box([1.5, 0.1, 1.5], WOOD, [0, floor, 0]),
      ...[0.5, 0.95, 1.4, 1.85].map((y) => box([0.7, 0.05, 0.08], WHITE, [0, y, 0.92 - y * 0.12])),
      box([0.62, 0.5, 0.55], "#e4574c", [0, floor + 0.1, -0.1]),
      box([0.62, 0.7, 0.1], "#e4574c", [0, floor + 0.5, -0.36]),
      ...[-1, 1].map((x) => limb([x * 0.68, floor, -0.68], [x * 0.68, floor + 2, -0.68], 0.04, WHITE, 6)),
      ...[-1, 1].map((x) => limb([x * 0.68, floor, 0.68], [x * 0.68, floor + 1.85, 0.68], 0.04, WHITE, 6)),
      box([1.7, 0.08, 1.7], "#e4574c", [0, floor + 1.92, 0]).rotateX(0.03),
      limb([0.85, floor + 1.9, -0.8], [0.85, floor + 3.4, -0.8], 0.025, POLE, 6),
      box([0.02, 0.45, 0.7], "#f7f5ef", [0.85, floor + 2.9, -0.43]),
      box([0.025, 0.2, 0.7], "#d8332f", [0.85, floor + 2.9, -0.43]),
      box([0.4, 0.14, 0.02], GLASS, [0, floor + 0.75, 0.62]),
    ]),
    collision: join([
      ...legs.map(() => box([0.01, 0.01, 0.01], WHITE)),
      ...[-1, 1].flatMap((x) => [-1, 1].map((z) => column({ bottom: 0.07, height: floor, sides: 5 }, WHITE, [x * 0.72, 0, z * 0.72]))),
      box([1.5, 0.12, 1.5], WOOD, [0, floor, 0]),
      box([1.7, 0.1, 1.7], WOOD, [0, floor + 1.92, 0]),
    ]),
  };
}
