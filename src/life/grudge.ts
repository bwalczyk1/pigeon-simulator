import { Vector3 } from "three";
import type { PigeonBody } from "../pigeon/pigeon-body.ts";
import type { Ground } from "./ground.ts";
import type { Person } from "./person.ts";

/** Seconds that somebody runs after a thief, after a moment of shock. */
const SHOCK = 0.7;
const LONGEST_CHASE = 7;
/** Seconds between two looks at where the bird is. */
const LOOK_AGAIN = 0.25;
/** Waving arms reach this far around somebody, and this high above the feet, but not through the planks of a pier. */
const REACH = { across: 1.05, up: 2.25, down: 0.4 };
/** Nobody runs after a bird that is this high or far away. */
const HOPELESS = { up: 7, across: 30 };
const MOST = 3;

interface Item {
  person: Person;
  /** Seconds since the theft. */
  time: number;
  untilLook: number;
}

/** People whose food was stolen, who want to chase the bird away. */
export class Grudge {
  readonly items: Item[] = [];
  private readonly ground: Ground;

  constructor(ground: Ground) {
    this.ground = ground;
  }

  reset(): void {
    for (const { person } of this.items) {
      person.rest();
    }

    this.items.length = 0;
  }

  provoke(person: Person): void {
    person.duck();

    if (this.items.length < MOST) {
      this.items.push({ person, time: 0, untilLook: 0 });
    }
  }

  /** Returns who has just chased the bird away, if anybody. */
  step(body: PigeonBody, people: readonly Person[], dt: number): Person | null {
    let winner: Person | null = null;

    for (const item of [...this.items]) {
      const { person } = item;
      const { x, y, z } = body.position;
      const across = Math.hypot(x - person.x, z - person.z);
      const up = y - person.y;
      item.time += dt;

      if (item.time < SHOCK) {
        continue;
      }

      const isOver = item.time > LONGEST_CHASE || across > HOPELESS.across || up > HOPELESS.up || person.isDirty || !people.includes(person);

      if (isOver || winner) {
        this.forget(item);
      } else if (across < REACH.across && up < REACH.up && up > -REACH.down) {
        const away = new Vector3(x - person.x, 0, z - person.z);
        body.release(away.lengthSq() > 1e-4 ? away.normalize() : new Vector3(1, 0, 0));
        winner = person;
        this.forget(item);
      } else {
        this.chase(item, body.position, dt);
      }
    }

    return winner;
  }

  private chase(item: Item, { x, z }: Vector3, dt: number): void {
    item.untilLook -= dt;

    if (item.untilLook > 0) {
      return;
    }

    item.untilLook = LOOK_AGAIN;
    const way = this.ground.way(item.person.standing, x, z);

    if (way) {
      item.person.runAlong(way);
    } else {
      item.person.reachFor({ x, z });
    }
  }

  private forget(item: Item): void {
    item.person.rest();
    this.items.splice(this.items.indexOf(item), 1);
  }
}
