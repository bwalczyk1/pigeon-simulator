import { DynamicDrawUsage, Group, InstancedMesh, MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import type { PigeonBody } from "../pigeon/pigeon-body.ts";
import { TUNING } from "../pigeon/tuning.ts";
import { ball } from "../props/parts.ts";
import type { Collider } from "../world/collider.ts";
import { createOutlineMaterial, createToonMaterial } from "../world/toon.ts";
import { CHILD_SIZE, type Person } from "./person.ts";

/** Metres to a pigeon worth throwing at, along the ground and above the feet of the child. */
const RANGE = { nearest: 2, farthest: 18, lowest: 0.8, highest: 9 };
/** Raised arms warn for a moment before the ball flies. */
const WIND_UP = 0.6;
/** Seconds until the next ball, and until the one after a hit. */
const PAUSE = [3, 7] as const;
const MERCY = 12;
/** Seconds between two looks at who could throw. */
const LOOK_AGAIN = 0.25;

const SPEED = 15;
/** Metres by which a ball may miss a pigeon that keeps its course, and how much more for every metre per second. */
const ERROR = { least: 0.15, perSpeed: 0.03 };
const BALL_RADIUS = 0.085;
/** Added to the radius of the bird. */
const HIT_DISTANCE = BALL_RADIUS + 0.1;
/** Passing closer than this counts as dodged. */
const CLOSE = 0.95;
const LONGEST_FLIGHT = 4;
/** Share of its speed that a ball gives to the pigeon. */
const PUSH = 0.16;

const UP = new Vector3(0, 1, 0);

/** Metres above a child within which a roof would keep the snow away. */
const ROOF = 14;

const MOST_BALLS = 6;
const MOST_CRUMBS = 48;
const CRUMB_TIME = 0.55;

interface Ball {
  position: Vector3;
  previous: Vector3;
  velocity: Vector3;
  age: number;
  /** Closest that it has been to the pigeon, and whether that was already counted. */
  nearest: number;
  hasPassed: boolean;
}

interface Crumb {
  position: Vector3;
  velocity: Vector3;
  age: number;
  size: number;
}

/** A ball hit the pigeon, or it passed right beside it. */
export type SnowballEvent = { type: "hit" | "dodged"; position: Vector3 };

/** Children throw snowballs at a pigeon that flies low; one of them at a time. */
export class Snowballs {
  readonly group = new Group();
  readonly balls: Ball[] = [];
  thrower: Person | null = null;
  private readonly crumbs: Crumb[] = [];
  private readonly collider: Collider;
  private readonly random: () => number;
  private readonly mesh: InstancedMesh;
  private readonly contour: InstancedMesh;
  /** Seconds until somebody may throw, or until the ball leaves the hand. */
  private timer = 0;

  constructor(collider: Collider, random: () => number = Math.random) {
    this.collider = collider;
    this.random = random;
    const shape = ball(BALL_RADIUS, "#f7fbff");
    this.mesh = new InstancedMesh(shape, createToonMaterial(), MOST_BALLS + 1 + MOST_CRUMBS);
    this.contour = new InstancedMesh(shape, createOutlineMaterial(), MOST_BALLS + 1 + MOST_CRUMBS);
    this.contour.instanceMatrix = this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);

    for (const mesh of [this.mesh, this.contour]) {
      mesh.frustumCulled = false;
      mesh.count = 0;
    }

    this.group.add(this.mesh, this.contour);
  }

  reset(): void {
    this.thrower?.rest();
    this.thrower = null;
    this.balls.length = 0;
    this.crumbs.length = 0;
    this.timer = PAUSE[0];
  }

  /** Nobody throws for a while. */
  rest(): void {
    this.timer = MERCY;
  }

  step(body: PigeonBody, people: readonly Person[], dt: number): SnowballEvent[] {
    this.timer -= dt;

    if (this.thrower) {
      this.windUp(body, this.thrower, people);
    } else if (this.timer <= 0) {
      this.timer = LOOK_AGAIN;
      this.thrower = this.findThrower(body, people);

      if (this.thrower) {
        this.timer = WIND_UP;
        this.thrower.aimAt(body.position);
      }
    }

    for (const crumb of this.crumbs) {
      crumb.age += dt;
      crumb.velocity.y -= TUNING.gravity * dt;
      crumb.position.addScaledVector(crumb.velocity, dt);
    }

    this.crumbs.splice(0, Infinity, ...this.crumbs.filter(({ age }) => age < CRUMB_TIME));

    return [...this.balls].flatMap((item) => this.move(item, body, dt) ?? []);
  }

  render(alpha: number): void {
    const matrix = new Matrix4();
    const turn = new Quaternion();
    const size = new Vector3(1, 1, 1);
    let count = 0;

    if (this.thrower) {
      this.mesh.setMatrixAt(count++, matrix.compose(handOf(this.thrower), turn, size));
    }

    for (const { previous, position } of this.balls) {
      this.mesh.setMatrixAt(count++, matrix.compose(previous.clone().lerp(position, alpha), turn, size));
    }

    // The small crumbs would be all contour.
    this.contour.count = count;

    for (const { position, age, size: scale } of this.crumbs) {
      this.mesh.setMatrixAt(count++, matrix.compose(position, turn, size.setScalar(scale * (1 - age / CRUMB_TIME))));
    }

    this.mesh.count = count;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  /** The nearest child that sees the pigeon and has nothing better to do. */
  private findThrower(body: PigeonBody, people: readonly Person[]): Person | null {
    const { position } = body;

    if (!isTarget(body)) {
      return null;
    }

    const near = people
      .filter(({ size, isCalm }) => size < CHILD_SIZE && isCalm)
      .map((person) => ({ person, distance: Math.hypot(position.x - person.x, position.z - person.z), above: position.y - person.y }))
      .filter(({ distance, above }) =>
        distance > RANGE.nearest && distance < RANGE.farthest && above > RANGE.lowest && above < RANGE.highest)
      .sort((a, b) => a.distance - b.distance);

    return near.find(({ person }) => this.isOutside(person) && this.sees(person, position))?.person ?? null;
  }

  /** There is no snow in the Cloth Hall or below a gate. */
  private isOutside({ x, y, z }: Person): boolean {
    return this.collider.raycast(new Vector3(x, y + 2, z), UP, ROOF) === null;
  }

  private sees(person: Person, target: Vector3): boolean {
    const from = handOf(person);
    const way = target.clone().sub(from);
    const distance = way.length();

    return this.collider.raycast(from, way.divideScalar(distance), distance) === null;
  }

  private windUp(body: PigeonBody, child: Person, people: readonly Person[]): void {
    // Whoever got hit by a dropping has other worries, and a pigeon on the ground is not shot at.
    if (!child.isThrowing || !people.includes(child) || !isTarget(body)) {
      this.finish(child, PAUSE[0]);

      return;
    }

    child.aimAt(body.position);

    if (this.timer <= 0) {
      this.throw(handOf(child), body);
      this.finish(child, MathUtils.lerp(...PAUSE, this.random()));
    }
  }

  private finish(child: Person, pause: number): void {
    child.rest();
    this.thrower = null;
    this.timer = pause;
  }

  /** Aims at where the pigeon will be if it keeps its course. */
  private throw(from: Vector3, { position, velocity, speed }: PigeonBody): void {
    const target = position.clone();
    let time = 0;

    for (let i = 0; i < 4; i++) {
      time = target.distanceTo(from) / SPEED;
      target.copy(position).addScaledVector(velocity, time);
    }

    const error = new Vector3(this.random() - 0.5, this.random() - 0.5, this.random() - 0.5).normalize();
    target.addScaledVector(error, (ERROR.least + speed * ERROR.perSpeed) * this.random());

    const start = target.sub(from).divideScalar(time);
    start.y += (TUNING.gravity * time) / 2;

    if (this.balls.length === MOST_BALLS) {
      this.balls.shift();
    }

    this.balls.push({ position: from.clone(), previous: from.clone(), velocity: start, age: 0, nearest: Infinity, hasPassed: false });
  }

  private move(item: Ball, body: PigeonBody, dt: number): SnowballEvent | null {
    const { position, previous, velocity } = item;
    item.age += dt;
    previous.copy(position);
    // The average of the speed before and after this step keeps the arc exact.
    velocity.y -= (TUNING.gravity * dt) / 2;
    const step = velocity.clone().multiplyScalar(dt);
    velocity.y -= (TUNING.gravity * dt) / 2;
    const length = step.length();
    const obstacle = this.collider.raycast(previous, step.clone().divideScalar(length), length);

    const share = MathUtils.clamp(body.position.clone().sub(previous).dot(step) / length ** 2, 0, 1);
    const closest = previous.clone().addScaledVector(step, share);
    const distance = closest.distanceTo(body.position);
    position.add(step);

    if (distance < body.radius + HIT_DISTANCE && body.mode === "flying" && (!obstacle || obstacle.distance > share * length)) {
      this.burst(item, closest);
      body.knock(velocity.clone().multiplyScalar(PUSH));
      this.rest();

      return { type: "hit", position: closest };
    }

    if (obstacle || item.age > LONGEST_FLIGHT) {
      this.burst(item, obstacle?.point ?? position);
    }

    const isPassing = !item.hasPassed && distance > item.nearest && item.nearest < CLOSE;
    item.hasPassed ||= isPassing;
    item.nearest = Math.min(item.nearest, distance);

    return isPassing && body.mode === "flying" && !body.isLimp ? { type: "dodged", position: body.position.clone() } : null;
  }

  private burst(item: Ball, at: Vector3): void {
    this.balls.splice(this.balls.indexOf(item), 1);

    for (let i = 0; i < 14 && this.crumbs.length < MOST_CRUMBS; i++) {
      const velocity = new Vector3(Math.random() - 0.5, Math.random() - 0.2, Math.random() - 0.5).multiplyScalar(4);
      this.crumbs.push({ position: at.clone(), velocity, age: 0, size: 0.25 + Math.random() * 0.4 });
    }
  }
}

const isTarget = ({ mode, isLimp }: PigeonBody): boolean => mode === "flying" && !isLimp;

/** Raised right hand of an adult with a ball in it, relative to the feet. */
const HAND = new Vector3(0.47, 1.53, -0.04);

const handOf = ({ x, y, z, yaw, size }: Person): Vector3 =>
  HAND.clone().multiplyScalar(size).applyAxisAngle(UP, yaw).add(new Vector3(x, y, z));
