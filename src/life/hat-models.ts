import type { BufferGeometry } from "three";
import { ball, box, column, join, lump, randomFrom, ring, turnedShape } from "../props/parts.ts";

const NAVY = "#1f2f5c";
const WHITE = "#fbfaf5";
const GOLD = "#ffcf33";
const RED = "#d8342b";
const STRAW = "#edc96f";
const PINK = "#ef6fae";
const TURQUOISE = "#22b8a7";

/** White with a peak and a golden badge. */
function createCaptainsCap(): BufferGeometry {
  return join([
    column({ bottom: 0.053, top: 0.056, height: 0.022, sides: 20 }, NAVY, [0, 0.026, 0]),
    ring(0.056, 0.0042, GOLD, 20).rotateX(Math.PI / 2).translate(0, 0.047, 0),
    turnedShape([[0.056, 0.046], [0.08, 0.066], [0.081, 0.076], [0.055, 0.088], [0.001, 0.09]], WHITE, 20),
    ball(0.052, "#171c2b", [0, 0.027, -0.047], [0.95, 0.14, 0.75]),
    ball(0.0125, GOLD, [0, 0.045, -0.056], [1, 1.25, 0.5]),
  ]);
}

/** A box of chips that somebody will not get back, still half full. */
function createChipsBox(): BufferGeometry {
  const random = randomFrom(6);

  const chips = Array.from({ length: 11 }, (_, i) => {
    const [x, z] = [((i % 4) - 1.5) * 0.021, (Math.floor(i / 4) - 1) * 0.021];

    return box([0.013, 0.055 + random() * 0.03, 0.013], i % 3 === 0 ? "#ffe08a" : "#ffcb45")
      .rotateZ((random() - 0.5) * 0.4 - x * 4)
      .rotateX((random() - 0.5) * 0.3 + z * 4)
      .translate(x, 0.072, z);
  });

  return join([
    column({ bottom: 0.05, top: 0.069, height: 0.068, sides: 4 }, RED).rotateY(Math.PI / 4).translate(0, 0.03, 0),
    ball(0.016, GOLD, [0, 0.066, -0.043], [1.2, 1, 0.35]),
    ball(0.016, GOLD, [0, 0.066, 0.043], [1.2, 1, 0.35]),
    ...chips,
  ]);
}

/** Sunglasses pushed up, held by a band, and a flower from Hawaii. */
function createShades(): BufferGeometry {
  const lenses = [-1, 1].map((side) => ball(0.026, "#16202c", [side * 0.027, 0.047, -0.037], [1, 0.72, 0.5]).rotateX(0.1));

  const petals = Array.from({ length: 5 }, (_, i) => {
    const angle = (i / 5) * Math.PI * 2;

    return ball(0.0165, "#ff5d6c", [0.054, 0.032 + Math.sin(angle) * 0.019, 0.016 + Math.cos(angle) * 0.019], [0.45, 1, 1]);
  });

  return join([
    ring(0.056, 0.0075, TURQUOISE, 22).rotateX(Math.PI / 2 + 0.3).translate(0, 0.03, 0),
    box([0.02, 0.007, 0.008], "#16202c", [0, 0.047, -0.05]),
    ...lenses,
    ...petals,
    ball(0.009, GOLD, [0.062, 0.032, 0.016]),
  ]);
}

/** Flat, with a red bobble and two ribbons at the back. */
function createSailorsCap(): BufferGeometry {
  const ribbons = [-1, 1].map((side) => box([0.015, 0.085, 0.004], NAVY, [0, -0.085, 0]).rotateZ(side * 0.2).rotateX(-0.35).translate(side * 0.008, 0.035, 0.053));

  return join([
    column({ bottom: 0.053, top: 0.057, height: 0.022, sides: 20 }, NAVY, [0, 0.024, 0]),
    turnedShape([[0.057, 0.044], [0.081, 0.054], [0.083, 0.066], [0.06, 0.078], [0.001, 0.08]], WHITE, 20),
    lump(0.022, RED, [0, 0.092, 0], 1),
    ...ribbons,
  ]);
}

/** Straw hat with a brim that keeps the sun off half of the beach. */
function createSunHat(): BufferGeometry {
  return join([
    turnedShape([[0.05, 0.03], [0.1, 0.026], [0.148, 0.01], [0.152, 0.016], [0.102, 0.034], [0.05, 0.04]], STRAW, 24),
    turnedShape([[0.058, 0.032], [0.056, 0.064], [0.042, 0.082], [0.001, 0.087]], "#f3d584", 20),
    column({ bottom: 0.0605, top: 0.0595, height: 0.018, sides: 20 }, PINK, [0, 0.036, 0]),
    ...[-1, 1].map((side) => ball(0.02, PINK, [side * 0.02, 0.046, 0.062], [1.1, 0.75, 0.4])),
    ball(0.009, "#d94f8f", [0, 0.046, 0.067]),
    // Pushed back a little, or it would cover the eyes.
  ]).rotateX(0.16).translate(0, 0.008, 0.004);
}

/** What racing gulls wear, around the middle of a head that looks to -z. */
export const HATS = {
  captain: createCaptainsCap,
  chips: createChipsBox,
  shades: createShades,
  sailor: createSailorsCap,
  straw: createSunHat,
};

export type Hat = keyof typeof HATS;

/** Tells the shader which of them a bird wears, from 1 on; 0 for none. */
export const hatNumber = (hat: Hat | undefined): number => (hat ? Object.keys(HATS).indexOf(hat) + 1 : 0);
