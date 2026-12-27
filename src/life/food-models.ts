import { type BufferGeometry, Color, ExtrudeGeometry, Shape } from "three";
import { paint } from "../engine/paint.ts";
import { ball, box, column, join, limb, lump, randomFrom, ring } from "../props/parts.ts";
import type { MealKind } from "./meals.ts";

/** Larger than life, or nobody would see them. */
function createCrumbs(): BufferGeometry {
  const random = randomFrom(11);
  const tints = ["#e8b765", "#d99a48", "#f4d391"];

  return join(
    Array.from({ length: 9 }, (_, i) => {
      const angle = random() * Math.PI * 2;
      const distance = Math.sqrt(random()) * 0.13;
      const size = 0.018 + random() * 0.016;

      return lump(size, tints[i % 3], [Math.cos(angle) * distance, size * 0.7, Math.sin(angle) * distance]);
    }),
  );
}

function createPretzel(): BufferGeometry {
  const random = randomFrom(4);

  const seeds = Array.from({ length: 14 }, (_, i) => {
    const angle = (i / 14) * Math.PI * 2 + random() * 0.2;

    return lump(0.008, "#fff2cf", [Math.cos(angle) * 0.095, 0.066, Math.sin(angle) * 0.095]);
  });

  return join([ring(0.095, 0.036, "#cf8436", 16).rotateX(Math.PI / 2).translate(0, 0.034, 0), ...seeds]);
}

/** Outline of something round after somebody had a big bite from it, on the side of x. */
function bitten(radius: number): Shape {
  const shape = new Shape();
  const steps = 72;
  const bite = 0.95;

  for (let i = 0; i < steps; i++) {
    const angle = (i / steps) * Math.PI * 2 - Math.PI;
    // Three scallops, as teeth leave them.
    const inside = 0.3 + 0.14 * Math.abs(Math.cos((angle / bite) * Math.PI * 1.5));
    const distance = radius * (Math.abs(angle) < bite ? inside : 1);
    shape[i === 0 ? "moveTo" : "lineTo"](Math.cos(angle) * distance, Math.sin(angle) * distance);
  }

  return shape;
}

/** Layer of a sandwich between two heights, with rounded edges. */
function layer(radius: number, bottom: number, top: number, color: string, round = 0.006): BufferGeometry {
  const options = { depth: top - bottom - round * 2, bevelThickness: round, bevelSize: round, bevelSegments: 2, curveSegments: 1 };
  const geometry = new ExtrudeGeometry(bitten(radius - round), options).rotateX(-Math.PI / 2).translate(0, bottom + round, 0);

  return paint(geometry, new Color(color));
}

/** Half-eaten cheeseburger. */
function createBurger(): BufferGeometry {
  const random = randomFrom(9);

  const seeds = Array.from({ length: 12 }, () => {
    // The bite is on the side of x.
    const angle = 1.4 + random() * (Math.PI * 2 - 2.8);
    const distance = 0.02 + random() * 0.06;

    return lump(0.006, "#fff4d6", [Math.cos(angle) * distance, 0.125, Math.sin(angle) * distance]);
  });

  return join([
    layer(0.105, 0, 0.032, "#d9933f", 0.01),
    layer(0.112, 0.032, 0.054, "#6b3a22"),
    layer(0.12, 0.052, 0.062, "#ffc22e", 0.003),
    layer(0.116, 0.06, 0.072, "#6fae3d", 0.004),
    layer(0.108, 0.07, 0.127, "#e09a45", 0.024),
    ...seeds,
  ]);
}

/** Belgian waffle, a little broken, with cream around it. */
function createWaffle(): BufferGeometry {
  const ribs = [-0.06, 0, 0.06].flatMap((at) => [
    box([0.25, 0.012, 0.018], "#b87832", [0, 0.032, at]),
    box([0.018, 0.012, 0.21], "#b87832", [at * 1.3, 0.032, 0]),
  ]);

  return join([
    box([0.25, 0.034, 0.21], "#d9984a"),
    ...ribs,
    ball(0.07, "#fffaf2", [0.03, 0.06, 0.01], [1.2, 0.6, 1.1]),
    ball(0.045, "#fffaf2", [0.05, 0.095, 0]),
    ball(0.026, "#e23b3b", [0.045, 0.135, 0.005]),
    ball(0.024, "#4a63c4", [-0.05, 0.055, 0.05]),
  ]);
}

/** Cone that fell on its side, with two scoops. */
function createIceCream(): BufferGeometry {
  const cone = column({ bottom: 0.008, top: 0.052, height: 0.17, sides: 12 }, "#dba25a").rotateZ(-Math.PI / 2 + 0.12).translate(-0.12, 0.03, 0);

  return join([
    cone,
    ball(0.062, "#fbe3ea", [0.07, 0.055, 0]),
    ball(0.055, "#8a5a3c", [0.14, 0.05, 0.015]),
    lump(0.05, "#fbe3ea", [0.1, 0.006, -0.05]).scale(1, 0.5, 1),
  ]);
}

/** Paper cone with chips, some of which fell out. */
function createFries(): BufferGeometry {
  const random = randomFrom(13);

  const chips = Array.from({ length: 15 }, (_, i) => {
    const angle = (random() - 0.5) * 0.9;
    const start = 0.02 + random() * 0.05;
    const y = 0.018 + (i % 4) * 0.014;
    const length = 0.09 + random() * 0.05;
    const [x, z] = [start, (random() - 0.5) * 0.09];

    return limb([x, y, z], [x + Math.cos(angle) * length, y + 0.006, z + Math.sin(angle) * length], 0.0095, i % 2 === 0 ? "#f7cf57" : "#eab53a", 4);
  });

  const paper = column({ bottom: 0.03, top: 0.075, height: 0.15, sides: 10 }, "#e5433a").rotateZ(-Math.PI / 2).translate(-0.13, 0.045, 0).scale(1, 0.75, 1);

  return join([paper, ...chips]);
}

/** Cob in the sand with its leaves behind it. */
function createCorn(): BufferGeometry {
  const kernels = [-0.075, -0.04, -0.005, 0.03, 0.065, 0.095].map((at, i) =>
    ring([0.044, 0.05, 0.052, 0.051, 0.046, 0.036][i], 0.0065, "#eda51c", 12).rotateY(Math.PI / 2).translate(at, 0.05, 0),
  );

  return join([
    ball(0.052, "#ffc928", [0.01, 0.05, 0], [2.4, 0.95, 0.95]),
    ...kernels,
    ...[-1, 0, 1].map((side) => ball(0.045, side === 0 ? "#8cc957" : "#6fae3d", [-0.13, 0.035, side * 0.045], [1.7, 0.45, 0.6])),
    limb([-0.13, 0.04, 0], [-0.23, 0.03, 0], 0.012, "#c79a5b", 5),
  ]);
}

export const FOOD_MODELS: Record<MealKind, () => BufferGeometry> = {
  crumbs: createCrumbs,
  pretzel: createPretzel,
  burger: createBurger,
  waffle: createWaffle,
  iceCream: createIceCream,
  fries: createFries,
  corn: createCorn,
};
