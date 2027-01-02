import { Group, MathUtils, Mesh, Quaternion, Vector3 } from "three";
import { angleTo, directionOf, type PigeonBody, type PigeonControls } from "../pigeon/pigeon-body.ts";
import { TUNING } from "../pigeon/tuning.ts";
import { createOutlineGeometry } from "../props/prop-set.ts";
import type { Collider, SurfaceHit } from "../world/collider.ts";
import { createOutlineMaterial, createToonMaterial } from "../world/toon.ts";
import type { Piste } from "./piste.ts";
import { STANCE } from "./skateboard.ts";
import { SnowSpray } from "./snow-spray.ts";
import { createSnowboard, DECK_HEIGHT, SNOWBOARD } from "./snowboard-model.ts";

/** Metres down the way where it lies, and to the side, so that nobody has to land below the gate. */
const HOME = { way: 4, aside: 1.5 };

/** Wings get the board going until it is this fast; the slope does the rest. */
const PUSH = { strength: 3.4, upTo: 6 };
const BRAKE = 9;
/** What slows the board down: always, and with the square of its speed. */
const SNOW = {
  groomed: { friction: 0.35, drag: 0.0095 },
  deep: { friction: 1.1, drag: 0.02 },
  /** Below the finish. */
  loose: { friction: 1, drag: 0.045 },
};
/** Share of the drag when the bird makes itself small. */
const TUCKED = 0.72;
/** Turning takes more room at high speed, and the edges cost some of it. */
const TURN = { rate: 2.5, calm: 22, loss: 0.1 };

const JUMP = 3.2;
/** Seconds after the edge of a kicker in which a jump still counts. */
const LATE = 0.16;

/** Sphere around the board that bumps into things, lifted so that small steps do not count. */
const RADIUS = 0.16;
const LIFT = 0.09;
const LIFTED = RADIUS + LIFT;
/** Losing the ground by more than this means jumping off an edge. */
const DROP = 0.14;
const STEEPEST = 0.55;
/** Running into something faster than this, or coming down this fast, throws the bird off. */
const CRASH = { wall: 6.5, fall: 15 };
/** Metres below the board in which there is some ground everywhere, except inside of scanned trees. */
const DEPTHS = 90;

/**
 * A full turn in the air: seconds that it takes, those before it begins and after it, and the height of the middle
 * around which the bird and its board turn. Coming down before this share of it is done ends badly.
 */
const TURNS = { backflip: 0.95, twist: 0.8 };
const MARGIN = { before: 0.08, after: 0.14 };
const PIVOT = 0.34;
const NEARLY = 0.86;
/** The bird leans into a turn more than its board does. */
const BALANCE = 1.6;
/** Snow that flies up: faster than this, and this much of it when the board comes down. */
const SPRAY = { from: 4, landing: 16 };
/** Seconds in the air that are worth something by themselves. */
const LONG_JUMP = 1;
const LOOK_AHEAD = { step: 1 / 30, longest: 5 };

const REACH = { across: 0.95, up: 0.75 };
/** Seconds after getting off in which the board does not pick the bird up again. */
const PAUSE = 1.5;
/** The board returns to the top when it was left behind this far away. */
const FORGOTTEN = 60;

/** A long jump, turning over backwards or around in the air, and the whole way from the gate at the top to the finish. */
export type SnowTrick = "air" | "backflip" | "twist" | "descent";

export type SnowEvent =
  | { type: "strapped" | "jumped" | "touchedDown" | "crashed" | "left"; position: Vector3 }
  | { type: "trick"; trick: SnowTrick; position: Vector3 };

const UP = new Vector3(0, 1, 0);
const AHEAD = new Vector3(0, 0, -1);
const ASIDE = new Vector3(1, 0, 0);

interface Pose {
  position: Vector3;
  rotation: Quaternion;
  /** How far it has turned in the air, from 0 to 1. */
  turned: number;
}

/** A snowboard at the top of a groomed slope. Whoever stands on it goes down, and the kickers do the rest. */
export class Snowboard {
  readonly group = new Group();
  private readonly model = new Group();
  private readonly spray = new SnowSpray();
  /** Point on the snow below its middle. */
  readonly position = new Vector3();
  yaw = 0;
  /** Metres per second along its own direction, seen from above. */
  speed = 0;
  isRidden = false;
  isAirborne = false;
  /** How hard it turns on its edges, from -1 to the right to 1 to the left. */
  private carving = 0;
  /** Vertical speed, on the snow as well as in the air. */
  private climb = 0;
  private lean = 0;
  private nose = 0;
  private readonly normal = UP.clone();
  private turn: { trick: keyof typeof TURNS; time: number; duration: number } | null = null;
  /** Seconds since it left the ground, and whether that was a jump. */
  private airTime = 0;
  private hasJumped = false;
  private untilMount = 0;
  /** Whether the bird came all the way from the top without getting off. */
  private isRunning = false;
  private isHome = false;
  private readonly seat = new Vector3();
  private readonly previous: Pose = { position: new Vector3(), rotation: new Quaternion(), turned: 0 };
  private readonly collider: Collider;
  private readonly piste: Piste;

  constructor(collider: Collider, piste: Piste) {
    this.collider = collider;
    this.piste = piste;
    const geometry = createSnowboard();
    this.model.add(new Mesh(geometry, createToonMaterial()), new Mesh(createOutlineGeometry(geometry), createOutlineMaterial()));
    this.group.add(this.model, this.spray.mesh);
    this.reset();
  }

  /** How far the bird has turned over or around, from 0 to 1. */
  get turned(): number {
    return this.turn ? MathUtils.smootherstep(this.turn.time, MARGIN.before, MARGIN.before + this.turn.duration) : 0;
  }

  reset(): void {
    const { way, aside } = HOME;
    this.position.copy(this.piste.at(way, aside));
    this.yaw = this.piste.yawAt(way);
    this.speed = 0;
    this.climb = 0;
    this.lean = 0;
    this.nose = 0;
    this.carving = 0;
    this.normal.copy(this.groundAt(this.position)?.normal ?? UP);
    this.turn = null;
    this.isRidden = false;
    this.isAirborne = false;
    this.isRunning = false;
    this.untilMount = 0;
    this.isHome = true;
    this.remember();
  }

  /** `controls` is null when nobody is playing. */
  step(body: PigeonBody, controls: PigeonControls | null, dt: number): SnowEvent[] {
    this.remember();
    this.untilMount = Math.max(0, this.untilMount - dt);
    this.spray.step(dt);

    if (this.isRidden && body.mode !== "riding") {
      // Somebody else moved the bird, for example back to the start.
      this.isRidden = false;
    }

    if (!this.isRidden) {
      return this.wait(body, dt);
    }

    const events: SnowEvent[] = [];

    if (controls?.takeoff && this.isAirborne && (this.hasJumped || this.airTime > LATE)) {
      this.leave(body, this.velocity().setY(body.tuning.takeoff.up));

      return [{ type: "left", position: body.position.clone() }];
    }

    this.steer(controls, events, dt);
    const impact = this.glide(events, dt);

    if (impact) {
      this.speed *= 0.2;
      this.leave(body, directionOf(this.yaw, 0).multiplyScalar(impact === "wall" ? -1.6 : 2.5).setY(2.6));
      body.knock(new Vector3());

      return [...events, { type: "crashed", position: body.position.clone() }];
    }

    this.throwSnow(events);
    this.passGates(events);
    this.carry(body);

    return events;
  }

  render(alpha: number): void {
    const { model } = this;
    const now = this.pose();
    model.position.lerpVectors(this.previous.position, now.position, alpha);
    model.quaternion.slerpQuaternions(this.previous.rotation, now.rotation, alpha);
    this.spray.render();
    const turn = this.turnAt(alpha);

    if (turn) {
      // Around a place above the board, where the bird is.
      const pivot = UP.clone().multiplyScalar(PIVOT);
      model.position.add(pivot).sub(pivot.applyQuaternion(turn));
      model.quaternion.premultiply(turn);
    }
  }

  /** How bird and board are turned in the air between two steps, or null. */
  turnAt(alpha: number): Quaternion | null {
    if (!this.turn) {
      return null;
    }

    const angle = MathUtils.lerp(this.previous.turned, this.turned, alpha) * Math.PI * 2;
    const axis = this.turn.trick === "twist" ? UP : ASIDE.clone().applyAxisAngle(UP, this.yaw);

    return new Quaternion().setFromAxisAngle(axis, angle);
  }

  private wait(body: PigeonBody, dt: number): SnowEvent[] {
    const { x, y, z } = body.position;
    const { position } = this;
    const across = Math.hypot(x - position.x, z - position.z);

    if (!this.isHome && across > FORGOTTEN) {
      this.reset();
    }

    if (this.speed > 0.1 || this.isAirborne) {
      // Without anybody on it, it soon stops.
      this.speed *= Math.exp(-1.6 * dt);
      this.glide([], dt);
    }

    const up = y - body.radius - position.y;
    const isComing = body.mode === "grounded" || (body.mode === "flying" && body.velocity.y < 1 && !body.stunned);

    if (this.untilMount > 0 || !isComing || across > REACH.across || up < -0.4 || up > REACH.up) {
      return [];
    }

    this.isRidden = true;
    this.isHome = false;
    this.isRunning = false;
    this.speed = Math.max(this.speed, body.velocity.dot(directionOf(this.yaw, 0)) * 0.6);
    this.carry(body);

    return [{ type: "strapped", position: body.position.clone() }];
  }

  private steer(controls: PigeonControls | null, events: SnowEvent[], dt: number): void {
    const ahead = controls?.walkForward ?? 0;
    const rate = TURN.rate / (1 + this.speed / TURN.calm);
    const turn = controls ? MathUtils.clamp(angleTo(this.yaw, controls.aimYaw) * 4, -rate, rate) : 0;
    this.yaw += turn * (this.isAirborne ? 0.35 : 1) * dt;
    this.carving = this.isAirborne ? 0 : MathUtils.clamp((turn * this.speed) / 14, -1, 1);
    this.lean = MathUtils.damp(this.lean, this.isAirborne ? 0 : turn * 0.24 * Math.min(1, this.speed / 7), 8, dt);

    if (!this.isAirborne) {
      const { friction, drag } = this.snow();
      this.speed += Math.max(0, ahead) * PUSH.strength * Math.max(0, 1 - this.speed / PUSH.upTo) * dt;
      this.speed += -this.steepness() * TUNING.gravity * this.normal.y ** 2 * dt;
      this.speed -= (friction + drag * (ahead > 0 ? TUCKED : 1) * this.speed ** 2 + Math.abs(turn) * TURN.loss * this.speed) * dt;

      if (ahead < 0 || controls?.brake) {
        this.speed -= BRAKE * dt;
      }

      // The edges hold it where it would slide backwards.
      this.speed = Math.max(0, this.speed);
    }

    if (controls?.takeoff) {
      this.isAirborne = true;
      this.hasJumped = true;
      this.climb += JUMP;
      this.airTime = 0;
      this.turn = this.planTurn(ahead > 0);
      events.push({ type: "jumped", position: this.position.clone() });
    }
  }

  /** What the board slides on. */
  private snow(): { friction: number; drag: number } {
    const way = this.piste.wayAt(this.position.x, this.position.z);

    if (way !== null) {
      return way > this.piste.finish ? SNOW.loose : SNOW.groomed;
    }

    return this.groundAt(this.position)?.kind === "city" ? SNOW.deep : SNOW.groomed;
  }

  /** Metres that the snow rises per metre ahead. */
  private steepness(): number {
    return -this.normal.dot(directionOf(this.yaw, 0)) / Math.max(0.4, this.normal.y);
  }

  /** Moves the board and returns whether it ran into something or came down too hard. */
  private glide(events: SnowEvent[], dt: number): "wall" | "fall" | null {
    const heading = directionOf(this.yaw, 0);

    if (this.isAirborne) {
      this.climb -= TUNING.gravity * dt;
      this.airTime += dt;

      if (this.turn) {
        this.turn.time += dt;
      }
    }

    const center = this.position.clone().setY(this.position.y + LIFTED);
    const touched = this.collider.moveSphere(center, heading.clone().multiplyScalar(this.speed * dt).setY(this.climb * dt), RADIUS);
    let impact = touched.reduce((most, normal) => Math.max(most, Math.abs(normal.y) < STEEPEST ? -normal.dot(heading) * this.speed : 0), 0);

    // Scanned trees are hollow, so what has no ground is as solid as a wall.
    if (!this.collider.groundBelow(center, DEPTHS)) {
      center.copy(this.position).setY(this.position.y + LIFTED);
      impact = this.speed;
    }

    if (impact > CRASH.wall) {
      return "wall";
    }

    this.speed = Math.max(0, this.speed - impact);

    return this.follow(center, events, dt);
  }

  /** Stays on the snow, leaves it at an edge or comes back to it. */
  private follow(center: Vector3, events: SnowEvent[], dt: number): "fall" | null {
    const { position } = this;
    const before = position.y;
    const ground = this.collider.groundBelow(center, LIFTED + (this.isAirborne ? 0.01 : DROP));
    const isGround = ground !== null && ground.normal.y >= STEEPEST;
    position.copy(center).setY(center.y - LIFTED);

    if (!isGround) {
      if (!this.isAirborne) {
        this.isAirborne = true;
        this.hasJumped = false;
        this.airTime = 0;
      }
    } else if (!this.isAirborne) {
      position.y = ground.point.y;
      this.normal.lerp(ground.normal, 1 - Math.exp(-14 * dt)).normalize();
      // The speed with which it leaves the edge of a kicker.
      this.climb = MathUtils.damp(this.climb, (position.y - before) / dt, 30, dt);
    } else {
      const falling = this.climb - (-ground.normal.dot(directionOf(this.yaw, 0)) / ground.normal.y) * this.speed;

      if (falling <= 0) {
        position.y = ground.point.y;

        return this.land(ground, -falling * ground.normal.y, events);
      }
    }

    if (this.isAirborne) {
      this.normal.lerp(UP, 1 - Math.exp(-1.5 * dt)).normalize();
    }

    this.nose = MathUtils.damp(this.nose, this.isAirborne ? MathUtils.clamp(this.climb * 0.05, -0.12, 0.3) : 0, 8, dt);

    return null;
  }

  private land(ground: SurfaceHit, impact: number, events: SnowEvent[]): "fall" | null {
    const { turn, turned, airTime } = this;
    this.isAirborne = false;
    this.turn = null;
    this.normal.copy(ground.normal);
    this.climb = this.steepness() * this.speed;

    if (!this.isRidden) {
      return null;
    }

    if (impact > CRASH.fall || (turn && turned < NEARLY)) {
      return "fall";
    }

    const position = this.position.clone().setY(this.position.y + 0.4);
    const trick = turn?.trick ?? (airTime > LONG_JUMP ? "air" : null);
    events.push({ type: "touchedDown", position });

    if (trick) {
      events.push({ type: "trick", trick, position });
    }

    return null;
  }

  /** Follows the jump that is about to begin; turning over needs more time than turning around. */
  private planTurn(isBackflip: boolean): Snowboard["turn"] {
    const place = this.position.clone();
    const movement = directionOf(this.yaw, 0).multiplyScalar(this.speed * LOOK_AHEAD.step);
    let climb = this.climb;

    for (let time = LOOK_AHEAD.step; time < LOOK_AHEAD.longest; time += LOOK_AHEAD.step) {
      climb -= TUNING.gravity * LOOK_AHEAD.step;
      const from = place.clone().setY(place.y + 1);
      place.add(movement);
      place.y += climb * LOOK_AHEAD.step;
      from.set(place.x, from.y, place.z);
      const ground = climb < 0 ? this.collider.groundBelow(from, 1.5) : null;

      if (ground && ground.point.y >= place.y) {
        const available = time - MARGIN.before - MARGIN.after;
        const trick = isBackflip && available >= TURNS.backflip ? "backflip" : "twist";

        return available >= TURNS[trick] ? { trick, time: 0, duration: TURNS[trick] } : null;
      }
    }

    return null;
  }

  /** Behind the board, to the outside of a turn, and all around when it comes down. */
  private throwSnow(events: readonly SnowEvent[]): void {
    const { position, speed, carving, yaw } = this;
    const heading = directionOf(yaw, 0);
    const tail = position.clone().addScaledVector(heading, -SNOWBOARD.length / 2);

    if (events.some(({ type }) => type === "touchedDown")) {
      this.spray.throwUp(position, heading.multiplyScalar(speed * 0.5).setY(1.4), SPRAY.landing);
    } else if (!this.isAirborne && speed > SPRAY.from && Math.random() < 0.2 + Math.abs(carving) * 1.5) {
      const outwards = new Vector3(-heading.z, 0, heading.x).multiplyScalar(carving * 3.5);
      this.spray.throwUp(tail, outwards.addScaledVector(heading, speed * 0.25).setY(0.8 + Math.abs(carving) * 1.8), 1);
    }
  }

  private passGates(events: SnowEvent[]): void {
    const { start, finish } = this.piste;
    const way = this.piste.wayAt(this.position.x, this.position.z);

    if (way === null) {
      return;
    }

    if (way <= start) {
      this.isRunning = true;
    } else if (way >= finish && this.isRunning) {
      this.isRunning = false;
      events.push({ type: "trick", trick: "descent", position: this.position.clone().setY(this.position.y + 1) });
    }
  }

  private groundAt({ x, y, z }: Vector3): SurfaceHit | null {
    return this.collider.groundBelow(new Vector3(x, y + 0.5, z), 1);
  }

  private velocity(): Vector3 {
    return directionOf(this.yaw, 0).multiplyScalar(this.speed).setY(this.climb);
  }

  private pose(): Pose {
    const rotation = new Quaternion()
      .setFromUnitVectors(UP, this.normal)
      .multiply(new Quaternion().setFromAxisAngle(UP, this.yaw))
      .multiply(new Quaternion().setFromAxisAngle(AHEAD, -this.lean))
      .multiply(new Quaternion().setFromAxisAngle(ASIDE, this.nose));

    return { position: this.position, rotation, turned: this.turned };
  }

  private carry(body: PigeonBody): void {
    const upright = this.normal.clone().applyAxisAngle(directionOf(this.yaw, 0), -this.lean * BALANCE);
    this.seat.copy(this.position).addScaledVector(upright, DECK_HEIGHT + body.radius);
    const turn = this.turnAt(1);

    if (turn) {
      const pivot = this.position.clone().setY(this.position.y + PIVOT);
      this.seat.sub(pivot).applyQuaternion(turn).add(pivot);
    }

    body.standOnBoard(this.seat, this.yaw - STANCE, this.velocity());
    body.surfaceNormal.copy(upright);
  }

  private leave(body: PigeonBody, velocity: Vector3): void {
    this.isRidden = false;
    this.isRunning = false;
    this.turn = null;
    this.untilMount = PAUSE;
    body.leap(velocity);
  }

  private remember(): void {
    const { position, rotation, turned } = this.pose();
    this.previous.position.copy(position);
    this.previous.rotation.copy(rotation);
    this.previous.turned = turned;
  }
}
