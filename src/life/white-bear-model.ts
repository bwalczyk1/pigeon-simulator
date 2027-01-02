import type { BufferGeometry } from "three";
import { ball, box, column, join, limb, lump, ring, turnedShape, type Vector } from "../props/parts.ts";
import { type Deformation, TURNS } from "./deform.ts";
import { BODY, HEAD, LEFT_ARM, LEFT_LEG, RIGHT_ARM, RIGHT_LEG, tag } from "./person-model.ts";

/** The wooden head that the man puts on for a photograph. */
const MASK = 6;

const FUR = "#fdfaf2";
const FUR_WARM = "#f0e5d0";
const INK = "#23222c";
const SKIN = "#f0b98f";
const MOUTH = "#b8383c";
const TOOTH = "#fffdf4";

const SHOULDER = 1.3;
const NECK = 1.56;
/** Middle of the man's head and of the one that he wears. */
const MAN = 1.8;
const MASK_HEIGHT = 1.9;

/** Without its size; the head is flat enough on top to sit on it. */
export const BEAR = { height: 2.26, radius: 0.5, shoulders: 1.58, mask: { y: MASK_HEIGHT, top: 0.3, bottom: 0.37, height: 0.74 } };

const SIDES = [-1, 1] as const;

const claws = (x: number, y: number, z: number, index: number) =>
  [-0.07, 0, 0.07].map((aside) => tag(limb([x + aside, y, z], [x + aside * 1.15, y - 0.035, z - 0.06], 0.019, INK, 5), index));

/** Wool around an edge. */
const tufts = (places: Vector[], radius: number, index: number) => places.map((at) => tag(ball(radius, FUR, at), index));

function body(): BufferGeometry[] {
  const around = (count: number) => Array.from({ length: count }, (_, i) => (i / count) * Math.PI * 2);

  return [
    tag(turnedShape([[0.01, 0.34], [0.35, 0.37], [0.46, 0.58], [0.48, 0.84], [0.43, 1.14], [0.32, 1.42], [0.2, 1.55], [0.01, 1.58]], FUR, 20).scale(1, 1, 0.88), BODY),
    tag(ball(0.34, FUR_WARM, [0, 0.82, -0.13], [1, 1.2, 0.95]), BODY),
    ...tufts(around(22).map((angle): Vector => [Math.sin(angle) * 0.4, 0.43 + Math.sin(angle * 11) * 0.018, Math.cos(angle) * 0.35]), 0.078, BODY),
    ...tufts(around(16).map((angle): Vector => [Math.sin(angle) * 0.23, 1.47 + Math.sin(angle * 8) * 0.02, Math.cos(angle) * 0.21]), 0.1, BODY),
    tag(ball(0.1, FUR, [0, 0.62, 0.43]), BODY),
  ];
}

const legs = () => SIDES.flatMap((side) => {
  const index = side < 0 ? LEFT_LEG : RIGHT_LEG;

  return [
    tag(limb([side * 0.2, 0.6, 0], [side * 0.21, 0.18, 0], 0.17, FUR), index),
    tag(ball(0.2, FUR, [side * 0.21, 0.115, -0.07], [0.95, 0.58, 1.35]), index),
    ...claws(side * 0.21, 0.07, -0.3, index),
  ];
});

const arms = () => SIDES.flatMap((side) => {
  const index = side < 0 ? LEFT_ARM : RIGHT_ARM;

  return [
    tag(limb([side * 0.34, SHOULDER, 0], [side * 0.55, 0.94, -0.03], 0.145, FUR), index),
    tag(limb([side * 0.55, 0.94, -0.03], [side * 0.57, 0.72, -0.07], 0.135, FUR), index),
    tag(ball(0.155, FUR, [side * 0.57, 0.63, -0.09], [1, 0.95, 1.05]), index),
    ...claws(side * 0.57, 0.55, -0.2, index),
  ];
});

/** Carved and painted, with a friendly grin full of teeth. */
function mask(): BufferGeometry[] {
  const face = SIDES.flatMap((side) => [
    ball(0.047, INK, [side * 0.15, MASK_HEIGHT + 0.08, -0.325], [1, 1.25, 0.6]),
    ball(0.016, "#ffffff", [side * 0.15 + 0.014, MASK_HEIGHT + 0.103, -0.352]),
    ball(0.125, FUR, [side * 0.27, MASK_HEIGHT + 0.29, 0.03], [1, 1, 0.6]),
    ball(0.075, "#e0b6a2", [side * 0.27, MASK_HEIGHT + 0.285, -0.035], [1, 1, 0.5]),
    // Two long teeth, as a bear has.
    limb([side * 0.07, MASK_HEIGHT - 0.155, -0.5], [side * 0.068, MASK_HEIGHT - 0.215, -0.505], 0.018, TOOTH, 6),
  ]);

  return [
    ball(0.37, FUR, [0, MASK_HEIGHT, 0], [1.05, 0.96, 1]),
    ball(0.2, FUR_WARM, [0, MASK_HEIGHT - 0.09, -0.32], [1.08, 0.74, 1.08]),
    ball(0.14, MOUTH, [0, MASK_HEIGHT - 0.185, -0.38], [1.05, 0.55, 0.98]),
    ball(0.13, FUR_WARM, [0, MASK_HEIGHT - 0.265, -0.34], [1.05, 0.4, 1]),
    box([0.1, 0.03, 0.02], TOOTH, [0, MASK_HEIGHT - 0.172, -0.515]),
    ball(0.075, INK, [0, MASK_HEIGHT - 0.01, -0.52], [1.3, 0.85, 0.8]),
    ...face,
    ...[-0.1, 0, 0.1].map((x) => lump(0.06, FUR, [x, MASK_HEIGHT + 0.35 - Math.abs(x) * 0.3, -0.04])),
  ].map((part) => tag(part, MASK));
}

/** Red and tousled, because it is hot in there. */
function man(): BufferGeometry[] {
  const face = SIDES.flatMap((side) => [
    ball(0.028, INK, [side * 0.072, MAN + 0.02, -0.185], [0.75, 1.25, 0.45]),
    ball(0.045, "#e98a76", [side * 0.115, MAN - 0.055, -0.15], [1, 0.7, 0.5]),
    ball(0.045, SKIN, [side * 0.2, MAN, 0.01], [0.6, 1, 0.8]),
    limb([side * 0.01, MAN - 0.07, -0.205], [side * 0.11, MAN - 0.1, -0.165], 0.024, "#6a4a30", 6),
  ]);

  return [
    limb([0, NECK - 0.06, 0], [0, MAN - 0.12, 0], 0.075, SKIN, 8),
    ball(0.205, SKIN, [0, MAN, 0], [0.97, 1.02, 0.95]),
    ball(0.034, "#e98a76", [0, MAN - 0.03, -0.2]),
    ball(0.21, "#6a4a30", [0, MAN + 0.05, 0.045], [0.98, 0.88, 0.92]),
    ...[[-0.1, 0.2, -0.05], [0.03, 0.24, -0.02], [0.12, 0.19, 0.02], [-0.02, 0.22, 0.1]].map(([x, y, z]) => lump(0.055, "#6a4a30", [x, MAN + y, z])),
    ...face,
  ].map((part) => tag(part, HEAD));
}

/** A big clumsy man in a white sheepskin, looking to -z. */
export const createWhiteBear = (): BufferGeometry => join([...body(), ...legs(), ...arms(), ...mask(), ...man()]);

/** `motion` holds the time, an arm around somebody while the other one waves, how far the head is off, and droppings on it. */
export const BEAR_DEFORMATION: Deformation = {
  name: "white-bear",

  declarations: /* glsl */ `
    attribute vec2 part;
    attribute vec4 motion;
    ${TURNS}

    void deform(inout vec3 point, inout vec3 outward) {
      float limb = part.x;
      float cuddle = motion.y * (1.0 - motion.z);
      float off = motion.z;
      float sway = sin(motion.x * 1.7) * 0.035;

      if (limb > 2.5 && limb < 4.5) {
        float side = limb < 3.5 ? -1.0 : 1.0;
        float wave = side > 0.0 ? 1.9 + sin(motion.x * 7.0) * 0.28 : 0.72;
        // Both hands hold the head in front of the belly, or pull it up.
        turnZ(point, outward, vec2(side * 0.34, ${SHOULDER}), side * (wave * cuddle - 0.3 * off));
        turnX(point, outward, vec2(${SHOULDER}, 0.0), 0.95 * off + 1.1 * sin(off * 3.14159) - 0.18 * cuddle * step(side, 0.0));
      } else if (limb > 5.5) {
        turnZ(point, outward, vec2(0.0, ${NECK}), sway + 0.12 * cuddle);
        float carried = smoothstep(0.4, 1.0, off);
        point += vec3(0.0, sin(off * 3.14159) * 0.45 - 0.98 * carried, -0.66 * carried);
      } else if (limb > 4.5) {
        // Shakes his head about what he has seen.
        float shake = sin(motion.x * 8.0) * 0.28 * smoothstep(0.7, 1.0, off);
        float s = sin(shake);
        float c = cos(shake);
        point.xz = mat2(c, s, -s, c) * point.xz;
        outward.xz = mat2(c, s, -s, c) * outward.xz;
      }

      point.x += sway * smoothstep(0.3, 1.6, point.y) * step(limb, 5.5);
    }
  `,

  fragmentDeclarations: /* glsl */ `
    varying vec4 dropping;
  `,

  colorDeclarations: /* glsl */ `
    varying vec4 dropping;
  `,

  color: /* glsl */ `
    dropping = vec4(position, part.x > 5.5 ? motion.w : 0.0);
  `,

  // Darker than the fur, or nobody would see it.
  fragmentColor: /* glsl */ `
    float around = atan(dropping.x, dropping.z);
    float drip = ${MASK_HEIGHT + 0.16} + 0.08 * sin(around * 5.0) + 0.05 * sin(around * 13.0);
    float covered = step(mix(3.0, drip, dropping.w), dropping.y);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.68, 0.5), covered);
  `,
};

/** Height of its lens, and where its lamp flashes, seen from the ground between its legs. */
export const CAMERA = { lens: 1.36, lamp: [0.42, 1.86, 0] as Vector };

/** Old wooden camera with bellows on three legs, and a lamp for the flash; it looks to -z. */
export function createOldCamera(): BufferGeometry {
  const [wood, brass, leather] = ["#8a4f2a", "#e2b84a", "#33303a"];
  const { lens, lamp } = CAMERA;
  const [x, y, z] = lamp;

  return join([
    ...[0, 1, 2].map((i) => {
      const angle = (i / 3) * Math.PI * 2 + Math.PI;

      return limb([0, lens - 0.2, 0], [Math.sin(angle) * 0.42, 0.02, Math.cos(angle) * 0.42], 0.025, "#b07a48", 6);
    }),
    column({ bottom: 0.09, height: 0.05, sides: 10 }, brass, [0, lens - 0.22, 0]),
    box([0.36, 0.36, 0.2], wood, [0, lens - 0.17, 0.1]),
    ...[0, 1, 2, 3].map((i) => box([0.31 - i * 0.03, 0.31 - i * 0.03, 0.05], i % 2 === 0 ? leather : "#4a4654", [0, lens - 0.145 + i * 0.015, -0.03 - i * 0.05])),
    box([0.24, 0.24, 0.04], wood, [0, lens - 0.12, -0.24]),
    column({ bottom: 0.065, height: 0.1, sides: 14 }, brass).rotateX(-Math.PI / 2).translate(0, lens, -0.26),
    column({ bottom: 0.05, height: 0.012, sides: 14 }, "#2b3346").rotateX(-Math.PI / 2).translate(0, lens, -0.36),
    // The cloth under which the photographer hides.
    ball(0.25, leather, [0, lens + 0.02, 0.26], [0.95, 0.95, 0.7]),
    limb([0.2, lens - 0.02, 0.1], [x, y - 0.05, z], 0.016, brass, 6),
    column({ bottom: 0.05, top: 0.17, height: 0.1, sides: 14 }, "#d8dde6", [x, y - 0.05, z]),
    ring(0.17, 0.014, brass, 16).rotateX(Math.PI / 2).translate(x, y + 0.05, z),
  ]);
}
