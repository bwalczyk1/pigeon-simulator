import { Color, Group, MathUtils, Vector3 } from "three";
import type { Shore } from "../world/shore.ts";
import { ActorMesh } from "./actor-mesh.ts";
import { type Dressed, type Pedestrian, PERSON_LOOK } from "./crowd.ts";
import type { Ground, Spot } from "./ground.ts";
import type { MealKind } from "./meals.ts";
import { Person } from "./person.ts";
import { createPerson, type PersonKind, SNACKS } from "./person-model.ts";

/** He walks close to the water: metres from it, between two places on his way, the shortest way worth it, and metres per second. */
const WALK = { inland: 6.5, step: 5, shortest: 60, pace: 1.5 };
/** Further away from his way than this he looks for the nearest place on it. */
const ASTRAY = 14;
/** Metres from the player: where he may appear, how far he comes from at most, where he may vanish, and where he is given up. */
const NEAREST = 65;
const FARTHEST = 120;
const DISCREET = 60;
const LOST = 170;
/** Seconds until he comes for the first time, and from the end of one walk until the next. */
const FIRST = [25, 45] as const;
const NEXT = [80, 140] as const;
/** Seconds between two calls, how long he stands still for one, and how many metres it carries. */
const CALL = { pause: [6, 10], time: 2.4, reach: 55 } as const;

export const STOCK = 5;
/** Seconds until he has taken the next cob out of his tray. */
const REFILL = 4;

export type SellerEvent = { type: "sellerCame" } | { type: "sellerCalled"; position: Vector3; isSoldOut: boolean };

const between = ([least, most]: readonly [number, number], random: () => number) => MathUtils.lerp(least, most, random());

/** Free ways along the water from one obstacle, like a pier, to the next. */
export function findStrolls(shore: Shore, ground: Ground): Spot[][] {
  const { coast } = shore.info;
  const strolls: Spot[][] = [[]];

  for (const [i, [bx, bz]] of coast.slice(1).entries()) {
    const [ax, az] = coast[i];
    const length = Math.hypot(bx - ax, bz - az);
    const [dx, dz] = [(bx - ax) / (length || 1), (bz - az) / (length || 1)];

    for (let along = 0; along < length; along += WALK.step) {
      const [x, z] = [ax + dx * along + dz * WALK.inland, az + dz * along - dx * WALK.inland];
      const stroll = strolls.at(-1)!;
      const last = stroll.at(-1);
      const next = last && ground.way(last, x, z)?.at(-1);

      if (next) {
        stroll.push(next);

        continue;
      }

      const start = ground.openAir(x, z);
      strolls.push(start ? [start] : []);
    }
  }

  return strolls.filter((stroll) => stroll.length * WALK.step >= WALK.shortest);
}

/** Walks along the beach now and then with a tray full of boiled corn, and praises it loudly. */
export class CornSeller extends Person implements Pedestrian, Dressed {
  kind: PersonKind = "cornSeller";
  // Yellow corn would not stand out from a yellow shirt.
  readonly shirt = new Color("#3f8fcf");
  readonly trousers = new Color("#3f9a57");
  readonly hair = new Color("#5b3a22");
  readonly skin = new Color("#d99c72");
  isOut = false;
  /** Cobs left, with the one in his hand. */
  stock = STOCK;
  /** Seconds until he comes. */
  untilWalk = 0;
  private readonly strolls: readonly Spot[][];
  private readonly chance: () => number;
  private stroll: Spot[] = [];
  /** Place on his way that he goes to, and in which direction the one after it is. */
  private next = 0;
  private direction: 1 | -1 = 1;
  private hasArrived = false;
  private untilCall = 0;
  private untilRefill = 0;

  constructor(strolls: readonly Spot[][], random: () => number = Math.random) {
    super(random, 1.03);
    this.pace = WALK.pace;
    this.strolls = strolls;
    this.chance = random;
    this.reset();
  }

  get snack(): MealKind | null {
    return SNACKS[this.kind] ?? null;
  }

  get isSoldOut(): boolean {
    return this.stock === 0;
  }

  letGo(): MealKind | null {
    const { snack } = this;

    if (snack) {
      this.stock--;
      this.kind = "emptySeller";
      this.untilRefill = REFILL;
    }

    return snack;
  }

  reset(): void {
    this.rest();
    this.isOut = false;
    this.untilWalk = between(FIRST, this.chance);
  }

  /** Waits for his time, and then walks past the player. */
  visit(ground: Ground, player: { x: number; z: number }, dt: number): SellerEvent[] {
    this.untilWalk = Math.max(0, this.untilWalk - dt);

    if (!this.isOut) {
      return this.untilWalk === 0 && this.comeOut(player) ? [{ type: "sellerCame" }] : [];
    }

    super.step(ground, dt);
    this.refill(dt);
    const distance = Math.hypot(player.x - this.x, player.z - this.z);

    if (distance > LOST || (this.hasArrived && distance > DISCREET && this.isCalm)) {
      this.isOut = false;
      this.untilWalk = between(NEXT, this.chance);

      return [];
    }

    return this.call(distance, dt);
  }

  /** Follows the water; when something stands there he walks around for a while and tries the place after it. */
  protected override chooseWay(ground: Ground): Spot[] | null {
    const { stroll, standing } = this;
    const distanceTo = ({ x, z }: Spot) => Math.hypot(x - standing.x, z - standing.z);

    if (!stroll[this.next]) {
      this.hasArrived = true;
      this.direction = this.direction === 1 ? -1 : 1;
      this.next = MathUtils.clamp(this.next, 0, stroll.length - 1) + this.direction;
    }

    if (distanceTo(stroll[this.next]) > ASTRAY) {
      this.next = nearestIndex(stroll.map(distanceTo));
    }

    const { x, z } = stroll[this.next];
    this.next += this.direction;

    return ground.way(standing, x, z) ?? super.chooseWay(ground);
  }

  /** Appears as near as nobody notices, and walks towards the player; false when the player is not at the beach. */
  private comeOut({ x, z }: { x: number; z: number }): boolean {
    const distanceTo = (spot: Spot | undefined) => (spot ? Math.hypot(spot.x - x, spot.z - z) : Infinity);
    const places = this.strolls.flatMap((stroll) => stroll.map((spot, index) => ({ stroll, index, distance: distanceTo(spot) })));
    const hidden = places.filter(({ distance }) => distance > NEAREST && distance < FARTHEST);

    if (hidden.length === 0) {
      return false;
    }

    const { stroll, index } = hidden[nearestIndex(hidden.map(({ distance }) => distance))];
    this.stroll = stroll;
    this.direction = distanceTo(stroll[index + 1]) < distanceTo(stroll[index - 1]) ? 1 : -1;
    this.next = index + this.direction;
    this.place(stroll[index]);
    this.isOut = true;
    this.hasArrived = false;
    this.stock = STOCK;
    this.kind = "cornSeller";
    this.untilCall = 1;

    return true;
  }

  private refill(dt: number): void {
    if (this.snack || this.isSoldOut || !this.isCalm) {
      return;
    }

    this.untilRefill -= dt;

    if (this.untilRefill <= 0) {
      this.kind = "cornSeller";
    }
  }

  private call(distance: number, dt: number): SellerEvent[] {
    this.untilCall -= dt;

    if (this.untilCall > 0 || !this.isCalm || distance > CALL.reach) {
      return [];
    }

    this.untilCall = CALL.time + between(CALL.pause, this.chance);
    this.halt(CALL.time);

    return [{ type: "sellerCalled", position: new Vector3(this.x, this.y + this.height, this.z), isSoldOut: this.isSoldOut }];
  }
}

const nearestIndex = (distances: number[]): number => distances.indexOf(Math.min(...distances));

/** Draws him, with or without a cob in his hand. */
export class SellerStage {
  readonly group = new Group();
  private readonly meshes = (["cornSeller", "emptySeller"] as const).map((kind) => ({ kind, mesh: new ActorMesh(createPerson(kind), PERSON_LOOK, 1) }));

  constructor() {
    this.group.add(...this.meshes.map(({ mesh }) => mesh.group));
  }

  render(seller: CornSeller, viewpoint: Vector3, contourDistance: number): void {
    for (const { kind, mesh } of this.meshes) {
      mesh.update(seller.isOut && seller.kind === kind ? [seller] : [], viewpoint, contourDistance);
    }
  }
}
