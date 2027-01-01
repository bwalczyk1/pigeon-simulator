import { Group, MathUtils, type Vector3 } from "three";
import { SEAT_HEIGHT, seatsAt } from "../props/cafe.ts";
import type { PropReach } from "../props/prop-set.ts";
import type { Turned } from "../world/prop-layout.ts";
import { ActorMesh, type ActorLook } from "./actor-mesh.ts";
import { PERSON_LOOK } from "./crowd.ts";
import type { Ground, Spot } from "./ground.ts";
import type { MealKind } from "./meals.ts";
import { HIP } from "./person-model.ts";
import { createDiner, createWaiter, DINER_DEFORMATION, type DinerLook, type DinerMeal } from "./town-models.ts";
import { canLeave, Local, Townsperson } from "./townspeople.ts";

/** Share of the chairs with somebody on them, and of those people with something in their hands. */
const OCCUPIED = 0.46;
const EATING = 0.72;
/** Ice cream is what most people come for. */
const MENU: readonly DinerMeal[] = ["iceCream", "waffle", "iceCream", "fries"];
/** Seconds on the chair until the next order is there. */
const ORDER = [14, 26] as const;
/** Two chairs of different tables may stand in the same place. */
const ELBOW_ROOM = 0.62;
/** Hips above the seat. */
const THIGH = 0.05;

/** Heights above the ground at which nothing may be around somebody who sits, like remains of a scanned tree. */
const HEADROOM = { heights: [0.95, 1.25, 1.5], reach: 0.34 };
/** Where somebody can stand up to: metres behind the chair and the angles to both sides of that. */
const DOORS = { distances: [0.75, 0.9, 1.1], angles: [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8] };

/** Tables this close to each other belong to the same café, and need a waiter for every few of them. */
const NEIGHBOURS = 12;
const TABLES_PER_WAITER = 5;
const MOST_WAITERS = 3;
/** Places between which a waiter can walk, or it would not be worth it. */
const FEWEST_STOPS = 4;
/** What a waiter does: metres to guests who are served, seconds at a table, and until the tray is full again. */
const SERVICE = { reach: 2.2, pause: [1.5, 4], refill: 11 } as const;
/** How often a waiter looks for a way to a table, and then for one around the tables, within some metres of them. */
const SEARCH = { tries: 5, detour: 3, pause: 0.4 };
/** Metres from the tables where a waiter has lost his way. */
const ASTRAY = 12;

/** Metres up to which guests are drawn, and up to which they move. */
const VISIBLE = 125;
const AWAKE = 140;
/** Whoever does not find the way back is there again after some seconds, if the player is not near. */
const LOST = { after: 45, distance: 50 };

const between = ([least, most]: readonly [number, number], random: () => number) => MathUtils.lerp(least, most, random());

/** Somebody on a chair of a café, who jumps up when something falls down or is stolen, and sits down again later. */
export class Diner extends Local {
  readonly role = "diner";
  readonly look: DinerLook;
  private readonly isHungry: boolean;
  private readonly menu: () => DinerMeal;
  private meal: DinerMeal | null = null;
  private untilMeal = 0;

  constructor({ x, y, z, yaw }: Turned, door: Spot, random: () => number) {
    const size = 0.94 + random() * 0.1;
    super({ x, y: y + SEAT_HEIGHT + THIGH - HIP * size, z, yaw }, door, random, size);
    this.look = random() < 0.5 ? "man" : "woman";
    this.isHungry = random() < EATING;
    this.menu = () => MENU[Math.floor(random() * MENU.length)];
    this.serve();
  }

  override get snack(): DinerMeal | null {
    return this.meal;
  }

  /** Whether this guest waits for something to eat. */
  get isWaiting(): boolean {
    return this.isHungry && !this.meal && this.isSettled;
  }

  override letGo(): MealKind | null {
    const { meal } = this;
    this.meal = null;
    this.untilMeal = between(ORDER, this.random);

    return meal;
  }

  serve(): void {
    this.meal = this.isHungry ? this.menu() : null;
  }

  override step(ground: Ground, dt: number): void {
    super.step(ground, dt);

    if (this.isWaiting) {
      this.untilMeal -= dt;

      if (this.untilMeal <= 0) {
        this.serve();
      }
    }
  }
}

/** Walks from table to table with a tray of ice cream. */
export class Waiter extends Townsperson {
  readonly role = "waiter";
  /** Free places beside the tables. */
  private readonly stops: readonly Spot[];
  private isLaden = true;
  private untilLaden = 0;
  private hasArrived = false;

  constructor(stops: readonly Spot[], random: () => number) {
    super(random, 1.02, { shirt: "#ffffff", trousers: "#2f2c3a" });
    this.stops = stops;
    this.pace = 1.15;
    this.begin();
  }

  override get snack(): MealKind | null {
    return this.isLaden ? "iceCream" : null;
  }

  /** Whether none of the tables is near, as after a long chase. */
  get isAstray(): boolean {
    return this.stops.every(({ x, z }) => Math.hypot(x - this.x, z - this.z) > ASTRAY);
  }

  override letGo(): MealKind | null {
    const { snack } = this;
    this.isLaden = false;
    this.untilLaden = SERVICE.refill;

    return snack;
  }

  begin(): void {
    this.place(this.stops[Math.floor(this.random() * this.stops.length)]);
    this.isLaden = true;
    this.hasArrived = false;
  }

  override step(ground: Ground, dt: number): void {
    super.step(ground, dt);

    if (!this.isLaden && this.isCalm) {
      this.untilLaden -= dt;
      this.isLaden = this.untilLaden <= 0;
    }
  }

  /** From one table to another, with a moment at each of them. */
  protected override chooseWay(ground: Ground): Spot[] | null {
    if (this.mood !== "walking") {
      return super.chooseWay(ground);
    }

    if (this.hasArrived) {
      this.hasArrived = false;
      this.halt(between(SERVICE.pause, this.random));

      return null;
    }

    for (let i = 0; i < SEARCH.tries * 2; i++) {
      const { x, z } = this.stops[Math.floor(this.random() * this.stops.length)];
      const isDetour = i >= SEARCH.tries;
      const aside = () => (isDetour ? (this.random() * 2 - 1) * SEARCH.detour : 0);
      const way = ground.way(this.standing, x + aside(), z + aside());

      if (way) {
        this.hasArrived = !isDetour;

        return way;
      }
    }

    if (this.isAstray) {
      return super.chooseWay(ground);
    }

    this.halt(SEARCH.pause);

    return null;
  }
}

/** Whether there is nothing but air around the head and the shoulders of somebody on a chair. */
function hasHeadroom(ground: Ground, { x, y, z }: Turned): boolean {
  const at = (dx: number, dz: number): Spot => ({ x: x + dx * HEADROOM.reach, y, z: z + dz * HEADROOM.reach, sunny: true });

  return HEADROOM.heights.every((height) => [[1, 0], [0, 1], [0.7, 0.7], [0.7, -0.7]].every(([dx, dz]) => ground.isOpen(at(-dx, -dz), at(dx, dz), height)));
}

/** A place behind a chair from which one can walk away, or null if it stands in a corner or in a wall. */
function findDoor(ground: Ground, { x, y, z, yaw }: Turned): Spot | null {
  for (const distance of DOORS.distances) {
    for (const angle of DOORS.angles) {
      const spot = ground.below(x + Math.sin(yaw + angle) * distance, y + 1.5, z + Math.cos(yaw + angle) * distance, 2);
      const isFree = spot && Math.abs(spot.y - y) < 0.3 && ground.isOpen(spot, { x, y, z, sunny: true }, 1.2);

      if (isFree && canLeave(ground, spot)) {
        return spot;
      }
    }
  }

  return null;
}

/** Groups of tables that stand together. */
export function groupTables<T extends { x: number; z: number }>(tables: readonly T[]): T[][] {
  const left = [...tables];
  const groups: T[][] = [];

  while (left.length > 0) {
    const group = [left.pop()!];

    // Grows while it is looked through.
    for (const { x, z } of group) {
      for (let i = left.length - 1; i >= 0; i--) {
        if (Math.hypot(left[i].x - x, left[i].z - z) < NEIGHBOURS) {
          group.push(...left.splice(i, 1));
        }
      }
    }

    groups.push(group);
  }

  return groups;
}

const DINER_LOOK: ActorLook<Diner> = {
  ...PERSON_LOOK,
  deformation: DINER_DEFORMATION,

  pose(person, matrix, motion, light) {
    PERSON_LOOK.pose(person, matrix, motion, light);
    motion.y = person.walk * (1 - person.settled) - person.settled;
  },
};

/** Guests and waiters of all cafés of a map. */
export class Cafes {
  readonly group = new Group();
  readonly diners: Diner[] = [];
  readonly waiters: Waiter[] = [];
  private readonly ground: Ground;
  private readonly guests: { look: DinerLook; meal: DinerMeal | null; mesh: ActorMesh<Diner> }[];
  private readonly staff: { isLaden: boolean; mesh: ActorMesh<Waiter> }[];

  constructor(tables: readonly Turned[], ground: Ground, random: () => number = Math.random) {
    this.ground = ground;

    for (const group of groupTables(tables)) {
      const doors: Spot[] = [];

      for (const seat of group.flatMap(seatsAt)) {
        const isTaken = random() > OCCUPIED || this.diners.some(({ x, z }) => Math.hypot(x - seat.x, z - seat.z) < ELBOW_ROOM);
        const door = isTaken || !hasHeadroom(ground, seat) ? null : findDoor(ground, seat);

        if (door) {
          doors.push(door);
          this.diners.push(new Diner(seat, door, random));
        }
      }

      const stops = doors.filter((door) => doors.some((other) => other !== door && ground.way(door, other.x, other.z)));

      if (stops.length >= FEWEST_STOPS) {
        const count = MathUtils.clamp(Math.round(group.length / TABLES_PER_WAITER), 1, MOST_WAITERS);
        this.waiters.push(...Array.from({ length: count }, () => new Waiter(stops, random)));
      }
    }

    this.guests = (["man", "woman"] as const).flatMap((look) =>
      ([...new Set(MENU), null] as const).map((meal) => ({ look, meal, mesh: new ActorMesh(createDiner(look, meal), DINER_LOOK, Math.max(1, this.diners.length)) })));

    this.staff = [true, false].map((isLaden) => ({ isLaden, mesh: new ActorMesh<Waiter>(createWaiter(isLaden), PERSON_LOOK, Math.max(1, this.waiters.length)) }));
    this.group.add(...[...this.guests, ...this.staff].map(({ mesh }) => mesh.group));
  }

  get people(): readonly Townsperson[] {
    return [...this.diners, ...this.waiters];
  }

  reset(): void {
    for (const diner of this.diners) {
      diner.goHome();
      diner.serve();
    }

    for (const waiter of this.waiters) {
      waiter.begin();
    }
  }

  step(player: { x: number; z: number }, dt: number): void {
    const distanceTo = ({ x, z }: Townsperson) => Math.hypot(x - player.x, z - player.z);

    for (const waiter of this.waiters.filter((person) => distanceTo(person) < AWAKE)) {
      waiter.step(this.ground, dt);

      if (waiter.snack && waiter.isCalm) {
        this.diners.find(({ isWaiting, x, z }) => isWaiting && Math.hypot(x - waiter.x, z - waiter.z) < SERVICE.reach)?.serve();
      }
    }

    for (const waiter of this.waiters) {
      if (waiter.isCalm && distanceTo(waiter) > LOST.distance && waiter.isAstray) {
        waiter.begin();
      }
    }

    for (const diner of this.diners) {
      const distance = distanceTo(diner);

      if (distance < AWAKE) {
        diner.step(this.ground, dt);
      }

      if (diner.awayFor > LOST.after && distance > LOST.distance) {
        diner.goHome();
      }
    }
  }

  update(viewpoint: Vector3, { propDistance, contourDistance }: PropReach): void {
    const isVisible = ({ x, z }: Townsperson) => Math.hypot(x - viewpoint.x, z - viewpoint.z) < VISIBLE * propDistance;
    const diners = this.diners.filter(isVisible);
    const waiters = this.waiters.filter(isVisible);

    for (const { look, meal, mesh } of this.guests) {
      mesh.update(diners.filter((diner) => diner.look === look && diner.snack === meal), viewpoint, contourDistance);
    }

    for (const { isLaden, mesh } of this.staff) {
      mesh.update(waiters.filter(({ snack }) => Boolean(snack) === isLaden), viewpoint, contourDistance);
    }
  }
}
