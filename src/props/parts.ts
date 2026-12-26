import {
  BoxGeometry,
  type BufferGeometry,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  ExtrudeGeometry,
  IcosahedronGeometry,
  LatheGeometry,
  Quaternion,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { paint } from "../engine/paint.ts";

const colors = new Map<string, Color>();

const colorOf = (hex: string) => {
  const color = colors.get(hex) ?? new Color(hex);
  colors.set(hex, color);

  return color;
};

export type Vector = [x: number, y: number, z: number];

/** Block standing on `at`. */
export function box([width, height, depth]: Vector, color: string, [x, y, z]: Vector = [0, 0, 0]): BufferGeometry {
  return paint(new BoxGeometry(width, height, depth).translate(x, y + height / 2, z), colorOf(color));
}

/** Gives every triangle its own flat shade. */
export function facet(geometry: BufferGeometry): BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  flat.computeVertexNormals();

  return flat;
}

const ROUND_SIDES = 9;

/** Round or, with few sides, angular column standing on `at`. */
export function column(
  { bottom, top = bottom, height, sides = 12 }: { bottom: number; top?: number; height: number; sides?: number },
  color: string,
  [x, y, z]: Vector = [0, 0, 0],
): BufferGeometry {
  const geometry = new CylinderGeometry(top, bottom, height, sides).translate(x, y + height / 2, z);

  return paint(sides < ROUND_SIDES ? facet(geometry) : geometry, colorOf(color));
}

/** Arm, leg or bar with round ends. */
export function limb(from: Vector, to: Vector, radius: number, color: string, sides = 12): BufferGeometry {
  const start = new Vector3(...from);
  const direction = new Vector3(...to).sub(start);
  const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction.clone().normalize());
  const middle = start.addScaledVector(direction, 0.5);

  const geometry = new CapsuleGeometry(radius, direction.length(), Math.max(1, Math.round(sides / 3)), sides)
    .applyQuaternion(turn)
    .translate(middle.x, middle.y, middle.z);

  return paint(geometry, colorOf(color));
}

/** Turned shape given by pairs of radius and height. */
export function turnedShape(profile: [radius: number, height: number][], color: string, sides = 12): BufferGeometry {
  return paint(new LatheGeometry(profile.map(([radius, height]) => new Vector2(radius, height)), sides), colorOf(color));
}

export function ball(radius: number, color: string, [x, y, z]: Vector = [0, 0, 0], squash: Vector = [1, 1, 1]): BufferGeometry {
  const detail = radius > 0.25 ? 20 : radius > 0.05 ? 12 : 8;

  return paint(new SphereGeometry(radius, detail, Math.round(detail * 0.7)).scale(...squash).translate(x, y, z), colorOf(color));
}

/** Rough ball with few triangles, for flowers and leaves. */
export function lump(radius: number, color: string, [x, y, z]: Vector, detail = 0): BufferGeometry {
  const geometry = new IcosahedronGeometry(radius, detail).translate(x, y, z);

  return paint(geometry, colorOf(color));
}

export function ring(radius: number, thickness: number, color: string, sides = 12): BufferGeometry {
  return paint(new TorusGeometry(radius, thickness, 7, sides), colorOf(color));
}

export type Outline = [x: number, y: number][];

/** Side view along x, stretched along z, with rounded edges. */
export function hull(outline: Outline, width: number, bevel: number, color: string): BufferGeometry {
  const shape = new Shape();

  for (const [i, [x, y]] of outline.entries()) {
    shape[i === 0 ? "moveTo" : "lineTo"](x, y);
  }

  const depth = width - bevel * 2;
  const geometry = new ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.7,
    bevelSegments: 1,
  });

  return paint(geometry.translate(0, 0, -depth / 2), colorOf(color));
}

/** Joins parts, no matter whether they share vertices. */
export function join(parts: BufferGeometry[]): BufferGeometry {
  return mergeGeometries(parts.map((part) => (part.index ? part.toNonIndexed() : part)))!;
}

/** Repeatable random numbers from 0 to 1, so the square looks the same on every start. */
export function randomFrom(seed: number): () => number {
  let state = seed * 2654435761;

  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;

    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}
