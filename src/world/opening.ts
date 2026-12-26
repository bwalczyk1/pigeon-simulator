import { Vector4 } from "three";

/** A straight way with an arched top that leads through a building; the scan knows only closed walls. */
export interface Opening {
  from: { x: number; z: number };
  to: { x: number; z: number };
  halfWidth: number;
  /** Height at which the arch begins, and how much higher its middle is. */
  spring: number;
  rise: number;
  /** Height of the floor where people can be, for ways that are rooms of their own. */
  room?: number;
}

/** Everything the scan closed although one can go there. Whatever it shows inside is neither drawn nor solid. */
export class Openings {
  private readonly items: (Opening & { dx: number; dz: number; length: number })[];
  private readonly bounds = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };

  constructor(openings: readonly Opening[]) {
    this.items = openings.map((opening) => {
      const { from, to, halfWidth } = opening;
      const length = Math.hypot(to.x - from.x, to.z - from.z);

      for (const { x, z } of [from, to]) {
        this.bounds.minX = Math.min(this.bounds.minX, x - halfWidth);
        this.bounds.maxX = Math.max(this.bounds.maxX, x + halfWidth);
        this.bounds.minZ = Math.min(this.bounds.minZ, z - halfWidth);
        this.bounds.maxZ = Math.max(this.bounds.maxZ, z + halfWidth);
      }

      return { ...opening, dx: (to.x - from.x) / length, dz: (to.z - from.z) / length, length };
    });
  }

  get count(): number {
    return this.items.length;
  }

  contains(x: number, y: number, z: number): boolean {
    const { minX, maxX, minZ, maxZ } = this.bounds;

    if (x < minX || x > maxX || z < minZ || z > maxZ) {
      return false;
    }

    return this.items.some((item) => y < ceiling(item, x, z));
  }

  /** Height of the floor when a place lies in a room. */
  floorAt(x: number, z: number): number | null {
    return this.items.find((item) => item.room !== undefined && ceiling(item, x, z) > item.room)?.room ?? null;
  }

  /** Whether a square around a point has a part in any of the ways. */
  touches(x: number, z: number, halfSize: number): boolean {
    const { minX, maxX, minZ, maxZ } = this.bounds;

    return x - halfSize < maxX && x + halfSize > minX && z - halfSize < maxZ && z + halfSize > minZ;
  }

  /** Values for `OPENING_FRAGMENT`. */
  uniforms() {
    return {
      openingLines: { value: this.items.map(({ from, dx, dz }) => new Vector4(from.x, from.z, dx, dz)) },
      openingSizes: { value: this.items.map(({ length, halfWidth, spring, rise }) => new Vector4(length, halfWidth, spring, rise)) },
    };
  }
}

/** Height of the arch above a place, or -Infinity beside the way. */
function ceiling({ from, dx, dz, length, halfWidth, spring, rise }: Openings["items"][number], x: number, z: number): number {
  const along = (x - from.x) * dx + (z - from.z) * dz;
  const share = ((z - from.z) * dx - (x - from.x) * dz) / halfWidth;

  return along > 0 && along < length && Math.abs(share) < 1 ? spring + rise * Math.sqrt(1 - share ** 2) : -Infinity;
}

/** Needs the uniforms, OPENINGS and the varying `openingPlace` with the position in the world. */
export const OPENING_FRAGMENT = /* glsl */ `
  for (int i = 0; i < OPENINGS; i++) {
    vec4 line = openingLines[i];
    vec4 size = openingSizes[i];
    vec2 way = openingPlace.xz - line.xy;
    float along = dot(way, line.zw);
    float share = dot(way, vec2(-line.w, line.z)) / size.y;

    if (along > 0.0 && along < size.x && abs(share) < 1.0 && openingPlace.y < size.z + size.w * sqrt(1.0 - share * share)) {
      discard;
    }
  }
`;
