import type { BufferGeometry } from "three";
import { ball, box, column, join, limb, type Vector } from "../props/parts.ts";
import { type Deformation, TURNS } from "./deform.ts";
import type { MealKind } from "./meals.ts";
import {
  arm,
  BODY,
  fries,
  HEAD,
  HEAD_HEIGHT,
  head,
  HIP,
  iceCream,
  LEFT_LEG,
  legs,
  longHair,
  NECK,
  PERSON_DEFORMATION,
  RIGHT_LEG,
  SHIRT,
  SHIRT_PROFILE,
  shortHair,
  SHOULDER,
  snackingArm,
  tag,
  torso,
  TROUSERS,
  waffle,
} from "./person-model.ts";

const WHITE = "#ffffff";
const INK = "#2a2733";
const SILVER = "#c9ced8";

/** Legs with knees are made of two parts on each side; these are the lower ones. */
const LEFT_SHIN = 6;
const RIGHT_SHIN = 7;
const KNEE = 0.45;

function bendingLegs(): BufferGeometry[] {
  return [-1, 1].flatMap((side) => {
    const [thigh, shin] = side < 0 ? [LEFT_LEG, LEFT_SHIN] : [RIGHT_LEG, RIGHT_SHIN];
    const x = side * 0.1;

    return [
      tag(limb([x, HIP, 0], [x, KNEE, 0], 0.088, WHITE, 8), thigh, TROUSERS),
      tag(limb([x, KNEE, 0], [x, 0.13, 0], 0.08, WHITE, 8), shin, TROUSERS),
      tag(ball(0.1, "#4a4350", [x, 0.06, -0.045], [0.85, 0.6, 1.4]), shin),
    ];
  });
}

export type DinerLook = "man" | "woman";
/** What is eaten in a café; some people only have a coffee, which stands on the table. */
export type DinerMeal = Extract<MealKind, "iceCream" | "waffle" | "fries">;

const DINER_MEALS: Record<DinerMeal, () => BufferGeometry[]> = { iceCream, waffle, fries };

/** Somebody in a café, standing; the shader lets them sit. */
export const createDiner = (look: DinerLook, meal: DinerMeal | null): BufferGeometry =>
  join([
    look === "man"
      ? torso(SHIRT_PROFILE, SHIRT)
      : torso([[0.01, 0.66], [0.2, 0.67], [0.205, 0.78], [0.165, 0.95], [0.185, 1.08], [0.165, 1.2], [0.09, 1.31], [0.01, 1.33]], SHIRT),
    ...bendingLegs(),
    ...arm(-1),
    ...(meal ? snackingArm(DINER_MEALS[meal]()) : arm(1)),
    ...head(),
    ...(look === "man" ? shortHair() : longHair()),
  ]);

/** `motion` holds the position in the stride, walking (positive) or sitting (negative), raised arms and droppings on the head. */
export const DINER_DEFORMATION: Deformation = {
  ...PERSON_DEFORMATION,
  name: "diner",

  declarations: /* glsl */ `
    attribute vec2 part;
    attribute vec4 motion;
    ${TURNS}

    void deform(inout vec3 point, inout vec3 outward) {
      float limb = part.x;
      float steps = max(motion.y, 0.0);
      float sitting = clamp(-motion.y, 0.0, 1.0);
      float stride = sin(motion.x) * 0.62 * steps;
      float shake = sin(motion.x * 5.0) * 0.22 * motion.z;
      bool isShin = limb > 5.5;

      if (isShin || (limb > 0.5 && limb < 2.5)) {
        float side = limb < 1.5 || (isShin && limb < 6.5) ? 1.0 : -1.0;

        if (isShin) {
          turnX(point, outward, vec2(${KNEE}, 0.0), -1.45 * sitting);
        }

        turnX(point, outward, vec2(${HIP}, 0.0), side * stride + 1.5 * sitting);
      } else {
        if (limb > 2.5 && limb < 4.5) {
          float side = limb < 3.5 ? -1.0 : 1.0;
          turnZ(point, outward, vec2(side * 0.2, ${SHOULDER}), side * (0.45 * motion.z + shake));
          // The hands rest on the table.
          turnX(point, outward, vec2(${SHOULDER}, 0.0), (side * stride * 0.85 + 0.95 * sitting) * (1.0 - motion.z) + 2.75 * motion.z);
        } else if (limb > 4.5) {
          turnX(point, outward, vec2(${NECK}, 0.0), 0.35 * motion.z + sin(motion.x * 2.0) * 0.03 * steps - (0.08 + sin(motion.x * 1.7) * 0.07) * sitting);
        }

        turnX(point, outward, vec2(${HIP}, 0.0), sin(motion.x) * 0.045 * sitting);
      }

      point.y += abs(cos(motion.x)) * 0.035 * steps;
    }
  `,
};

/** Glasses of ice cream on a round tray, made around the place of a snack. */
function tray(glasses: number): BufferGeometry[] {
  const sundaes = Array.from({ length: glasses }, (_, i): Vector => [Math.cos(i * 2.1 + 0.4) * 0.11, 0, Math.sin(i * 2.1 + 0.4) * 0.11]);

  return [
    column({ bottom: 0.22, top: 0.235, height: 0.022, sides: 20 }, SILVER, [0, -0.02, 0]),
    ...sundaes.flatMap(([x, , z], i) => [
      column({ bottom: 0.035, height: 0.012, sides: 10 }, "#e6f2f7", [x, 0.002, z]),
      column({ bottom: 0.014, top: 0.056, height: 0.09, sides: 10 }, "#d3ecf5", [x, 0.014, z]),
      ball(0.056, ["#fbe3ea", "#8a5a3c", "#fff3c9"][i], [x, 0.125, z]),
      ball(0.02, "#e23b3b", [x, 0.19, z]),
    ]),
  ];
}

/** A waiter with an apron and a bow tie, with or without something on the tray. */
export const createWaiter = (isLaden: boolean): BufferGeometry =>
  join([
    torso(SHIRT_PROFILE, SHIRT),
    ...legs(TROUSERS, 0.088),
    ...arm(-1),
    ...snackingArm(tray(isLaden ? 3 : 0)),
    ...head(),
    ...shortHair(),
    ...[
      // Waistcoat and apron.
      column({ bottom: 0.222, top: 0.226, height: 0.28, sides: 16 }, INK).scale(1, 1, 0.78).translate(0, 0.84, 0),
      box([0.33, 0.25, 0.03], WHITE, [0, 0.56, -0.165]),
      column({ bottom: 0.225, height: 0.05, sides: 16 }, WHITE).scale(1, 1, 0.8).translate(0, 0.79, 0),
      ...[-1, 1].map((side) => ball(0.045, "#c9252f", [side * 0.045, 1.25, -0.125], [1, 0.75, 0.5])),
      ball(0.02, "#8d1a24", [0, 1.25, -0.14]),
    ].map((part) => tag(part, BODY)),
    tag(ball(0.05, INK, [0, HEAD_HEIGHT - 0.075, -0.195], [1.4, 0.35, 0.5]), HEAD),
  ]);
