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
  /** Metres by which the ends lie further back for every metre to the right, where a front is not square to the way. */
  skew?: number;
}

/** Most ways that lead through one tile of the map. */
const OPENINGS_PER_TILE = 6;

interface Item extends Required<Omit<Opening, "room">>, Pick<Opening, "room"> {
  dx: number;
  dz: number;
  length: number;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

/** Everything the scan closed although one can go there. Whatever it shows inside is neither drawn nor solid. */
export class Openings {
  private readonly items: Item[];

  constructor(openings: readonly Opening[]) {
    this.items = openings.map((opening) => {
      const { from, to, halfWidth, skew = 0 } = opening;
      const length = Math.hypot(to.x - from.x, to.z - from.z);
      const margin = halfWidth * (1 + Math.abs(skew));

      const bounds = {
        minX: Math.min(from.x, to.x) - margin,
        maxX: Math.max(from.x, to.x) + margin,
        minZ: Math.min(from.z, to.z) - margin,
        maxZ: Math.max(from.z, to.z) + margin,
      };

      return { ...opening, skew, dx: (to.x - from.x) / length, dz: (to.z - from.z) / length, length, bounds };
    });
  }

  contains(x: number, y: number, z: number): boolean {
    return this.items.some((item) => {
      const { minX, maxX, minZ, maxZ } = item.bounds;

      return x > minX && x < maxX && z > minZ && z < maxZ && y < ceiling(item, x, z);
    });
  }

  /** Height of the floor when a place lies in a room. */
  floorAt(x: number, z: number): number | null {
    return this.items.find((item) => item.room !== undefined && ceiling(item, x, z) > item.room)?.room ?? null;
  }

  /** The ways that have a part in a square around a point, or null when there are none. */
  within(x: number, z: number, halfSize: number): Openings | null {
    const items = this.items.filter(
      ({ bounds: { minX, maxX, minZ, maxZ } }) => x - halfSize < maxX && x + halfSize > minX && z - halfSize < maxZ && z + halfSize > minZ,
    );

    return items.length > 0 ? new Openings(items) : null;
  }

  /** Values for `OPENING_FRAGMENT`; all tiles have the same number of them, so that they can share a program. */
  uniforms() {
    if (this.items.length > OPENINGS_PER_TILE) {
      throw new Error(`${this.items.length} openings in one tile, but there is only room for ${OPENINGS_PER_TILE}`);
    }

    const fill = <T>(values: T[], empty: T): T[] => Array.from({ length: OPENINGS_PER_TILE }, (_, i) => values[i] ?? empty);

    return {
      openingLines: { value: fill(this.items.map(({ from, dx, dz }) => new Vector4(from.x, from.z, dx, dz)), new Vector4()) },

      openingSizes: {
        value: fill(
          this.items.map(({ length, halfWidth, spring, rise }) => new Vector4(length, halfWidth, spring, rise)),
          new Vector4(0, 1, 0, 0),
        ),
      },

      openingSkews: { value: fill(this.items.map(({ skew }) => skew), 0) },
    };
  }
}

/** Height of the arch above a place, or -Infinity beside the way. */
function ceiling({ from, dx, dz, length, halfWidth, spring, rise, skew }: Item, x: number, z: number): number {
  const across = (z - from.z) * dx - (x - from.x) * dz;
  const along = (x - from.x) * dx + (z - from.z) * dz + across * skew;
  const share = across / halfWidth;

  return along > 0 && along < length && Math.abs(share) < 1 ? spring + rise * Math.sqrt(1 - share ** 2) : -Infinity;
}

export const OPENING_UNIFORMS = /* glsl */ `
  uniform vec4 openingLines[${OPENINGS_PER_TILE}];
  uniform vec4 openingSizes[${OPENINGS_PER_TILE}];
  uniform float openingSkews[${OPENINGS_PER_TILE}];
`;

/** Needs OPENING_UNIFORMS and the varying `mapPlace` with the position in the world. */
export const OPENING_FRAGMENT = /* glsl */ `
  for (int i = 0; i < ${OPENINGS_PER_TILE}; i++) {
    vec4 line = openingLines[i];
    vec4 size = openingSizes[i];
    vec2 way = mapPlace.xz - line.xy;
    float across = dot(way, vec2(-line.w, line.z));
    float along = dot(way, line.zw) + across * openingSkews[i];
    float share = across / size.y;

    if (along > 0.0 && along < size.x && abs(share) < 1.0 && mapPlace.y < size.z + size.w * sqrt(1.0 - share * share)) {
      discard;
    }
  }
`;
