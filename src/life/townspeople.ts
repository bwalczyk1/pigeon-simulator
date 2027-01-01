import { Color, MathUtils } from "three";
import { angleTo } from "../pigeon/pigeon-body.ts";
import type { Turned } from "../world/prop-layout.ts";
import { dress, type Dressed, type Pedestrian } from "./crowd.ts";
import type { Ground, Spot } from "./ground.ts";
import type { MealKind } from "./meals.ts";
import { Person } from "./person.ts";
import type { Target } from "./score.ts";

/** Metres between two places that somebody remembers on the way from home, and how many of them. */
const TRAIL = { step: 0.75, most: 60 };
/** This close to the door somebody is there. */
const ARRIVED = 0.3;
/** Nobody belongs where no way of some metres leads in any direction. */
const ESCAPE = { length: 3, directions: 6 };

const { damp, lerp } = MathUtils;

/** Whether one can walk away from a place and back to it. */
export const canLeave = (ground: Ground, spot: Spot): boolean =>
  Array.from({ length: ESCAPE.directions }, (_, i) => (i / ESCAPE.directions) * Math.PI * 2).some((angle) => {
    const away = ground.way(spot, spot.x + Math.cos(angle) * ESCAPE.length, spot.z + Math.sin(angle) * ESCAPE.length)?.at(-1);

    return away && ground.way(away, spot.x, spot.z);
  });

/** Somebody of the town who has more to do than to walk around. */
export abstract class Townsperson extends Person implements Pedestrian, Dressed {
  /** What a dropping on the head counts as. */
  abstract readonly role: Target;
  readonly shirt: Color;
  readonly trousers: Color;
  readonly hair: Color;
  readonly skin: Color;

  /** `clothes` are the colours that this person always wears. */
  constructor(random: () => number, size: number, clothes: Partial<Record<keyof Dressed, string>> = {}) {
    super(random, size);
    const own = dress(random);
    const colorOf = (part: keyof Dressed) => (clothes[part] ? new Color(clothes[part]) : own[part]);
    this.shirt = colorOf("shirt");
    this.trousers = colorOf("trousers");
    this.hair = colorOf("hair");
    this.skin = colorOf("skin");
  }

  get snack(): MealKind | null {
    return null;
  }

  letGo(): MealKind | null {
    return null;
  }

  /** Whether flying into this person counts like a dropping right now. */
  get isStar(): boolean {
    return false;
  }

  /** Somebody flew into this person, which leaves no stain. */
  startle(): void {
    const { dirty } = this;
    this.hit();
    this.dirty = dirty;
  }

  protected turnTo(yaw: number, dt: number): void {
    this.yaw += angleTo(this.yaw, yaw) * (1 - Math.exp(-6 * dt));
  }
}

/** Somebody with a place of their own, like a chair or a pedestal, who leaves it in a hurry and comes back later. */
export abstract class Local extends Townsperson {
  /** From 0 on the paving to 1 in the own place. */
  settled = 1;
  /** Seconds since this person left the own place. */
  awayFor = 0;
  /** How high somebody jumps on the way up and down. */
  protected readonly hop: number = 0;
  private readonly home: Turned;
  /** The place on the paving beside it. */
  private readonly door: Spot;
  private readonly trail: Spot[] = [];
  private isHome = true;

  constructor(home: Turned, door: Spot, random: () => number, size: number, clothes?: Partial<Record<keyof Dressed, string>>) {
    super(random, size, clothes);
    this.home = home;
    this.door = door;
    this.goHome();
  }

  /** Whether this person is where it belongs and nothing is the matter. */
  get isSettled(): boolean {
    return this.isHome && this.settled > 0.95 && this.ducking === 0;
  }

  /** Where somebody looks who is in the own place. */
  protected get facing(): number {
    return this.home.yaw;
  }

  /** Is back at once, as if nothing had happened. */
  goHome(): void {
    this.place(this.door);
    this.arrive();
    this.settled = 1;
    this.yaw = this.home.yaw;
    this.stand();
  }

  /** Nobody pushes them out of their place. */
  override nudge(x: number, z: number): void {
    if (!this.isHome) {
      super.nudge(x, z);
    }
  }

  override step(ground: Ground, dt: number): void {
    super.step(ground, dt);
    const isBusy = this.mood !== "standing" && this.mood !== "walking";
    const { standing, door } = this;

    if (this.isHome) {
      this.isHome = !isBusy;
    } else {
      this.awayFor += dt;

      if (isBusy) {
        this.remember();
      } else if (Math.hypot(standing.x - door.x, standing.z - door.z) < ARRIVED) {
        this.arrive();
      }
    }

    this.settled = damp(this.settled, Number(this.isHome), this.isHome ? 5 : 8, dt);

    if (this.settled < 0.01) {
      this.settled = 0;

      return;
    }

    if (this.isHome) {
      this.turnTo(this.facing, dt);
    }

    this.stand();
  }

  /** Turns back as soon as the danger is over. */
  protected override changeMood(): void {
    const wasFleeing = this.mood === "fleeing";
    super.changeMood();

    if (wasFleeing) {
      this.way = [];
    }
  }

  /** Straight home if that is possible, or else to the first place of the way here that can be reached. */
  protected override chooseWay(ground: Ground): Spot[] | null {
    const { standing, door, trail } = this;

    if (this.mood === "fleeing") {
      return super.chooseWay(ground);
    }

    for (const [i, { x, z }] of [door, ...trail].entries()) {
      const way = ground.way(standing, x, z);

      if (way) {
        trail.length = Math.max(0, i - 1);

        return way;
      }
    }

    return super.chooseWay(ground);
  }

  private arrive(): void {
    this.isHome = true;
    this.awayFor = 0;
    this.mood = "standing";
    this.timer = Infinity;
    this.trail.length = 0;
  }

  private remember(): void {
    const { standing, trail } = this;
    const last = trail.at(-1);

    if (trail.length < TRAIL.most && (!last || Math.hypot(standing.x - last.x, standing.z - last.z) > TRAIL.step)) {
      trail.push({ ...standing });
    }
  }

  /** Somewhere between the paving and the own place. */
  private stand(): void {
    const { standing, home, settled } = this;
    this.x = lerp(standing.x, home.x, settled);
    this.y = lerp(standing.y, home.y, settled) + Math.sin(settled * Math.PI) * this.hop;
    this.z = lerp(standing.z, home.z, settled);
  }
}
