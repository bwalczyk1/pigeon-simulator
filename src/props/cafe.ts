import { BufferAttribute, BufferGeometry, Color, Vector3 } from "three";
import { paint } from "../engine/paint.ts";
import type { Turned } from "../world/prop-layout.ts";
import { ball, box, column, join } from "./parts.ts";
import type { PropModel } from "./prop-model.ts";

/** Size of the model; instances are scaled to the size of the real umbrella. */
export const UMBRELLA_HEIGHT = 2.8;

const PANELS = 8;
const EDGE = 2.15;
const VALANCE = 0.2;
const WHITE = new Color("#ffffff");
const FOLD = new Color("#e4dfd6");
const POLE = "#8a6f58";

/**
 * Canvas of an umbrella with a radius of one metre and its tip at UMBRELLA_HEIGHT. White, so that every instance
 * can have its own colour.
 */
export function createCanopy(): PropModel {
  const positions: number[] = [];
  const colors: number[] = [];

  const corner = (i: number, radius: number, y: number) => {
    const angle = ((i + 0.5) / PANELS) * Math.PI * 2;

    return new Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
  };

  const tip = new Vector3(0, UMBRELLA_HEIGHT, 0);

  const triangle = (color: Color, ...points: Vector3[]) => {
    for (const point of points) {
      positions.push(...point.toArray());
      colors.push(...color.toArray());
    }
  };

  for (let i = 0; i < PANELS; i++) {
    const color = i % 2 === 0 ? WHITE : FOLD;
    const [a, b] = [corner(i, 1, EDGE), corner(i + 1, 1, EDGE)];
    // Canvas sags between the ribs.
    const middle = tip.clone().add(a).add(b).divideScalar(3).add(new Vector3(0, -0.05, 0));
    triangle(color, tip, b, middle);
    triangle(color, b, a, middle);
    triangle(color, a, tip, middle);

    const scallops = 3;

    for (let k = 0; k < scallops; k++) {
      const from = a.clone().lerp(b, k / scallops);
      const to = a.clone().lerp(b, (k + 1) / scallops);
      const low = from.clone().lerp(to, 0.5).setY(EDGE - VALANCE);
      triangle(color, from, to, low);
      triangle(color, to, from, low);
    }

    // Seen from below.
    triangle(FOLD, tip.clone().setY(UMBRELLA_HEIGHT - 0.03), a.clone().setY(EDGE - 0.03), b.clone().setY(EDGE - 0.03));
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(Float32Array.from(positions), 3));
  geometry.computeVertexNormals();
  geometry.setAttribute("color", new BufferAttribute(Float32Array.from(colors), 3));

  // The first corner of a cylinder lies on the z axis, the first one of the canvas half a panel from the x axis.
  const cone = column({ bottom: 1, top: 0.01, height: UMBRELLA_HEIGHT - EDGE, sides: PANELS }, POLE, [0, EDGE, 0]);
  cone.rotateY(Math.PI / PANELS);

  return { geometry, silhouette: cone, collision: cone };
}

export function createPole(): PropModel {
  return {
    geometry: join([
      column({ bottom: 0.34, top: 0.3, height: 0.1, sides: 14 }, "#b9b2a7"),
      column({ bottom: 0.032, height: UMBRELLA_HEIGHT, sides: 8 }, POLE),
      ball(0.05, POLE, [0, UMBRELLA_HEIGHT, 0]),
    ]),
    collision: column({ bottom: 0.05, height: UMBRELLA_HEIGHT - 0.05, sides: 4 }, POLE),
  };
}

const TABLE_DISTANCE = 0.62;
const TABLE_HEIGHT = 0.74;
/** Angles around the table at which its chairs stand, and their distance from it. */
const CHAIRS = [0.5, 2.1, 3.9];
const CHAIR_DISTANCE = 0.72;
/** Upper side of a chair. */
export const SEAT_HEIGHT = 0.49;

function chair(seat: string): BufferGeometry[] {
  const leg = (x: number, z: number) => box([0.035, 0.44, 0.035], "#4d4038", [x, 0, z]);

  return [
    leg(-0.17, -0.17),
    leg(0.17, -0.17),
    leg(-0.17, 0.17),
    leg(0.17, 0.17),
    box([0.42, 0.05, 0.42], seat, [0, 0.44, 0]),
    box([0.42, 0.34, 0.045], seat, [0, 0.58, 0.19]),
    box([0.035, 0.45, 0.035], "#4d4038", [-0.17, 0.44, 0.19]),
    box([0.035, 0.45, 0.035], "#4d4038", [0.17, 0.44, 0.19]),
  ];
}

/** Table with chairs and leftovers on it, standing beside the pole of its umbrella. */
export function createTable(): PropModel {
  const chairs = CHAIRS.map((angle) =>
    join(chair("#c98a54"))
      .translate(0, 0, CHAIR_DISTANCE)
      .rotateY(angle)
      .translate(TABLE_DISTANCE, 0, 0),
  );

  return {
    geometry: join([
      column({ bottom: 0.2, top: 0.17, height: 0.04, sides: 12 }, "#4d4038", [TABLE_DISTANCE, 0, 0]),
      column({ bottom: 0.035, height: TABLE_HEIGHT - 0.04, sides: 8 }, "#4d4038", [TABLE_DISTANCE, 0.02, 0]),
      column({ bottom: 0.4, height: 0.045, sides: 18 }, "#f3e6d0", [TABLE_DISTANCE, TABLE_HEIGHT - 0.045, 0]),
      column({ bottom: 0.1, height: 0.02, sides: 12 }, "#ffffff", [TABLE_DISTANCE + 0.16, TABLE_HEIGHT, 0.08]),
      ball(0.05, "#d99a4e", [TABLE_DISTANCE + 0.16, TABLE_HEIGHT + 0.045, 0.08], [1, 0.7, 1]),
      column({ bottom: 0.035, top: 0.045, height: 0.09, sides: 10 }, "#e8664f", [TABLE_DISTANCE - 0.14, TABLE_HEIGHT, -0.1]),
      ...chairs,
    ]),
    collision: join([
      column({ bottom: 0.4, height: 0.05, sides: 8 }, POLE, [TABLE_DISTANCE, TABLE_HEIGHT - 0.05, 0]),
      ...CHAIRS.map((angle) =>
        box([0.42, SEAT_HEIGHT, 0.42], POLE, [0, 0, CHAIR_DISTANCE]).rotateY(angle).translate(TABLE_DISTANCE, 0, 0),
      ),
    ]),
  };
}

/** The chairs of a table: places on the ground below them, looking at the table. */
export function seatsAt({ x, y, z, yaw }: Turned): Turned[] {
  const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];

  return CHAIRS.map((angle) => {
    const right = TABLE_DISTANCE + Math.sin(angle) * CHAIR_DISTANCE;
    const back = Math.cos(angle) * CHAIR_DISTANCE;

    return { x: x + right * cos + back * sin, y, z: z + back * cos - right * sin, yaw: yaw + angle };
  });
}

/** Used by the stalls for their awnings. */
export function stripedAwning(width: number, depth: number, height: number, stripes: number, tones: [string, string]): BufferGeometry[] {
  const step = width / stripes;

  return Array.from({ length: stripes }, (_, i) => {
    const geometry = box([step, 0.05, depth], "#ffffff", [-width / 2 + step * (i + 0.5), height, 0]);

    return paint(geometry, new Color(tones[i % 2]));
  });
}
