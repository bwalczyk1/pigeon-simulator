import type { BufferGeometry } from "three";
import { ball, box, column, join, lump, randomFrom, turnedShape } from "./parts.ts";
import { LANTERN_GLASS } from "../world/season.ts";
import type { PropModel } from "./prop-model.ts";

const IRON = "#2f4a45";
const IRON_LIGHT = "#44665f";
const STONE = "#c4beb4";
const STONE_DARK = "#a39c92";

/** Lantern standing on the origin, 0.62 m tall. */
function lantern(): BufferGeometry[] {
  return [
    column({ bottom: 0.05, top: 0.1, height: 0.08, sides: 6 }, IRON),
    column({ bottom: 0.1, top: 0.17, height: 0.34, sides: 6 }, LANTERN_GLASS, [0, 0.08, 0]),
    column({ bottom: 0.22, top: 0.09, height: 0.12, sides: 6 }, IRON, [0, 0.42, 0]),
    ball(0.045, IRON_LIGHT, [0, 0.57, 0]),
  ];
}

const LAMP_ARM = 0.58;
const LAMP_ARM_HEIGHT = 3.35;
const LAMP_TOP_HEIGHT = 3.95;

/** Cast iron candelabrum with four lanterns around a taller one. */
export function createLamp(): PropModel {
  const parts = [
    turnedShape(
      [
        [0.3, 0], [0.3, 0.12], [0.22, 0.2], [0.2, 0.5], [0.13, 0.62], [0.13, 0.95], [0.17, 1], [0.09, 1.1],
        [0.065, 2.9], [0.11, 2.98], [0.11, 3.06], [0.06, 3.14], [0.05, LAMP_TOP_HEIGHT],
      ],
      IRON,
      10,
    ),
    ...lantern().map((part) => part.scale(1.15, 1.15, 1.15).translate(0, LAMP_TOP_HEIGHT, 0)),
  ];

  for (let i = 0; i < 4; i++) {
    const arm = join([
      box([LAMP_ARM, 0.05, 0.05], IRON, [LAMP_ARM / 2, LAMP_ARM_HEIGHT - 0.05, 0]),
      ball(0.06, IRON_LIGHT, [LAMP_ARM * 0.5, LAMP_ARM_HEIGHT - 0.1, 0]),
      ...lantern().map((part) => part.translate(LAMP_ARM, LAMP_ARM_HEIGHT, 0)),
    ]);

    parts.push(arm.rotateY((i * Math.PI) / 2));
  }

  const perches = [0, 1, 2, 3].map((i) =>
    box([0.34, 0.54, 0.34], IRON, [LAMP_ARM, LAMP_ARM_HEIGHT, 0]).rotateY((i * Math.PI) / 2),
  );

  return {
    geometry: join(parts),
    collision: join([
      column({ bottom: 0.3, height: 0.5, sides: 6 }, IRON),
      column({ bottom: 0.1, height: LAMP_TOP_HEIGHT, sides: 6 }, IRON),
      box([0.38, 0.62, 0.38], IRON, [0, LAMP_TOP_HEIGHT, 0]),
      ...perches,
    ]),
  };
}

/** Single lantern on a slim post, as in the side streets. */
export function createStreetLamp(): PropModel {
  const height = 3.3;

  return {
    geometry: join([
      turnedShape([[0.16, 0], [0.16, 0.1], [0.1, 0.18], [0.09, 0.7], [0.055, 0.8], [0.045, 3.1], [0.09, 3.2], [0.05, height]], IRON, 8),
      ...lantern().map((part) => part.scale(1.1, 1.1, 1.1).translate(0, height, 0)),
    ]),
    collision: join([
      column({ bottom: 0.09, height, sides: 5 }, IRON),
      box([0.36, 0.6, 0.36], IRON, [0, height, 0]),
    ]),
  };
}

/** Backless stone bench, one metre long and wide; stretched to its real size. */
export function createBench(): PropModel {
  return {
    geometry: join([
      box([1, 0.13, 1], STONE, [0, 0.34, 0]),
      box([0.14, 0.34, 0.76], STONE_DARK, [-0.34, 0, 0]),
      box([0.14, 0.34, 0.76], STONE_DARK, [0.34, 0, 0]),
    ]),
    collision: box([1, 0.47, 1], STONE),
  };
}

export function createBin(): PropModel {
  return {
    geometry: join([
      column({ bottom: 0.2, top: 0.25, height: 0.8, sides: 14 }, IRON),
      column({ bottom: 0.27, height: 0.07, sides: 14 }, IRON_LIGHT, [0, 0.8, 0]),
      column({ bottom: 0.2, height: 0.02, sides: 14 }, "#1b2422", [0, 0.86, 0]),
    ]),
    collision: column({ bottom: 0.26, height: 0.88, sides: 8 }, IRON),
  };
}

export const BOLLARD_CHAIN_HEIGHT = 0.72;

export function createBollard(): PropModel {
  return {
    geometry: join([
      box([0.42, 0.14, 0.42], STONE_DARK),
      column({ bottom: 0.17, top: 0.13, height: 0.68, sides: 8 }, STONE, [0, 0.14, 0]),
      ball(0.17, STONE, [0, 0.88, 0], [1, 0.8, 1]),
    ]),
    collision: box([0.32, 1, 0.32], STONE),
  };
}

export const TUB_SIZE = 2.3;
export const TUB_HEIGHT = 0.42;

/** Square stone tub with grass and some flowers around the trunk. */
export function createTub(): PropModel {
  const random = randomFrom(7);
  const half = TUB_SIZE / 2;

  const flowers = Array.from({ length: 26 }, (_, i) => {
    const angle = random() * Math.PI * 2;
    const distance = 0.45 + random() * 0.5;
    const color = ["#f2637e", "#ffd75e", "#f7f3ff"][i % 3];

    return lump(0.055 + random() * 0.03, color, [Math.cos(angle) * distance, TUB_HEIGHT + 0.04, Math.sin(angle) * distance]);
  });

  return {
    geometry: join([
      box([TUB_SIZE, TUB_HEIGHT, 0.22], STONE, [0, 0, half - 0.11]),
      box([TUB_SIZE, TUB_HEIGHT, 0.22], STONE, [0, 0, 0.11 - half]),
      box([0.22, TUB_HEIGHT, TUB_SIZE - 0.44], STONE, [half - 0.11, 0, 0]),
      box([0.22, TUB_HEIGHT, TUB_SIZE - 0.44], STONE, [0.11 - half, 0, 0]),
      box([TUB_SIZE - 0.44, TUB_HEIGHT - 0.05, TUB_SIZE - 0.44], "#7fb25a"),
      ...flowers,
    ]),
    collision: box([TUB_SIZE, TUB_HEIGHT, TUB_SIZE], STONE),
  };
}
