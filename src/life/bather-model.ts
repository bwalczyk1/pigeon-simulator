import type { BufferGeometry } from "three";
import { ball, box, column, join, limb, ring } from "../props/parts.ts";
import { type Deformation, TURNS } from "./deform.ts";
import {
  BODY,
  HEAD,
  HEAD_HEIGHT,
  head,
  HIP,
  LEFT_ARM,
  LEFT_LEG,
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
} from "./person-model.ts";

const WHITE = "#ffffff";
const INK = "#2a2733";
const DUCK = "#f7cf3c";
const BEAK = "#ef8a34";

/** Colours of trunks and swimsuits, which have to stand out from the skin and the sand. */
export const SWIMWEAR = ["#e4574c", "#f2b632", "#2f7fd0", "#3f9a57", "#7a4fc0", "#e8578f", "#27365f", "#26a69a", "#f0834a"];

/** In trunks, in a swimsuit, a child in a rubber ring, and the first two with sunglasses for the beach. */
export type BatherKind = "man" | "woman" | "child" | "baskingMan" | "baskingWoman";

/** Height of the rubber ring, which stays on the water. */
export const RING_HEIGHT = 0.86;

const bareLimbs = (): BufferGeometry[] =>
  ([-1, 1] as const).flatMap((side) => {
    const leg = side < 0 ? LEFT_LEG : RIGHT_LEG;
    const arm = side < 0 ? LEFT_ARM : RIGHT_ARM;

    return [
      tag(limb([side * 0.1, HIP, 0], [side * 0.1, 0.12, 0], 0.074, WHITE, 8), leg, SKIN),
      tag(ball(0.085, WHITE, [side * 0.1, 0.05, -0.045], [0.8, 0.55, 1.5]), leg, SKIN),
      tag(limb([side * 0.2, SHOULDER, 0], [side * 0.27, 0.86, 0], 0.056, WHITE, 8), arm, SKIN),
      tag(ball(0.066, WHITE, [side * 0.285, 0.76, 0]), arm, SKIN),
    ];
  });

/** Everything that somebody wears is painted in the colour of the shirt. */
const man = (): BufferGeometry[] => [
  torso(SHIRT_PROFILE, SKIN),
  torso([[0.01, 0.62], [0.208, 0.63], [0.218, 0.74], [0.222, 0.86], [0.01, 0.87]], SHIRT),
  ...[LEFT_LEG, RIGHT_LEG].map((leg, i) => tag(limb([i * 0.2 - 0.1, HIP, 0], [i * 0.2 - 0.1, 0.56, 0], 0.096, WHITE, 8), leg, SHIRT)),
  ...bareLimbs(),
  ...head(),
  ...shortHair(),
];

const woman = (): BufferGeometry[] => [
  torso([[0.01, 0.64], [0.19, 0.66], [0.205, 0.78], [0.16, 0.95], [0.18, 1.08], [0.165, 1.2], [0.09, 1.31], [0.01, 1.33]], SKIN),
  torso([[0.01, 0.62], [0.2, 0.65], [0.214, 0.78], [0.169, 0.95], [0.19, 1.08], [0.176, 1.15], [0.01, 1.16]], SHIRT),
  ...[-1, 1].map((side) => tag(limb([side * 0.1, 1.12, -0.115], [side * 0.1, 1.27, -0.03], 0.016, WHITE, 5), BODY, SHIRT)),
  ...bareLimbs(),
  ...head(),
  ...longHair(),
];

/** Around the waist, with the head of a duck in front. */
const rubberRing = (): BufferGeometry[] =>
  [
    ring(0.32, 0.115, DUCK, 20).rotateX(Math.PI / 2).translate(0, RING_HEIGHT, 0),
    limb([0, RING_HEIGHT + 0.02, -0.4], [0, RING_HEIGHT + 0.24, -0.46], 0.075, DUCK, 8),
    ball(0.125, DUCK, [0, RING_HEIGHT + 0.31, -0.48]),
    ball(0.075, BEAK, [0, RING_HEIGHT + 0.28, -0.61], [1.1, 0.45, 1]),
    ...[-1, 1].map((side) => ball(0.022, INK, [side * 0.075, RING_HEIGHT + 0.36, -0.575])),
  ].map((part) => tag(part, BODY));

const sunglasses = (): BufferGeometry[] =>
  [
    ...[-1, 1].map((side) => column({ bottom: 0.055, height: 0.02, sides: 12 }, INK).rotateX(-Math.PI / 2).translate(side * 0.075, HEAD_HEIGHT + 0.015, -0.2)),
    box([0.08, 0.018, 0.02], INK, [0, HEAD_HEIGHT + 0.015, -0.21]),
    ...[-1, 1].map((side) => box([0.015, 0.02, 0.2], INK, [side * 0.2, HEAD_HEIGHT + 0.01, -0.08])),
  ].map((part) => tag(part, HEAD));

const MODELS: Record<BatherKind, () => BufferGeometry[]> = {
  man,
  woman,
  child: () => [...man(), ...rubberRing()],
  baskingMan: () => [...man(), ...sunglasses()],
  baskingWoman: () => [...woman(), ...sunglasses()],
};

export const BATHER_KINDS = Object.keys(MODELS) as BatherKind[];

export const createBather = (kind: BatherKind): BufferGeometry => join(MODELS[kind]());

const legsAndArms = /* glsl */ `
  float limb = part.x;
  bool isLeg = limb > 0.5 && limb < 2.5;
  bool isArm = limb > 2.5 && limb < 4.5;
  float side = limb < 1.5 || (limb > 2.5 && limb < 3.5) ? -1.0 : 1.0;
  float raised = motion.z;
  float shake = sin(motion.x * 5.0) * 0.22 * raised;
`;

/**
 * `motion` holds the position in the stroke, steps on the ground (positive) or strokes in the water (negative), raised
 * arms and droppings on the head. The body itself is tilted by its matrix.
 */
export const SWIMMER_DEFORMATION: Deformation = {
  ...PERSON_DEFORMATION,
  name: "swimmer",

  declarations: /* glsl */ `
    attribute vec2 part;
    attribute vec4 motion;
    ${TURNS}

    void deform(inout vec3 point, inout vec3 outward) {
      ${legsAndArms}
      float steps = max(motion.y, 0.0);
      float strokes = clamp(-motion.y, 0.0, 1.0);
      // On the spot the arms lie on the water and the legs pedal slowly.
      float calm = max(0.0, 1.0 - steps) * (1.0 - strokes);

      if (isLeg) {
        float pedal = sin(motion.x) * (0.55 * steps + 0.3 * calm) + sin(motion.x * 2.5) * 0.26 * strokes;
        turnX(point, outward, vec2(${HIP}, 0.0), -side * pedal);
      } else if (isArm) {
        float spread = 1.2 * calm + 0.75 * steps * (1.0 - strokes) + 0.12 * strokes + sin(motion.x * 1.3) * 0.16 * calm;
        // Crawl: over the back to the front, and through the water to the hip again.
        float turn = mod(motion.x + (side > 0.0 ? 3.14159 : 0.0), 6.28318) * strokes;
        turnZ(point, outward, vec2(side * 0.2, ${SHOULDER}), side * (spread * (1.0 - raised) + 0.45 * raised + shake));
        turnX(point, outward, vec2(${SHOULDER}, 0.0), 2.75 * raised - turn * (1.0 - raised));
      } else if (limb > 4.5) {
        turnX(point, outward, vec2(${NECK}, 0.0), 0.35 * raised + 0.95 * strokes);
      }
    }
  `,
};

/** `motion` holds the seconds that shake raised arms, the bend of the hips, raised arms and droppings on the head. */
export const SUNBATHER_DEFORMATION: Deformation = {
  ...PERSON_DEFORMATION,
  name: "sunbather",

  declarations: /* glsl */ `
    attribute vec2 part;
    attribute vec4 motion;
    ${TURNS}

    void deform(inout vec3 point, inout vec3 outward) {
      ${legsAndArms}
      float bend = motion.y;

      if (isLeg) {
        turnX(point, outward, vec2(${HIP}, 0.0), bend);
        turnZ(point, outward, vec2(side * 0.1, ${HIP}), side * 0.09);
      } else if (isArm) {
        turnZ(point, outward, vec2(side * 0.2, ${SHOULDER}), side * (0.28 + 0.2 * raised + shake));
        turnX(point, outward, vec2(${SHOULDER}, 0.0), 2.75 * raised - 0.5 * bend * (1.0 - raised));
      } else if (limb > 4.5) {
        turnX(point, outward, vec2(${NECK}, 0.0), 0.15 * bend);
      }
    }
  `,
};
