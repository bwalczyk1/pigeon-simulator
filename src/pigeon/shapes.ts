import {
  BufferAttribute,
  type BufferGeometry,
  CapsuleGeometry,
  Color,
  ConeGeometry,
  LatheGeometry,
  MathUtils,
  SphereGeometry,
  Vector2,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { PALETTE } from "./palette.ts";

type Painter = (position: Vector3) => Color;

/** Gives every vertex a flat colour and drops attributes that the toon material does not use. */
export function paint<T extends BufferGeometry>(geometry: T, painter: Color | Painter): T {
  const position = geometry.attributes.position;
  const colors = new Float32Array(position.count * 3);
  const point = new Vector3();

  for (let i = 0; i < position.count; i++) {
    const color = painter instanceof Color ? painter : painter(point.fromBufferAttribute(position, i));
    color.toArray(colors, i * 3);
  }

  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  geometry.deleteAttribute("uv");

  return geometry;
}

/** Radii of the torso's cross-section at a given distance from the front (-1) to the back (1). */
function torsoSection(along: number): { width: number; top: number; bottom: number; lift: number } {
  const back = Math.max(0, along);
  const taper = 1 - back ** 1.6 * 0.62;

  return { width: 0.082 * taper, top: 0.07 * taper, bottom: 0.078 * taper, lift: back ** 2 * 0.026 };
}

const TORSO_FRONT = 0.1;
const TORSO_BACK = 0.15;

/** Distance of the torso surface from the middle plane; 0 outside of the body. */
export function torsoHalfWidth(y: number, z: number): number {
  const along = z / (z < 0 ? TORSO_FRONT : TORSO_BACK);
  const { width, top, bottom, lift } = torsoSection(Math.min(1, along));
  const height = y - lift;
  const share = 1 - along ** 2 - (height / (height < 0 ? bottom : top)) ** 2;

  return share > 0 ? width * Math.sqrt(share) : 0;
}

/** Chubby torso tapering towards the tail; the feet end up `radius` below its centre. */
export function createTorso(): BufferGeometry {
  const geometry = new SphereGeometry(1, 56, 40).rotateX(Math.PI / 2);
  const position = geometry.attributes.position;
  const point = new Vector3();

  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i);
    const { width, top, bottom, lift } = torsoSection(point.z);
    const y = point.y * (point.y < 0 ? bottom : top) + lift;
    position.setXYZ(i, point.x * width, y, point.z * (point.z < 0 ? TORSO_FRONT : TORSO_BACK));
  }

  geometry.computeVertexNormals();

  return paint(geometry, ({ y, z }) => {
    const share = MathUtils.smoothstep(y - z * 0.12, -0.03, -0.016);

    return PALETTE.belly.clone().lerp(PALETTE.back, share);
  });
}

/** Neck with the shiny bands, standing on its pivot. */
export function createNeck(): BufferGeometry {
  const profile = Array.from({ length: 41 }, (_, i) => {
    const t = i / 40;

    return new Vector2(0.066 - 0.022 * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.5), t * 0.1 - 0.015);
  });

  return paint(new LatheGeometry(profile, 28), ({ y }) => {
    if (y < 0.012) {
      return PALETTE.back;
    }

    if (y < 0.034) {
      return PALETTE.neckPurple;
    }

    return y < 0.062 ? PALETTE.neckGreen : PALETTE.head;
  });
}

export function createHead(): BufferGeometry {
  const skull = paint(new SphereGeometry(0.06, 28, 20).scale(1, 0.96, 1.04), PALETTE.head);
  const beak = paint(new ConeGeometry(0.017, 0.055, 14).rotateX(-Math.PI / 2 - 0.22).translate(0, -0.014, -0.08), PALETTE.beak);

  const cere = [-1, 1].map((side) =>
    paint(new SphereGeometry(0.0125, 12, 10).translate(side * 0.008, 0.002, -0.062), PALETTE.cere),
  );

  return mergeGeometries([skull, beak, ...cere])!;
}

/** Eye looking along -z; turned sideways by its parent. */
export function createEye(): BufferGeometry {
  return mergeGeometries([
    paint(new SphereGeometry(0.0235, 18, 14).scale(1, 1.08, 0.6), PALETTE.eyeWhite),
    paint(new SphereGeometry(0.0165, 16, 12).scale(1, 1.05, 0.5).translate(0, 0, -0.0085), PALETTE.iris),
    paint(new SphereGeometry(0.0105, 14, 10).scale(1, 1.1, 0.5).translate(0, 0, -0.0145), PALETTE.pupil),
    paint(new SphereGeometry(0.0036, 8, 6).translate(0.004, 0.006, -0.018), PALETTE.eyeWhite),
  ])!;
}

/** Leg hanging down from the hip at the origin. */
export function createLeg(): BufferGeometry {
  const toe = (angle: number, length: number) =>
    new CapsuleGeometry(0.0052, length, 3, 8)
      .rotateX(Math.PI / 2)
      .translate(0, 0, -length / 2)
      .rotateY(angle)
      .translate(0, -0.06, 0);

  const parts = [
    new CapsuleGeometry(0.0062, 0.055, 3, 8).translate(0, -0.03, 0),
    toe(0, 0.036),
    toe(0.6, 0.031),
    toe(-0.6, 0.031),
    toe(Math.PI, 0.018),
  ];

  return paint(mergeGeometries(parts)!, PALETTE.feet);
}

/** One rounded tail feather pointing back from its root. */
export function createTailFeather(): BufferGeometry {
  const feather = new SphereGeometry(1, 14, 18).rotateX(Math.PI / 2).scale(0.021, 0.0045, 0.062).translate(0, 0, 0.055);

  return paint(feather, ({ z }) => (z > 0.083 ? PALETTE.bar : PALETTE.wingEdge));
}
