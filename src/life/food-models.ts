import { type BufferGeometry, Color, ExtrudeGeometry, Shape } from "three";
import { paint } from "../engine/paint.ts";
import { join, lump, randomFrom, ring } from "../props/parts.ts";

/** Larger than life, or nobody would see them. */
export function createCrumbs(): BufferGeometry {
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

export function createPretzel(): BufferGeometry {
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
export function createBurger(): BufferGeometry {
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
