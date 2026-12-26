import { BufferAttribute, type BufferGeometry } from "three";
import { ball, box, column, hull, join, limb, ring, turnedShape, type Vector } from "../props/parts.ts";
import { LANTERN_GLASS } from "../world/season.ts";
import { type Deformation, TURNS } from "./deform.ts";

/** What moves together, matching the numbers in the shaders. */
const STILL = 0;
const FRONT = 1;
const BACK = 2;
const LEFT_FRONT_LEG = 1;
const RIGHT_FRONT_LEG = 2;
const LEFT_BACK_LEG = 3;
const RIGHT_BACK_LEG = 4;
const HEAD = 5;

/** Parts painted in the colours of the individual carriage; anything else keeps the colour of the model. */
const OWN = 0;
const PAINT = 1;
const TRIM = 2;
const COAT = 1;
const MANE = 2;
const WINTER_ONLY = 3;
const SUMMER_ONLY = 4;

const WHITE = "#ffffff";
const GOLD = "#e9b63f";
const RED = "#b8323a";
const BLACK = "#2b2a33";
const LEATHER = "#efe6d6";
const SKIN = "#f2c49f";

function tag(geometry: BufferGeometry, group = STILL, slot = OWN): BufferGeometry {
  const { count } = geometry.attributes.position;
  geometry.setAttribute("part", new BufferAttribute(Float32Array.from({ length: count * 2 }, (_, i) => (i % 2 === 0 ? group : slot)), 2));

  return geometry;
}

const WHEELS = { front: { radius: 0.42, z: -0.92 }, back: { radius: 0.56, z: 0.82 } };
const TRACK = 0.76;

function wheel({ radius, z }: { radius: number; z: number }, side: -1 | 1, group: number): BufferGeometry[] {
  const x = side * TRACK;
  const spokes = Array.from({ length: 5 }, (_, i) => {
    const angle = (i / 5) * Math.PI;
    const [dy, dz] = [Math.sin(angle) * (radius - 0.03), Math.cos(angle) * (radius - 0.03)];

    return limb([x, radius - dy, z - dz], [x, radius + dy, z + dz], 0.018, WHITE, 5);
  });

  return [
    tag(ring(radius - 0.03, 0.035, BLACK, 20).rotateY(Math.PI / 2).translate(x, radius, z), group),
    tag(ring(radius - 0.075, 0.022, WHITE, 20).rotateY(Math.PI / 2).translate(x, radius, z), group, TRIM),
    ...spokes.map((part) => tag(part, group, TRIM)),
    tag(ball(0.075, GOLD, [x + side * 0.02, radius, z], [1.1, 1, 1]), group),
  ];
}

/** Somebody sitting, looking at -z, with the hips at `at`. */
function sitter([x, y, z]: Vector, coat: string, hat: BufferGeometry[], hands: Vector[]): BufferGeometry[] {
  return [
    turnedShape([[0.01, 0], [0.19, 0.02], [0.2, 0.2], [0.17, 0.44], [0.09, 0.54], [0.01, 0.55]], coat, 12).scale(1, 1, 0.78).translate(x, y, z),
    ...[-1, 1].flatMap((side) => [
      limb([x + side * 0.1, y + 0.06, z - 0.02], [x + side * 0.11, y + 0.05, z - 0.38], 0.085, BLACK, 7),
      limb([x + side * 0.11, y + 0.04, z - 0.4], [x + side * 0.11, y - 0.36, z - 0.42], 0.07, BLACK, 7),
    ]),
    ...hands.map((hand, i) => limb([x + (i === 0 ? -0.19 : 0.19), y + 0.42, z], hand, 0.055, coat, 7)),
    ...hands.map((hand) => ball(0.055, SKIN, hand)),
    ball(0.18, SKIN, [x, y + 0.74, z], [0.97, 1.03, 0.95]),
    ...[-1, 1].map((side) => ball(0.026, BLACK, [x + side * 0.065, y + 0.75, z - 0.163], [0.75, 1.25, 0.45])),
    ...hat.map((part) => part.translate(x, y + 0.84, z)),
  ];
}

const DRIVER: Vector = [0, 1.32, -1.02];

/** Open carriage as they stand in Kraków: a curved white body with golden trim, a folded hood, a driver and two guests. */
export function createCarriage(): BufferGeometry {
  // The side view is drawn with the front at negative x and turned afterwards.
  const side = (outline: [number, number][], width: number, color = WHITE) => hull(outline, width, 0.04, color).rotateY(-Math.PI / 2);
  // hull() runs along x; after the turn x becomes z.
  const tub: [number, number][] = [
    [-0.62, 0.66], [-0.7, 1.02], [-0.58, 1.06], [-0.38, 0.86], [0.22, 0.84], [0.42, 1.12], [0.98, 1.24], [1.12, 1.2], [1.02, 0.78], [0.82, 0.62], [-0.4, 0.58],
  ];

  const bowler = [
    column({ bottom: 0.27, height: 0.025, sides: 14 }, BLACK),
    column({ bottom: 0.165, top: 0.155, height: 0.17, sides: 14 }, BLACK, [0, 0.02, 0]),
    column({ bottom: 0.17, height: 0.045, sides: 14 }, RED, [0, 0.025, 0]),
  ];

  const straw = () => [
    column({ bottom: 0.29, height: 0.025, sides: 14 }, "#f0d28c"),
    column({ bottom: 0.17, top: 0.14, height: 0.11, sides: 14 }, "#f0d28c", [0, 0.02, 0]),
  ];

  const lantern = (x: number) => [
    column({ bottom: 0.05, top: 0.065, height: 0.17, sides: 6 }, LANTERN_GLASS, [x, 1.24, -0.72]),
    column({ bottom: 0.08, top: 0.02, height: 0.08, sides: 6 }, GOLD, [x, 1.41, -0.72]),
    column({ bottom: 0.03, top: 0.06, height: 0.05, sides: 6 }, GOLD, [x, 1.19, -0.72]),
  ];

  const hood = Array.from({ length: 5 }, (_, i) => {
    const lean = 0.1 + i * 0.09;

    return limb([-0.56, 1.24 + i * 0.075, 1 + lean], [0.56, 1.24 + i * 0.075, 1 + lean], 0.085 - i * 0.005, i % 2 === 0 ? BLACK : "#3d3b47", 8);
  });

  const painted = [
    side(tub, 1.18),
    // Curved step boards over the wheels.
    limb([-0.72, 0.98, -1.25], [-0.72, 0.98, -0.6], 0.05, WHITE, 6),
    limb([0.72, 0.98, -1.25], [0.72, 0.98, -0.6], 0.05, WHITE, 6),
    limb([-0.74, 1.2, 0.45], [-0.74, 1.2, 1.15], 0.05, WHITE, 6),
    limb([0.74, 1.2, 0.45], [0.74, 1.2, 1.15], 0.05, WHITE, 6),
    // Box of the driver.
    box([0.92, 0.5, 0.42], WHITE, [0, 0.72, -0.98]),
    box([0.86, 0.05, 0.5], WHITE, [0, 0.72, -1.4]).rotateX(0),
  ];

  const trimmed = [
    ...[-1, 1].flatMap((end) => [
      limb([end * 0.6, 1.07, -0.62], [end * 0.6, 0.87, -0.36], 0.022, WHITE, 6),
      limb([end * 0.6, 0.87, -0.36], [end * 0.6, 0.85, 0.22], 0.022, WHITE, 6),
      limb([end * 0.6, 0.85, 0.22], [end * 0.6, 1.13, 0.43], 0.022, WHITE, 6),
      limb([end * 0.6, 1.13, 0.43], [end * 0.6, 1.24, 1.02], 0.022, WHITE, 6),
      ring(0.13, 0.018, WHITE, 16).rotateY(Math.PI / 2).translate(end * 0.61, 0.73, -0.06),
    ]),
    limb([-TRACK, WHEELS.front.radius, WHEELS.front.z], [TRACK, WHEELS.front.radius, WHEELS.front.z], 0.035, WHITE, 6),
    limb([-TRACK, WHEELS.back.radius, WHEELS.back.z], [TRACK, WHEELS.back.radius, WHEELS.back.z], 0.035, WHITE, 6),
    limb([0, 0.5, -0.9], [0, 0.5, 0.82], 0.035, WHITE, 6),
  ];

  const own = [
    // Seats.
    box([1.02, 0.16, 0.5], RED, [0, 0.86, 0.66]),
    box([1.02, 0.42, 0.14], RED, [0, 0.98, 0.94]).rotateX(0),
    box([1.02, 0.12, 0.3], RED, [0, 0.86, -0.44]),
    box([0.86, 0.12, 0.42], RED, [0, 1.22, -0.98]),
    ...hood,
    ...[-1, 1].flatMap((end) => [...lantern(end * 0.62), limb([end * 0.44, 1.12, -0.86], [end * 0.62, 1.2, -0.72], 0.018, GOLD, 5)]),
    // Pole between the horses, and the reins.
    limb([0, 0.62, -1.2], [0, 0.86, -3.7], 0.035, GOLD, 6),
    ...[-1, 1].map((end) => limb([end * 0.12, 1.62, -1.42], [end * 0.4, 1.42, -3.2], 0.01, LEATHER, 4)),
    ...sitter(DRIVER, "#31456f", bowler, [[-0.13, 1.6, -1.42], [0.13, 1.6, -1.42]]),
    ...sitter([-0.26, 1.02, 0.62], "#ef8fae", [ball(0.19, "#d9a94a", [0, -0.05, 0.03], [0.98, 0.85, 0.95])], [[-0.36, 1.12, 0.3], [-0.14, 1.12, 0.3]]),
    ...sitter([0.26, 1.02, 0.62], "#58a55c", [ball(0.19, "#5b3a22", [0, -0.05, 0.025], [0.98, 0.85, 0.95])], [[0.15, 1.12, 0.3], [0.37, 1.12, 0.3]]),
  ];

  const summerly = straw().map((part) => part.translate(-0.26, 1.02 + 0.84, 0.62));

  const winterly = [
    // A blanket over the knees, hats and scarves.
    box([1.12, 0.1, 0.52], RED, [0, 1.1, 0.42]),
    box([1.14, 0.34, 0.06], RED, [0, 0.82, 0.16]),
    ...[-0.35, 0, 0.35].map((x) => box([0.05, 0.11, 0.53], WHITE, [x, 1.1, 0.42])),
    ...[[-0.26, "#3f6fb5"], [0.26, "#f0bd45"]].flatMap(([x, color]) => [
      ball(0.2, color as string, [x as number, 1.83, 0.635], [1, 0.85, 1]),
      ball(0.06, WHITE, [x as number, 2.03, 0.635]),
      ring(0.115, 0.05, color as string, 12).rotateX(Math.PI / 2).translate(x as number, 1.58, 0.62),
    ]),
    ring(0.12, 0.05, WHITE, 12).rotateX(Math.PI / 2).translate(0, DRIVER[1] + 0.56, DRIVER[2]),
  ];

  return join([
    ...painted.map((part) => tag(part, STILL, PAINT)),
    ...summerly.map((part) => tag(part, STILL, SUMMER_ONLY)),
    ...winterly.map((part) => tag(part, STILL, WINTER_ONLY)),
    ...trimmed.map((part) => tag(part, STILL, TRIM)),
    ...own.map((part) => tag(part)),
    ...([-1, 1] as const).flatMap((end) => [...wheel(WHEELS.front, end, FRONT), ...wheel(WHEELS.back, end, BACK)]),
  ]);
}

const HORSE = { apart: 0.42, hip: 0.98, front: -0.52, back: 0.56, neck: 1.28 };

/** One horse looking at -z, with a harness and a plume. */
function horse(x: number): BufferGeometry[] {
  const { hip, front, back, neck } = HORSE;

  const leg = (dx: number, z: number, index: number): BufferGeometry[] => [
    tag(limb([x + dx, hip + 0.02, z], [x + dx, 0.52, z + (z > 0 ? 0.06 : -0.02)], 0.085, WHITE, 7), index, COAT),
    tag(limb([x + dx, 0.52, z + (z > 0 ? 0.06 : -0.02)], [x + dx, 0.14, z], 0.055, WHITE, 7), index, COAT),
    tag(column({ bottom: 0.085, top: 0.065, height: 0.12, sides: 8 }, "#3a3436", [x + dx, 0, z - 0.02]), index),
    tag(ring(0.06, 0.025, WHITE, 8).rotateX(Math.PI / 2).translate(x + dx, 0.2, z), index),
  ];

  const mane = Array.from({ length: 5 }, (_, i) => {
    const share = i / 4;

    return tag(ball(0.1, WHITE, [x, neck + 0.14 + share * 0.46, front - 0.0 - share * 0.27], [0.45, 1.2, 1]), HEAD, MANE);
  });

  const plume = ["#ffffff", RED, "#ffffff"].map((color, i) =>
    tag(ball(0.06, color, [x + (i - 1) * 0.05, neck + 0.8, front - 0.44 + Math.abs(i - 1) * 0.03], [0.7, 2, 0.7]), HEAD));

  return [
    // Body.
    tag(ball(0.34, WHITE, [x, 1.14, 0.02], [0.84, 0.92, 1.95]), STILL, COAT),
    tag(ball(0.3, WHITE, [x, 1.17, back - 0.06], [0.95, 1.02, 1]), STILL, COAT),
    tag(ball(0.27, WHITE, [x, 1.16, front + 0.06], [0.92, 1.08, 1]), STILL, COAT),
    // Neck and head.
    tag(limb([x, 1.2, front + 0.04], [x, 1.66, front - 0.3], 0.165, WHITE, 9), HEAD, COAT),
    tag(ball(0.165, WHITE, [x, 1.77, front - 0.38], [0.82, 1, 1.12]), HEAD, COAT),
    tag(limb([x, 1.74, front - 0.42], [x, 1.52, front - 0.76], 0.102, WHITE, 9), HEAD, COAT),
    tag(ball(0.108, "#5c4a48", [x, 1.5, front - 0.8], [0.9, 0.85, 0.8]), HEAD),
    ...[-1, 1].flatMap((side) => [
      tag(limb([x + side * 0.07, 1.9, front - 0.32], [x + side * 0.095, 2.03, front - 0.31], 0.036, WHITE, 6), HEAD, COAT),
      tag(ball(0.03, BLACK, [x + side * 0.13, 1.79, front - 0.47], [0.6, 1.1, 1]), HEAD),
      // Bridle.
      tag(limb([x + side * 0.115, 1.89, front - 0.34], [x + side * 0.1, 1.57, front - 0.69], 0.013, LEATHER, 5), HEAD),
    ]),
    tag(ring(0.113, 0.015, LEATHER, 12).rotateX(-0.6).translate(x, 1.6, front - 0.65), HEAD),
    ...mane,
    ...plume,
    // Tail.
    tag(limb([x, 1.3, back + 0.2], [x, 0.72, back + 0.42], 0.065, WHITE, 7), STILL, MANE),
    // Harness: collar, saddle strap and a cloth with a golden edge.
    tag(ring(0.255, 0.05, LEATHER, 16).rotateX(-0.45).translate(x, 1.3, front - 0.06), STILL),
    tag(ball(0.05, RED, [x, 1.62, front - 0.12]), STILL),
    tag(ring(0.305, 0.022, LEATHER, 18).scale(0.98, 1.06, 1).translate(x, 1.14, -0.12), STILL),
    tag(ball(0.05, GOLD, [x, 1.47, -0.12]), STILL),
    ...[-1, 1].map((side) => tag(limb([x + side * 0.27, 1.2, front], [x + side * 0.27, 1.02, back + 0.5], 0.014, LEATHER, 5), STILL)),
    ...leg(-0.14, front, LEFT_FRONT_LEG),
    ...leg(0.14, front, RIGHT_FRONT_LEG),
    ...leg(-0.14, back, LEFT_BACK_LEG),
    ...leg(0.14, back, RIGHT_BACK_LEG),
  ];
}

export function createHorses(): BufferGeometry {
  return join([...horse(-HORSE.apart), ...horse(HORSE.apart)]);
}

const COLORS = /* glsl */ `
  attribute vec3 first;
  attribute vec3 second;
`;

const COLOR = /* glsl */ `
  vColor.rgb *= part.y < 0.5 || part.y > 2.5 ? vec3(1.0) : part.y < 1.5 ? first : second;
`;

/** `motion` holds the metres driven. */
export const CARRIAGE_DEFORMATION: Deformation = {
  name: "carriage",

  declarations: /* glsl */ `
    attribute vec2 part;
    attribute vec4 motion;
    ${TURNS}

    void deform(inout vec3 point, inout vec3 outward) {
      if (part.y > (winter > 0.5 ? 3.5 : 2.5) && part.y < (winter > 0.5 ? 4.5 : 3.5)) {
        // Worn in the other season: out of sight below the ground, in a single point.
        point = vec3(0.0, -2.0, 0.0);

        return;
      }

      if (part.x > 1.5) {
        turnX(point, outward, vec2(${WHEELS.back.radius}, ${WHEELS.back.z}), mod(-motion.x / ${WHEELS.back.radius}, 6.283185));
      } else if (part.x > 0.5) {
        turnX(point, outward, vec2(${WHEELS.front.radius}, ${WHEELS.front.z}), mod(-motion.x / ${WHEELS.front.radius}, 6.283185));
      } else {
        point.y += sin(motion.x * 2.1) * 0.012 * motion.y;
      }
    }
  `,

  colorDeclarations: COLORS,
  color: COLOR,
};

/** `motion` holds the metres walked and the amount of walking from 0 to 1. */
export const HORSES_DEFORMATION: Deformation = {
  name: "horses",

  declarations: /* glsl */ `
    attribute vec2 part;
    attribute vec4 motion;
    ${TURNS}

    void deform(inout vec3 point, inout vec3 outward) {
      float limb = part.x;
      // The two horses do not march in step.
      float phase = motion.x * 3.4 + (point.x > 0.0 ? 1.1 : 0.0);

      if (limb > 0.5 && limb < 4.5) {
        // Diagonal legs go together.
        float turn = limb < 1.5 || limb > 3.5 ? phase : phase + 3.141593;
        turnX(point, outward, vec2(${HORSE.hip}, limb < 2.5 ? ${HORSE.front.toFixed(2)} : ${HORSE.back}), sin(turn) * 0.42 * motion.y);
      } else if (limb > 4.5) {
        turnX(point, outward, vec2(${HORSE.neck}, ${HORSE.front.toFixed(2)}), sin(phase * 2.0) * 0.06 * motion.y - 0.04);
      }

      point.y += abs(sin(phase)) * 0.035 * motion.y;
    }
  `,

  colorDeclarations: COLORS,
  color: COLOR,
};

/** Few faces for bumping into and standing on, around the same origins as the models. */
export function createCarriageCollision(): BufferGeometry {
  return join([
    box([1.3, 0.9, 1.9], WHITE, [0, 0.35, 0.2]),
    box([1.6, 0.5, 0.9], WHITE, [0, 0.1, 0.8]),
    box([1.2, 0.36, 0.5], WHITE, [0, 1.25, 1.16]),
    box([0.95, 1.25, 0.5], WHITE, [0, 0, -0.98]),
    // The driver up to the top of the hat, and the guests.
    box([0.44, 1.12, 0.36], WHITE, [0, 1.25, -1.04]),
    box([0.96, 0.86, 0.34], WHITE, [0, 1.05, 0.62]),
  ]);
}

export function createHorsesCollision(): BufferGeometry {
  return join(
    [-HORSE.apart, HORSE.apart].flatMap((x) => [
      box([0.5, 1, 1.5], WHITE, [x, 0.46, 0.02]),
      box([0.28, 0.66, 0.46], WHITE, [x, 1.26, -0.8]),
    ]),
  );
}
