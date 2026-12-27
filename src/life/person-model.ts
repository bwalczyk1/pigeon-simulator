import { BufferAttribute, type BufferGeometry } from "three";
import { ball, box, column, join, limb, ring, turnedShape, type Vector } from "../props/parts.ts";
import { type Deformation, TURNS } from "./deform.ts";
import type { MealKind } from "./meals.ts";

/** What moves together, matching the numbers in the shader. */
export const BODY = 0;
const LEFT_LEG = 1;
const RIGHT_LEG = 2;
export const LEFT_ARM = 3;
export const RIGHT_ARM = 4;
export const HEAD = 5;

/** Parts painted in the colours of the individual person; anything else keeps the colour of the model. */
const OWN = 0;
export const SHIRT = 1;
export const TROUSERS = 2;
const HAIR = 3;
export const SKIN = 4;
/** Worn in one season only, in the colour of the model. */
const WINTER_ONLY = 5;
const SUMMER_ONLY = 6;
/** Hats and scarves in the colour of the trousers, and the long part of a coat in that of the shirt. */
const WINTER_KNIT = 7;
const WINTER_COAT = 8;

const WHITE = "#ffffff";
const INK = "#2a2733";
const SHOE = "#4a4350";
export const HIP = 0.74;
export const SHOULDER = 1.2;
export const NECK = 1.3;
export const HEAD_HEIGHT = 1.51;

/** The eaters have something in their hands, and so has the seller; somebody "robbed" or an "emptySeller" has nothing left. */
export type PersonKind =
  | "stroller"
  | "lady"
  | "tourist"
  | "robbed"
  | "snacker"
  | "waffleEater"
  | "iceCreamEater"
  | "friesEater"
  | "cornSeller"
  | "emptySeller";

/** What falls or is taken from their hands. */
export const SNACKS: Partial<Record<PersonKind, MealKind>> = {
  snacker: "pretzel",
  waffleEater: "waffle",
  iceCreamEater: "iceCream",
  friesEater: "fries",
  cornSeller: "corn",
};

/** Where somebody holds the snack, relative to the feet. */
export const SNACK_PLACE: Vector = [0.17, 1.08, -0.32];

export function tag(geometry: BufferGeometry, limbIndex: number, slot = OWN): BufferGeometry {
  const { count } = geometry.attributes.position;
  const parts = Float32Array.from({ length: count * 2 }, (_, index) => (index % 2 === 0 ? limbIndex : slot));
  geometry.setAttribute("part", new BufferAttribute(parts, 2));

  return geometry;
}

export function legs(slot: number, radius: number): BufferGeometry[] {
  return [-1, 1].flatMap((side) => {
    const index = side < 0 ? LEFT_LEG : RIGHT_LEG;

    return [
      tag(limb([side * 0.1, HIP, 0], [side * 0.1, 0.13, 0], radius, WHITE, 8), index, slot),
      tag(ball(0.1, SHOE, [side * 0.1, 0.06, -0.045], [0.85, 0.6, 1.4]), index),
    ];
  });
}

function arm(side: -1 | 1): BufferGeometry[] {
  const index = side < 0 ? LEFT_ARM : RIGHT_ARM;

  return [
    tag(limb([side * 0.2, SHOULDER, 0], [side * 0.27, 0.86, 0], 0.062, WHITE, 8), index, SHIRT),
    tag(ball(0.068, WHITE, [side * 0.285, 0.76, 0]), index, SKIN),
  ];
}

/** Forearm in front of the chest, holding something to eat, which is made around the origin. */
function snackingArm(snack: BufferGeometry[]): BufferGeometry[] {
  const [x, y, z] = SNACK_PLACE;

  return [
    tag(limb([0.2, SHOULDER, 0], [0.29, 0.94, -0.04], 0.062, WHITE, 8), BODY, SHIRT),
    tag(limb([0.29, 0.94, -0.04], [x + 0.03, y - 0.05, z + 0.09], 0.055, WHITE, 8), BODY, SHIRT),
    tag(ball(0.066, WHITE, [x + 0.01, y - 0.03, z + 0.05]), BODY, SKIN),
    ...snack.map((part) => tag(part.translate(x, y + 0.05, z), BODY)),
  ];
}

const pretzel = () => [ring(0.085, 0.034, "#d98d3c", 14), ring(0.085, 0.014, "#f3dba4", 14).translate(0, 0.005, -0.026)];

/** Waffle with whipped cream and a strawberry. */
const waffle = () => [
  box([0.2, 0.03, 0.24], "#d9984a", [0, 0, 0]),
  ...[-0.05, 0.05].map((at) => box([0.205, 0.012, 0.02], "#b87832", [0, 0.022, at])),
  ball(0.075, "#fffaf2", [0, 0.055, 0.02], [1.1, 0.7, 1.2]),
  ball(0.05, "#fffaf2", [0.02, 0.1, 0.03]),
  ball(0.03, "#e23b3b", [0.02, 0.145, 0.02]),
];

const iceCream = () => [
  column({ bottom: 0.008, top: 0.05, height: 0.16, sides: 10 }, "#dba25a", [0, -0.05, 0]),
  ball(0.062, "#fbe3ea", [0, 0.14, 0]),
  ball(0.052, "#8a5a3c", [0.01, 0.215, 0]),
];

const fries = () => [
  column({ bottom: 0.045, top: 0.075, height: 0.12, sides: 8 }, "#e5433a", [0, -0.04, 0]),
  ...Array.from({ length: 11 }, (_, i) => {
    const angle = i * 2.4;
    const [x, z] = [Math.cos(angle) * 0.045, Math.sin(angle) * 0.045];

    return limb([x * 0.7, 0.03, z * 0.7], [x * 1.3, 0.14 + (i % 3) * 0.02, z * 1.3], 0.011, i % 2 === 0 ? "#f7cf57" : "#f1bd3c", 4);
  }),
];

/** Cob standing on a stick, with its leaves folded down. */
const cob = () => [
  limb([0, -0.09, 0], [0, 0.04, 0], 0.012, "#c79a5b", 5),
  ball(0.05, "#ffc928", [0, 0.13, 0], [0.92, 2.1, 0.92]),
  ...[0.05, 0.09, 0.13, 0.17, 0.205].map((height, i) => ring([0.041, 0.047, 0.049, 0.045, 0.036][i], 0.006, "#eda51c", 10).rotateX(Math.PI / 2).translate(0, height, 0)),
  ...[0, 1, 2].map((i) => ball(0.04, "#7dbb48", [Math.cos(i * 2.1) * 0.04, 0.03, Math.sin(i * 2.1) * 0.04], [0.6, 1.15, 0.6])),
];

const TRAY: Vector = [0, 0.86, -0.36];

/** Tray that hangs from the neck, full of cobs. */
function cornTray(): BufferGeometry[] {
  const [x, y, z] = TRAY;

  const cobs = Array.from({ length: 6 }, (_, i) => {
    const at: Vector = [x + ((i % 3) - 1) * 0.125 - 0.02, y + 0.12, z + (i < 3 ? -0.06 : 0.06)];

    return ball(0.047, i % 2 === 0 ? "#ffc928" : "#ffd75a", at, [0.95, 1.7, 0.95]);
  });

  return [
    box([0.43, 0.13, 0.29], "#e4574c", TRAY),
    box([0.45, 0.03, 0.31], "#fffaf0", [x, y + 0.13, z]),
    box([0.36, 0.05, 0.02], "#fffaf0", [x, y + 0.04, z - 0.15]),
    ...cobs,
    ...[-1, 1].map((side) => limb([side * 0.1, SHOULDER + 0.1, -0.02], [side * 0.19, y + 0.14, z + 0.1], 0.016, "#fffaf0", 5)),
  ].map((part) => tag(part, BODY));
}

/** Somebody in a cap with a snack in one hand. */
const eater = (snack: BufferGeometry[]) => [
  torso(SHIRT_PROFILE, SHIRT),
  ...legs(TROUSERS, 0.088),
  ...arm(-1),
  ...snackingArm(snack),
  ...head(),
  ...shortHair(),
];

export function torso(profile: [number, number][], slot: number): BufferGeometry {
  return tag(turnedShape(profile, WHITE, 14).scale(1, 1, 0.76), BODY, slot);
}

export const SHIRT_PROFILE: [number, number][] = [
  [0.01, 0.68], [0.19, 0.69], [0.205, 0.82], [0.215, 1.02], [0.19, 1.2], [0.1, 1.31], [0.01, 1.33],
];

/** Big round head with a friendly face, turned to -z. */
export function head(): BufferGeometry[] {
  const face = [-1, 1].flatMap((side) => [
    tag(ball(0.03, INK, [side * 0.075, HEAD_HEIGHT + 0.015, -0.187], [0.75, 1.25, 0.45]), HEAD),
    tag(ball(0.045, WHITE, [side * 0.205, HEAD_HEIGHT - 0.01, 0.01], [0.6, 1, 0.8]), HEAD, SKIN),
  ]);

  return [
    tag(limb([0, NECK - 0.06, 0], [0, NECK + 0.08, 0], 0.07, WHITE, 8), HEAD, SKIN),
    tag(ball(0.21, WHITE, [0, HEAD_HEIGHT, 0], [0.97, 1.02, 0.95]), HEAD, SKIN),
    tag(ball(0.032, WHITE, [0, HEAD_HEIGHT - 0.035, -0.205]), HEAD, SKIN),
    ...face,
  ];
}

/** Hair covering the top and the back of the head. */
export function shortHair(): BufferGeometry[] {
  return [tag(ball(0.222, WHITE, [0, HEAD_HEIGHT + 0.05, 0.035], [0.98, 0.9, 0.95]), HEAD, HAIR)];
}

function longHair(): BufferGeometry[] {
  return [
    ...shortHair(),
    tag(ball(0.2, WHITE, [0, HEAD_HEIGHT - 0.12, 0.085], [0.98, 1.25, 0.62]), HEAD, HAIR),
    tag(ball(0.075, WHITE, [0, HEAD_HEIGHT + 0.25, 0.06]), HEAD, HAIR),
  ];
}

function strawHat(): BufferGeometry[] {
  return [
    tag(column({ bottom: 0.36, height: 0.025, sides: 18 }, "#f0d28c", [0, HEAD_HEIGHT + 0.12, 0.01]), HEAD, SUMMER_ONLY),
    tag(column({ bottom: 0.215, top: 0.18, height: 0.06, sides: 18 }, "#d8574a", [0, HEAD_HEIGHT + 0.14, 0.01]), HEAD, SUMMER_ONLY),
    tag(column({ bottom: 0.2, top: 0.16, height: 0.09, sides: 18 }, "#f0d28c", [0, HEAD_HEIGHT + 0.19, 0.01]), HEAD, SUMMER_ONLY),
  ];
}

/** Woolly hat with a bobble, a scarf and a coat over the hips; the shader makes everything thicker. */
function winterClothes(): BufferGeometry[] {
  return [
    tag(turnedShape([[0.2, 0.56], [0.255, 0.57], [0.245, 0.72], [0.235, 0.9], [0.2, 0.92]], WHITE, 14).scale(1, 1, 0.8), BODY, WINTER_COAT),
    tag(ring(0.24, 0.022, "#f4f1e8", 18).rotateX(Math.PI / 2).scale(1.04, 1, 0.84).translate(0, 0.575, 0), BODY, WINTER_ONLY),
    tag(ball(0.234, WHITE, [0, HEAD_HEIGHT + 0.075, 0.02], [0.99, 0.86, 0.98]), HEAD, WINTER_KNIT),
    tag(ring(0.205, 0.04, "#f4f1e8", 16).rotateX(Math.PI / 2 - 0.12).translate(0, HEAD_HEIGHT + 0.07, 0.005), HEAD, WINTER_ONLY),
    tag(ball(0.07, "#f4f1e8", [0, HEAD_HEIGHT + 0.3, 0.02]), HEAD, WINTER_ONLY),
    tag(ring(0.125, 0.055, WHITE, 14).rotateX(Math.PI / 2).translate(0, NECK + 0.01, 0), BODY, WINTER_KNIT),
    tag(limb([0.07, NECK - 0.02, -0.13], [0.09, 1.02, -0.185], 0.045, WHITE, 6), BODY, WINTER_KNIT),
  ];
}

function cap(): BufferGeometry[] {
  return [
    tag(ball(0.224, WHITE, [0, HEAD_HEIGHT + 0.07, 0.01], [0.98, 0.78, 0.98]), HEAD, TROUSERS),
    tag(ball(0.16, WHITE, [0, HEAD_HEIGHT + 0.09, -0.2], [1, 0.14, 0.9]), HEAD, TROUSERS),
  ];
}

const MODELS: Record<PersonKind, () => BufferGeometry[]> = {
  stroller: () => [torso(SHIRT_PROFILE, SHIRT), ...legs(TROUSERS, 0.088), ...arm(-1), ...arm(1), ...head(), ...shortHair()],

  lady: () => [
    torso([[0.01, 0.42], [0.3, 0.43], [0.25, 0.62], [0.17, 0.92], [0.185, 1.06], [0.165, 1.2], [0.09, 1.31], [0.01, 1.33]], SHIRT),
    ...legs(SKIN, 0.065),
    ...arm(-1),
    ...arm(1),
    ...head(),
    ...longHair(),
  ],

  tourist: () => [
    torso(SHIRT_PROFILE, SHIRT),
    ...legs(TROUSERS, 0.088),
    ...arm(-1),
    ...arm(1),
    ...head(),
    ...shortHair(),
    ...strawHat(),
    tag(ball(0.2, "#3f7f8c", [0, 1.02, 0.23], [0.95, 1.2, 0.62]), BODY),
    tag(ball(0.12, "#e8b23f", [0, 0.92, 0.34], [1, 0.8, 0.5]), BODY),
    tag(box([0.15, 0.1, 0.06], INK, [0, 0.96, -0.18]), BODY),
    tag(column({ bottom: 0.036, height: 0.05, sides: 12 }, "#7f8aa0").rotateX(-Math.PI / 2).translate(0, 1.01, -0.2), BODY),
  ],

  snacker: () => [...eater(pretzel()), ...cap()],
  waffleEater: () => [...eater(waffle()), ...cap()],
  iceCreamEater: () => [...eater(iceCream()), ...cap()],
  friesEater: () => [...eater(fries()), ...cap()],

  cornSeller: () => [
    torso(SHIRT_PROFILE, SHIRT),
    ...legs(TROUSERS, 0.088),
    ...arm(-1),
    ...snackingArm(cob()),
    ...head(),
    ...shortHair(),
    ...strawHat(),
    ...cornTray(),
  ],

  emptySeller: () => [torso(SHIRT_PROFILE, SHIRT), ...legs(TROUSERS, 0.088), ...arm(-1), ...arm(1), ...head(), ...shortHair(), ...strawHat(), ...cornTray()],

  robbed: () => [
    torso(SHIRT_PROFILE, SHIRT),
    ...legs(TROUSERS, 0.088),
    ...arm(-1),
    ...arm(1),
    ...head(),
    ...shortHair(),
    ...cap(),
  ],
};

export const PERSON_MODELS = Object.keys(MODELS) as PersonKind[];

export function createPerson(kind: PersonKind): BufferGeometry {
  return join([...MODELS[kind](), ...winterClothes()]);
}

/** `motion` holds the position in the stride, the amount of walking, raised arms and droppings on the head. */
export const PERSON_DEFORMATION: Deformation = {
  name: "person",

  declarations: /* glsl */ `
    attribute vec2 part;
    attribute vec4 motion;
    ${TURNS}

    void deform(inout vec3 point, inout vec3 outward) {
      float limb = part.x;
      bool isWinterly = part.y > 6.5 || (part.y > 4.5 && part.y < 5.5);
      bool isSummery = part.y > 5.5 && part.y < 6.5;

      if (winter > 0.5 ? isSummery : isWinterly) {
        // Out of sight below the ground, in a single point.
        point = vec3(0.0, -2.0, 0.0);

        return;
      }

      // Padded jackets.
      if (winter > 0.5 && part.y > 0.5 && part.y < 1.5) {
        point += normalize(outward) * 0.03;
      }

      float stride = sin(motion.x) * 0.62 * motion.y;
      float shake = sin(motion.x * 5.0) * 0.22 * motion.z;

      if (limb > 0.5 && limb < 2.5) {
        turnX(point, outward, vec2(${HIP}, 0.0), limb < 1.5 ? stride : -stride);
      } else if (limb > 2.5 && limb < 4.5) {
        float side = limb < 3.5 ? -1.0 : 1.0;
        turnZ(point, outward, vec2(side * 0.2, ${SHOULDER}), side * (0.45 * motion.z + shake));
        turnX(point, outward, vec2(${SHOULDER}, 0.0), side * stride * 0.85 * (1.0 - motion.z) + 2.75 * motion.z);
      } else if (limb > 4.5) {
        turnX(point, outward, vec2(${NECK}, 0.0), 0.35 * motion.z + sin(motion.x * 2.0) * 0.03 * motion.y);
      }

      point.y += abs(cos(motion.x)) * 0.035 * motion.y;
    }
  `,

  fragmentDeclarations: /* glsl */ `
    varying vec4 dropping;
  `,

  colorDeclarations: /* glsl */ `
    attribute vec3 shirt;
    attribute vec3 trousers;
    attribute vec3 hair;
    attribute vec3 skin;
    varying vec4 dropping;
  `,

  color: /* glsl */ `
    float slot = part.y;
    vColor.rgb *= slot < 0.5 ? vec3(1.0) : slot < 1.5 ? shirt : slot < 2.5 ? trousers : slot < 3.5 ? hair : slot < 4.5 ? skin : slot < 6.5 ? vec3(1.0) : slot < 7.5 ? trousers : shirt;

    // Gloves, and tights instead of bare legs.
    if (winter > 0.5 && slot > 3.5 && slot < 4.5 && part.x > 0.5 && part.x < 4.5) {
      vColor.rgb = part.x > 2.5 ? trousers : vec3(0.035, 0.032, 0.05);
    }

    dropping = vec4(position, part.x > 4.5 ? motion.w : 0.0);
  `,

  fragmentColor: /* glsl */ `
    float around = atan(dropping.x, dropping.z);
    float drip = ${HEAD_HEIGHT + 0.06} + 0.07 * sin(around * 5.0) + 0.04 * sin(around * 13.0);
    float covered = step(mix(2.1, drip, dropping.w), dropping.y);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 0.88), covered);
  `,
};
