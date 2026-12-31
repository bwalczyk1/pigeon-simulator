import { Group, MathUtils, Matrix4, Vector3 } from "three";
import { angleTo } from "../pigeon/pigeon-body.ts";
import type { Collider } from "../world/collider.ts";
import { daylight } from "../world/shade.ts";
import { SEABED_SLOPE, type Shore, type Waves } from "../world/shore.ts";
import { ActorMesh, type ActorLook } from "./actor-mesh.ts";
import { type BatherKind, createBather, RING_HEIGHT, SWIMMER_DEFORMATION, SWIMWEAR } from "./bather-model.ts";
import { type Dressed, dress, type Pedestrian, PERSON_LOOK } from "./crowd.ts";
import type { MealKind } from "./meals.ts";
import { Person } from "./person.ts";
import { SHOULDER } from "./person-model.ts";

type SwimmerKind = Extract<BatherKind, "man" | "woman" | "child">;

interface Habits {
  /** Metres from the coastline between which they stay. */
  from: number;
  to: number;
  /** Part of the body, in metres above the feet of an adult, up to which the water reaches when nothing is below them. */
  waterline: number;
  /** A rubber ring neither lets anybody lie on the water nor dive. */
  hasRing: boolean;
}

const HABITS: Record<SwimmerKind, Habits> = {
  man: { from: 6, to: 30, waterline: 1.17, hasRing: false },
  woman: { from: 4, to: 24, waterline: 1.17, hasRing: false },
  child: { from: 3.5, to: 13, waterline: RING_HEIGHT, hasRing: true },
};

/** Two of three are good swimmers. */
const KINDS: readonly SwimmerKind[] = ["man", "woman", "child", "woman", "man", "man"];

/** They live around the player like the people on land, and turn up from below the water. */
const REACH = 150;
const ARRIVAL = 55;
const TRIES_PER_STEP = 6;
/** Metres around somebody without a pile, a boat or the beach. */
const ROOM = 1.6;
/** Metres above the water from which there is nothing but the sky. */
const SKY = 14;

const TRIP = { shortest: 4, longest: 17, tries: 6 };
const REST = { shortest: 2, longest: 10, chance: 0.6 };
const TURN_RATE = 1.7;
/** Metres per second away from sharks, and how far from the coastline they feel safe. */
const ESCAPE_SPEED = 2.2;
const HAVEN = 2.6;
/** Sharks are noticed within this many metres, after a moment, and are not forgotten at once. */
const ALARM = { reach: 70, slowest: 1.6, linger: 5 };
/** Seconds below the water after a dropping, which washes it off, and when a bird flies too close to the head. */
const WASH = 1.5;
const DIP = 0.8;
/** How long a dropping stays on somebody who cannot dive. */
const RINSE = 7;

/** Depth in metres, for somebody of 1.74 m, from which swimming is easier than walking. */
const SWIMMABLE = 0.75;
/** How far the body leans forwards in the water, and below it. */
const LEAN = { swimming: 1.3, diving: 1.5, resting: 0.1 };
const DEEPEST_DIVE = 1.1;
/** How thick somebody is who lies in the water, from the middle. */
const HALF_BODY = 0.33;

const { clamp, damp, lerp } = MathUtils;

/** The part of the sea that people get to. */
export class Bay {
  readonly shore: Shore;
  readonly surfaceAt: Waves;
  private readonly collider: Collider;

  constructor(collider: Collider, shore: Shore, surfaceAt: Waves) {
    this.collider = collider;
    this.shore = shore;
    this.surfaceAt = surfaceAt;
  }

  /** Whether there is water below the open sky. */
  isOpen(x: number, z: number): boolean {
    return this.collider.groundBelow(new Vector3(x, this.shore.level + SKY, z), SKY + 1)?.kind === "water";
  }

  /** The same for somebody who needs some room. */
  hasRoom(x: number, z: number): boolean {
    return [[0, 0], [ROOM, 0], [-ROOM, 0], [0, ROOM], [0, -ROOM]].every(([dx, dz]) => this.isOpen(x + dx, z + dz));
  }

  /** Whether nothing stands on the straight way to a place. */
  isClear(from: { x: number; z: number }, to: { x: number; z: number }): boolean {
    const count = Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 1.2);

    return Array.from({ length: count }, (_, i) => (i + 1) / count).every((share) => this.isOpen(lerp(from.x, to.x, share), lerp(from.z, to.z, share)));
  }
}

/** Somebody in the sea, who wades, swims and dives, and gets out of the water when there are sharks. */
export class Swimmer extends Person implements Pedestrian, Dressed {
  readonly kind: SwimmerKind;
  readonly snack: MealKind | null = null;
  readonly shirt: Dressed["shirt"];
  readonly trousers: Dressed["trousers"];
  readonly hair: Dressed["hair"];
  readonly skin: Dressed["skin"];
  /** How far the body leans forwards, in radians, and how far below the water it is, from 0 to 1. */
  lean = 0;
  dive = 1;
  private readonly habits: Habits;
  private target: { x: number; z: number } | null = null;
  /** Seconds left below the water. */
  private under = 0;
  /** Seconds until sharks are noticed. */
  private nerve = 0;

  constructor(kind: SwimmerKind, random: () => number) {
    super(random, kind === "child" ? 0.62 + random() * 0.12 : 0.93 + random() * 0.12);
    this.kind = kind;
    this.habits = HABITS[kind];
    this.pace = kind === "child" ? 0.4 : lerp(0.55, 1, random());
    const { shirt, trousers, hair, skin } = dress(random, SWIMWEAR);
    this.shirt = shirt;
    this.trousers = trousers;
    this.hair = hair;
    this.skin = skin;
  }

  /** Whether sharks have been noticed. */
  get isFleeing(): boolean {
    return this.mood === "fleeing";
  }

  get isBelowWater(): boolean {
    return this.dive > 0.5;
  }

  letGo(): MealKind | null {
    return null;
  }

  /** Turns up from below the water. */
  appear(bay: Bay, x: number, z: number): void {
    this.x = x;
    this.z = z;
    this.yaw = this.random() * Math.PI * 2;
    this.mood = "standing";
    this.timer = this.random() * 3;
    this.target = null;
    this.under = 0;
    this.dirty = 0;
    this.splat = 0;
    this.panic = 0;
    this.dive = 1;
    this.lean = 0;
    this.nerve = this.random() * ALARM.slowest;
    this.float(bay, 0);
  }

  /** A bird came very close: under the water with the head. */
  override duck(): void {
    if (this.habits.hasRing) {
      super.duck();
    } else {
      this.under = Math.max(this.under, DIP);
    }
  }

  /** Others cannot be walked through in the water either. */
  override nudge(x: number, z: number): void {
    this.x += x;
    this.z += z;
  }

  override contains(point: { x: number; y: number; z: number }, margin = 0): boolean {
    if (this.isBelowWater) {
      return false;
    }

    if (this.lean < 0.6) {
      return super.contains(point, margin);
    }

    const [dx, dz] = [point.x - this.x, point.z - this.z];
    const [aheadX, aheadZ] = [-Math.sin(this.yaw), -Math.cos(this.yaw)];
    const along = clamp(dx * aheadX + dz * aheadZ, -1.1 * this.size, 0.35 * this.size);
    const shoulder = this.y + SHOULDER * this.size;

    return Math.hypot(dx - aheadX * along, dz - aheadZ * along) < HALF_BODY + margin && Math.abs(point.y - shoulder) < HALF_BODY + margin;
  }

  /** `danger` is where sharks are after somebody. Returns whether this one has just noticed them. */
  swim(bay: Bay, danger: { x: number; z: number } | null, dt: number): boolean {
    this.timer -= dt;
    this.calm = Math.max(0, this.calm - dt);
    this.ducking = Math.max(0, this.ducking - dt);
    this.dirty = Math.max(0, this.dirty - dt);
    this.under = Math.max(0, this.under - dt);
    const hasNoticed = this.watch(danger, dt);

    if (this.timer <= 0) {
      this.decide(bay);
    }

    const speed = this.move(bay, dt);
    this.float(bay, dt, speed);

    return hasNoticed;
  }

  /** Flees from sharks as long as they are there. */
  private watch(danger: { x: number; z: number } | null, dt: number): boolean {
    const isNear = danger !== null && Math.hypot(danger.x - this.x, danger.z - this.z) < ALARM.reach;

    if (!isNear) {
      this.nerve = Math.max(this.nerve, 0.2);

      return false;
    }

    this.nerve -= dt;

    if (this.nerve > 0 || this.mood === "shocked") {
      return false;
    }

    const isNews = !this.isFleeing;
    this.mood = "fleeing";
    this.timer = ALARM.linger + this.random() * 8;
    this.target = null;

    return isNews;
  }

  private decide(bay: Bay): void {
    if (this.mood === "shocked") {
      // Under the water with it.
      this.under = this.habits.hasRing ? 0 : WASH;
      this.dirty = this.habits.hasRing ? Math.min(this.dirty, RINSE) : 0;
    }

    if (this.mood === "walking" && this.random() < REST.chance) {
      this.mood = "standing";
      this.timer = lerp(REST.shortest, REST.longest, this.random());
      this.target = null;

      return;
    }

    this.nerve = this.random() * ALARM.slowest;
    this.target = this.chooseTarget(bay);
    this.mood = this.target ? "walking" : "standing";
    // Enough for the longest way; whoever arrives earlier decides anew.
    this.timer = this.target ? (TRIP.longest / this.pace) * 1.5 : 1 + this.random();
  }

  private chooseTarget(bay: Bay): { x: number; z: number } | null {
    const { from, to } = this.habits;

    for (let i = 0; i < TRIP.tries; i++) {
      const angle = this.random() * Math.PI * 2;
      const length = lerp(TRIP.shortest, TRIP.longest, this.random());
      const place = { x: this.x + Math.cos(angle) * length, z: this.z + Math.sin(angle) * length };
      const offshore = bay.shore.offshoreAt(place.x, place.z);

      if (offshore > from && offshore < to && bay.hasRoom(place.x, place.z) && bay.isClear(this, place)) {
        return place;
      }
    }

    return null;
  }

  /** Moves on and returns the speed. */
  private move(bay: Bay, dt: number): number {
    let target = this.target;
    let speed = this.pace;

    if (this.isFleeing) {
      const { x, z } = bay.shore.seawardsAt(this);
      const isSafe = bay.shore.offshoreAt(this.x, this.z) < HAVEN;
      // Looks back at the sea from the shallow water.
      target = isSafe ? { x: this.x + x, z: this.z + z } : { x: this.x - x * 5, z: this.z - z * 5 };
      speed = isSafe ? 0 : ESCAPE_SPEED * (this.kind === "child" ? 0.75 : 1);
    } else if (this.mood !== "walking") {
      return 0;
    }

    if (!target) {
      return 0;
    }

    const [dx, dz] = [target.x - this.x, target.z - this.z];
    const turn = angleTo(this.yaw, Math.atan2(-dx, -dz));
    const rate = this.isFleeing ? TURN_RATE * 2 : TURN_RATE;
    this.yaw += clamp(turn * 4, -rate, rate) * dt;

    if (!this.isFleeing && Math.hypot(dx, dz) < 0.7) {
      this.timer = 0;

      return 0;
    }

    // Turns on the spot first when the way leads back.
    const ahead = speed * Math.max(0, Math.cos(turn)) * dt;
    const [x, z] = [this.x - Math.sin(this.yaw) * ahead, this.z - Math.cos(this.yaw) * ahead];

    if (this.isFleeing && !bay.isOpen(x, z)) {
      return 0;
    }

    this.x = x;
    this.z = z;

    return ahead / dt;
  }

  /** Stands on the bottom or lets the waves carry the body, and moves the limbs. */
  private float(bay: Bay, dt: number, speed = 0): void {
    const { x, z, size, habits } = this;
    const surface = bay.surfaceAt(x, z);
    const bottom = bay.shore.level - Math.max(0, bay.shore.offshoreAt(x, z)) * SEABED_SLOPE;
    const depth = surface - bottom;
    const afloat = surface - habits.waterline * size;
    const isAfloat = afloat > bottom + 0.05;
    const isBusy = this.mood === "shocked" || this.ducking > 0;
    const isSwimming = speed > 0.1 && !habits.hasRing && !isBusy && depth > SWIMMABLE * size;
    const isUnder = this.under > 0;
    const isStepping = speed > 0.1 && !isAfloat && !isSwimming;
    this.lean = damp(this.lean, isUnder ? LEAN.diving : isSwimming ? LEAN.swimming : isAfloat && !habits.hasRing ? LEAN.resting : 0, isUnder ? 6 : 3, dt);
    this.dive = damp(this.dive, Number(isUnder), isUnder ? 5 : 3.5, dt);

    // Somebody who lies in the water has the shoulders right at the surface.
    const standing = Math.max(bottom, afloat) + SHOULDER * size;
    const shoulder = lerp(standing, surface + 0.02, Math.min(1, this.lean / LEAN.swimming));
    this.y = shoulder - SHOULDER * size - this.dive * (habits.hasRing ? 0.5 : Math.min(DEEPEST_DIVE, depth * 0.6));

    // Whoever runs out of the water throws the arms up.
    const isAlarmed = isBusy || (this.isFleeing && isStepping);
    this.panic = damp(this.panic, isAlarmed && !isUnder ? 1 : 0, isAlarmed ? 12 : 4, dt);
    this.splat = damp(this.splat, this.dirty > 0 ? 1 : 0, this.dirty > 0 ? 9 : 3, dt);
    this.walk = damp(this.walk, isSwimming || isUnder ? -1 : isStepping ? Math.min(1.4, speed / 1.1) : 0, 5, dt);
    this.stride += (isSwimming || isUnder ? 2.2 + speed * 2.6 : isStepping ? 1 + speed * 3.6 : 1.7) * dt;
  }
}

const pivot = new Matrix4();

const SWIMMER_LOOK: ActorLook<Swimmer> = {
  deformation: SWIMMER_DEFORMATION,
  tints: PERSON_LOOK.tints,

  pose(person, matrix, motion, light) {
    const { x, y, z, yaw, size, lean } = person;
    // Leans around the shoulders.
    matrix
      .makeRotationY(yaw)
      .multiply(pivot.makeRotationX(-lean))
      .scale(new Vector3(size, size, size))
      .multiply(pivot.makeTranslation(0, -SHOULDER, 0));
    matrix.elements[12] += x;
    matrix.elements[13] += y + SHOULDER * size;
    matrix.elements[14] += z;
    motion.set(person.stride, person.walk, person.panic, person.splat);
    daylight(1, light);
  },
};

/** People who bathe in the sea around the player. */
export class Swimmers {
  readonly group = new Group();
  readonly people: Swimmer[] = [];
  private readonly bay: Bay;
  private readonly random: () => number;
  private readonly meshes = new Map<SwimmerKind, ActorMesh<Swimmer>>();
  private readonly waiting: Swimmer[] = [];
  private created = 0;

  constructor(bay: Bay, capacity: number, random: () => number = Math.random) {
    this.bay = bay;
    this.random = random;

    for (const kind of new Set(KINDS)) {
      const mesh = new ActorMesh<Swimmer>(createBather(kind), SWIMMER_LOOK, capacity);
      this.meshes.set(kind, mesh);
      this.group.add(mesh.group);
    }
  }

  /** `danger` is where sharks are after somebody. Returns those who have just noticed them, the nearest one first. */
  step(center: { x: number; z: number }, wanted: number, danger: { x: number; z: number } | null, dt: number): Swimmer[] {
    this.populate(center, danger ? 0 : wanted, ARRIVAL, TRIES_PER_STEP);
    const alarmed = this.people.filter((person) => person.swim(this.bay, danger, dt));
    const distance = ({ x, z }: Swimmer) => (danger ? Math.hypot(x - danger.x, z - danger.z) : 0);

    return alarmed.sort((a, b) => distance(a) - distance(b));
  }

  /** Fills the surroundings at once, before the player gets to see them. */
  fill(center: { x: number; z: number }, wanted: number): void {
    this.waiting.push(...this.people.splice(0));
    this.populate(center, wanted, 0, 1500);

    // Gives everybody a different place in what they are doing.
    for (const person of this.people) {
      for (let i = 0; i < 30; i++) {
        person.swim(this.bay, null, 0.1);
      }
    }
  }

  update(viewpoint: Vector3, contourDistance: number): void {
    for (const [kind, mesh] of this.meshes) {
      mesh.update(this.people.filter((person) => person.kind === kind), viewpoint, contourDistance);
    }
  }

  /** `wanted` is 0 while nobody dares to come; those who are there stay. */
  private populate(center: { x: number; z: number }, wanted: number, nearest: number, tries: number): void {
    for (let i = this.people.length - 1; i >= 0; i--) {
      const { x, z } = this.people[i];

      if (Math.hypot(x - center.x, z - center.z) > REACH + 10 || (wanted > 0 && this.people.length > wanted)) {
        this.waiting.push(...this.people.splice(i, 1));
      }
    }

    for (let i = 0; i < tries && this.people.length < wanted; i++) {
      const distance = Math.sqrt(lerp(nearest ** 2, REACH ** 2, this.random()));
      const angle = this.random() * Math.PI * 2;
      const [x, z] = [center.x + Math.cos(angle) * distance, center.z + Math.sin(angle) * distance];
      const person = this.waiting[0] ?? new Swimmer(KINDS[this.created++ % KINDS.length], this.random);
      const { from, to } = HABITS[person.kind];
      const offshore = this.bay.shore.offshoreAt(x, z);

      if (this.waiting.length === 0) {
        this.waiting.push(person);
      }

      if (offshore > from && offshore < to && this.bay.hasRoom(x, z)) {
        this.waiting.shift();
        person.appear(this.bay, x, z);
        this.people.push(person);
      }
    }
  }
}
