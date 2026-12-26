import { BufferAttribute, BufferGeometry, Color, Vector3 } from "three";
import type { Vector } from "./parts.ts";

/** Light at a point of a surface that looks into a direction; multiplies its colour. */
export type LightAt = (point: Vector3, normal: Vector3) => Color;

/** Opening with a round top in a wall; `at` is its middle, measured along the wall. */
export interface Arch {
  at: number;
  halfWidth: number;
  /** Height at which the arch begins, and how much higher its middle is. */
  spring: number;
  rise: number;
}

/** Longest side of a face, so that the light can change along a wall. */
const LARGEST_FACE = 1.6;
const ARCH_STEPS = 12;

export const archHeight = ({ halfWidth, spring, rise }: Omit<Arch, "at">, side: number): number =>
  spring + rise * Math.sqrt(Math.max(0, 1 - (side / halfWidth) ** 2));

/** Collects the faces of a building seen from inside, with the light painted onto them. */
export class Shell {
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];
  private readonly light: LightAt;

  constructor(light: LightAt) {
    this.light = light;
  }

  /** Four corners in a row around the face. */
  quad(corners: [Vector, Vector, Vector, Vector], normal: Vector, color: Color): void {
    const outward = new Vector3(...normal).normalize();

    for (const index of [0, 1, 2, 0, 2, 3]) {
      const point = new Vector3(...corners[index]);
      this.positions.push(...corners[index]);
      this.colors.push(...this.light(point, outward).multiply(color).toArray());
    }
  }

  /**
   * Upright wall between two places given as x and z, from the floor to `top`, with arched openings. Both heights
   * depend on the distance from the beginning.
   */
  wall(
    [from, to]: [[x: number, z: number], [x: number, z: number]],
    normal: Vector,
    [floor, top]: [(distance: number) => number, (distance: number) => number],
    arches: Arch[],
    color: Color,
  ): void {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const stops = new Set([0, length]);

    for (let i = 1; i < length; i++) {
      stops.add(i);
    }

    for (const { at, halfWidth } of arches) {
      for (let i = 0; i <= ARCH_STEPS; i++) {
        // Closer steps where the arch is steep.
        stops.add(at - Math.cos((i / ARCH_STEPS) * Math.PI) * halfWidth);
      }
    }

    const sorted = [...stops].filter((stop) => stop >= 0 && stop <= length).sort((a, b) => a - b);

    const place = (distance: number, height: number): Vector => {
      const share = distance / length;

      return [from[0] + (to[0] - from[0]) * share, height, from[1] + (to[1] - from[1]) * share];
    };

    for (let i = 1; i < sorted.length; i++) {
      const [left, right] = [sorted[i - 1], sorted[i]];
      const middle = (left + right) / 2;
      const arch = arches.find(({ at, halfWidth }) => Math.abs(middle - at) < halfWidth);
      const bottom = (distance: number) => (arch ? archHeight(arch, distance - arch.at) : floor(distance));
      const rows = Math.max(1, Math.ceil((top(middle) - bottom(middle)) / LARGEST_FACE));

      if (right - left < 1e-4) {
        continue;
      }

      const height = (distance: number, row: number) => bottom(distance) + ((top(distance) - bottom(distance)) * row) / rows;

      for (let row = 0; row < rows; row++) {
        this.quad(
          [
            place(left, height(left, row)),
            place(right, height(right, row)),
            place(right, height(right, row + 1)),
            place(left, height(left, row + 1)),
          ],
          normal,
          color,
        );
      }
    }
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(Float32Array.from(this.positions), 3));
    geometry.setAttribute("color", new BufferAttribute(Float32Array.from(this.colors), 3));

    return geometry;
  }
}

/** Paints the light onto a finished model. */
export function illuminate(geometry: BufferGeometry, light: LightAt): BufferGeometry {
  const { position, normal, color } = geometry.attributes;
  const point = new Vector3();
  const outward = new Vector3();
  const tint = new Color();

  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i);
    outward.fromBufferAttribute(normal, i);
    tint.fromArray(color.array, i * 3).multiply(light(point, outward));
    tint.toArray(color.array, i * 3);
  }

  return geometry;
}
