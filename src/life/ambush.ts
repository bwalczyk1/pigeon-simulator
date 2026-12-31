import { Group, MathUtils, Vector3 } from "three";
import type { Collider } from "../world/collider.ts";
import type { Shore, Waves } from "../world/shore.ts";
import { DEPTH, settle, Shark } from "./sharks.ts";

/** They swim in small circles around their places. */
const CIRCLE = { radius: 3.2, lead: 0.9, speed: 3 };
/** Metres along the way by which their places differ from race to race. */
const SPREAD = 9;
/** Metres from which their fins should worry somebody. */
const WARNING = 48;

/** Metres per second upwards, and the seconds until the highest point. */
const CLIMB = 8.1;
const RISE_TIME = CLIMB / 9.8;
/** Who flies lower than this above the water is worth a try, if the way leads this close to the shark. */
const PREY = { highest: 4.3, reach: 4.6 };
/** Share of the rivals that they try to get. */
const APPETITE = 0.55;
/** Metres between the teeth and a bird. The player gets away a little easier. */
const BITE = { player: 0.95, rival: 1.05 };
/** Closer than this it was a narrow escape. */
const NARROW = 3;
/** Seconds between two attempts. */
const REST = 2.2;

const { damp } = MathUtils;

/** Somebody who flies past. */
export interface Prey {
  position: Vector3;
  velocity: Vector3;
  isPlayer: boolean;
  isWary?: boolean;
}

/** One was seen for the first time, jumped out of or fell into the water, got somebody, or missed the player. */
export type AmbushEvent<T extends Prey> =
  | { type: "seen" | "splashed" | "missed"; position: Vector3 }
  | { type: "bit"; prey: T; position: Vector3 };

interface Hunter<T extends Prey> {
  readonly shark: Shark;
  readonly home: Vector3;
  prey: T | null;
  /** Closest that the prey was to its teeth. */
  nearest: number;
  wait: number;
  wasSeen: boolean;
  /** Those that it has let pass already. */
  ignored: Set<T>;
}

/** Sharks that wait along the way of a race and leap at those who fly low above the sea. */
export class Ambush<T extends Prey> {
  readonly group = new Group();
  readonly hunters: readonly Hunter<T>[];
  private isOut = false;
  private readonly places: readonly (readonly [x: number, z: number])[];
  private readonly surfaceAt: Waves;
  private readonly random: () => number;

  constructor(collider: Collider, shore: Shore, surfaceAt: Waves, places: readonly (readonly [x: number, z: number])[], random: () => number = Math.random) {
    this.places = places;
    this.surfaceAt = surfaceAt;
    this.random = random;

    this.hunters = places.map(() => ({
      shark: new Shark(collider, shore, surfaceAt),
      home: new Vector3(),
      prey: null,
      nearest: Infinity,
      wait: 0,
      wasSeen: false,
      ignored: new Set<T>(),
    }));

    this.group.add(...this.hunters.map(({ shark }) => shark.group));
    this.group.visible = false;
  }

  /** They are only there while `isOn`. */
  step(birds: readonly T[], isOn: boolean, dt: number): AmbushEvent<T>[] {
    if (isOn && !this.isOut) {
      this.gather();
    }

    this.isOut = isOn;

    return isOn ? this.hunters.flatMap((hunter) => this.hunt(hunter, birds, dt)) : [];
  }

  render(alpha: number): void {
    this.group.visible = this.isOut;

    if (this.isOut) {
      for (const { shark } of this.hunters) {
        shark.render(alpha);
      }
    }
  }

  private gather(): void {
    const [first, last] = [this.places[0], this.places.at(-1)!];
    const length = Math.hypot(last[0] - first[0], last[1] - first[1]) || 1;

    for (const [i, hunter] of this.hunters.entries()) {
      const shift = ((this.random() - 0.5) * 2 * SPREAD) / length;
      const [x, z] = this.places[i];
      hunter.home.set(x + (last[0] - first[0]) * shift, 0, z + (last[1] - first[1]) * shift);
      hunter.shark.appear(hunter.home.x + CIRCLE.radius, hunter.home.z, 0);
      hunter.prey = null;
      hunter.wait = 0;
      hunter.wasSeen = false;
      hunter.ignored.clear();
    }
  }

  private hunt(hunter: Hunter<T>, birds: readonly T[], dt: number): AmbushEvent<T>[] {
    const { shark } = hunter;
    shark.remember();

    if (shark.climb !== null) {
      return this.fly(hunter, dt);
    }

    this.circle(hunter, dt);
    hunter.wait = Math.max(0, hunter.wait - dt);
    const events: AmbushEvent<T>[] = [];
    const player = birds.find(({ isPlayer }) => isPlayer);

    if (!hunter.wasSeen && player && player.position.distanceTo(shark.position) < WARNING) {
      hunter.wasSeen = true;
      events.push({ type: "seen", position: shark.position.clone().setY(shark.position.y + 1) });
    }

    const prey = hunter.wait === 0 ? birds.find((bird) => this.isWorthATry(hunter, bird)) : undefined;

    if (prey) {
      this.leap(hunter, prey);
      events.push({ type: "splashed", position: shark.position.clone() });
    }

    return events;
  }

  private isWorthATry({ shark, ignored }: Hunter<T>, bird: T): boolean {
    const { position, velocity, isPlayer, isWary } = bird;
    const meeting = position.clone().addScaledVector(velocity, RISE_TIME);
    const isClose = Math.hypot(meeting.x - shark.position.x, meeting.z - shark.position.z) < PREY.reach;

    if (!isClose || isWary || position.y - this.surfaceAt(position.x, position.z) > PREY.highest) {
      return false;
    }

    if (isPlayer) {
      return velocity.length() > 2;
    }

    if (ignored.has(bird)) {
      return false;
    }

    ignored.add(bird);

    return this.random() < APPETITE;
  }

  /** Jumps to where the bird will be if it does not change its way. */
  private leap(hunter: Hunter<T>, prey: T): void {
    const { shark } = hunter;
    const way = prey.position.clone().addScaledVector(prey.velocity, RISE_TIME).sub(shark.position).setY(0);
    hunter.prey = prey;
    hunter.nearest = Infinity;
    shark.yaw = Math.atan2(-way.x, -way.z);
    shark.leap({ climb: CLIMB, speed: way.length() / RISE_TIME });
  }

  private fly(hunter: Hunter<T>, dt: number): AmbushEvent<T>[] {
    const { shark, prey } = hunter;
    const isBack = shark.fall(dt);
    // It snaps on the highest point.
    shark.mouth = damp(shark.mouth, shark.climb !== null && shark.climb > 0.5 ? 1 : 0, 20, dt);
    const events: AmbushEvent<T>[] = [];

    if (prey) {
      const { jaws } = shark;
      const distance = prey.position.distanceTo(jaws);
      hunter.nearest = Math.min(hunter.nearest, distance);

      if (distance < (prey.isPlayer ? BITE.player : BITE.rival)) {
        hunter.prey = null;
        events.push({ type: "bit", prey, position: jaws });
      }
    }

    if (isBack) {
      if (hunter.prey?.isPlayer && hunter.nearest < NARROW) {
        events.push({ type: "missed", position: shark.jaws });
      }

      hunter.prey = null;
      hunter.wait = REST;
      events.push({ type: "splashed", position: shark.position.clone() });
    }

    return events;
  }

  private circle({ shark, home }: Hunter<T>, dt: number): void {
    const angle = Math.atan2(shark.position.z - home.z, shark.position.x - home.x) + CIRCLE.lead;
    shark.swim({ x: home.x + Math.cos(angle) * CIRCLE.radius, z: home.z + Math.sin(angle) * CIRCLE.radius }, { speed: CIRCLE.speed, depth: DEPTH.cruise }, dt);
    settle(shark, dt);
  }
}
