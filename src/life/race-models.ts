import { BoxGeometry, type BufferGeometry, Color, ConeGeometry, Curve, TorusGeometry, TubeGeometry, Vector3 } from "three";
import { paint } from "../engine/paint.ts";
import type { BirdLook } from "../pigeon/species.ts";
import { box, column, join, lump, randomFrom, ring } from "../props/parts.ts";
import type { PropModel } from "../props/prop-model.ts";
import { birdDeformation, createBird, NECK, tag } from "./bird-model.ts";
import type { Deformation } from "./deform.ts";
import { HATS } from "./hat-models.ts";
import { type RacePlan, STAGE } from "./race.ts";

/** What a racing pigeon wears, following the numbers of the parts of a bird. */
const SCARF = 7;
const SCARF_END = 8;
/** The hats follow this number in their order. */
const FIRST_HAT = 11;
/** Middle of the head that the hats are made for. */
const HEAD = { y: NECK.y + 0.095, z: NECK.z };
const RIBBON = { length: 0.5, width: 0.05, thickness: 0.009, y: 0.088, z: -0.03 };

const WHITE = "#ffffff";
const DARK = "#2b2f42";
const CRUST = "#cf8436";
const SEED = "#fff2cf";

/** Bird with all of the hats, of which the shader shows one. */
function createHatted(look: BirdLook): BufferGeometry {
  return join([createBird(look), ...Object.values(HATS).map((create, i) => tag(create().translate(0, HEAD.y, HEAD.z), FIRST_HAT + i))]);
}

/** Bird with a scarf whose two ends wave behind it. The scarf is white, because everybody has another colour. */
function createScarfed(look: BirdLook): BufferGeometry {
  const { length, width, thickness, y, z } = RIBBON;

  const ends = [-1, 1].map((side) => {
    const ribbon = new BoxGeometry(width, thickness, length, 1, 1, 12).rotateY(side * 0.05);

    return tag(paint(ribbon.translate(side * 0.028, y, z + length / 2), new Color(WHITE)), SCARF_END);
  });

  const band = ring(0.062, 0.019, WHITE, 16).rotateX(Math.PI / 2 + 0.5).translate(0, 0.068, -0.075);

  return join([createBird(look), tag(band, SCARF), ...ends]);
}

/** What a bird in a race looks like: gulls have hats, pigeons are cold. */
export const createRacer = (look: BirdLook, hasHat: boolean): BufferGeometry => (hasHat ? createHatted(look) : createScarfed(look));

/** Whole strides, which leave the legs where they are, tell the number of the hat. */
export const hatMotion = (hat: number): number => hat * Math.PI * 2;

/** Moves the scarf as well, in the colour of its owner, or shows the hat; whoever was hit has a white back. */
export function racerDeformation(look: BirdLook): Deformation {
  const bird = birdDeformation(look);

  return {
    name: `racer ${bird.name}`,

    declarations: /* glsl */ `
      ${bird.declarations.replace("void deform(", "void deformBird(")}

      void deform(inout vec3 point, inout vec3 outward) {
        float air = motion.y;

        if (part < 6.5) {
          deformBird(point, outward);
        } else if (part < 7.5) {
          turnX(point, outward, vec2(${NECK.y}, ${NECK.z}), -motion.z * 1.1 - air * 0.35);
        } else if (part > ${FIRST_HAT - 0.5}) {
          if (abs(part - ${FIRST_HAT - 1}.0 - motion.w / ${(Math.PI * 2).toFixed(7)}) > 0.5) {
            // Not its own, so it disappears inside of the body.
            point = vec3(0.0);
          } else {
            // Stays level while the neck is stretched.
            turnX(point, outward, vec2(${HEAD.y.toFixed(3)}, ${HEAD.z.toFixed(3)}), air * 0.4);
            turnX(point, outward, vec2(${NECK.y}, ${NECK.z}), -motion.z * 1.75 - air * 0.6);
          }
        } else {
          float along = clamp((point.z - ${RIBBON.z}) / ${RIBBON.length}, 0.0, 1.0);
          float side = sign(point.x);
          // Lies on the back until the wind takes it.
          point.z = mix(${RIBBON.z} + along * 0.2, point.z, air);
          point.y += mix(0.012 - along * 0.05, along * 0.05 + sin(along * 9.0 - motion.x * 1.3 + side) * 0.05 * along, air);
          point.x += side * along * 0.03 + sin(along * 6.0 - motion.x * 0.9) * 0.03 * along * air;
        }
      }
    `,

    colorDeclarations: "attribute vec3 scarf;\nattribute vec3 mess;",

    color: /* glsl */ `
      if (part > 6.5 && part < 8.5) {
        vColor.rgb *= scarf;
      } else if (part < 6.5 && mess.r > 0.5 && position.y > 0.035 && length(position.xz - vec2(0.012, 0.035)) < 0.062 + 0.018 * sin(atan(position.x, position.z) * 5.0)) {
        vColor.rgb = vec3(0.95, 0.96, 0.9);
      }
    `,
  };
}

/** One of the two strands of dough that are wound around each other. */
class Strand extends Curve<Vector3> {
  private readonly radius: number;
  private readonly thickness: number;
  private readonly start: number;

  constructor(radius: number, thickness: number, start: number) {
    super();
    this.radius = radius;
    this.thickness = thickness;
    this.start = start;
  }

  override getPoint(share: number, target = new Vector3()): Vector3 {
    const angle = share * Math.PI * 2;
    const twist = angle * 9 + this.start;
    const distance = this.radius + Math.cos(twist) * this.thickness;

    return target.set(Math.cos(angle) * distance, Math.sin(angle) * distance, Math.sin(twist) * this.thickness);
  }
}

/** An obwarzanek as they are sold in Kraków: a twisted ring with poppy or sesame seeds, standing upright. */
export function createPretzelRing(radius: number, thickness: number): BufferGeometry {
  const random = randomFrom(8);
  const strands = [0, Math.PI].map((start) => new Strand(radius, thickness * 0.55, start));
  const crust = new Color(CRUST);
  const light = new Color("#e2a254");

  const dough = strands.map((strand) =>
    paint(new TubeGeometry(strand, 144, thickness * 0.66, 8, true), ({ x, y }) => (Math.hypot(x, y) > radius + thickness * 0.35 ? light : crust)),
  );

  const seeds = Array.from({ length: 90 }, (_, i) => {
    const angle = (i / 90) * Math.PI * 2 + random() * 0.05;
    const side = random() * Math.PI * 2;
    const distance = radius + Math.cos(side) * thickness;

    return lump(thickness * 0.13, SEED, [Math.cos(angle) * distance, Math.sin(angle) * distance, Math.sin(side) * thickness]);
  });

  return join([...dough, ...seeds]);
}

/** Ring that is thrown to somebody in the water, standing upright, with a rope around it. */
export function createBuoyRing(radius: number, thickness: number): BufferGeometry {
  const [long, short] = [(Math.PI * 2 * 0.68) / 4, (Math.PI * 2 * 0.32) / 4];

  const parts = [0, 1, 2, 3].flatMap((i) => {
    const start = (i * Math.PI) / 2;

    return [
      paint(new TorusGeometry(radius, thickness, 10, 12, long).rotateZ(start), new Color("#ef5b3c")),
      paint(new TorusGeometry(radius, thickness * 1.06, 10, 6, short).rotateZ(start + long), new Color(WHITE)),
    ];
  });

  return join([...parts, paint(new TorusGeometry(radius + thickness * 1.15, thickness * 0.16, 5, 48), new Color("#e9d9b4"))]);
}

/** What the winner of a race flies through, for a hoop of some radius. */
export const createFinish = (finish: RacePlan["finish"], radius: number, thickness: number): BufferGeometry =>
  finish === "pretzel" ? createPretzelRing(radius, thickness) : createBuoyRing(radius, thickness);

/** The prize of the gulls, larger than life and made of pure gold. */
function createGoldenChip(): BufferGeometry {
  return join([
    paint(new BoxGeometry(0.15, 0.78, 0.15).rotateY(0.5).rotateZ(-0.16), new Color("#ffcf33")),
    paint(new BoxGeometry(0.153, 0.05, 0.153).translate(0, 0.38, 0).rotateY(0.5).rotateZ(-0.16), new Color("#fff0b0")),
    column({ bottom: 0.2, top: 0.14, height: 0.1 }, DARK, [0, -0.5, 0]),
  ]);
}

/** Small arrow that points down at a rival far away; everybody has another colour. */
export const createPointer = (): BufferGeometry => paint(new ConeGeometry(0.5, 0.8, 5).rotateX(Math.PI).translate(0, 0.4, 0), new Color(WHITE));

const POSTS = { side: 1.96, ahead: 0.55, height: 2.7 };
const BANNER = { height: 0.5, squares: 14 };

/**
 * Round stage with a chequered edge, looking to -z: a place for everybody, painted yellow where the player belongs,
 * and a banner between two posts with a small copy of the finish. `seats` are the distances to the right of its middle.
 */
export function createStage(seats: readonly number[], free: number, ahead: number, finish: RacePlan["finish"]): PropModel {
  const { radius, height } = STAGE;
  const sides = 40;

  const edge = Array.from({ length: sides * 2 }, (_, i) => {
    const angle = ((Math.floor(i / 2) + 0.5) / sides) * Math.PI * 2;
    const isLower = i % 2;
    const isDark = (Math.floor(i / 2) + isLower) % 2 === 0;
    const block = box([2 * radius * Math.sin(Math.PI / sides), height / 2, 0.06], isDark ? DARK : WHITE, [0, isLower ? 0 : height / 2, 0]);

    return block.translate(0, 0, radius - 0.03).rotateY(angle);
  });

  const mat = (side: number, color: string) => column({ bottom: 0.21, height: 0.014, sides: 20 }, color, [side, height, -ahead]);

  const posts = [-1, 1].flatMap((side) => [
    column({ bottom: 0.055, height: POSTS.height, sides: 10 }, finish === "pretzel" ? "#e8413c" : "#2f86c9", [side * POSTS.side, height, -POSTS.ahead]),
    lump(0.11, "#ffcf33", [side * POSTS.side, height + POSTS.height + 0.06, -POSTS.ahead], 1),
  ]);

  const size = (POSTS.side * 2 - 0.1) / BANNER.squares;
  const top = height + POSTS.height - 0.12;

  const banner = Array.from({ length: BANNER.squares * 2 }, (_, i) => {
    const column = Math.floor(i / 2);
    const row = i % 2;

    return box(
      [size, BANNER.height / 2, 0.035],
      (column + row) % 2 === 0 ? DARK : WHITE,
      [(column + 0.5) * size - POSTS.side + 0.05, top - ((row + 1) * BANNER.height) / 2, -POSTS.ahead],
    );
  });

  const board = box([POSTS.side * 2, BANNER.height, 0.05], WHITE, [0, top - BANNER.height, -POSTS.ahead]);
  const emblem = createFinish(finish, 0.34, 0.085).translate(0, top - BANNER.height / 2, -POSTS.ahead);
  const prize = finish === "pretzel" ? [] : [createGoldenChip().translate(0, top + 0.52, -POSTS.ahead)];

  return {
    geometry: join([
      column({ bottom: radius - 0.05, height, sides: 40 }, "#dba463"),
      column({ bottom: radius * 0.93, height: 0.006, sides: 40 }, "#e9bd80", [0, height, 0]),
      ...edge,
      ...seats.map((side) => mat(side, WHITE)),
      mat(free, "#ffd34d"),
      ...posts,
      ...banner,
      emblem,
      ...prize,
    ]),

    // Without the paint on it, whose edges would get contours of their own.
    silhouette: join([column({ bottom: radius, height, sides }, WHITE), ...posts, board, emblem, ...prize]),
    collision: join([column({ bottom: radius, height, sides: 24 }, WHITE), ...posts, board]),
  };
}
