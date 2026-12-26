import { BoxGeometry, type BufferGeometry, Color } from "three";
import { paint } from "../engine/paint.ts";
import { ball, box, column, join, limb, turnedShape, type Vector } from "../props/parts.ts";
import type { PropModel } from "../props/prop-model.ts";
import { type Deformation, TURNS } from "./deform.ts";
import {
  BODY,
  HEAD,
  HEAD_HEIGHT,
  head,
  HIP,
  LEFT_ARM,
  legs,
  NECK,
  PERSON_DEFORMATION,
  RIGHT_ARM,
  SHIRT,
  SHIRT_PROFILE,
  shortHair,
  SHOULDER,
  SKIN,
  tag,
  torso,
  TROUSERS,
} from "./person-model.ts";

const WHITE = "#ffffff";
const GOLD = "#f7c437";
const BRASS = "#ffb52b";
const NAVY = "#24345c";
const RED = "#d8343a";
const STONE = "#cfc6b8";
const STONE_DARK = "#a99f92";
const IRON = "#3a3f4c";
const BLUE = "#2f6fc4";

/** Where the trumpet touches the lips and where it ends, relative to the feet. */
const LIPS: Vector = [0, HEAD_HEIGHT - 0.075, -0.23];
export const BELL: Vector = [0, HEAD_HEIGHT + 0.02, -0.98];

/** Arm bent towards the trumpet in front of the face. */
function arm(side: -1 | 1): BufferGeometry[] {
  const index = side < 0 ? LEFT_ARM : RIGHT_ARM;
  const elbow: Vector = [side * 0.35, 1.13, -0.25];
  const hand: Vector = [side * 0.055, HEAD_HEIGHT - 0.075, -0.5];

  return [
    tag(limb([side * 0.2, SHOULDER, 0], elbow, 0.064, WHITE, 8), index, SHIRT),
    tag(limb(elbow, hand, 0.058, WHITE, 8), index, SHIRT),
    tag(ball(0.07, WHITE, hand), index, SKIN),
    tag(ball(0.05, GOLD, [side * 0.215, SHOULDER + 0.07, 0], [1.5, 0.5, 1.3]), index),
  ];
}

function trumpet(): BufferGeometry[] {
  const [x, y, z] = LIPS;
  const length = BELL[2] - z;
  const tilt = Math.atan2(BELL[1] - y, -length);

  const horn = [
    turnedShape([[0.001, 0], [0.03, 0.005], [0.018, 0.03], [0.016, 0.45], [0.026, 0.56], [0.05, 0.66], [0.125, 0.76], [0.1, 0.755], [0.001, 0.6]], BRASS, 16),
    limb([0, 0.16, 0.07], [0, 0.5, 0.07], 0.014, BRASS, 8),
    ...[0.26, 0.32, 0.38].map((at) => limb([0, at, 0.075], [0, at, -0.06], 0.02, GOLD, 8)),
  ].map((part) => part.rotateX(-Math.PI / 2 + tilt).translate(x, y, z));

  // Pennant in the colours of the city.
  const cloth = [WHITE, BLUE].map((color, i) => box([0.012, 0.13, 0.3], color, [0, y - 0.19 - i * 0.13, z - 0.42]));

  return [...horn, ...cloth].map((part) => tag(part, LEFT_ARM));
}

/** Square-topped cap of a Polish uniform. */
function cap(): BufferGeometry[] {
  const crown = paint(new BoxGeometry(0.4, 0.07, 0.4).rotateY(Math.PI / 4).translate(0, HEAD_HEIGHT + 0.27, 0.01), new Color(NAVY));

  return [
    column({ bottom: 0.216, height: 0.07, sides: 18 }, RED, [0, HEAD_HEIGHT + 0.09, 0.01]),
    column({ bottom: 0.21, top: 0.23, height: 0.09, sides: 18 }, NAVY, [0, HEAD_HEIGHT + 0.16, 0.01]),
    crown,
    ball(0.17, IRON, [0, HEAD_HEIGHT + 0.09, -0.17], [1, 0.16, 0.8]),
    ball(0.04, GOLD, [0, HEAD_HEIGHT + 0.2, -0.22], [1, 1.2, 0.5]),
  ].map((part) => tag(part, HEAD));
}

/** The trumpeter, drawn while playing; the shader lowers the arms. */
export function createBugler(): BufferGeometry {
  return join([
    torso(SHIRT_PROFILE, SHIRT),
    ...legs(TROUSERS, 0.088),
    ...arm(-1),
    ...arm(1),
    ...trumpet(),
    ...head(),
    ...shortHair(),
    ...cap(),
    ...[0.86, 0.98, 1.1].map((y) => tag(ball(0.022, GOLD, [0, y, -0.165]), BODY)),
    tag(column({ bottom: 0.212, height: 0.05, sides: 14 }, WHITE).scale(1, 1, 0.78).translate(0, 0.76, 0), BODY),
  ]);
}

/** `motion` holds the time, 1 while playing down to -1 while waving, raised arms and droppings on the head. */
export const BUGLER_DEFORMATION: Deformation = {
  ...PERSON_DEFORMATION,
  name: "bugler",

  declarations: /* glsl */ `
    attribute vec2 part;
    attribute vec4 motion;
    ${TURNS}

    void deform(inout vec3 point, inout vec3 outward) {
      float limb = part.x;
      float playing = max(motion.y, 0.0);
      float waving = max(-motion.y, 0.0);
      float shake = sin(motion.x * 23.0) * 0.16 * motion.z;

      if (limb > 2.5 && limb < 3.5) {
        turnX(point, outward, vec2(${SHOULDER}, 0.0), -1.3 * (1.0 - playing) * (1.0 - motion.z) + 1.0 * motion.z + shake);
      } else if (limb > 3.5 && limb < 4.5) {
        turnX(point, outward, vec2(${SHOULDER}, 0.0), -1.3 * (1.0 - playing) * (1.0 - motion.z) * (1.0 - waving) + 1.1 * waving + 1.0 * motion.z - shake);
        turnZ(point, outward, vec2(0.2, ${SHOULDER}), waving * (sin(motion.x * 9.0) * 0.4 - 0.5));
      } else if (limb > 4.5) {
        turnX(point, outward, vec2(${NECK}, 0.0), 0.3 * motion.z);
      }

      if (limb < 0.5 || limb > 2.5) {
        // Leans back with a full chest.
        turnX(point, outward, vec2(${HIP}, 0.0), playing * (0.07 + sin(motion.x * 1.7) * 0.035));
      }
    }
  `,
};

export const BALCONY = { width: 1.9, depth: 1.25, railing: 0.5 };

/** Small stone balcony whose floor is at the origin, with the wall behind it at z = 0. */
export function createBalcony(): PropModel {
  const { width, depth, railing } = BALCONY;
  const half = width / 2;
  // Reaches into the uneven wall.
  const inside = 0.6;
  const slab = box([width, 0.16, depth + inside], STONE, [0, -0.16, (inside - depth) / 2]);
  const posts = [-1, -0.5, 0, 0.5, 1].map((at): Vector => [at * (half - 0.05), 0, -depth + 0.05]);
  const sides = [-1, 1].map((side): Vector => [side * (half - 0.05), 0, -depth / 2]);

  const rails: [Vector, Vector][] = [
    [[-half + 0.05, railing, -depth + 0.05], [half - 0.05, railing, -depth + 0.05]],
    [[-half + 0.05, railing, -depth + 0.05], [-half + 0.05, railing, 0.3]],
    [[half - 0.05, railing, -depth + 0.05], [half - 0.05, railing, 0.3]],
  ];

  // Banner of Kraków.
  const cloth = [WHITE, BLUE].map((color, i) => box([1.35, 0.85, 0.03], color, [0, -1 - i * 0.85, -depth - 0.03]));

  return {
    geometry: join([
      slab,
      box([width + 0.12, 0.07, depth + inside + 0.06], STONE_DARK, [0, -0.2, (inside - depth) / 2]),
      ...[-0.62, 0.62].map((x) => box([0.2, 0.42, 0.85], STONE_DARK, [x, -0.6, 0.1])),
      ...[...posts, ...sides].map((at) => column({ bottom: 0.025, height: railing, sides: 6 }, IRON, at)),
      ...rails.map(([from, to]) => limb(from, to, 0.032, IRON, 8)),
      limb([-0.75, -0.13, -depth - 0.03], [0.75, -0.13, -depth - 0.03], 0.03, GOLD, 8),
      ...cloth,
    ]),

    collision: join([slab.clone(), ...rails.map(([from, to]) => limb(from, to, 0.032, IRON, 4))]),
  };
}

/** Quaver, about as tall as wide, centred on the origin and facing z. */
export function createNote(): BufferGeometry {
  return join([
    ball(0.13, GOLD, [-0.1, -0.24, 0], [1.25, 0.9, 0.5]),
    box([0.05, 0.56, 0.05], GOLD, [0.04, -0.24, 0]),
    box([0.2, 0.07, 0.05], GOLD, [0.13, 0.25, 0]).rotateZ(-0.12),
    box([0.05, 0.16, 0.05], GOLD, [0.24, 0.1, 0]),
  ]);
}
