import { BufferAttribute, type BufferGeometry } from "three";
import { ball, box, column, join, limb, lump, ring, turnedShape, type Vector } from "../props/parts.ts";
import { createCob } from "./corn-model.ts";
import { type Deformation, TURNS } from "./deform.ts";
import type { MealKind } from "./meals.ts";

/** What moves together, matching the numbers in the shader. */
export const BODY = 0;
export const LEFT_LEG = 1;
export const RIGHT_LEG = 2;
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
  | "cheeseEater"
  | "cornSeller"
  | "emptySeller"
  | "highlander"
  | "highlandWoman";

/** What falls or is taken from their hands. */
export const SNACKS: Partial<Record<PersonKind, MealKind>> = {
  snacker: "pretzel",
  waffleEater: "waffle",
  iceCreamEater: "iceCream",
  friesEater: "fries",
  cheeseEater: "oscypek",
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

/** Grilled smoked cheese in a napkin, with cranberries. */
const cheese = () => [
  box([0.15, 0.02, 0.13], "#fbf4e6", [0, 0, 0]),
  ...[-0.03, 0.035].map((x, i) => column({ bottom: 0.058, height: 0.03, sides: 12 }, i ? "#e8b252" : "#f0c668").rotateZ(0.25).translate(x, 0.03 + i * 0.02, 0)),
  ...[-0.03, 0.035].map((x, i) => ring(0.056, 0.008, "#b9702a", 12).rotateX(Math.PI / 2).rotateZ(0.25).translate(x, 0.045 + i * 0.02, 0)),
  ball(0.03, "#c22a3c", [0.01, 0.085, 0.01], [1.2, 0.6, 1.1]),
];

/** Cob on a stick. */
const cob = () => [
  limb([0, -0.1, 0], [0, 0, 0], 0.012, "#c79a5b", 5),
  createCob({ length: 0.26, radius: 0.052, rows: 10, kernels: 8, leaves: 4 }).translate(0, 0.02, 0),
];

const TRAY: Vector = [0, 0.86, -0.36];

/** Tray that hangs from the neck, full of cobs. */
function cornTray(): BufferGeometry[] {
  const [x, y, z] = TRAY;

  // They lean back, so that somebody in front of him sees them best, and leave room for his hand.
  const cobs = Array.from({ length: 5 }, (_, i) =>
    createCob({ length: 0.2, radius: 0.038, rows: 8, kernels: 6, leaves: 3 })
      .rotateY(((i * 2) % 5) * 0.2 - 0.4)
      .rotateX(0.75)
      .rotateZ((2 - i) * 0.09)
      .translate(x + i * 0.071 - 0.18, y + 0.16 + (i % 2) * 0.012, z - 0.06),
  );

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

export function longHair(): BufferGeometry[] {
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

/** Black felt hat with shells around it and the feather of an eagle. */
function highlandHat(): BufferGeometry[] {
  const shells = Array.from({ length: 12 }, (_, i) => {
    const angle = (i / 12) * Math.PI * 2;

    return lump(0.022, "#fbf6ea", [Math.cos(angle) * 0.214, HEAD_HEIGHT + 0.168, 0.01 + Math.sin(angle) * 0.214]);
  });

  return [
    column({ bottom: 0.335, top: 0.32, height: 0.03, sides: 20 }, "#25232d", [0, HEAD_HEIGHT + 0.115, 0.01]),
    column({ bottom: 0.215, top: 0.15, height: 0.16, sides: 18 }, "#25232d", [0, HEAD_HEIGHT + 0.14, 0.01]),
    column({ bottom: 0.217, top: 0.207, height: 0.035, sides: 18 }, "#b8323a", [0, HEAD_HEIGHT + 0.15, 0.01]),
    ...shells,
    limb([0.19, HEAD_HEIGHT + 0.16, 0.04], [0.29, HEAD_HEIGHT + 0.37, 0.17], 0.017, "#f4efe4", 5),
    limb([0.262, HEAD_HEIGHT + 0.31, 0.134], [0.296, HEAD_HEIGHT + 0.385, 0.177], 0.021, "#4a3a30", 5),
  ].map((part) => tag(part, HEAD));
}

/** Woollen trousers with a blue stripe and the embroidered hearts below the belt. */
function woollenLegs(): BufferGeometry[] {
  return [-1, 1].flatMap((side) => {
    const index = side < 0 ? LEFT_LEG : RIGHT_LEG;

    return [
      tag(limb([side * 0.1, HIP, 0], [side * 0.1, 0.15, 0], 0.09, "#f6f0e2", 8), index),
      tag(limb([side * 0.186, HIP - 0.04, 0], [side * 0.186, 0.17, 0], 0.012, "#2f56b0", 4), index),
      tag(ball(0.034, "#2f56b0", [side * 0.1, HIP - 0.06, -0.088], [1.1, 1.5, 0.35]), index),
      tag(ball(0.018, "#d8394b", [side * 0.1, HIP - 0.06, -0.099], [1.1, 1.5, 0.35]), index),
      // Leather moccasins with straps.
      tag(ball(0.1, "#9a6236", [side * 0.1, 0.06, -0.045], [0.85, 0.6, 1.4]), index),
      tag(column({ bottom: 0.094, height: 0.07, sides: 10 }, "#7a4a28", [side * 0.1, 0.13, 0]), index),
    ];
  });
}

/** Sheepskin waistcoat with its wool around the edges, and a wide leather belt. */
function waistcoat(): BufferGeometry[] {
  return [
    torso([[0.01, 0.7], [0.19, 0.71], [0.2, 0.84], [0.205, 1.02], [0.18, 1.2], [0.1, 1.31], [0.01, 1.33]], OWN),
    tag(turnedShape([[0.215, 0.84], [0.232, 0.86], [0.238, 1.02], [0.212, 1.19], [0.14, 1.27]], "#8a5632", 14).scale(1, 1, 0.78), BODY),
    tag(ring(0.222, 0.022, "#f4ecd8", 16).rotateX(Math.PI / 2).scale(1, 1, 0.8).translate(0, 0.85, 0), BODY),
    ...[-1, 1].map((side) => tag(limb([side * 0.035, 1.24, -0.125], [side * 0.05, 0.87, -0.178], 0.018, "#f4ecd8", 5), BODY)),
    ...[0, 1, 2].map((i) => tag(ball(0.014, "#d8394b", [0.105, 0.95 + i * 0.09, -0.163]), BODY)),
    ...[0, 1, 2].map((i) => tag(ball(0.014, "#d8394b", [-0.105, 0.95 + i * 0.09, -0.163]), BODY)),
    tag(turnedShape([[0.2, 0.7], [0.216, 0.71], [0.216, 0.82], [0.2, 0.83]], "#5b3a22", 14).scale(1, 1, 0.78), BODY),
    ...[-0.05, 0.05].map((x) => tag(box([0.03, 0.08, 0.012], "#e2b84a", [x, 0.725, -0.172]), BODY)),
  ];
}

const whiteArms = () => ([-1, 1] as const).flatMap((side) => {
  const index = side < 0 ? LEFT_ARM : RIGHT_ARM;

  return [
    tag(limb([side * 0.2, SHOULDER, 0], [side * 0.27, 0.86, 0], 0.07, "#fbf8f0", 8), index),
    tag(ball(0.068, WHITE, [side * 0.285, 0.76, 0]), index, SKIN),
  ];
});

/** Skirt and headscarf full of roses, a bodice with laces and a necklace of corals. */
function highlandDress(): BufferGeometry[] {
  const roses = Array.from({ length: 22 }, (_, i) => {
    const angle = i * 2.399;
    const height = 0.44 + ((i * 7) % 22) * 0.016;
    const radius = 0.345 - (height - 0.42) * 0.42;

    return tag(lump(0.034, i % 3 === 0 ? "#ffd34f" : "#fbf3ea", [Math.cos(angle) * radius, height, Math.sin(angle) * radius * 0.8]), BODY);
  });

  return [
    torso([[0.01, 0.8], [0.165, 0.81], [0.17, 0.95], [0.19, 1.08], [0.17, 1.2], [0.09, 1.31], [0.01, 1.33]], OWN),
    tag(turnedShape([[0.01, 0.38], [0.35, 0.39], [0.34, 0.45], [0.27, 0.66], [0.18, 0.86], [0.01, 0.87]], WHITE, 18).scale(1, 1, 0.8), BODY, SHIRT),
    ...roses,
    tag(turnedShape([[0.176, 0.85], [0.184, 0.95], [0.2, 1.07], [0.17, 1.17]], "#2b2530", 14).scale(1, 1, 0.78), BODY),
    ...[0, 1, 2, 3].map((i) => tag(box([0.08, 0.012, 0.012], "#d8394b", [0, 0.91 + i * 0.05, -0.155]), BODY)),
    ...[0.11, 0.135].map((radius, i) => tag(ring(radius, 0.016, "#d8283c", 16).rotateX(Math.PI / 2 - 0.35).translate(0, 1.275 - i * 0.035, -0.02 - i * 0.02), BODY)),
    tag(ball(0.226, WHITE, [0, HEAD_HEIGHT + 0.055, 0.035], [0.99, 0.92, 0.98]), HEAD, SHIRT),
    tag(ball(0.07, WHITE, [0, HEAD_HEIGHT - 0.14, 0.2], [1.3, 1.5, 0.6]), HEAD, SHIRT),
    ...[[0.12, 0.17, -0.1], [-0.12, 0.17, -0.1], [0, 0.245, -0.02], [0.19, 0.08, 0.08], [-0.19, 0.08, 0.08], [0.08, 0.17, 0.18], [-0.08, 0.17, 0.18]].map(([x, y, z], i) =>
      tag(lump(0.034, i % 2 === 0 ? "#fbf3ea" : "#ffd34f", [x, HEAD_HEIGHT + y, z]), HEAD),
    ),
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
  cheeseEater: () => [...eater(cheese()), ...cap()],

  highlander: () => [...waistcoat(), ...woollenLegs(), ...whiteArms(), ...head(), ...shortHair(), ...highlandHat()],
  highlandWoman: () => [...highlandDress(), ...legs(SKIN, 0.065), ...whiteArms(), ...head()],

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
  // Sheepskin and wool are warm enough.
  const isDressed = kind === "highlander" || kind === "highlandWoman";

  return join([...MODELS[kind](), ...(isDressed ? [] : winterClothes())]);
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
