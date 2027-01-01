import { MathUtils, Vector3 } from "three";
import type { Updraft } from "./breeze.ts";
import type { ShoreInfo } from "./tile-format.ts";

/**
 * Waves rolling towards the beach. Metres and seconds; `from` and `full` are the distances from the coastline between
 * which they rise, `fade` and `to` those between which they vanish out at sea.
 */
export const SWELL = { height: 1.2, length: 20, speed: 2.7, from: 2, full: 11, fade: 36, to: 68 };

/** Height of the water at a place right now. */
export type Waves = (x: number, z: number) => number;

/** Metres that the bottom of the sea falls with every metre from the coastline, as the map tools have made it. */
export const SEABED_SLOPE = 0.07;

/** The wind from the sea has to rise above the beach. Metres per second, and distances from the coastline. */
const UPDRAFT = { speed: 2.9, inland: 62, offshore: 26, bottom: 1.5, top: 46, ceiling: 64 };

const { smoothstep } = MathUtils;

/** Where the land ends, and what the water and the wind do there. */
export class Shore implements Updraft {
  readonly level: number;
  readonly info: ShoreInfo;
  private readonly sides: { ax: number; az: number; dx: number; dz: number; length: number }[];

  constructor(info: ShoreInfo) {
    this.info = info;
    this.level = info.level;

    this.sides = info.coast.slice(1).flatMap(([bx, bz], i) => {
      const [ax, az] = info.coast[i];
      const length = Math.hypot(bx - ax, bz - az);

      return length > 0.01 ? [{ ax, az, dx: (bx - ax) / length, dz: (bz - az) / length, length }] : [];
    });
  }

  /** Metres from the coastline, positive over the water. */
  offshoreAt(x: number, z: number): number {
    let nearest = Infinity;
    let side = 0;
    let clearest = 0;

    for (const { ax, az, dx, dz, length } of this.sides) {
      const along = Math.max(0, Math.min(length, (x - ax) * dx + (z - az) * dz));
      const distance = Math.hypot(x - ax - along * dx, z - az - along * dz);
      const across = (z - az) * dx - (x - ax) * dz;

      // At a corner both sides are equally near; the one that is seen less flat knows on which side the point is.
      if (distance < nearest - 1e-6 || (distance < nearest + 1e-6 && Math.abs(across) > clearest)) {
        nearest = distance;
        side = across;
        clearest = Math.abs(across);
      }
    }

    return side >= 0 ? nearest : -nearest;
  }

  /** Direction in which the beach gets farther away. */
  seawardsAt({ x, z }: { x: number; z: number }): Vector3 {
    const reach = 0.5;
    const dx = this.offshoreAt(x + reach, z) - this.offshoreAt(x - reach, z);
    const dz = this.offshoreAt(x, z + reach) - this.offshoreAt(x, z - reach);

    return new Vector3(dx, 0, dz).normalize();
  }

  /** Height of the water, with its waves. The same formula as in SWELL_FUNCTION. */
  surfaceAt(x: number, z: number, time: number): number {
    const distance = this.offshoreAt(x, z);
    const { height, length, speed, from, full, fade, to } = SWELL;
    const envelope = smoothstep(distance, from, full) * (1 - smoothstep(distance, fade, to));
    const phase = (distance + speed * time) / length + 0.2 * Math.sin(x * 0.043 + z * 0.031) + 0.08 * Math.sin(x * 0.13 - z * 0.09);
    const strength = 0.58 + 0.27 * Math.sin(x * 0.021 - z * 0.017 + time * 0.13) + 0.15 * Math.sin(x * 0.071 + z * 0.083 - time * 0.21);

    return this.level + height * envelope * strength * (0.5 + 0.5 * Math.cos(phase * Math.PI * 2)) ** 3;
  }

  /** How fast the air rises, in metres per second. */
  updraftAt({ x, y, z }: { x: number; y: number; z: number }): number {
    const { speed, inland, offshore, bottom, top, ceiling } = UPDRAFT;
    const height = y - this.level;

    if (height < bottom || height > ceiling) {
      return 0;
    }

    const distance = this.offshoreAt(x, z);
    // Strongest above the upper end of the beach, and leaning inland with the height.
    const across = distance + height * 0.35;
    const share = smoothstep(across, -inland, -18) * (1 - smoothstep(across, -6, offshore));

    return speed * share * smoothstep(height, bottom, bottom + 5) * (1 - smoothstep(height, top, ceiling));
  }

  /** The wind blows away from the water, which is where the distance to it grows. */
  driftAt(x: number, z: number): Vector3 {
    const here = this.offshoreAt(x, z);

    return new Vector3(here - this.offshoreAt(x + 1, z), 0, here - this.offshoreAt(x, z + 1)).normalize();
  }
}

/** Needs a function `offshoreAt` and gives the height of the waves above still water. */
export const SWELL_FUNCTION = /* glsl */ `
  float swellAt(vec2 at, float distance, float time) {
    float envelope = smoothstep(${SWELL.from.toFixed(1)}, ${SWELL.full.toFixed(1)}, distance) * (1.0 - smoothstep(${SWELL.fade.toFixed(1)}, ${SWELL.to.toFixed(1)}, distance));
    float phase = (distance + ${SWELL.speed.toFixed(2)} * time) / ${SWELL.length.toFixed(1)} + 0.2 * sin(at.x * 0.043 + at.y * 0.031) + 0.08 * sin(at.x * 0.13 - at.y * 0.09);
    float strength = 0.58 + 0.27 * sin(at.x * 0.021 - at.y * 0.017 + time * 0.13) + 0.15 * sin(at.x * 0.071 + at.y * 0.083 - time * 0.21);

    return ${SWELL.height.toFixed(2)} * envelope * strength * pow(0.5 + 0.5 * cos(phase * 6.2831853), 3.0);
  }
`;
