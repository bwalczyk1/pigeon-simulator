import { Group, MathUtils, Mesh, Vector3 } from "three";
import { angleTo, directionOf, type PigeonBody, type PigeonControls } from "../pigeon/pigeon-body.ts";
import { TUNING } from "../pigeon/tuning.ts";
import { createOutlineGeometry } from "../props/prop-set.ts";
import { BASIN_PLACE } from "../props/szczepanski-square.ts";
import type { Collider, SurfaceHit } from "../world/collider.ts";
import type { PropLayout } from "../world/prop-layout.ts";
import { createOutlineMaterial, createToonMaterial } from "../world/toon.ts";
import { AXLE, createBoard, DECK_HEIGHT } from "./skateboard-model.ts";

/** On Szczepański Square, beside the hedge in front of the Palace of Art. */
const HOME = { x: -143.9, z: -266.6, yaw: -2.27 };

const MAX_SPEED = 7;
const PUSH = 3.4;
const BRAKE = 7;
/** Slows the board down: always, and for every metre per second. */
const FRICTION = { rolling: 0.3, air: 0.05 };
/** Share of the slope that gets the board going; the scan is a little bumpy. */
const DOWNHILL = 0.75;
const TURN_RATE = 2.9;
/** Speed of a jump that is half a metre and a bit high. */
const OLLIE = 3.65;
/** Being pressed a little too early still counts. */
const EARLY = 0.12;

/** Sphere around the board and its rider that bumps into things, lifted so that small steps do not count. */
const RADIUS = 0.11;
const LIFT = 0.05;
/** Losing the ground by more than this means jumping off an edge. */
const DROP = 0.12;
const STEEPEST = 0.6;
/** Running into something faster than this throws the pigeon off. */
const CRASH = 4.6;
/** Metres below the board in which there is some ground everywhere, except inside of scanned trees. */
const DEPTHS = 60;

/**
 * Jumping down from something, the board turns over once below the feet: the least metres to fall, the seconds before it
 * begins and that are left after it, and its longest duration. The pigeon goes up a little to make room.
 */
const FLIP = { drop: 0.28, before: 0.06, after: 0.16, longest: 0.52, room: 0.13, pivot: 0.075 };
/** Room to both sides that such a jump needs, and how far it is looked ahead. */
const CLEAR_RADIUS = 0.14;
const LOOK_AHEAD = { step: 1 / 30, longest: 2.5 };

const REACH = 0.36;
/** Seconds after getting off in which the board does not pick the pigeon up again. */
const PAUSE = 1.5;
/** The board returns when it was left behind this far away. */
const FORGOTTEN = 90;
/** Standing this much higher than the street is a trick. */
const TRICK_HEIGHT = 0.22;
/** Something above the head within this distance, and metres below a carriage that count as having passed it. */
const HEADROOM = 1;
const PASSAGE = 0.9;
/** Benches are a little larger here, because the board stands on their edges, too. */
const EDGE = 0.2;
/** Benches are narrow, so a jump that would just miss one is drawn towards it: metres to both sides, and how quickly. */
const HELP = { sides: [-0.51, -0.34, -0.17, 0, 0.17, 0.34, 0.51], rate: 11 };

/** The pigeon stands sideways. */
export const STANCE = 1.2;

/** Onto a bench or into the fountain, from one bench to the next, down again without or with a flip, and below a carriage. */
export type Trick = "bench" | "fountain" | "hop" | "down" | "kickflip" | "carriage";

export type SkateEvent =
  | { type: "mounted" | "ollie" | "rolled" | "crashed" | "left"; position: Vector3 }
  | { type: "trick"; trick: Trick; position: Vector3 };

type Bench = Pick<PropLayout["benches"][number], "x" | "z" | "yaw" | "length">;

const UP = new Vector3(0, 1, 0);
const LIFTED = RADIUS + LIFT;

/** A skateboard that somebody forgot. Whoever steps onto it can ride it. */
export class Skateboard {
  readonly group = new Group();
  /** Point on the ground below its middle. */
  readonly position = new Vector3();
  yaw = 0;
  /** Metres per second along its own direction. */
  speed = 0;
  isRidden = false;
  isAirborne = false;
  /** Everything that is worth jumping from one to the next. */
  benches: readonly Bench[] = [];
  private climb = 0;
  /** Up is positive. */
  private pitch = 0;
  private lean = 0;
  private readonly normal = UP.clone();
  private readonly previous = { position: new Vector3(), yaw: 0, pitch: 0, lean: 0, turned: 0 };
  /** The board without its position, which turns over around its middle. */
  private readonly flipper = new Group();
  private flip: { time: number; duration: number } | null = null;
  /** Where the pigeon was put during the last step; it may have been pushed since. */
  private readonly seat = new Vector3();
  private untilMount = 0;
  private wanted = 0;
  /** Whether it is in the air because of a jump, and not because the ground ended. */
  private hasJumped = false;
  /** What it stood on last: a bench by its number, something else that is high and worth nothing, or null for the street. */
  private perch: number | "fountain" | "other" | null = null;
  /** Metres that it has rolled below a carriage. */
  private below = 0;
  /** Height of the street that was touched last. */
  private street = 0;
  private isHome = false;
  private readonly collider: Collider;

  constructor(collider: Collider) {
    this.collider = collider;
    const geometry = createBoard();
    const meshes = [new Mesh(geometry, createToonMaterial()), new Mesh(createOutlineGeometry(geometry), createOutlineMaterial())];

    for (const mesh of meshes) {
      mesh.position.y = -FLIP.pivot;
    }

    this.flipper.position.y = FLIP.pivot;
    this.flipper.add(...meshes);
    this.group.add(this.flipper);
    this.group.rotation.order = "YXZ";
    this.group.visible = false;
  }

  /** How far the board has turned over, from 0 to 1. */
  get turned(): number {
    if (!this.flip) {
      return 0;
    }

    return MathUtils.smoothstep(this.flip.time, FLIP.before, FLIP.before + this.flip.duration);
  }

  /** Lies where it is found. Needs the collisions of the map. */
  reset(): void {
    const ground = this.collider.groundBelow(new Vector3(HOME.x, 6, HOME.z), 12);
    this.position.set(HOME.x, ground?.point.y ?? 0, HOME.z);
    this.street = this.position.y;
    this.yaw = HOME.yaw;
    this.speed = 0;
    this.climb = 0;
    this.pitch = 0;
    this.lean = 0;
    this.isRidden = false;
    this.isAirborne = false;
    this.hasJumped = false;
    this.flip = null;
    this.perch = null;
    this.below = 0;
    this.untilMount = 0;
    this.isHome = true;
    this.remember();
  }

  /** `controls` is null when nobody is playing. */
  step(body: PigeonBody, controls: PigeonControls | null, dt: number): SkateEvent[] {
    this.remember();
    this.untilMount = Math.max(0, this.untilMount - dt);

    if (this.isRidden && body.mode !== "riding") {
      // Somebody else moved the pigeon, for example back to the start.
      this.isRidden = false;
    }

    if (!this.isRidden) {
      return this.wait(body, dt);
    }

    const events: SkateEvent[] = [];
    this.giveWay(body);

    if (controls && this.isAirborne && controls.takeoff) {
      this.leave(body, this.velocity().setY(TUNING.takeoff.up));

      return [{ type: "left", position: body.position.clone() }];
    }

    this.steer(controls, events, dt);
    const impact = this.roll(events, dt);

    if (impact > CRASH) {
      this.speed *= -0.25;
      this.leave(body, directionOf(this.yaw, 0).multiplyScalar(-1.4).setY(2.4));
      body.knock(new Vector3());

      return [...events, { type: "crashed", position: body.position.clone() }];
    }

    this.duck(events, dt);
    this.carry(body);

    return events;
  }

  /** Puts the pigeon back into the air, for example because the board is about to disappear. */
  abandon(body: PigeonBody): void {
    if (this.isRidden) {
      this.leave(body, new Vector3(0, TUNING.takeoff.up, 0));
    }
  }

  render(alpha: number, isVisible: boolean): void {
    this.group.visible = isVisible;

    if (!isVisible) {
      return;
    }

    const { previous, group } = this;
    group.position.lerpVectors(previous.position, this.position, alpha);

    group.rotation.set(
      MathUtils.lerp(previous.pitch, this.pitch, alpha),
      previous.yaw + angleTo(previous.yaw, this.yaw) * alpha,
      MathUtils.lerp(previous.lean, this.lean, alpha),
    );

    // A flip that has just ended is as good as none.
    const turned = this.flip ? MathUtils.lerp(previous.turned, this.turned, alpha) : 0;
    this.flipper.rotation.z = turned * Math.PI * 2;
  }

  private wait(body: PigeonBody, dt: number): SkateEvent[] {
    const { x, y, z } = body.position;
    const distance = Math.hypot(x - this.position.x, z - this.position.z);

    if (!this.isHome && distance > FORGOTTEN) {
      this.reset();
    }

    if (Math.abs(this.speed) > 0.02 || this.isAirborne) {
      // Rolls on alone for a while.
      this.roll([], dt);
    }

    const height = y - TUNING.radius - this.position.y;

    if (this.untilMount > 0 || body.mode !== "grounded" || distance > REACH || Math.abs(height) > 0.3) {
      return [];
    }

    this.isRidden = true;
    this.isHome = false;
    this.wanted = 0;
    this.below = 0;
    this.speed += body.velocity.dot(directionOf(this.yaw, 0)) * 0.5;
    this.carry(body);

    return [{ type: "mounted", position: body.position.clone() }];
  }

  /** People push the pigeon aside, and the board goes along with it. */
  private giveWay(body: PigeonBody): void {
    const shift = body.position.clone().sub(this.seat).setY(0);

    if (shift.lengthSq() > 1e-8) {
      this.position.add(shift);
      this.speed *= 0.6;
    }
  }

  private steer(controls: PigeonControls | null, events: SkateEvent[], dt: number): void {
    const ahead = controls?.walkForward ?? 0;
    this.wanted = controls?.takeoff ? EARLY : Math.max(0, this.wanted - dt);

    const turn = controls ? MathUtils.clamp(angleTo(this.yaw, controls.aimYaw) * 5, -TURN_RATE, TURN_RATE) : 0;
    this.yaw += turn * (this.isAirborne ? 0.6 : 1) * dt;
    this.lean = MathUtils.damp(this.lean, this.isAirborne ? 0 : turn * 0.07 * Math.min(1, Math.abs(this.speed) / 2), 9, dt);

    if (this.isAirborne) {
      return;
    }

    if (ahead > 0) {
      this.speed += PUSH * Math.max(0, 1 - this.speed / MAX_SPEED) * dt;
    } else if (ahead < 0 || controls?.brake) {
      this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), BRAKE * dt);
    }

    if (this.wanted > 0) {
      this.wanted = 0;
      this.isAirborne = true;
      this.hasJumped = true;
      this.climb = OLLIE;
      this.flip = this.planFlip();
      events.push({ type: "ollie", position: this.position.clone() });
    }
  }

  /** Moves the board and returns how hard it ran into something. */
  private roll(events: SkateEvent[], dt: number): number {
    const heading = directionOf(this.yaw, 0);

    if (this.flip) {
      this.flip.time += dt;
    }

    if (this.isAirborne) {
      this.climb -= TUNING.gravity * dt;
    } else {
      const slope = this.normal.dot(heading) * TUNING.gravity * DOWNHILL;
      this.speed += slope * dt;
      const friction = (FRICTION.rolling + FRICTION.air * Math.abs(this.speed)) * dt;
      this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), friction);
    }

    const center = this.position.clone().setY(this.position.y + LIFTED);
    const movement = heading.clone().multiplyScalar(this.speed * dt).setY(this.climb * dt);
    const touched = this.collider.moveSphere(center, movement, RADIUS);
    let impact = 0;

    // They are hollow, and the board is small enough to get in, so what has no ground is as solid as a wall.
    if (!this.collider.groundBelow(center, DEPTHS)) {
      center.copy(this.previous.position).setY(this.previous.position.y + LIFTED);
      impact = Math.abs(this.speed);
      this.climb = 0;
    }

    for (const normal of touched) {
      const into = -normal.dot(heading) * this.speed;

      if (Math.abs(normal.y) < STEEPEST && into > 0) {
        impact = Math.max(impact, into);
      } else if (normal.y <= -STEEPEST) {
        this.climb = Math.min(0, this.climb);
      }
    }

    if (impact > 0 && impact <= CRASH) {
      this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), impact);
    }

    this.follow(center, events, dt);

    return impact;
  }

  /** Stays on the ground, leaves it at an edge or comes back to it. */
  private follow(center: Vector3, events: SkateEvent[], dt: number): void {
    const { position } = this;
    const ground = this.collider.groundBelow(center, LIFTED + (this.isAirborne ? 0.01 : DROP));
    const isGround = ground !== null && ground.normal.y >= STEEPEST;

    if (this.isAirborne) {
      position.copy(center).setY(center.y - LIFTED);
      this.pitch = MathUtils.damp(this.pitch, this.climb > 0.5 ? 0.5 : -0.05, this.climb > 0.5 ? 16 : 9, dt);

      if (this.isRidden && !(isGround && ground.kind === "prop")) {
        this.drawAside(center, dt);
      }

      if (isGround && this.climb <= 0) {
        this.isAirborne = false;
        this.climb = 0;
        position.y = ground.point.y;
        this.touch(ground, true, events);
      }

      return;
    }

    if (!isGround) {
      position.copy(center).setY(center.y - LIFTED);
      this.isAirborne = true;
      this.climb = 0;

      return;
    }

    position.set(center.x, MathUtils.damp(position.y, ground.point.y, 35, dt), center.z);
    this.touch(ground, false, events);
    this.normal.lerp(ground.normal, 1 - Math.exp(-12 * dt)).normalize();
    this.pitch = MathUtils.damp(this.pitch, this.slope(), 14, dt);
  }

  /** Follows the jump that is about to begin; a flip needs a landing that is lower, and nothing on the way to it. */
  private planFlip(): Skateboard["flip"] {
    const center = this.position.clone().setY(this.position.y + LIFTED);
    const heading = directionOf(this.yaw, 0);
    let climb = this.climb;

    for (let time = LOOK_AHEAD.step; time < LOOK_AHEAD.longest; time += LOOK_AHEAD.step) {
      climb -= TUNING.gravity * LOOK_AHEAD.step;
      const movement = heading.clone().multiplyScalar(this.speed * LOOK_AHEAD.step).setY(climb * LOOK_AHEAD.step);
      const touched = this.collider.moveSphere(center, movement, CLEAR_RADIUS);
      const ground = climb < 0 ? this.collider.groundBelow(center, LIFTED + 0.02) : null;

      if (ground && ground.normal.y >= STEEPEST) {
        const duration = Math.min(FLIP.longest, time - FLIP.before - FLIP.after);

        return this.position.y - ground.point.y > FLIP.drop ? { time: 0, duration } : null;
      }

      // The first moment still touches what it stands on.
      if (touched.some((normal) => normal.y < STEEPEST)) {
        return null;
      }
    }

    return null;
  }

  /** Moves a little to the side when there is something to land on. */
  private drawAside(center: Vector3, dt: number): void {
    const heading = directionOf(this.yaw, 0);
    const aside = new Vector3(-heading.z, 0, heading.x);

    const found = HELP.sides.filter((side) => {
      const surface = this.collider.groundBelow(center.clone().addScaledVector(aside, side), LIFTED + 0.4);

      return surface?.kind === "prop" && surface.point.y - this.street > TRICK_HEIGHT;
    });

    if (found.length > 0) {
      // To the middle of it, which is 0 when the board is above the middle already.
      const middle = found.reduce((sum, side) => sum + side, 0) / found.length;
      this.position.addScaledVector(aside, middle * (1 - Math.exp(-HELP.rate * dt)));
    }
  }

  /** Angle between the axles. */
  private slope(): number {
    const heading = directionOf(this.yaw, 0);

    const [front, back] = [AXLE, -AXLE].map((along) => {
      const at = this.position.clone().addScaledVector(heading, along).setY(this.position.y + 0.15);

      return this.collider.groundBelow(at, 0.3)?.point.y ?? this.position.y;
    });

    return MathUtils.clamp(Math.atan2(front - back, AXLE * 2), -0.5, 0.5);
  }

  private touch(surface: SurfaceHit, isLanding: boolean, events: SkateEvent[]): void {
    const { kind, point } = surface;

    if (kind === "ground") {
      this.street = point.y;
    }

    const before = this.perch;
    this.perch = this.perchAt(surface);

    if (!isLanding) {
      return;
    }

    this.normal.copy(UP);
    const position = point.clone().setY(point.y + 0.3);
    const isFlipped = this.turned > 0.98;
    const trick = this.isRidden ? (isFlipped ? "kickflip" : this.trickBetween(before)) : null;
    this.hasJumped = false;
    this.flip = null;
    events.push(trick ? { type: "trick", trick, position } : { type: "rolled", position });
  }

  /** What the landing is worth after having stood somewhere else before. */
  private trickBetween(before: Skateboard["perch"]): Trick | null {
    const { perch } = this;

    if (perch === before || perch === "other") {
      return null;
    }

    if (perch === null) {
      return before === "other" ? null : "down";
    }

    // Benches that nearly touch can be rolled along without a jump.
    if (!this.hasJumped) {
      return null;
    }

    return perch === "fountain" ? "fountain" : typeof before === "number" ? "hop" : "bench";
  }

  private perchAt({ kind, point: { x, y, z } }: SurfaceHit): Skateboard["perch"] {
    if (kind !== "prop" || y - this.street < TRICK_HEIGHT) {
      return null;
    }

    if (Math.hypot(x - BASIN_PLACE.x, z - BASIN_PLACE.z) < BASIN_PLACE.rim) {
      return "fountain";
    }

    const bench = this.benches.findIndex((item) => {
      const [dx, dz] = [x - item.x, z - item.z];
      const [sin, cos] = [Math.sin(item.yaw), Math.cos(item.yaw)];

      // Only the length matters, because they never stand next to each other.
      return Math.abs(dx * cos - dz * sin) < item.length / 2 + EDGE && Math.abs(dx * sin + dz * cos) < 0.8;
    });

    return bench < 0 ? "other" : bench;
  }

  /** Notices when the board comes out from below a carriage. */
  private duck(events: SkateEvent[], dt: number): void {
    const head = this.position.clone().setY(this.position.y + DECK_HEIGHT);

    if (this.collider.raycast(head, UP, HEADROOM)?.kind === "carriage") {
      this.below += Math.abs(this.speed) * dt;

      return;
    }

    if (this.below > PASSAGE) {
      events.push({ type: "trick", trick: "carriage", position: head.setY(head.y + 0.4) });
    }

    this.below = 0;
  }

  private velocity(): Vector3 {
    return directionOf(this.yaw, 0).multiplyScalar(this.speed).setY(this.climb);
  }

  private carry(body: PigeonBody): void {
    this.seat.copy(this.position);
    // Highest when the board stands on its edge.
    this.seat.y += DECK_HEIGHT + TUNING.radius + Math.sin(this.turned * Math.PI) * FLIP.room;
    body.standOnBoard(this.seat, this.yaw - STANCE, this.velocity());
  }

  private leave(body: PigeonBody, velocity: Vector3): void {
    this.isRidden = false;
    this.untilMount = PAUSE;
    body.leap(velocity);
  }

  private remember(): void {
    this.previous.position.copy(this.position);
    this.previous.yaw = this.yaw;
    this.previous.pitch = this.pitch;
    this.previous.lean = this.lean;
    this.previous.turned = this.turned;
  }
}
