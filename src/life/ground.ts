import { Vector3 } from "three";
import type { Collider } from "../world/collider.ts";
import { SUN_DIRECTION } from "../world/sun.ts";

/** A place on the paving where somebody can stand. */
export interface Spot {
  x: number;
  y: number;
  z: number;
  /** Whether the sun reaches it over the buildings. */
  sunny: boolean;
}

const DOWN = new Vector3(0, -1, 0);
/** The lowest ground is at most this many metres below the height where the map begins. */
const DEEPEST = 130;
const SUNLIGHT_RANGE = 150;
/** Height above a floor indoors that is free of everything but stalls. */
const ROOM = 3;
/** Distance between the places at which a way is checked. */
const PACE = 1.5;
const TALLEST_STEP = 0.32;
/** Heights of knees, waist and head at which nothing may stand in the way. */
const BODY = [0.35, 0.9, 1.6];
const HALF_WIDTH = 0.35;

/** Finds out where people and pigeons can walk, by asking the collision geometry of the map. */
export class Ground {
  private readonly collider: Collider;

  constructor(collider: Collider) {
    this.collider = collider;
  }

  /** Paving under the open sky or in a hall, or null when there is a building, a car or an umbrella. */
  openAir(x: number, z: number): Spot | null {
    const room = this.collider.openings?.floorAt(x, z) ?? null;
    const { sky } = this.collider;

    return room === null ? this.below(x, sky, z, sky + DEEPEST) : this.below(x, room + ROOM, z, ROOM * 2);
  }

  /** Paving close below a point, also under a roof or an umbrella. */
  below(x: number, y: number, z: number, reach: number): Spot | null {
    const hit = this.collider.raycast(new Vector3(x, y, z), DOWN, reach);

    if (hit?.kind !== "ground" || hit.normal.y < 0.85) {
      return null;
    }

    return { x, y: hit.point.y, z, sunny: this.isSunny(hit.point) };
  }

  /** Places to walk through on a straight way, or null when something stands there. */
  way(from: Spot, x: number, z: number): Spot[] | null {
    const length = Math.hypot(x - from.x, z - from.z);
    const count = Math.max(1, Math.ceil(length / PACE));
    const way: Spot[] = [];
    let previous = from;

    for (let i = 1; i <= count; i++) {
      const share = i / count;
      const spot = this.below(from.x + (x - from.x) * share, previous.y + 1.7, from.z + (z - from.z) * share, 2.6);

      if (!spot || Math.abs(spot.y - previous.y) > TALLEST_STEP) {
        return null;
      }

      way.push(spot);
      previous = spot;
    }

    return this.isFree(from, previous) ? way : null;
  }

  /** Whether one can fly straight between two places at a height above them. */
  isOpen(from: Spot, to: Spot, height: number): boolean {
    const start = new Vector3(from.x, from.y + height, from.z);
    const direction = new Vector3(to.x, to.y + height, to.z).sub(start);
    const length = direction.length();

    return this.collider.raycast(start, direction.divideScalar(length || 1), length) === null;
  }

  private isFree(from: Spot, to: Spot): boolean {
    const start = new Vector3(from.x, from.y, from.z);
    const direction = new Vector3(to.x, to.y, to.z).sub(start);
    const length = direction.length();

    if (length < 1e-3) {
      return true;
    }

    direction.divideScalar(length);
    const side = new Vector3(-direction.z, 0, direction.x).normalize().multiplyScalar(HALF_WIDTH);

    return BODY.every((height) =>
      [-1, 0, 1].every((offset) => {
        const origin = start.clone().addScaledVector(side, offset);
        origin.y += height;

        return this.collider.raycast(origin, direction, length + HALF_WIDTH) === null;
      }),
    );
  }

  private isSunny(point: Vector3): boolean {
    return this.collider.isClear(new Vector3(point.x, point.y + 1.2, point.z), SUN_DIRECTION, SUNLIGHT_RANGE);
  }
}
