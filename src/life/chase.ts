import { MathUtils, Vector3 } from "three";
import type { PigeonBody } from "../pigeon/pigeon-body.ts";
import type { Ground } from "./ground.ts";
import { CHILD_SIZE, type Person } from "./person.ts";

/** Children notice a pigeon this close to them, but do not grab at one right beside them. */
const SIGHT = { nearest: 1.6, farthest: 9 };
/** The pigeon has a moment to look around and eat before anybody runs up to it. */
const PEACE = 2;
/** Outstretched arms warn for a moment before the child starts running. */
const WARNING = 0.6;
const LONGEST_CHASE = 5;
const ARM_LENGTH = 0.55;
/** Seconds in the hands of the child; every tug at them makes it shorter. */
const GRIP = 2.2;
const TUG = 0.35;
const PAUSE = [20, 30] as const;
/** Taking off this close to the hands counts as a narrow escape. */
const NARROW = 1.4;
/** Seconds between two looks at where the pigeon went. */
const LOOK_AGAIN = 0.2;

/** Hands stretched forwards, relative to the feet of an adult. */
const HANDS = { height: 1.17, ahead: 0.47 };

type State = "waiting" | "warning" | "running" | "holding";

/** What just happened: the child has the pigeon, the pigeon got away narrowly, or it broke free. */
export type ChaseEvent = "caught" | "escaped" | "freed";

/** A child that wants to catch the pigeon while it is on the ground. Never more than one at a time. */
export class Chase {
  child: Person | null = null;
  state: State = "waiting";
  private readonly ground: Ground;
  private readonly random: () => number;
  /** Seconds left in the current state; while waiting, until somebody may come again. */
  private timer = 0;
  private untilLook = 0;
  private onGround = 0;

  constructor(ground: Ground, random: () => number = Math.random) {
    this.ground = ground;
    this.random = random;
  }

  reset(): void {
    this.child?.rest();
    this.child = null;
    this.state = "waiting";
    this.timer = 0;
    this.onGround = 0;
  }

  /** `isTugging` when the player tries to break free. */
  step(body: PigeonBody, people: readonly Person[], isTugging: boolean, dt: number): ChaseEvent | null {
    this.timer -= dt;
    this.onGround = body.mode === "grounded" ? this.onGround + dt : 0;
    const { child } = this;

    if (!child) {
      if (this.timer <= 0 && this.onGround > PEACE) {
        this.look(body, people);
      }

      return null;
    }

    if (this.state === "holding") {
      return this.hold(body, child, people.includes(child), isTugging);
    }

    const distance = Math.hypot(body.position.x - child.x, body.position.z - child.z);

    if (body.mode !== "grounded") {
      this.giveUp();

      return distance < NARROW ? "escaped" : null;
    }

    // Whoever got hit by a dropping has other worries.
    if (!child.isChasing || !people.includes(child)) {
      this.giveUp();

      return null;
    }

    return this.state === "warning" ? this.warn(body, child) : this.run(body, child, distance, dt);
  }

  /** Looks for a child nearby that can walk straight to the pigeon. */
  private look({ position }: PigeonBody, people: readonly Person[]): void {
    // Not every step, because finding a way is work.
    this.timer = LOOK_AGAIN;

    const near = people
      .filter(({ size, isCalm }) => size < CHILD_SIZE && isCalm)
      .map((person) => ({ person, distance: Math.hypot(position.x - person.x, position.z - person.z) }))
      .filter(({ person, distance }) => distance > SIGHT.nearest && distance < SIGHT.farthest && Math.abs(position.y - person.y) < 1)
      .sort((a, b) => a.distance - b.distance);

    const child = near.find(({ person }) => this.ground.way(person.standing, position.x, position.z) !== null)?.person;

    if (child) {
      this.child = child;
      this.state = "warning";
      this.timer = WARNING;
      child.reachFor(position);
    }
  }

  private warn({ position }: PigeonBody, child: Person): null {
    child.reachFor(position);

    if (this.timer <= 0) {
      this.state = "running";
      this.timer = LONGEST_CHASE;
      this.untilLook = 0;
    }

    return null;
  }

  private run(body: PigeonBody, child: Person, distance: number, dt: number): ChaseEvent | null {
    const { position } = body;

    if (distance < ARM_LENGTH) {
      this.state = "holding";
      this.timer = GRIP;
      this.hold(body, child, true, false);

      return "caught";
    }

    this.untilLook -= dt;

    if (this.untilLook <= 0) {
      this.untilLook = LOOK_AGAIN;
      const way = this.ground.way(child.standing, position.x, position.z);

      if (!way) {
        this.giveUp();

        return null;
      }

      child.runAlong(way);
    }

    if (this.timer <= 0) {
      this.giveUp();
    }

    return null;
  }

  private hold(body: PigeonBody, child: Person, isThere: boolean, isTugging: boolean): ChaseEvent | null {
    this.timer -= isTugging ? TUG : 0;
    const ahead = new Vector3(-Math.sin(child.yaw), 0, -Math.cos(child.yaw));

    if (this.timer > 0 && isThere && child.holds()) {
      const hands = new Vector3(child.x, child.y + HANDS.height * child.size, child.z).addScaledVector(ahead, HANDS.ahead * child.size);
      body.hold(hands);

      return null;
    }

    body.release(ahead);
    this.giveUp();

    return "freed";
  }

  private giveUp(): void {
    this.child?.rest();
    this.child = null;
    this.state = "waiting";
    this.timer = MathUtils.lerp(...PAUSE, this.random());
  }
}
