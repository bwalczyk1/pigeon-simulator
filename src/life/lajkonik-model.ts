import type { BufferGeometry } from "three";
import { ball, box, column, hull, join, limb, type Outline, ring, turnedShape, type Vector } from "../props/parts.ts";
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

const LEFT_LEG = 1;
const RIGHT_LEG = 2;
const HORSE_HEAD = 6;

const WHITE = "#ffffff";
const CREAM = "#f6efe0";
const GOLD = "#f0b93a";
const RED = "#c9252f";
const DARK_RED = "#7c1f2c";
const PURPLE = "#8d2a86";
const BLUE = "#bfe0f2";
const ORANGE = "#e0713a";
const INK = "#2a2733";
const BEARD = "#241f22";
const FACE = "#e2b08a";
const WOOD = "#8a5a35";
const NAVY = "#24345c";

/** Side views have their front at negative x and are turned to -z afterwards. */
const side = (outline: Outline, width: number, color: string) => hull(outline, width, 0.03, color).rotateY(-Math.PI / 2);

/** Half a ring that is open to the top. */
function crescent([x, y, z]: Vector, size: number): BufferGeometry[] {
  return [-1, 1].flatMap((end) => [
    limb([x, y, z], [x + end * size * 0.8, y + size * 0.55, z], size * 0.17, GOLD, 6),
    limb([x + end * size * 0.8, y + size * 0.55, z], [x + end * size * 0.62, y + size * 1.35, z], size * 0.12, GOLD, 6),
  ]);
}

/** Pointed hat with stripes, a soft brim and a crescent on top. */
function pointedHat(brim: string, stripe: string, height: number): BufferGeometry[] {
  const bottom = HEAD_HEIGHT + 0.14;
  const widthAt = (share: number) => 0.2 * (1 - share) + 0.018;

  return [
    ring(0.2, 0.075, brim, 16).rotateX(Math.PI / 2).translate(0, bottom, 0),
    ...Array.from({ length: 5 }, (_, i) =>
      column({ bottom: widthAt(i / 5), top: widthAt((i + 1) / 5), height: height / 5, sides: 14 }, i % 2 === 0 ? CREAM : stripe, [0, bottom + 0.03 + (i * height) / 5, 0])),
    ...crescent([0, bottom + height + 0.05, 0], 0.075),
  ];
}

/** Lajkonik: a bearded rider in Tatar robes, who carries his small white horse around the hips. */
export function createLajkonik(): BufferGeometry {
  const cloth: Outline = [[-0.66, 0.3], [-0.74, 0.72], [-0.64, 1], [-0.34, 1.05], [0.24, 1], [0.66, 0.95], [0.86, 0.74], [0.92, 0.3]];
  const cape: Outline = [[-0.02, 1.22], [0.3, 1.12], [0.74, 0.96], [1.06, 0.56], [1.02, 0.46], [0.5, 0.62], [0.12, 0.78]];

  const swirls = [-1, 1].flatMap((end) => [
    ring(0.15, 0.02, WHITE, 16).rotateY(Math.PI / 2).translate(end * 0.325, 0.68, -0.4),
    ring(0.075, 0.018, BLUE, 12).rotateY(Math.PI / 2).translate(end * 0.33, 0.7, -0.38),
    ring(0.1, 0.018, BLUE, 14).rotateY(Math.PI / 2).translate(end * 0.325, 0.52, -0.02),
    ring(0.09, 0.018, WHITE, 14).rotateY(Math.PI / 2).translate(end * 0.325, 0.5, 0.34),
    ...[-0.52, -0.2, 0.12, 0.44, 0.74].map((z) => ball(0.032, GOLD, [end * 0.33, 0.39, z], [0.5, 1, 1])),
    ring(0.09, 0.018, BLUE, 12).translate(end * 0.13, 0.66, -0.735),
  ]);

  const horse = [
    limb([0, 0.92, -0.6], [0, 1.36, -0.86], 0.135, CREAM, 10),
    ball(0.14, CREAM, [0, 1.46, -0.92], [0.82, 1, 1.1]),
    limb([0, 1.44, -0.96], [0, 1.28, -1.22], 0.085, CREAM, 9),
    ball(0.088, "#d9b9ae", [0, 1.265, -1.25], [0.9, 0.85, 0.8]),
    ...[-1, 1].flatMap((end) => [
      limb([end * 0.06, 1.56, -0.88], [end * 0.085, 1.68, -0.87], 0.03, CREAM, 6),
      ball(0.026, INK, [end * 0.112, 1.48, -1], [0.6, 1.1, 1]),
      limb([end * 0.095, 1.52, -0.93], [end * 0.085, 1.31, -1.17], 0.013, RED, 5),
      ball(0.045, GOLD, [end * 0.12, 0.98, -0.73], [1, 1, 0.5]),
    ]),
    ring(0.096, 0.016, RED, 12).rotateX(-0.55).translate(0, 1.36, -1.11),
    ball(0.055, GOLD, [0, 0.92, -0.77], [1, 1, 0.5]),
    // Ostrich feathers.
    ...([[0, 1.72, -0.86, 0.1], [0, 1.88, -0.82, 0.17], [0.13, 1.94, -0.9, 0.13], [-0.13, 1.94, -0.9, 0.13], [0, 2.05, -0.88, 0.17], [0, 1.96, -1.05, 0.13], [0.11, 2.08, -0.76, 0.11], [-0.11, 2.08, -0.76, 0.11], [0, 2.18, -0.98, 0.1]] as const)
      .map(([x, y, z, radius]) => ball(radius, WHITE, [x, y, z], [1, 0.92, 1])),
    // Mane.
    ...[0, 1, 2, 3].map((i) => ball(0.075, WHITE, [0, 1.04 + i * 0.12, -0.52 - i * 0.075], [0.5, 1.1, 1])),
  ];

  const rider = [
    turnedShape(SHIRT_PROFILE, RED, 14).scale(1, 1, 0.8),
    column({ bottom: 0.215, height: 0.07, sides: 14 }, GOLD, [0, 0.98, 0]).scale(1, 1, 0.82),
    ball(0.24, PURPLE, [0, 1.2, 0.08], [1.12, 0.5, 0.75]),
    ...[-1, 1].map((end) => limb([end * 0.09, 1.28, -0.13], [end * 0.12, 1.02, -0.18], 0.02, GOLD, 5)),
    // The left hand holds the reins.
    limb([-0.21, SHOULDER, 0], [-0.3, 0.98, -0.16], 0.068, RED, 8),
    limb([-0.3, 0.98, -0.16], [-0.16, 1.02, -0.42], 0.06, RED, 8),
    ball(0.066, WHITE, [-0.15, 1.02, -0.46]),
    limb([-0.14, 1.03, -0.48], [-0.09, 1.3, -1.08], 0.012, RED, 4),
  ];

  const mace = [
    limb([0.21, SHOULDER, 0], [0.29, 0.86, 0], 0.068, RED, 8),
    column({ bottom: 0.085, top: 0.075, height: 0.07, sides: 10 }, GOLD, [0.285, 0.83, 0]),
    ball(0.07, WHITE, [0.295, 0.76, 0]),
    limb([0.295, 0.8, 0.02], [0.3, 0.68, -0.44], 0.022, WOOD, 7),
    ball(0.115, RED, [0.3, 0.665, -0.53]),
    ball(0.035, GOLD, [0.3, 0.655, -0.645]),
  ];

  const face = [
    limb([0, NECK - 0.06, 0], [0, NECK + 0.08, 0], 0.075, FACE, 8),
    ball(0.21, FACE, [0, HEAD_HEIGHT, 0], [0.97, 1.02, 0.95]),
    ball(0.036, "#d99a78", [0, HEAD_HEIGHT - 0.02, -0.205]),
    ball(0.16, BEARD, [0, HEAD_HEIGHT - 0.17, -0.1], [1.05, 1.15, 0.8]),
    ...[-1, 1].flatMap((end) => [
      ball(0.03, INK, [end * 0.075, HEAD_HEIGHT + 0.025, -0.187], [0.75, 1.25, 0.45]),
      limb([end * 0.02, HEAD_HEIGHT - 0.065, -0.205], [end * 0.12, HEAD_HEIGHT - 0.085, -0.17], 0.024, BEARD, 6),
      limb([end * 0.04, HEAD_HEIGHT + 0.085, -0.19], [end * 0.115, HEAD_HEIGHT + 0.095, -0.165], 0.014, BEARD, 5),
    ]),
    ...pointedHat(CREAM, ORANGE, 0.5),
  ];

  const boots = [-1, 1].flatMap((end) => {
    const index = end < 0 ? LEFT_LEG : RIGHT_LEG;

    return [
      tag(limb([end * 0.1, HIP, 0], [end * 0.1, 0.13, 0], 0.085, RED, 8), index),
      tag(ball(0.1, "#a31c26", [end * 0.1, 0.06, -0.05], [0.85, 0.6, 1.5]), index),
    ];
  });

  return join([
    ...[side(cloth, 0.62, DARK_RED), side([[-0.69, 0.27], [-0.69, 0.32], [0.94, 0.32], [0.94, 0.27]], 0.66, GOLD), side(cape, 0.7, PURPLE), ...swirls, ...rider].map((part) => tag(part, BODY)),
    ...horse.map((part) => tag(part, HORSE_HEAD)),
    ...mace.map((part) => tag(part, RIGHT_ARM)),
    ...face.map((part) => tag(part, HEAD)),
    ...boots,
  ]);
}

/** Height of the tip of the hat. */
export const LAJKONIK_HEIGHT = 2.3;

/** `motion` holds the time in beats, the amount of dancing, raised arms and droppings from the top down. */
export const LAJKONIK_DEFORMATION: Deformation = {
  name: "lajkonik",

  declarations: /* glsl */ `
    attribute vec2 part;
    attribute vec4 motion;
    ${TURNS}

    void deform(inout vec3 point, inout vec3 outward) {
      float limb = part.x;
      float beat = motion.x * 3.141593;
      float dance = motion.y;
      float shake = sin(motion.x * 21.0) * 0.18 * motion.z;

      if (limb > 0.5 && limb < 2.5) {
        turnX(point, outward, vec2(${HIP}, 0.0), sin(beat) * (limb < 1.5 ? 0.75 : -0.75) * dance);
      } else {
        if (limb > 3.5 && limb < 4.5) {
          // The mace goes up and down with the music.
          turnX(point, outward, vec2(${SHOULDER}, 0.0), 1.1 + sin(beat * 0.5) * 0.75 * dance + 0.7 * motion.z + shake);
        } else if (limb > 5.5) {
          turnX(point, outward, vec2(0.95, -0.6), sin(beat + 0.6) * 0.17 * dance + 0.15 * motion.z);
        } else if (limb > 4.5) {
          turnX(point, outward, vec2(${NECK}, 0.0), 0.3 * motion.z);
          turnZ(point, outward, vec2(0.0, ${NECK}), sin(beat * 0.5) * 0.12 * dance);
        }

        turnX(point, outward, vec2(0.6, 0.0), sin(beat) * 0.1 * dance);
        turnZ(point, outward, vec2(0.0, 0.5), sin(beat * 0.5) * 0.09 * dance);
      }

      point.y += abs(sin(beat)) * 0.11 * dance;
    }
  `,

  fragmentDeclarations: "varying vec4 dropping;",
  colorDeclarations: "varying vec4 dropping;",
  color: "dropping = vec4(position, motion.w);",

  fragmentColor: /* glsl */ `
    float around = atan(dropping.x, dropping.z);
    float drip = 1.72 + 0.09 * sin(around * 5.0) + 0.05 * sin(around * 13.0);
    float covered = step(mix(2.6, drip, dropping.w), dropping.y);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 0.88), covered);
  `,
};

export type MarcherKind = "tatar" | "bearer" | "fiddler" | "drummer" | "accordionist";

/** Arm that keeps holding something instead of swinging. */
function holding(end: -1 | 1, elbow: Vector, hand: Vector): BufferGeometry[] {
  return [
    tag(limb([end * 0.2, SHOULDER, 0], elbow, 0.062, WHITE, 8), BODY, SHIRT),
    tag(limb(elbow, hand, 0.056, WHITE, 8), BODY, SHIRT),
    tag(ball(0.066, WHITE, hand), BODY, SKIN),
  ];
}

const swinging = (end: -1 | 1): BufferGeometry[] => {
  const index = end < 0 ? LEFT_ARM : RIGHT_ARM;

  return [
    tag(limb([end * 0.2, SHOULDER, 0], [end * 0.27, 0.86, 0], 0.062, WHITE, 8), index, SHIRT),
    tag(ball(0.068, WHITE, [end * 0.285, 0.76, 0]), index, SKIN),
  ];
};

/** Red cap of a man from Kraków with a peacock feather, a belt and buttons. */
function cracovian(): BufferGeometry[] {
  return [
    ...[
      column({ bottom: 0.225, height: 0.06, sides: 14 }, INK, [0, HEAD_HEIGHT + 0.09, 0.01]),
      box([0.38, 0.12, 0.38], RED, [0, HEAD_HEIGHT + 0.14, 0.01]),
      limb([0.16, HEAD_HEIGHT + 0.16, 0], [0.26, HEAD_HEIGHT + 0.46, 0.04], 0.016, "#4c8a5a", 5),
      ball(0.05, "#2f7f9a", [0.27, HEAD_HEIGHT + 0.48, 0.045], [0.8, 1.3, 0.4]),
    ].map((part) => tag(part, HEAD)),
    tag(column({ bottom: 0.222, height: 0.06, sides: 14 }, GOLD).scale(1, 1, 0.8).translate(0, 0.78, 0), BODY),
    ...[0.9, 1, 1.1].map((y) => tag(ball(0.02, RED, [0, y, -0.168]), BODY)),
  ];
}

const plain = (): BufferGeometry[] => [torso(SHIRT_PROFILE, SHIRT), ...legs(TROUSERS, 0.088), ...head(), ...shortHair()];

const MODELS: Record<MarcherKind, () => BufferGeometry[]> = {
  tatar: () => [
    torso([[0.01, 0.4], [0.27, 0.41], [0.23, 0.7], [0.215, 1.02], [0.19, 1.2], [0.1, 1.31], [0.01, 1.33]], SHIRT),
    ...legs(TROUSERS, 0.088),
    ...swinging(-1),
    ...holding(1, [0.33, 0.98, -0.06], [0.3, 1.02, -0.3]),
    ...head(),
    ...[
      ball(0.12, BEARD, [0, HEAD_HEIGHT - 0.15, -0.12], [1, 0.9, 0.7]),
      ...pointedHat(WHITE, RED, 0.42),
    ].map((part) => tag(part, HEAD)),
    ...[
      // Armour of leather plates, a golden sash, and a horsetail on a pole.
      box([0.36, 0.36, 0.05], "#3d2a24", [0, 0.88, -0.185]),
      box([0.36, 0.36, 0.05], "#3d2a24", [0, 0.88, 0.185]),
      ball(0.13, CREAM, [-0.2, 1.24, 0], [1, 0.55, 1]),
      ball(0.13, CREAM, [0.2, 1.24, 0], [1, 0.55, 1]),
      column({ bottom: 0.235, height: 0.1, sides: 14 }, GOLD).scale(1, 1, 0.82).translate(0, 0.75, 0),
      limb([0.3, 0.3, -0.33], [0.3, 2.5, -0.33], 0.022, WOOD, 7),
      ball(0.06, GOLD, [0.3, 2.52, -0.33]),
      limb([0.3, 2.44, -0.33], [0.32, 1.95, -0.28], 0.07, INK, 7),
    ].map((part) => tag(part, BODY)),
  ],

  bearer: () => [
    ...plain(),
    ...cracovian(),
    ...holding(-1, [-0.26, 0.98, -0.12], [0.06, 0.98, -0.32]),
    ...holding(1, [0.3, 1, -0.12], [0.08, 1.2, -0.32]),
    ...[
      limb([0.07, 0.72, -0.34], [0.07, 3.3, -0.34], 0.024, WOOD, 7),
      ball(0.055, GOLD, [0.07, 3.34, -0.34]),
      box([0.025, 0.85, 1.15], RED, [0.07, 2.38, 0.26]),
      box([0.035, 0.42, 0.3], WHITE, [0.07, 2.58, 0.24]),
      box([0.035, 0.14, 0.58], WHITE, [0.07, 2.76, 0.24]),
    ].map((part) => tag(part, BODY)),
  ],

  fiddler: () => [
    ...plain(),
    ...cracovian(),
    ...holding(-1, [-0.34, 1.12, -0.18], [-0.3, 1.24, -0.46]),
    ...holding(1, [0.34, 1.04, -0.14], [0.1, 1.16, -0.4]),
    ...[
      ball(0.12, "#9a4f22", [-0.1, 1.27, -0.2], [1.1, 0.35, 1.5]),
      limb([-0.14, 1.27, -0.32], [-0.29, 1.27, -0.56], 0.02, INK, 6),
      limb([0.16, 1.2, -0.44], [-0.36, 1.33, -0.24], 0.01, WOOD, 4),
    ].map((part) => tag(part, BODY)),
  ],

  drummer: () => [
    ...plain(),
    ...cracovian(),
    ...swinging(-1),
    ...swinging(1),
    ...[
      column({ bottom: 0.26, height: 0.3, sides: 16 }, RED, [0, 0.72, -0.42]),
      column({ bottom: 0.27, height: 0.03, sides: 16 }, GOLD, [0, 0.71, -0.42]),
      column({ bottom: 0.27, height: 0.03, sides: 16 }, GOLD, [0, 1, -0.42]),
      column({ bottom: 0.25, height: 0.02, sides: 16 }, CREAM, [0, 1.02, -0.42]),
      limb([-0.16, 1.28, -0.1], [0.14, 1, -0.24], 0.02, INK, 5),
    ].map((part) => tag(part, BODY)),
  ],

  accordionist: () => [
    ...plain(),
    ...cracovian(),
    ...holding(-1, [-0.36, 1, -0.08], [-0.33, 1, -0.32]),
    ...holding(1, [0.36, 1, -0.08], [0.33, 1, -0.32]),
    ...[-0.24, 0.24].map((x) => tag(box([0.09, 0.34, 0.2], x < 0 ? INK : RED, [x, 0.84, -0.32]), BODY)),
    ...Array.from({ length: 5 }, (_, i) => tag(box([0.06, 0.29, 0.17], i % 2 === 0 ? CREAM : NAVY, [-0.156 + i * 0.078, 0.865, -0.32]), BODY)),
  ],
};

/** Like everybody on the square, but what they carry reaches higher than any hat. */
export const MARCHER_DEFORMATION: Deformation = {
  ...PERSON_DEFORMATION,
  name: "marcher",
  fragmentColor: PERSON_DEFORMATION.fragmentColor!.replace("mix(2.1, drip", "mix(4.5, drip"),
};

export const createMarcher = (kind: MarcherKind): BufferGeometry => join(MODELS[kind]());
