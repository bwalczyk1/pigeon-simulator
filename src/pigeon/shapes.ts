import {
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
import { paint } from "../engine/paint.ts";
import type { BirdLook } from "./species.ts";

/** Number of segments; birds seen from afar only need a share of them. */
const segments = (count: number, detail: number) => Math.max(5, Math.round(count * detail));

type Torso = BirdLook["torso"];

/** Radii of the torso's cross-section at a given distance from the front (-1) to the back (1). */
function torsoSection({ width, top, bottom }: Torso, along: number): { width: number; top: number; bottom: number; lift: number } {
  const back = Math.max(0, along);
  const taper = 1 - back ** 1.6 * 0.62;

  return { width: width * taper, top: top * taper, bottom: bottom * taper, lift: back ** 2 * 0.026 };
}

/** Distance of the torso surface from the middle plane; 0 outside of the body. */
export function torsoHalfWidth(torso: Torso, y: number, z: number): number {
  const along = z / (z < 0 ? torso.front : torso.back);
  const { width, top, bottom, lift } = torsoSection(torso, Math.min(1, along));
  const height = y - lift;
  const share = 1 - along ** 2 - (height / (height < 0 ? bottom : top)) ** 2;

  return share > 0 ? width * Math.sqrt(share) : 0;
}

/** Chubby torso tapering towards the tail; the feet end up `radius` below its centre. */
export function createTorso({ torso, colors }: BirdLook, detail = 1): BufferGeometry {
  const geometry = new SphereGeometry(1, segments(56, detail), segments(40, detail)).rotateX(Math.PI / 2);
  const position = geometry.attributes.position;
  const point = new Vector3();

  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i);
    const { width, top, bottom, lift } = torsoSection(torso, point.z);
    const y = point.y * (point.y < 0 ? bottom : top) + lift;
    position.setXYZ(i, point.x * width, y, point.z * (point.z < 0 ? torso.front : torso.back));
  }

  geometry.computeVertexNormals();

  return paint(geometry, ({ y, z }) => {
    const share = MathUtils.smoothstep(y - z * 0.12, -0.03, -0.016);

    return colors.belly.clone().lerp(colors.back, share);
  });
}

/** Neck with its coloured bands, standing on its pivot. */
export function createNeck({ neck, collar, colors }: BirdLook, detail = 1): BufferGeometry {
  const rings = segments(40, detail);

  const profile = Array.from({ length: rings + 1 }, (_, i) => {
    const t = i / rings;

    return new Vector2(neck.bottom - (neck.bottom - neck.top) * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.5), t * 0.1 - 0.015);
  });

  return paint(new LatheGeometry(profile, segments(28, detail)), ({ y }) => collar.find(([upTo]) => y < upTo)?.[1] ?? colors.head);
}

const SPOT = new Color("#e0442f");

export function createHead({ skull: radius, beak, colors, hasSpot }: BirdLook, detail = 1): BufferGeometry {
  const skull = paint(new SphereGeometry(radius, segments(28, detail), segments(20, detail)).scale(1, 0.96, 1.04), colors.head);
  const front = -radius * 0.875 - beak.length / 2;
  const cone = new ConeGeometry(beak.radius, beak.length, segments(14, detail), hasSpot ? 6 : 1);

  const bill = paint(cone.rotateX(-Math.PI / 2 - beak.droop).translate(0, -0.014, front), ({ y, z }) =>
    hasSpot && y < -0.018 && z < front - beak.length * 0.05 && z > front - beak.length * 0.3 ? SPOT : colors.beak,
  );

  const cere = [-1, 1].map((side) =>
    paint(new SphereGeometry(0.0125, segments(12, detail), segments(10, detail)).translate(side * 0.008, 0.002, -radius - 0.002), colors.cere),
  );

  return mergeGeometries([skull, bill, ...(hasSpot ? [] : cere)])!;
}

/** Eye looking along -z; turned sideways by its parent. */
export function createEye({ colors }: BirdLook): BufferGeometry {
  return mergeGeometries([
    paint(new SphereGeometry(0.0235, 18, 14).scale(1, 1.08, 0.6), colors.eyeWhite),
    paint(new SphereGeometry(0.0165, 16, 12).scale(1, 1.05, 0.5).translate(0, 0, -0.0085), colors.iris),
    paint(new SphereGeometry(0.0105, 14, 10).scale(1, 1.1, 0.5).translate(0, 0, -0.0145), colors.pupil),
    paint(new SphereGeometry(0.0036, 8, 6).translate(0.004, 0.006, -0.018), colors.eyeWhite),
  ])!;
}

/** Leg hanging down from the hip at the origin. */
export function createLeg({ colors }: BirdLook): BufferGeometry {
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

  return paint(mergeGeometries(parts)!, colors.feet);
}

/** One rounded tail feather pointing back from its root. */
export function createTailFeather({ colors }: BirdLook): BufferGeometry {
  const feather = new SphereGeometry(1, 14, 18).rotateX(Math.PI / 2).scale(0.021, 0.0045, 0.062).translate(0, 0, 0.055);

  return paint(feather, ({ z }) => (z > 0.083 ? colors.tailEnd : colors.wingEdge));
}

/** Length of a tail feather compared with that of the pigeon; `place` counts from the middle outwards. */
export const tailScale = ({ tail }: BirdLook, place: number): number => (tail ? tail.length * (1 - place * tail.wedge) : 1);
