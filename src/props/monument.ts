import type { BufferGeometry } from "three";
import { ball, box, column, join, limb, ring, turnedShape, type Vector } from "./parts.ts";
import type { PropModel } from "./prop-model.ts";

const BRONZE = "#5d9c88";
const BRONZE_DARK = "#3e7567";
const BRONZE_LIGHT = "#83bfa6";
const GRANITE = "#d2c8ba";
const GRANITE_DARK = "#b3a797";
const GRANITE_LIGHT = "#e4dccf";

const STEP_HEIGHT = 0.2;
const STEPS = [5.9, 5.2, 4.5];
const PLINTH_TOP = 2.1;
const SHAFT_TOP = 6;
const STATUE_BASE = 6.45;

/** Adam Mickiewicz with his cape, one hand on the chest and a book in the other; 4.2 m tall, facing z. */
function poet(): BufferGeometry[] {
  const curls: [Vector, number][] = [
    [[0, 4.02, -0.05], 0.27],
    [[-0.24, 3.93, 0.04], 0.2],
    [[0.24, 3.95, 0.02], 0.21],
    [[-0.38, 3.68, -0.05], 0.19],
    [[0.38, 3.7, -0.06], 0.19],
    [[-0.34, 3.44, -0.14], 0.17],
    [[0.34, 3.44, -0.14], 0.17],
    [[0, 3.72, -0.3], 0.3],
    [[0, 3.42, -0.3], 0.24],
    [[0.1, 4, 0.2], 0.16],
  ];

  return [
    // Shoes and legs.
    ...[-1, 1].flatMap((side) => [
      ball(0.24, BRONZE_DARK, [side * 0.27, 0.14, 0.24], [0.85, 0.6, 1.5]),
      column({ bottom: 0.19, top: 0.24, height: 0.85 }, BRONZE, [side * 0.26, 0.12, 0.06]),
    ]),

    // Long coat, open in front over a waistcoat.
    turnedShape(
      [[0.74, 0.55], [0.7, 0.9], [0.55, 1.75], [0.6, 2.3], [0.66, 2.75], [0.52, 3.05], [0.2, 3.2]],
      BRONZE,
      24,
    ).scale(1, 1, 0.78),
    ball(0.3, BRONZE_LIGHT, [0, 2.35, 0.36], [0.95, 1.9, 0.5]),
    limb([-0.1, 2.95, 0.42], [-0.34, 2, 0.46], 0.07, BRONZE_DARK),
    limb([0.1, 2.95, 0.42], [0.34, 2, 0.46], 0.07, BRONZE_DARK),
    limb([0.34, 1.9, 0.44], [0.44, 0.65, 0.5], 0.06, BRONZE_DARK),
    limb([-0.34, 1.9, 0.44], [-0.44, 0.65, 0.5], 0.06, BRONZE_DARK),

    // Cape hanging from the shoulders.
    turnedShape(
      [[1.02, 0.3], [0.94, 0.8], [0.8, 1.9], [0.78, 2.6], [0.6, 3.05], [0.28, 3.24]],
      BRONZE_DARK,
      24,
    )
      .scale(1, 1, 0.62)
      .translate(0, 0, -0.26),

    // Scarf, head and hair.
    ball(0.27, BRONZE_LIGHT, [0, 3.18, 0.08], [1, 0.55, 1]),
    ball(0.38, BRONZE, [0, 3.62, 0.06], [0.95, 1.08, 1]),
    ball(0.07, BRONZE, [0, 3.58, 0.45], [0.8, 1.2, 1]),
    ...[-1, 1].flatMap((side) => [
      ball(0.045, "#21443c", [side * 0.14, 3.66, 0.4]),
      limb([side * 0.07, 3.79, 0.42], [side * 0.22, 3.8, 0.36], 0.025, BRONZE_DARK),
    ]),
    limb([-0.08, 3.42, 0.41], [0.08, 3.42, 0.41], 0.02, BRONZE_DARK),
    ...curls.map(([place, radius]) => ball(radius, BRONZE_DARK, place)),

    // Right hand on the heart.
    limb([-0.62, 2.85, 0.02], [-0.84, 2.2, 0.26], 0.19, BRONZE),
    limb([-0.84, 2.2, 0.26], [-0.2, 2.5, 0.56], 0.15, BRONZE),
    ball(0.15, BRONZE_LIGHT, [-0.08, 2.55, 0.6], [1.2, 0.9, 0.7]),

    // Left hand with the book.
    limb([0.62, 2.85, 0.02], [0.86, 2.12, 0.02], 0.19, BRONZE),
    limb([0.86, 2.12, 0.02], [0.8, 1.6, 0.36], 0.15, BRONZE),
    ball(0.14, BRONZE_LIGHT, [0.79, 1.55, 0.44]),
    box([0.16, 0.62, 0.46], BRONZE_DARK, [0.93, 1.24, 0.5]),
    box([0.1, 0.56, 0.42], BRONZE_LIGHT, [0.95, 1.27, 0.53]),
  ];
}

type Attribute = "crown" | "book" | "sword" | "lyre";

/** One of the four allegories around the pedestal, sitting on its block and facing z. */
function allegory(attribute: Attribute): BufferGeometry[] {
  const parts = [
    box([1.5, 0.16, 1.3], GRANITE_LIGHT, [0, 0, 0.1]),
    box([0.95, 0.56, 0.7], GRANITE_DARK, [0, 0.16, -0.12]),
    // Robe over the knees and down to the feet.
    turnedShape([[0.62, 0.16], [0.52, 0.5], [0.46, 0.9], [0.2, 1.08]], BRONZE, 18).scale(1, 1, 0.8).translate(0, 0, 0.42),
    ball(0.46, BRONZE, [0, 0.92, 0.12], [1.05, 0.55, 1.05]),
    turnedShape([[0.42, 0.75], [0.33, 1.2], [0.4, 1.6], [0.3, 1.82], [0.1, 1.92]], BRONZE, 18).scale(1, 1, 0.75),
    ball(0.26, BRONZE_LIGHT, [0, 2.13, 0.05], [0.95, 1.08, 1]),
    ball(0.045, BRONZE_LIGHT, [0, 2.1, 0.31]),
    ...[-1, 1].map((side) => ball(0.03, "#21443c", [side * 0.095, 2.17, 0.28])),
    ball(0.28, BRONZE_DARK, [0, 2.2, -0.07], [1.05, 1, 0.95]),
    ball(0.13, BRONZE_DARK, [0, 2.06, -0.32]),
  ];

  const arm = (side: number, elbow: Vector, hand: Vector) => [
    limb([side * 0.36, 1.66, 0], [side * elbow[0], elbow[1], elbow[2]], 0.12, BRONZE),
    limb([side * elbow[0], elbow[1], elbow[2]], [side * hand[0], hand[1], hand[2]], 0.095, BRONZE_LIGHT),
    ball(0.1, BRONZE_LIGHT, [side * hand[0], hand[1], hand[2]]),
  ];

  if (attribute === "crown") {
    parts.push(
      ...arm(1, [0.58, 1.3, 0.12], [0.36, 1.12, 0.5]),
      ...arm(-1, [0.66, 1.5, 0.25], [0.6, 1.75, 0.6]),
      ring(0.21, 0.045, "#f0c24b", 16).rotateX(Math.PI / 2).translate(0, 2.44, 0),
      ...Array.from({ length: 6 }, (_, i) =>
        ball(0.055, "#f0c24b", [Math.cos((i / 6) * Math.PI * 2) * 0.21, 2.53, Math.sin((i / 6) * Math.PI * 2) * 0.21]),
      ),
    );
  } else if (attribute === "book") {
    parts.push(
      ...arm(1, [0.56, 1.28, 0.14], [0.3, 1.18, 0.55]),
      ...arm(-1, [0.56, 1.28, 0.14], [0.3, 1.18, 0.55]),
      box([0.38, 0.05, 0.5], GRANITE_LIGHT).rotateZ(0.25).translate(0.18, 1.2, 0.6),
      box([0.38, 0.05, 0.5], GRANITE_LIGHT).rotateZ(-0.25).translate(-0.18, 1.2, 0.6),
      ball(0.2, BRONZE_DARK, [0, 1.9, 0.24], [0.8, 1.3, 0.6]),
    );
  } else if (attribute === "sword") {
    parts.push(
      ...arm(1, [0.6, 1.3, 0.2], [0.42, 1.3, 0.72]),
      ...arm(-1, [0.6, 1.3, 0.1], [0.55, 1, 0.45]),
      box([0.09, 1.5, 0.03], BRONZE_LIGHT, [0.42, 0.2, 0.86]),
      box([0.42, 0.07, 0.07], BRONZE_DARK, [0.42, 1.36, 0.84]),
      ball(0.3, BRONZE_DARK, [0, 2.27, 0], [1.02, 0.85, 1.05]),
      box([0.06, 0.24, 0.5], BRONZE_LIGHT, [0, 2.42, -0.02]),
      ball(0.42, BRONZE_DARK, [-0.62, 0.86, 0.5], [1, 1, 0.25]),
      ball(0.13, BRONZE_LIGHT, [-0.62, 0.86, 0.6]),
    );
  } else {
    parts.push(
      ...arm(1, [0.6, 1.32, 0.16], [0.42, 1.42, 0.5]),
      ...arm(-1, [0.6, 1.3, 0.2], [0.12, 1.36, 0.6]),
      limb([0.24, 1.12, 0.55], [0.12, 1.72, 0.55], 0.045, BRONZE_DARK),
      limb([0.5, 1.12, 0.55], [0.64, 1.72, 0.55], 0.045, BRONZE_DARK),
      limb([0.1, 1.64, 0.55], [0.66, 1.64, 0.55], 0.035, BRONZE_DARK),
      ball(0.17, BRONZE_DARK, [0.37, 1.08, 0.55], [1.2, 0.6, 0.5]),
      ...[0.28, 0.37, 0.46].map((x) => limb([x, 1.15, 0.56], [x, 1.62, 0.56], 0.01, BRONZE_LIGHT)),
    );
  }

  return parts;
}

const aroundPedestal = (parts: BufferGeometry[], side: number) =>
  parts.map((part) => part.translate(0, 0, 2.25).rotateY((side * Math.PI) / 2));

/** The Adam Mickiewicz monument, 10.6 m tall, facing z. */
export function createMonument(): PropModel {
  const stepsTop = STEPS.length * STEP_HEIGHT;

  const steps = STEPS.map((radius, i) =>
    column({ bottom: radius, height: STEP_HEIGHT, sides: 8 }, i % 2 ? GRANITE_LIGHT : GRANITE, [0, i * STEP_HEIGHT, 0]).rotateY(
      Math.PI / 8,
    ),
  );

  const shaft = [
    box([3.1, 0.3, 3.1], GRANITE_DARK, [0, stepsTop, 0]),
    box([2.7, PLINTH_TOP - stepsTop - 0.5, 2.7], GRANITE, [0, stepsTop + 0.3, 0]),
    box([3, 0.2, 3], GRANITE_LIGHT, [0, PLINTH_TOP - 0.2, 0]),
    column({ bottom: 1.5, top: 1.2, height: SHAFT_TOP - PLINTH_TOP - 0.4, sides: 4 }, GRANITE, [0, PLINTH_TOP, 0]).rotateY(Math.PI / 4),
    box([2.05, 0.18, 2.05], GRANITE_LIGHT, [0, SHAFT_TOP - 0.4, 0]),
    box([2.3, 0.22, 2.3], GRANITE_DARK, [0, SHAFT_TOP - 0.22, 0]),
    box([1.95, 0.28, 1.95], GRANITE_LIGHT, [0, SHAFT_TOP, 0]),
    column({ bottom: 1, height: STATUE_BASE - SHAFT_TOP - 0.28, sides: 8 }, BRONZE_DARK, [0, SHAFT_TOP + 0.28, 0]),
  ];

  const decoration = [
    // Plate with the dedication.
    box([1.25, 0.8, 0.12], BRONZE_DARK, [0, 4.35, 0.93]),
    box([1.1, 0.66, 0.12], BRONZE, [0, 4.42, 0.95]),
    ...[4.9, 4.74, 4.58].map((y, i) => box([[0.8, 0.9, 0.5][i], 0.06, 0.03], "#f0c24b", [0, y, 1.0])),
  ];

  const figures: Attribute[] = ["crown", "book", "sword", "lyre"];
  const socle = () => box([1.7, 0.85, 1.6], GRANITE_DARK, [0, stepsTop, 0]);

  const sitting = figures.flatMap((attribute, side) =>
    aroundPedestal(
      [socle(), ...allegory(attribute).map((part) => part.translate(0, stepsTop + 0.85, 0))],
      side,
    ),
  );

  const obstacles = figures.flatMap((_, side) =>
    aroundPedestal(
      [
        socle(),
        box([1.05, 1.1, 1.3], BRONZE, [0, stepsTop + 0.85, 0.25]),
        box([0.8, 1.9, 0.6], BRONZE, [0, stepsTop + 0.85, 0]),
        box([0.5, 2.5, 0.5], BRONZE, [0, stepsTop + 0.85, 0]),
      ],
      side,
    ),
  );

  const statue = poet().map((part) => part.translate(0, STATUE_BASE, 0));

  return {
    geometry: join([...steps, ...shaft, ...decoration, ...sitting, ...statue]),
    collision: join([
      ...steps.map((step) => step.clone()),
      ...shaft.map((part) => part.clone()),
      ...obstacles,
      column({ bottom: 0.85, top: 0.7, height: 3, sides: 8 }, BRONZE, [0, STATUE_BASE, 0]),
      column({ bottom: 0.45, height: 4.25, sides: 8 }, BRONZE, [0, STATUE_BASE, 0]),
    ]),
  };
}
