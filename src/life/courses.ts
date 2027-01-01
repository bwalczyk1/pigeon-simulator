import { Vector3 } from "three";
import type { Collider } from "../world/collider.ts";

/** Metres from the middle of a ring of a course to its hoop. */
export const RING_RADIUS = 2.4;
/** Half the thickness of the hoop, which stops nobody. */
export const HOOP = 0.17;
/** Free air between the trees and the lower edge of a ring. */
const CLEARANCE = 1.6;
/** Faster is good flying, slower is a slow pigeon: metres per second and seconds to spare. */
const PACE = 10;
const SPARE = 4;
/** Seconds until a course can be flown again. */
const AFTER_FAILURE = 4;
const AFTER_SUCCESS = 45;
/** Longer jumps than this within a step are no flight. */
const JUMP = 3;

/** Place of a ring; its height follows from the trees around, unless it is `above` the ground by so many metres. */
export type CourseSpot = [x: number, z: number, above?: number];

export interface Ring {
  position: Vector3;
  /** Direction of flight through it. */
  direction: Vector3;
  /** Metres from its middle to the hoop. */
  radius: number;
}

/** A ring to draw: the first one of a course shows the way through it, and the last one of a race looks different. */
export interface VisibleRing {
  ring: Ring;
  isStart: boolean;
  isFinish?: boolean;
}

export type CourseEvent =
  | { type: "ring"; index: number; count: number; position: Vector3 }
  | { type: "finished"; secondsLeft: number; position: Vector3 }
  | { type: "failed" };

/** Metres in front of the first ring that are free of trees, too. */
const APPROACH = 60;

/** Height of the trees around a place and half the way to its neighbours. */
function highest(collider: Collider, [x, z]: CourseSpot, neighbours: CourseSpot[]): number {
  let height = -Infinity;

  const measure = (px: number, pz: number) => {
    height = Math.max(height, collider.groundBelow(new Vector3(px, collider.sky, pz), collider.sky + 150)?.point.y ?? 0);
  };

  for (const [dx, dz] of [[0, 0], [2, 2], [-2, 2], [2, -2], [-2, -2]]) {
    measure(x + dx, z + dz);

    for (const [nx, nz] of neighbours) {
      for (const share of [0.08, 0.16, 0.24, 0.32, 0.4, 0.48]) {
        measure(x + (nx - x) * share + dx * 0.6, z + (nz - z) * share + dz * 0.6);
      }
    }
  }

  return height;
}

/** Height of the ground itself, which trees beside it may cover a little. */
function lowest(collider: Collider, [x, z]: CourseSpot): number {
  const heights = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].flatMap(([dx, dz]) => collider.groundBelow(new Vector3(x + dx, collider.sky, z + dz), collider.sky + 150)?.point.y ?? []);

  return heights.length > 0 ? Math.min(...heights) : 0;
}

/** Where the way to the first ring begins; half of it is looked at. */
function before([[x, z], [nextX, nextZ]]: CourseSpot[]): CourseSpot {
  const length = Math.hypot(nextX - x, nextZ - z);

  return [x - ((nextX - x) / length) * APPROACH, z - ((nextZ - z) / length) * APPROACH];
}

/** Puts rings into the air so that nothing stands between them. Needs the collisions of the whole map. */
export function createRings(collider: Collider, spots: CourseSpot[]): Ring[] {
  const positions = spots.map((spot, i) => {
    const neighbours = [spots[i - 1] ?? before(spots), spots[i + 1]].filter(Boolean);

    const [x, z, above] = spot;

    return new Vector3(x, above === undefined ? highest(collider, spot, neighbours) + CLEARANCE + RING_RADIUS : lowest(collider, spot) + above, z);
  });

  return positions.map((position, i) => {
    const direction = (positions[i + 1] ?? position).clone().sub(positions[i - 1] ?? position);
    // Upright rings are easier to read than tilted ones.
    direction.y *= 0.4;

    return { position, direction: direction.normalize(), radius: RING_RADIUS };
  });
}

/** One course: its first ring starts the clock, and then only the next one is there. */
export class Course {
  readonly rings: Ring[];
  /** Seconds for all rings after the first. */
  readonly time: number;
  /** Number of rings passed; 0 before the start. */
  passed = 0;
  timeLeft = 0;
  /** Seconds until the first ring appears again. */
  private pause = 0;

  constructor(rings: Ring[]) {
    this.rings = rings;
    const length = rings.slice(1).reduce((sum, { position }, i) => sum + position.distanceTo(rings[i].position), 0);
    this.time = Math.ceil(length / PACE + SPARE);
  }

  get isRunning(): boolean {
    return this.passed > 0;
  }

  /** The ring to fly through, if there is one. */
  get next(): Ring | null {
    return this.pause > 0 ? null : this.rings[this.passed];
  }

  reset(): void {
    this.passed = 0;
    this.pause = 0;
  }

  /** `from` and `to` are the places of the pigeon before and after the step. */
  step(from: Vector3, to: Vector3, dt: number): CourseEvent | null {
    this.pause = Math.max(0, this.pause - dt);
    this.timeLeft = this.isRunning ? this.timeLeft - dt : 0;
    const { next, rings } = this;

    if (next && passes(next, from, to)) {
      this.timeLeft = this.isRunning ? this.timeLeft : this.time;
      this.passed++;
      const { position } = next;

      if (this.passed < rings.length) {
        return { type: "ring", index: this.passed, count: rings.length, position };
      }

      return this.end({ type: "finished", secondsLeft: this.timeLeft, position }, AFTER_SUCCESS);
    }

    return this.isRunning && this.timeLeft <= 0 ? this.end({ type: "failed" }, AFTER_FAILURE) : null;
  }

  private end(event: CourseEvent, pause: number): CourseEvent {
    this.passed = 0;
    this.pause = pause;

    return event;
  }
}

/** Whether a step goes through a ring in the right direction, with more than half of the body inside; wings may brush it. */
export function passes({ position, direction, radius }: Ring, from: Vector3, to: Vector3): boolean {
  const before = from.clone().sub(position).dot(direction);
  const after = to.clone().sub(position).dot(direction);

  if (before > 0 || after <= 0 || from.distanceTo(to) > JUMP) {
    return false;
  }

  const crossing = from.clone().lerp(to, before / (before - after));

  return crossing.distanceTo(position) < radius - HOOP;
}

/** All courses of the map. While one is running, the others are hidden. */
export class Courses {
  readonly items: Course[];
  private readonly last = new Vector3();

  constructor(collider: Collider, courses: readonly CourseSpot[][]) {
    this.items = courses.map((spots) => new Course(createRings(collider, spots)));
  }

  get running(): Course | null {
    return this.items.find(({ isRunning }) => isRunning) ?? null;
  }

  /** Rings that can be flown through now. */
  get visible(): VisibleRing[] {
    const { running } = this;

    return (running ? [running] : this.items).flatMap((course) => (course.next ? [{ ring: course.next, isStart: !course.isRunning }] : []));
  }

  reset(): void {
    for (const course of this.items) {
      course.reset();
    }
  }

  step(position: Vector3, dt: number): CourseEvent | null {
    const { running, last } = this;
    let result: CourseEvent | null = null;

    for (const course of this.items) {
      if (!running || running === course) {
        result ??= course.step(last, position, dt);
      }
    }

    last.copy(position);

    return result;
  }
}
