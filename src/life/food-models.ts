import { type BufferGeometry, Color, ExtrudeGeometry, Shape } from "three";
import { paint } from "../engine/paint.ts";
import { ball, box, column, join, limb, lump, randomFrom, ring, turnedShape } from "../props/parts.ts";
import { createCob } from "./corn-model.ts";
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

/** Cob lying in the sand. */
const createCorn = (): BufferGeometry =>
  createCob({ length: 0.29, radius: 0.056, rows: 11, kernels: 9, leaves: 4 })
    .rotateZ(-Math.PI / 2)
    .translate(-0.1, 0.055, 0);

/** Smoked cheese: a spindle with pointed ends and a carved band around its middle. */
export function createCheese(length: number, radius: number): BufferGeometry {
  const profile: [number, number][] = [
    [0.004, 0], [0.3, 0.1], [0.72, 0.24], [0.94, 0.36], [1, 0.38], [1.06, 0.42], [1, 0.46], [1.06, 0.5], [1, 0.54], [1.06, 0.58], [1, 0.62], [0.94, 0.64],
    [0.72, 0.76], [0.3, 0.9], [0.004, 1],
  ];

  const body = turnedShape(profile.map(([r, h]) => [r * radius, h * length]), "#e2a544", 14);

  return paint(body, ({ y }) => {
    const share = Math.abs(y / length - 0.5);

    // The smoke has browned the ends and the edges of the band.
    return new Color(share > 0.36 ? "#c07a2c" : share < 0.13 && Math.round(y * 120) % 2 === 0 ? "#cf8c35" : "#e8b252");
  });
}

/** Grilled slices of it, with cranberries, on a paper tray. */
function createOscypek(): BufferGeometry {
  const slices = [-0.055, 0.03, 0.1].map((x, i) =>
    join([
      column({ bottom: 0.062, height: 0.024, sides: 12 }, "#f0c668", [0, 0, 0]),
      ring(0.06, 0.008, "#b9702a", 14).rotateX(Math.PI / 2).translate(0, 0.012, 0),
      box([0.085, 0.004, 0.01], "#a8642a", [0, 0.023, -0.016]),
      box([0.085, 0.004, 0.01], "#a8642a", [0, 0.023, 0.018]),
    ])
      .rotateZ(0.22)
      .rotateY(i * 0.9)
      .translate(x, 0.03 + i * 0.008, (i % 2) * 0.03 - 0.01),
  );

  return join([
    box([0.31, 0.014, 0.19], "#fbf4e6"),
    ...[-1, 1].map((side) => box([0.31, 0.034, 0.012], "#f1e4cc", [0, 0, side * 0.095])),
    ...slices,
    ball(0.03, "#c22a3c", [-0.115, 0.028, 0.04], [1.2, 0.6, 1]),
    ball(0.022, "#d8394b", [-0.1, 0.03, -0.02], [1.1, 0.6, 1]),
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
  oscypek: createOscypek,
};
