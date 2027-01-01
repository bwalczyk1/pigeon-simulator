import type { BufferGeometry } from "three";
import { ball, box, column, join, limb, ring, type Vector } from "../props/parts.ts";
import { type Deformation, TURNS } from "./deform.ts";
import {
  BODY,
  HEAD,
  HEAD_HEIGHT,
  head,
  HIP,
  LEFT_ARM,
  LEFT_LEG,
  legs,
  longHair,
  NECK,
  PERSON_DEFORMATION,
  RIGHT_ARM,
  RIGHT_LEG,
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
const INK = "#2a2733";
const GOLD = "#f0b93a";
const RED = "#c9252f";
const WOOD = "#d98b3f";
const SILVER = "#b4bdc8";
const SHINE = "#dde4ea";
const SHADE = "#7f8a99";

/** The left side of an accordion with the arm that pulls it, and the folds between both sides. */
const PULLED = 6;
const BELLOWS = 7;

/** An arm that bends at the elbow and holds something. */
function bentArm(side: -1 | 1, elbow: Vector, hand: Vector, limbIndex = BODY): BufferGeometry[] {
  return [
    tag(limb([side * 0.2, SHOULDER, 0], elbow, 0.062, WHITE, 8), limbIndex, SHIRT),
    tag(limb(elbow, hand, 0.056, WHITE, 8), limbIndex, SHIRT),
    tag(ball(0.066, WHITE, hand), limbIndex, SKIN),
  ];
}

const plain = (): BufferGeometry[] => [torso(SHIRT_PROFILE, SHIRT), ...legs(TROUSERS, 0.088), ...head()];

/** A man with a beret, a scarf and a large red accordion. */
export function createAccordionist(): BufferGeometry {
  const keys = Array.from({ length: 7 }, (_, i) => box([0.02, 0.03, 0.055], i % 2 === 0 ? WHITE : INK, [0.27, 0.86 + i * 0.045, -0.42]));
  const buttons = Array.from({ length: 6 }, (_, i) => ball(0.016, GOLD, [-0.27 - (i % 2) * 0.035, 0.88 + Math.floor(i / 2) * 0.09, -0.415]));

  return join([
    ...plain(),
    ...shortHair(),
    ...bentArm(-1, [-0.4, 0.98, -0.1], [-0.35, 1, -0.3], PULLED),
    ...bentArm(1, [0.4, 0.98, -0.1], [0.34, 1, -0.32]),
    ...[box([0.12, 0.42, 0.24], RED, [-0.28, 0.79, -0.3]), ...buttons].map((part) => tag(part, PULLED)),
    ...[box([0.12, 0.42, 0.24], RED, [0.26, 0.79, -0.3]), box([0.05, 0.36, 0.05], "#f6efe0", [0.28, 0.82, -0.43]), ...keys].map((part) => tag(part, BODY)),
    ...Array.from({ length: 6 }, (_, i) => tag(box([0.05, i % 2 === 0 ? 0.38 : 0.34, i % 2 === 0 ? 0.21 : 0.17], i % 2 === 0 ? "#3a3340" : GOLD, [-0.19 + i * 0.078, i % 2 === 0 ? 0.81 : 0.83, -0.3]), BELLOWS)),
    ...[
      ball(0.25, "#2f3c66", [0.03, HEAD_HEIGHT + 0.19, 0.01], [1.06, 0.36, 1]),
      limb([0.03, HEAD_HEIGHT + 0.25, 0.01], [0.05, HEAD_HEIGHT + 0.32, 0.01], 0.014, "#2f3c66", 5),
      ...[-1, 1].map((side) => limb([side * 0.015, HEAD_HEIGHT - 0.075, -0.205], [side * 0.11, HEAD_HEIGHT - 0.065, -0.18], 0.022, "#5b3a22", 6)),
    ].map((part) => tag(part, HEAD)),
    tag(ring(0.12, 0.045, "#e4574c", 14).rotateX(Math.PI / 2).translate(0, NECK, 0), BODY),
  ]);
}

/** A woman in a long red dress with a microphone. */
export function createSinger(): BufferGeometry {
  const mouth: Vector = [0.03, HEAD_HEIGHT - 0.12, -0.31];
  const hand: Vector = [0.08, 1.27, -0.33];

  return join([
    torso([[0.01, 0.1], [0.36, 0.11], [0.3, 0.3], [0.22, 0.62], [0.165, 0.94], [0.19, 1.08], [0.165, 1.19], [0.07, 1.24], [0.01, 1.25]], SHIRT),
    ...legs(SKIN, 0.065),
    ...head(),
    ...longHair(),
    // Bare shoulders and arms.
    tag(limb([-0.17, SHOULDER - 0.01, 0], [0.17, SHOULDER - 0.01, 0], 0.075, WHITE, 8), BODY, SKIN),
    tag(limb([-0.2, SHOULDER, 0], [-0.27, 0.86, 0], 0.052, WHITE, 8), LEFT_ARM, SKIN),
    tag(ball(0.064, WHITE, [-0.285, 0.77, 0]), LEFT_ARM, SKIN),
    tag(limb([0.2, SHOULDER, 0], [0.34, 1.03, -0.13], 0.052, WHITE, 8), BODY, SKIN),
    tag(limb([0.34, 1.03, -0.13], hand, 0.048, WHITE, 8), BODY, SKIN),
    tag(ball(0.062, WHITE, hand), BODY, SKIN),
    tag(limb([0.09, 1.2, -0.34], mouth, 0.02, INK, 8), BODY),
    tag(ball(0.046, "#8f99a6", mouth), BODY),
    ...Array.from({ length: 14 }, (_, i) => {
      const angle = i * 2.4;
      const height = 0.22 + i * 0.05;
      const radius = 0.34 - height * 0.17;

      return tag(ball(0.014, "#ffd9d2", [Math.cos(angle) * radius, height, Math.sin(angle) * radius * 0.76]), BODY);
    }),
    ...[0, 1, 2, 3, 4].map((i) => tag(ball(0.035, "#ffd34d", [-0.17 + Math.cos(i * 1.257) * 0.04, HEAD_HEIGHT + 0.16 + Math.sin(i * 1.257) * 0.04, -0.1]), HEAD)),
    tag(ball(0.026, "#e4574c", [-0.18, HEAD_HEIGHT + 0.16, -0.115]), HEAD),
    tag(ball(0.03, "#c9252f", [0, HEAD_HEIGHT - 0.095, -0.195], [1.3, 0.55, 0.5]), HEAD),
  ]);
}

/** A man in a hat with a guitar on a strap. */
export function createGuitarist(): BufferGeometry {
  const face = -0.28;

  const guitar = [
    column({ bottom: 0.19, height: 0.1, sides: 18 }, WOOD).rotateX(Math.PI / 2).translate(0.16, 0.9, face),
    column({ bottom: 0.145, height: 0.1, sides: 18 }, WOOD).rotateX(Math.PI / 2).translate(-0.04, 0.96, face),
    column({ bottom: 0.055, height: 0.008, sides: 14 }, INK).rotateX(Math.PI / 2).translate(0.03, 0.94, face - 0.008),
    box([0.03, 0.13, 0.02], "#6b3f22", [0.22, 0.815, face - 0.012]),
    limb([-0.1, 0.98, face - 0.005], [-0.55, 1.13, face - 0.02], 0.026, "#6b3f22", 6),
    box([0.13, 0.08, 0.035], "#4d2c18", [-0.6, 1.11, face - 0.02]),
    limb([0.03, 0.945, face - 0.03], [-0.55, 1.14, face - 0.045], 0.005, SHINE, 4),
    limb([0.26, 0.98, -0.2], [-0.15, 1.29, 0], 0.018, RED, 5),
  ];

  return join([
    ...plain(),
    ...shortHair(),
    ...bentArm(-1, [-0.4, 0.97, -0.13], [-0.4, 1.06, -0.32]),
    ...bentArm(1, [0.41, 1, -0.1], [0.12, 0.96, -0.36], RIGHT_ARM),
    ...guitar.map((part) => tag(part, BODY)),
    ...[
      column({ bottom: 0.33, height: 0.022, sides: 18 }, INK, [0, HEAD_HEIGHT + 0.13, 0.01]),
      column({ bottom: 0.215, height: 0.05, sides: 18 }, GOLD, [0, HEAD_HEIGHT + 0.15, 0.01]),
      column({ bottom: 0.21, top: 0.185, height: 0.13, sides: 18 }, INK, [0, HEAD_HEIGHT + 0.19, 0.01]),
    ].map((part) => tag(part, HEAD)),
  ]);
}

/** Neptune with a crown and a trident, painted silver from head to foot. */
export function createNeptune(): BufferGeometry {
  const trident: Vector = [0.44, 0, -0.24];
  const [x, , z] = trident;
  const fork = 2.02;

  const body = [
    column({ bottom: 0.235, height: 0.07, sides: 16 }, SHINE).scale(1, 1, 0.8).translate(0, 0.78, 0),
    // Cloth over one shoulder.
    limb([-0.19, 1.2, -0.06], [0.14, 0.84, -0.17], 0.055, SHINE, 7),
    limb([-0.19, 1.22, 0.05], [0.14, 0.84, 0.17], 0.055, SHINE, 7),
    limb([0.2, SHOULDER, 0], [0.4, 1.03, -0.06], 0.064, SILVER, 8),
    limb([0.4, 1.03, -0.06], [x, 1.2, z + 0.02], 0.058, SILVER, 8),
    ball(0.07, SILVER, [x, 1.22, z]),
    limb([x, 0.05, z], [x, fork, z], 0.024, SHINE, 8),
    limb([x - 0.15, fork, z], [x + 0.15, fork, z], 0.024, SHINE, 8),
    ...[-0.15, 0, 0.15].flatMap((side) => [
      limb([x + side, fork, z], [x + side, fork + (side === 0 ? 0.34 : 0.26), z], 0.021, SHINE, 7),
      ball(0.042, SHINE, [x + side, fork + (side === 0 ? 0.36 : 0.28), z], [0.8, 1.5, 0.8]),
    ]),
  ];

  const face = [
    limb([0, NECK - 0.06, 0], [0, NECK + 0.08, 0], 0.07, SILVER, 8),
    ball(0.21, SILVER, [0, HEAD_HEIGHT, 0], [0.97, 1.02, 0.95]),
    ball(0.036, SILVER, [0, HEAD_HEIGHT - 0.025, -0.205]),
    ball(0.222, SHADE, [0, HEAD_HEIGHT + 0.045, 0.045], [1, 0.9, 0.95]),
    // Beard in waves.
    ...[[0, -0.16, -0.14, 0.11], [-0.1, -0.12, -0.12, 0.08], [0.1, -0.12, -0.12, 0.08], [0, -0.28, -0.14, 0.085], [0, -0.37, -0.13, 0.055]].map(([dx, dy, dz, radius]) =>
      ball(radius, SHADE, [dx, HEAD_HEIGHT + dy, dz], [1, 1.1, 0.8])),
    ...[-1, 1].flatMap((side) => [
      ball(0.03, "#48515f", [side * 0.075, HEAD_HEIGHT + 0.02, -0.187], [0.75, 1.25, 0.45]),
      limb([side * 0.035, HEAD_HEIGHT + 0.085, -0.195], [side * 0.12, HEAD_HEIGHT + 0.095, -0.165], 0.016, SHADE, 5),
      limb([side * 0.015, HEAD_HEIGHT - 0.075, -0.21], [side * 0.11, HEAD_HEIGHT - 0.095, -0.175], 0.024, SHADE, 6),
    ]),
    column({ bottom: 0.2, top: 0.215, height: 0.07, sides: 16 }, SHINE, [0, HEAD_HEIGHT + 0.15, 0.01]),
    ...Array.from({ length: 7 }, (_, i): BufferGeometry[] => {
      const angle = (i / 7) * Math.PI * 2 - Math.PI / 2;
      const [dx, dz] = [Math.cos(angle) * 0.205, Math.sin(angle) * 0.205 + 0.01];

      return [
        column({ bottom: 0.045, top: 0.006, height: 0.14, sides: 5 }, SHINE, [dx, HEAD_HEIGHT + 0.2, dz]),
        ball(0.022, SHINE, [dx, HEAD_HEIGHT + 0.35, dz]),
      ];
    }).flat(),
  ];

  const legsOfStone = [-1, 1].flatMap((side) => {
    const index = side < 0 ? LEFT_LEG : RIGHT_LEG;

    return [
      tag(limb([side * 0.1, HIP, 0], [side * 0.1, 0.13, 0], 0.082, SILVER, 8), index),
      tag(ball(0.1, SHADE, [side * 0.1, 0.06, -0.045], [0.85, 0.6, 1.4]), index),
    ];
  });

  return join([
    torso(SHIRT_PROFILE, SHIRT),
    torso([[0.01, 0.4], [0.27, 0.41], [0.235, 0.6], [0.215, 0.82], [0.01, 0.84]], TROUSERS),
    ...legsOfStone,
    ...body.map((part) => tag(part, BODY)),
    // One hand on the hip.
    ...[
      limb([-0.2, SHOULDER, 0], [-0.43, 0.98, 0.04], 0.064, SILVER, 8),
      limb([-0.43, 0.98, 0.04], [-0.22, 0.84, -0.08], 0.058, SILVER, 8),
      ball(0.068, SILVER, [-0.21, 0.83, -0.09]),
    ].map((part) => tag(part, LEFT_ARM)),
    ...face.map((part) => tag(part, HEAD)),
  ]);
}

/** The colours that the statue is painted with where others wear clothes. */
export const NEPTUNE_PAINT = { shirt: SILVER, trousers: SHINE, hair: SHADE, skin: SILVER };

/** `motion` holds the seconds, walking (1) down to playing (-1) and bowing (-2), raised arms and droppings on the head. */
export const ARTIST_DEFORMATION: Deformation = {
  ...PERSON_DEFORMATION,
  name: "artist",

  declarations: /* glsl */ `
    attribute vec2 part;
    attribute vec4 motion;
    ${TURNS}

    void deform(inout vec3 point, inout vec3 outward) {
      float limb = part.x;
      float walking = clamp(motion.y, 0.0, 1.0);
      float playing = max(0.0, 1.0 - abs(motion.y + 1.0));
      float bow = clamp(-motion.y - 1.0, 0.0, 1.0);
      float shake = sin(motion.x * 23.0) * 0.16 * motion.z;

      if (limb > 0.5 && limb < 2.5) {
        turnX(point, outward, vec2(${HIP}, 0.0), (limb < 1.5 ? 0.5 : -0.5) * sin(motion.x * 5.4) * walking);
      } else {
        if (limb > 2.5 && limb < 3.5) {
          // The free hand of the singer.
          turnX(point, outward, vec2(${SHOULDER}, 0.0), (0.55 + 0.35 * sin(motion.x * 0.9)) * playing + 1.3 * motion.z);
          turnZ(point, outward, vec2(-0.2, ${SHOULDER}), -(0.85 + 0.45 * sin(motion.x * 1.3)) * playing - 0.7 * motion.z - 0.5 * bow + shake);
        } else if (limb > 3.5 && limb < 4.5) {
          // The one that plucks the strings.
          turnX(point, outward, vec2(${SHOULDER}, 0.0), sin(motion.x * 13.4) * 0.12 * playing + 1.5 * motion.z + shake);
        } else if (limb > 4.5 && limb < 5.5) {
          turnX(point, outward, vec2(${NECK}, 0.0), 0.3 * motion.z + 0.08 * sin(motion.x * 3.34) * playing);
          turnZ(point, outward, vec2(0.0, ${NECK}), 0.1 * sin(motion.x * 1.67) * playing);
        } else if (limb > 5.5) {
          float share = limb < 6.5 ? smoothstep(0.2, 0.3, -point.x) : clamp((0.2 - point.x) / 0.4, 0.0, 1.0);
          point.x -= (0.5 + 0.5 * sin(motion.x * 2.5)) * 0.24 * playing * share;
        }

        turnZ(point, outward, vec2(0.0, 0.5), 0.045 * sin(motion.x * 3.34) * playing);
        turnX(point, outward, vec2(${HIP}, 0.0), -0.75 * bow);
      }

      point.y += abs(cos(motion.x * 5.4)) * 0.035 * walking;
    }
  `,
};
