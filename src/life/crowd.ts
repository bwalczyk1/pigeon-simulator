import { Color, Group, MathUtils, type Vector3 } from "three";
import { daylight } from "../world/shade.ts";
import { ActorMesh, type ActorLook } from "./actor-mesh.ts";
import type { Ground, Spot } from "./ground.ts";
import { Person } from "./person.ts";
import type { MealKind } from "./meals.ts";
import { createPerson, PERSON_DEFORMATION, type PersonKind, SNACKS } from "./person-model.ts";

/** People live around the player; whoever is left behind turns up again on the other side. */
const REACH = 115;
/** Nobody appears closer than this, except before the start. */
const ARRIVAL = 65;
const TRIES_PER_STEP = 4;
/** Share of the people who would rather be at an attraction than anywhere. */
const ATTRACTED = 0.55;
/** Share among everybody but tourists. */
const CHILDREN = 0.22;
const ELBOW_ROOM = 0.75;

const SHIRTS = ["#e4574c", "#f2b632", "#3f8fd2", "#58a55c", "#f4f1e8", "#8a5fc0", "#ef8fae", "#2e4a7d", "#45b5aa", "#f0834a"];
const TROUSERS = ["#3b4a6b", "#5b6a8c", "#8b7355", "#3a3a44", "#c9b48a", "#6b4a3a", "#7a8471"];
const HAIR = ["#3a2a20", "#5b3a22", "#8a5a2c", "#d9a94a", "#22201f", "#b0b0b4", "#a3412a"];
const SKIN = ["#f6cfae", "#eebb94", "#d99c72", "#a8714a", "#7a4c30", "#f8d9c0"];

export interface Pedestrian extends Person {
  /** Something to eat in the hands. */
  readonly snack: MealKind | null;
  /** Loses the snack, which is returned. */
  letGo(): MealKind | null;
}

/** The colours that everybody has their own of. */
export interface Dressed {
  readonly shirt: Color;
  readonly trousers: Color;
  readonly hair: Color;
  readonly skin: Color;
}

const pick = (colors: string[], random: () => number) => new Color(colors[Math.floor(random() * colors.length)]);

/** Colours for somebody new; `shirts` can be anything that is worn instead of one. */
export const dress = (random: () => number, shirts = SHIRTS): Dressed => ({
  shirt: pick(shirts, random),
  trousers: pick(TROUSERS, random),
  hair: pick(HAIR, random),
  skin: pick(SKIN, random),
});

class Walker extends Person implements Pedestrian, Dressed {
  kind: PersonKind;
  /** What somebody is before being robbed. */
  private readonly own: PersonKind;
  readonly shirt: Color;
  readonly trousers: Color;
  readonly hair: Color;
  readonly skin: Color;

  constructor(kind: PersonKind, random: () => number) {
    const isChild = kind !== "tourist" && random() < CHILDREN;
    super(random, isChild ? 0.62 + random() * 0.12 : 0.93 + random() * 0.14);
    this.kind = kind;
    this.own = kind;
    const { shirt, trousers, hair, skin } = dress(random);
    this.shirt = shirt;
    this.trousers = trousers;
    this.hair = hair;
    this.skin = skin;
  }

  get snack(): MealKind | null {
    return SNACKS[this.kind] ?? null;
  }

  letGo(): MealKind | null {
    const { snack } = this;
    this.kind = snack ? "robbed" : this.kind;

    return snack;
  }

  /** Buys something new to eat. */
  restock(): void {
    this.kind = this.own;
  }
}

export const PERSON_LOOK: ActorLook<Person & Dressed> = {
  deformation: PERSON_DEFORMATION,

  tints: {
    shirt: ({ shirt }) => shirt,
    trousers: ({ trousers }) => trousers,
    hair: ({ hair }) => hair,
    skin: ({ skin }) => skin,
  },

  pose(person, matrix, motion, light) {
    const { x, y, z, size } = person;
    matrix.makeRotationY(person.yaw).scale({ x: size, y: size, z: size } as Vector3).setPosition(x, y, z);
    motion.set(person.stride, person.walk, person.panic, person.splat);
    daylight(person.light, light);
  },
};

/** Everybody walking around the player. */
export class Crowd {
  readonly group = new Group();
  readonly people: Walker[] = [];
  /** Those with a way of their own, who are not drawn here but belong to the crowd in everything else. */
  guests: readonly Pedestrian[] = [];
  private readonly meshes = new Map<PersonKind, ActorMesh<Walker>>();
  private readonly ground: Ground;
  private readonly kinds: readonly PersonKind[];
  private readonly random: () => number;
  /** People still looking for a place to appear. */
  private readonly waiting: Walker[] = [];
  private created = 0;
  /** Places that attract people, like the stalls of a market. */
  attractions: readonly { x: number; z: number }[] = [];

  /** `kinds` tells who comes to this place. */
  constructor(ground: Ground, capacity: number, kinds: readonly PersonKind[], random: () => number = Math.random) {
    this.ground = ground;
    this.kinds = kinds;
    this.random = random;

    // Somebody who is met more often is named more than once.
    for (const kind of new Set<PersonKind>([...kinds, "robbed"])) {
      const mesh = new ActorMesh<Walker>(createPerson(kind), PERSON_LOOK, capacity);
      this.meshes.set(kind, mesh);
      this.group.add(mesh.group);
    }
  }

  get everybody(): Pedestrian[] {
    return [...this.people, ...this.guests];
  }

  step(center: { x: number; z: number }, wanted: number, dt: number): void {
    this.populate(center, wanted);

    for (const person of this.people) {
      person.step(this.ground, dt);
    }

    this.keepApart(dt);
  }

  /** Fills the surroundings at once, before the player gets to see them. */
  fill(center: { x: number; z: number }, wanted: number): void {
    // At least once, because everybody may still be where the player was before.
    for (let i = 0; i === 0 || (i < 40 && this.people.length < wanted); i++) {
      this.populate(center, wanted, 0, 25);
    }

    // Gives everybody a different place in what they are doing.
    for (const person of this.people) {
      person.restock();

      for (let i = 0; i < 12; i++) {
        person.step(this.ground, 0.25);
      }
    }
  }

  update(viewpoint: Vector3, contourDistance: number): void {
    for (const [kind, mesh] of this.meshes) {
      mesh.update(this.people.filter((person) => person.kind === kind), viewpoint, contourDistance);
    }
  }

  /** The person whose body contains a point, if any. */
  at(point: { x: number; y: number; z: number }, margin = 0): Pedestrian | null {
    return this.everybody.find((person) => person.contains(point, margin)) ?? null;
  }

  private populate(center: { x: number; z: number }, wanted: number, nearest = ARRIVAL, tries = TRIES_PER_STEP): void {
    while (this.people.length + this.waiting.length < wanted) {
      this.waiting.push(new Walker(this.kinds[this.created++ % this.kinds.length], this.random));
    }

    for (let i = this.people.length - 1; i >= 0; i--) {
      const { x, z } = this.people[i];

      if (Math.hypot(x - center.x, z - center.z) > REACH + 10 || this.people.length > wanted) {
        this.waiting.push(...this.people.splice(i, 1));
      }
    }

    this.waiting.length = Math.min(this.waiting.length, Math.max(0, wanted - this.people.length));

    for (let i = 0; i < tries && this.waiting.length > 0; i++) {
      const spot = this.choosePlace(center, nearest);

      // Leaving a few steps in every direction keeps people out of corners between cars and walls.
      if (spot && [0, 2, 4].some((turn) => this.ground.way(spot, spot.x + Math.cos(turn) * 3, spot.z + Math.sin(turn) * 3))) {
        const person = this.waiting.pop()!;
        person.place(spot);
        person.restock();
        this.people.push(person);
      }
    }
  }

  /** Somewhere around the player, or in front of an attraction that is not too close to be seen appearing. */
  private choosePlace(center: { x: number; z: number }, nearest: number): Spot | null {
    if (this.attractions.length > 0 && this.random() < ATTRACTED) {
      const { x, z } = this.attractions[Math.floor(this.random() * this.attractions.length)];
      const distance = Math.hypot(x - center.x, z - center.z);

      if (distance > nearest && distance < REACH) {
        return this.ground.openAir(x + (this.random() - 0.5) * 5, z + (this.random() - 0.5) * 5);
      }
    }

    const distance = Math.sqrt(MathUtils.lerp(nearest ** 2, REACH ** 2, this.random()));
    const angle = this.random() * Math.PI * 2;

    return this.ground.openAir(center.x + Math.cos(angle) * distance, center.z + Math.sin(angle) * distance);
  }

  private keepApart(dt: number): void {
    const people = this.everybody;

    for (const [i, a] of people.entries()) {
      for (let j = i + 1; j < people.length; j++) {
        const b = people[j];
        const dx = a.x - b.x;
        const dz = a.z - b.z;

        if (Math.abs(dx) > ELBOW_ROOM || Math.abs(dz) > ELBOW_ROOM) {
          continue;
        }

        const distance = Math.hypot(dx, dz) || 0.01;
        const push = Math.max(0, ELBOW_ROOM - distance) * 2.5 * dt;
        a.nudge((dx / distance) * push, (dz / distance) * push);
        b.nudge((-dx / distance) * push, (-dz / distance) * push);
      }
    }
  }
}
