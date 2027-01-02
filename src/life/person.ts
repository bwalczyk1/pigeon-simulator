import { MathUtils } from "three";
import { angleTo } from "../pigeon/pigeon-body.ts";
import type { Ground, Spot } from "./ground.ts";

export const PERSON_HEIGHT = 1.74;
export const PERSON_RADIUS = 0.3;
/** Anybody smaller is a child. */
export const CHILD_SIZE = 0.8;

const SHOCK_TIME = 1.3;
const FLIGHT_TIME = 5;
const FLIGHT_SPEED = 3.4;
/** Faster than a pigeon can run. */
const CHASE_SPEED = 3.6;
/** How far arms go up that reach for something in front; 1 is straight up. */
const REACHING = 0.5;
const DUCK_TIME = 0.7;
/** How long the dropping stays visible, and how quickly it gets wiped off afterwards. */
const DIRTY_TIME = 45;
const STEP_LENGTH = 0.75;
const LARGEST_NUDGE = 0.7;
/** Metres that get people out of the way of a carriage. */
const STEP_ASIDE = 2.6;

type Mood = "walking" | "standing" | "shocked" | "fleeing" | "chasing" | "holding" | "throwing";

const { damp, lerp } = MathUtils;

/** One pedestrian: walks from place to place, stops now and then and minds what falls from the sky. */
export class Person {
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  /** Compared with an average adult. */
  readonly size: number;
  /** 0 to 1, going between sunlight and shade. */
  light = 1;
  mood: Mood = "standing";
  /** Animation: position in the stride, amount of walking, raised arms and droppings on the head. */
  stride = 0;
  walk = 0;
  panic = 0;
  splat = 0;
  /** Seconds until the next pigeon passing by counts again. */
  calm = 0;
  /** Metres per second when nothing is the matter. */
  protected pace: number;
  protected readonly random: () => number;
  private spot: Spot = { x: 0, y: 0, z: 0, sunny: true };
  private way: Spot[] = [];
  /** Seconds left in the current mood. */
  protected timer = 0;
  protected ducking = 0;
  protected dirty = 0;
  /** Sidestep that keeps people from walking through each other. */
  private nudgeX = 0;
  private nudgeZ = 0;

  constructor(random: () => number, size = 1) {
    this.random = random;
    this.size = size;
    this.pace = lerp(0.75, 1.35, random()) * (size < CHILD_SIZE ? 1.1 : 1);
    this.stride = random() * 10;
  }

  get height(): number {
    return PERSON_HEIGHT * this.size;
  }

  /** Whether nothing keeps this person from noticing a pigeon. */
  get isCalm(): boolean {
    return (this.mood === "walking" || this.mood === "standing") && this.ducking === 0 && !this.isDirty;
  }

  get isChasing(): boolean {
    return this.mood === "chasing";
  }

  get isThrowing(): boolean {
    return this.mood === "throwing";
  }

  /** The place on the paving from which ways start. */
  get standing(): Spot {
    return this.spot;
  }

  get isDirty(): boolean {
    return this.dirty > 0;
  }

  /** Whether a point is inside of the body, or no further away from it than `margin`. */
  contains({ x, y, z }: { x: number; y: number; z: number }, margin = 0): boolean {
    const reach = (PERSON_RADIUS + margin) * Math.max(0.8, this.size);

    return y > this.y - margin && y < this.y + this.height + margin && Math.hypot(x - this.x, z - this.z) < reach;
  }

  place(spot: Spot): void {
    this.spot = spot;
    this.way = [];
    this.mood = "standing";
    this.timer = this.random() * 1.5;
    this.yaw = this.random() * Math.PI * 2;
    this.light = Number(spot.sunny);
    this.nudgeX = 0;
    this.nudgeZ = 0;
    this.dirty = 0;
    this.splat = 0;
    this.panic = 0;
    this.moveTo(spot.x, spot.y, spot.z);
  }

  /** Something landed on the head. */
  hit(): void {
    this.mood = "shocked";
    this.timer = SHOCK_TIME;
    this.dirty = DIRTY_TIME;
    this.way = [];
  }

  /** A pigeon came very close. */
  duck(): void {
    this.ducking = DUCK_TIME;
  }

  /** Walks a few steps into a direction because something is coming; returns false when that is not possible. */
  stepAside(ground: Ground, x: number, z: number): boolean {
    if (this.mood !== "walking" && this.mood !== "standing") {
      // Everybody else is on the move anyway, or busy with a pigeon.
      return true;
    }

    const way = ground.way(this.spot, this.spot.x + x * STEP_ASIDE, this.spot.z + z * STEP_ASIDE);

    if (way) {
      this.mood = "walking";
      this.timer = Math.max(this.timer, STEP_ASIDE / this.pace + 1);
      this.way = way;
    }

    return way !== null;
  }

  /** Stands still with outstretched arms. */
  reachFor({ x, z }: { x: number; z: number }): void {
    this.mood = "chasing";
    this.timer = Infinity;
    this.way = [];
    this.yaw += angleTo(this.yaw, Math.atan2(this.x - x, this.z - z)) * 0.2;
  }

  /** Stands still with something to throw above the head. */
  aimAt({ x, z }: { x: number; z: number }): void {
    this.mood = "throwing";
    this.timer = Infinity;
    this.way = [];
    this.yaw += angleTo(this.yaw, Math.atan2(this.x - x, this.z - z)) * 0.3;
  }

  /** Goes somewhere at the usual pace, and stays there. */
  protected walkAlong(way: Spot[]): void {
    this.mood = "walking";
    this.timer = Infinity;
    this.way = way;
  }

  /** Runs with outstretched arms. */
  runAlong(way: Spot[]): void {
    this.mood = "chasing";
    this.timer = Infinity;
    this.way = way;
  }

  /** Keeps something in the hands; returns false when that is not possible any more. */
  holds(): boolean {
    if (this.mood !== "chasing" && this.mood !== "holding") {
      return false;
    }

    this.mood = "holding";
    this.timer = Infinity;
    this.way = [];

    return true;
  }

  /** Ends a chase or a throw. */
  rest(): void {
    if (this.mood === "chasing" || this.mood === "holding" || this.mood === "throwing") {
      this.mood = "standing";
      this.timer = 1.5 + this.random() * 2;
      this.way = [];
    }
  }

  /** Stands still for a moment and goes on afterwards. */
  halt(seconds: number): void {
    this.mood = "standing";
    this.timer = seconds;
  }

  nudge(x: number, z: number): void {
    this.nudgeX = MathUtils.clamp(this.nudgeX + x, -LARGEST_NUDGE, LARGEST_NUDGE);
    this.nudgeZ = MathUtils.clamp(this.nudgeZ + z, -LARGEST_NUDGE, LARGEST_NUDGE);
  }

  step(ground: Ground, dt: number): void {
    this.timer -= dt;
    this.calm = Math.max(0, this.calm - dt);
    this.ducking = Math.max(0, this.ducking - dt);
    this.dirty = Math.max(0, this.dirty - dt);

    if (this.timer <= 0) {
      this.changeMood();
    }

    const speed = this.speed;

    if (speed > 0) {
      this.follow(ground, speed * dt);
    }

    const armsUp = this.mood === "shocked" || this.mood === "fleeing" || this.mood === "throwing" || this.ducking > 0;
    const reaching = this.mood === "chasing" || this.mood === "holding";
    this.panic = damp(this.panic, armsUp ? 1 : reaching ? REACHING : 0, armsUp || reaching ? 14 : 4, dt);
    this.splat = damp(this.splat, this.dirty > 0 ? 1 : 0, this.dirty > 0 ? 9 : 0.8, dt);
    this.walk = damp(this.walk, speed > 0 && this.way.length > 0 ? Math.min(1.5, speed / 1.1) : 0, 8, dt);
    this.stride += (Math.max(speed, 0.2) / (STEP_LENGTH * this.size)) * Math.PI * dt;
    this.light = damp(this.light, Number(this.spot.sunny), 3, dt);
    this.nudgeX = damp(this.nudgeX, 0, 0.7, dt);
    this.nudgeZ = damp(this.nudgeZ, 0, 0.7, dt);
  }

  /** Metres per second it wants to go. */
  private get speed(): number {
    switch (this.mood) {
      case "walking":
        return this.pace;

      case "fleeing":
        return FLIGHT_SPEED;

      case "chasing":
        return this.way.length > 0 ? CHASE_SPEED : 0;

      default:
        return 0;
    }
  }

  private changeMood(): void {
    if (this.mood === "shocked") {
      this.mood = "fleeing";
      this.timer = FLIGHT_TIME;
      this.way = [];
    } else if (this.mood === "standing" || this.mood === "fleeing") {
      this.mood = "walking";
      this.timer = 6 + this.random() * 40;
    } else {
      this.mood = "standing";
      this.timer = 1.5 + this.random() * 7;
      this.way = [];
    }
  }

  /** Walks the given distance along the way and looks for a new one at its end. */
  private follow(ground: Ground, distance: number): void {
    if (this.way.length === 0) {
      this.way = this.chooseWay(ground) ?? [];

      return;
    }

    const [next] = this.way;
    const dx = next.x - this.spot.x;
    const dz = next.z - this.spot.z;
    const length = Math.hypot(dx, dz);
    this.yaw += angleTo(this.yaw, Math.atan2(-dx, -dz)) * 0.12;

    if (length <= distance) {
      this.spot = next;
      this.way.shift();
    } else {
      const share = distance / length;

      this.spot = {
        x: this.spot.x + dx * share,
        y: this.spot.y + (next.y - this.spot.y) * share,
        z: this.spot.z + dz * share,
        sunny: next.sunny,
      };
    }

    this.moveTo(this.spot.x + this.nudgeX, this.spot.y, this.spot.z + this.nudgeZ);
  }

  /** Tries a few directions, at first roughly ahead and then all around. */
  protected chooseWay(ground: Ground): Spot[] | null {
    for (let attempt = 0; attempt < 3; attempt++) {
      const spread = attempt === 0 ? 0.8 : Math.PI * 2;
      const heading = this.yaw + (this.random() - 0.5) * spread;
      const length = (attempt < 2 ? 6 : 2) + this.random() * (attempt < 2 ? 18 : 5);
      const way = ground.way(this.spot, this.spot.x - Math.sin(heading) * length, this.spot.z - Math.cos(heading) * length);

      if (way) {
        return way;
      }
    }

    return null;
  }

  private moveTo(x: number, y: number, z: number): void {
    this.x = x;
    this.y = y;
    this.z = z;
  }
}
