import { BufferAttribute, BufferGeometry, Color, Group, MathUtils, Mesh, Vector3 } from "three";
import { angleTo, directionOf, type PigeonBody, type PigeonControls } from "../pigeon/pigeon-body.ts";
import { box, join, type Vector } from "../props/parts.ts";
import type { WoodenPier } from "../props/pier.ts";
import { createOutlineGeometry } from "../props/prop-set.ts";
import type { Collider } from "../world/collider.ts";
import { type Shore, SWELL, type Waves } from "../world/shore.ts";
import { createOutlineMaterial, createToonMaterial } from "../world/toon.ts";
import { STANCE } from "./skateboard.ts";

const BOARD = { length: 1.9, width: 0.52, height: 0.09 };
/** Its middle floats this high above the water, so that the tail stays dry when the nose goes up. */
const FREEBOARD = 0.09;
/** Metres from the pier, and from the beach, where it floats. */
const HOME = { beside: 8, offshore: 19 };

const MAX_SPEED = 8.5;
/** Beating wings get the board going; waves push it when it slides down their front. */
const PUSH = 3.1;
const WAVE_PUSH = 17;
const BRAKE = 5;
const DRAG = { still: 0.25, air: 0.018 };
const TURN_RATE = 1.9;

const GRAVITY = 9.8;
const JUMP = 3.1;
/** Water this much higher than the sea is the crest of a wave, which throws the board higher. */
const CREST = { height: SWELL.height * 0.27, jump: 1.7, spin: 4.2 };
/** Being pressed a little too early still counts. */
const EARLY = 0.14;

/** Sphere around the bird that bumps into piles. */
const RADIUS = 0.27;
const CENTER = 0.5;
const CRASH = 3.2;

const REACH = { across: 1.15, up: 0.7 };
const PAUSE = 1.6;
const FORGOTTEN = 110;
/** Shallower than this, the fin touches the sand. */
const STRANDED = 1.4;

/** Off a wave without or with a full turn, around the piles of the pier, and below it from one side to the other. */
export type SurfTrick = "wave" | "spin" | "slalom" | "under";

export type SurfEvent =
  | { type: "boarded" | "jumped" | "splashed" | "wipedOut" | "left"; position: Vector3 }
  | { type: "trick"; trick: SurfTrick; position: Vector3 };

const DECK = new Color("#fff3dc");
const STRIPE = new Color("#ef6a4c");
const EDGE = new Color("#35adc6");

/** Long pointed board whose nose points to -z, floating with its middle at the surface. */
function createBoard(): BufferGeometry {
  const { length, width, height } = BOARD;
  const [rows, columns] = [44, 12];
  const positions: number[] = [];
  const colors: number[] = [];

  /** `along` runs from the nose (-1) to the tail (1), `across` from the left (-1) to the right edge (1). */
  const surface = (along: number, across: number, side: 1 | -1): Vector => {
    // The nose is more pointed than the tail and bends up.
    const half = (width / 2) * Math.sqrt(1 - Math.abs(along) ** (along < 0 ? 1.9 : 3.4));
    const rocker = along < 0 ? along ** 4 * 0.14 : along ** 6 * 0.03;
    const thickness = (height / 2) * Math.sqrt(Math.max(0, (1 - across ** 2) * (1 - along ** 8)));

    return [across * half, rocker + side * thickness, (along * length) / 2];
  };

  const colorAt = (along: number, across: number, side: 1 | -1) => {
    if (side < 0 || Math.abs(across) > 0.84) {
      return EDGE;
    }

    return Math.abs(across) < 0.17 || (along > 0.44 && along < 0.56) || (along > 0.62 && along < 0.67) ? STRIPE : DECK;
  };

  for (const side of [1, -1] as const) {
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const [a0, a1] = [row, row + 1].map((i) => (i / rows) * 2 - 1);
        const [c0, c1] = [column, column + 1].map((i) => (i / columns) * 2 - 1);
        const [a, b, c, d] = [surface(a0, c0, side), surface(a1, c0, side), surface(a0, c1, side), surface(a1, c1, side)];
        const color = colorAt((a0 + a1) / 2, (c0 + c1) / 2, side);

        for (const corner of side > 0 ? [a, b, c, c, b, d] : [a, c, b, c, d, b]) {
          positions.push(...corner);
          colors.push(...color.toArray());
        }
      }
    }
  }

  const shell = new BufferGeometry();
  shell.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  shell.setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
  smooth(shell);

  return join([shell, box([0.02, 0.16, 0.14], "#2d2f3a", [0, -0.19, length * 0.36])]);
}

/** Gives corners that touch the same normal, although every triangle has its own ones because of its colour. */
function smooth(geometry: BufferGeometry): void {
  geometry.computeVertexNormals();
  const { position, normal } = geometry.attributes;
  const sums = new Map<string, Vector3>();
  const keyOf = (i: number) => [position.getX(i), position.getY(i), position.getZ(i)].map((value) => value.toFixed(4)).join();

  for (let i = 0; i < position.count; i++) {
    const key = keyOf(i);
    sums.set(key, (sums.get(key) ?? new Vector3()).add(new Vector3().fromBufferAttribute(normal, i)));
  }

  for (let i = 0; i < position.count; i++) {
    const { x, y, z } = sums.get(keyOf(i))!.clone().normalize();
    normal.setXYZ(i, x, y, z);
  }
}

/** A surfboard that floats beside the pier. Whoever swims up to it or lands on it can ride the waves. */
export class Surfboard {
  readonly group = new Group();
  readonly position = new Vector3();
  readonly home: { x: number; z: number; yaw: number };
  yaw = 0;
  speed = 0;
  isRidden = false;
  isAirborne = false;
  private climb = 0;
  private pitch = 0;
  private lean = 0;
  /** Full turn in the air, from 0 to 1, and the seconds it takes. */
  private spin = 0;
  private spinTime = 0;
  private jumpedFrom: "crest" | "water" = "water";
  private wanted = 0;
  private untilMount = 0;
  private time = 0;
  private readonly seat = new Vector3();
  private readonly previous = { position: new Vector3(), yaw: 0, pitch: 0, lean: 0 };
  /** Below the pier: the side from which it came, and between which piles it passed the last row. */
  private below: { side: number; row: number; gap: number | null } | null = null;
  private readonly collider: Collider;
  private readonly shore: Shore;
  private readonly pier: WoodenPier;
  private readonly surfaceAt: Waves;

  /** `surfaceAt` gives the height of the waves right now. */
  constructor(collider: Collider, shore: Shore, pier: WoodenPier, surfaceAt: Waves) {
    this.collider = collider;
    this.shore = shore;
    this.pier = pier;
    this.surfaceAt = (x, z) => surfaceAt(x, z) + FREEBOARD;
    this.home = this.findHome();
    const geometry = createBoard();
    this.group.add(new Mesh(geometry, createToonMaterial()), new Mesh(createOutlineGeometry(geometry), createOutlineMaterial()));
    this.group.rotation.order = "YXZ";
    this.reset();
  }

  reset(): void {
    const { x, z, yaw } = this.home;
    this.position.set(x, this.surfaceAt(x, z), z);
    this.yaw = yaw;
    this.speed = 0;
    this.climb = 0;
    this.pitch = 0;
    this.lean = 0;
    this.spin = 0;
    this.isRidden = false;
    this.isAirborne = false;
    this.below = null;
    this.untilMount = 0;
    this.remember();
  }

  /** `controls` is null when nobody is playing. */
  step(body: PigeonBody, controls: PigeonControls | null, dt: number): SurfEvent[] {
    this.remember();
    this.time += dt;
    this.untilMount = Math.max(0, this.untilMount - dt);

    if (this.isRidden && body.mode !== "riding") {
      this.isRidden = false;
    }

    if (!this.isRidden) {
      return this.wait(body, dt);
    }

    if (controls && this.isAirborne && controls.takeoff) {
      this.leave(body, this.velocity().setY(body.tuning.takeoff.up));

      return [{ type: "left", position: body.position.clone() }];
    }

    const events: SurfEvent[] = [];
    this.steer(controls, events, dt);
    const impact = this.glide(events, dt);

    if (impact > CRASH) {
      this.speed *= -0.2;
      this.leave(body, directionOf(this.yaw, 0).multiplyScalar(-1.6).setY(2.6));
      body.knock(new Vector3());

      return [...events, { type: "wipedOut", position: body.position.clone() }];
    }

    if (!this.isAirborne && this.shore.offshoreAt(this.position.x, this.position.z) < STRANDED) {
      this.speed *= 0.3;
      this.leave(body, directionOf(this.yaw, 0).multiplyScalar(1.8).setY(2.4));

      return [...events, { type: "left", position: body.position.clone() }];
    }

    this.passPier(events);
    this.carry(body);

    return events;
  }

  render(alpha: number): void {
    const { previous, group } = this;
    group.position.lerpVectors(previous.position, this.position, alpha);

    group.rotation.set(
      MathUtils.lerp(previous.pitch, this.pitch, alpha),
      previous.yaw + angleTo(previous.yaw, this.yaw) * alpha,
      MathUtils.lerp(previous.lean, this.lean, alpha),
    );
  }

  /** Beside the pier on the side of the sun, where the waves are high. */
  private findHome(): Surfboard["home"] {
    const { from: [ax, az], to: [bx, bz] } = this.pier.lane;
    const length = Math.hypot(bx - ax, bz - az);
    const [dx, dz] = [(bx - ax) / length, (bz - az) / length];

    const beside = (along: number) => ({
      x: ax + dx * along - dz * HOME.beside,
      z: az + dz * along + dx * HOME.beside,
      // Its nose points at the beach, ready to go.
      yaw: Math.atan2(dx, dz) + 0.5,
    });

    for (let along = 0; along < length; along += 1) {
      const place = beside(along);

      if (this.shore.offshoreAt(place.x, place.z) > HOME.offshore) {
        return place;
      }
    }

    return beside(length);
  }

  private wait(body: PigeonBody, dt: number): SurfEvent[] {
    const { x, y, z } = body.position;
    const { position } = this;
    const across = Math.hypot(x - position.x, z - position.z);

    if (across > FORGOTTEN) {
      this.reset();
    }

    this.speed *= Math.exp(-0.9 * dt);
    this.glide([], dt);
    this.yaw += Math.sin(this.time * 0.5) * 0.03 * dt;

    const up = y - position.y;
    const isComing = body.mode === "swimming" || (body.mode === "flying" && body.velocity.y < 1 && !body.stunned);

    if (this.untilMount > 0 || !isComing || across > REACH.across || up < -0.3 || up > REACH.up) {
      return [];
    }

    this.isRidden = true;
    this.wanted = 0;
    this.below = null;
    this.speed = Math.max(0, body.velocity.dot(directionOf(this.yaw, 0)) * 0.6);
    this.carry(body);

    return [{ type: "boarded", position: body.position.clone() }];
  }

  private steer(controls: PigeonControls | null, events: SurfEvent[], dt: number): void {
    const ahead = controls?.walkForward ?? 0;
    this.wanted = controls?.takeoff ? EARLY : Math.max(0, this.wanted - dt);
    const turn = controls ? MathUtils.clamp(angleTo(this.yaw, controls.aimYaw) * 4, -TURN_RATE, TURN_RATE) : 0;
    this.yaw += turn * (this.isAirborne ? 0.4 : 1) * dt;
    this.lean = MathUtils.damp(this.lean, this.isAirborne ? 0 : turn * 0.17 * Math.min(1, this.speed / 3), 7, dt);

    if (this.isAirborne) {
      return;
    }

    if (ahead > 0) {
      this.speed += PUSH * Math.max(0, 1 - this.speed / MAX_SPEED) * dt;
    } else if (ahead < 0 || controls?.brake) {
      this.speed -= Math.min(this.speed, BRAKE * dt);
    }

    if (this.wanted > 0) {
      const { x, y, z } = this.position;
      const isCrest = this.surfaceAt(x, z) - this.shore.level - FREEBOARD > CREST.height;
      this.wanted = 0;
      this.isAirborne = true;
      this.jumpedFrom = isCrest ? "crest" : "water";
      this.climb = JUMP + (isCrest ? CREST.jump : 0);
      this.spin = 0;
      // Fast and high enough for a full turn before the board is back in the water.
      this.spinTime = isCrest && this.speed > CREST.spin ? ((2 * this.climb) / GRAVITY) * 0.82 : 0;
      events.push({ type: "jumped", position: new Vector3(x, y, z) });
    }
  }

  /** Moves the board over the waves or through the air, and returns how hard it ran into something. */
  private glide(events: SurfEvent[], dt: number): number {
    const { position } = this;
    const heading = directionOf(this.yaw, 0);
    const slope = this.slope(heading);

    if (this.isAirborne) {
      this.climb -= GRAVITY * dt;

      if (this.spinTime > 0 && this.spin < 1) {
        const before = MathUtils.smoothstep(this.spin, 0, 1);
        this.spin = Math.min(1, this.spin + dt / this.spinTime);
        this.yaw += (MathUtils.smoothstep(this.spin, 0, 1) - before) * Math.PI * 2;
      }
    } else {
      this.speed += -slope * WAVE_PUSH * (this.isRidden ? 1 : 0.05) * dt;
      this.speed -= (DRAG.still + DRAG.air * this.speed * Math.abs(this.speed)) * dt;
      this.speed = MathUtils.clamp(this.speed, 0, MAX_SPEED * 1.25);
    }

    // During a turn in the air the board keeps going where it went.
    const course = this.isAirborne && this.spin > 0 && this.spin < 1 ? directionOf(this.yaw - MathUtils.smoothstep(this.spin, 0, 1) * Math.PI * 2, 0) : heading;
    const center = position.clone().setY(position.y + CENTER);
    const touched = this.collider.moveSphere(center, course.clone().multiplyScalar(this.speed * dt).setY(this.climb * dt), RADIUS);
    const impact = touched.reduce((most, normal) => Math.max(most, Math.abs(normal.y) < 0.6 ? -normal.dot(course) * this.speed : 0), 0);

    if (impact > 0 && impact <= CRASH) {
      this.speed = Math.max(0, this.speed - impact);
    }

    position.x = center.x;
    position.z = center.z;
    const surface = this.surfaceAt(position.x, position.z);

    if (this.isAirborne) {
      position.y = center.y - CENTER;
      this.pitch = MathUtils.damp(this.pitch, this.climb > 0 ? 0.35 : -0.12, 7, dt);

      if (position.y <= surface && this.climb < 0) {
        this.land(surface, events);
      }
    } else {
      // Fast enough for the steepest wave, into which the board would dip otherwise.
      position.y = MathUtils.damp(position.y, surface, 45, dt);
      // A fast board lifts its nose.
      this.pitch = MathUtils.damp(this.pitch, Math.atan(slope) + this.speed * 0.007, 9, dt);
    }

    return impact;
  }

  private land(surface: number, events: SurfEvent[]): void {
    this.isAirborne = false;
    this.climb = 0;
    this.position.y = surface;
    const position = this.position.clone().setY(surface + 0.5);

    if (!this.isRidden) {
      return;
    }

    events.push({ type: "splashed", position });

    if (this.jumpedFrom === "crest") {
      events.push({ type: "trick", trick: this.spin === 1 ? "spin" : "wave", position });
    }

    this.spin = 0;
  }

  /** How much the water rises towards the nose, per metre. */
  private slope(heading: Vector3): number {
    const { x, z } = this.position;
    const reach = BOARD.length * 0.45;
    const nose = this.surfaceAt(x + heading.x * reach, z + heading.z * reach);
    const tail = this.surfaceAt(x - heading.x * reach, z - heading.z * reach);

    return (nose - tail) / (reach * 2);
  }

  /** Counts passing the piles on changing sides, and crossing below the whole pier. */
  private passPier(events: SurfEvent[]): void {
    const { x, z } = this.position;
    const place = this.pier.below(x, z);
    const position = this.position.clone().setY(this.position.y + 0.8);

    if (!place) {
      if (this.below) {
        const side = this.pier.sideOf(x, z);

        if (side !== this.below.side) {
          events.push({ type: "trick", trick: "under", position });
        }
      }

      this.below = null;

      return;
    }

    if (!this.below) {
      // Where it was just before it came below the deck.
      const { x: px, z: pz } = this.previous.position;
      this.below = { side: this.pier.sideOf(px, pz), row: place.row, gap: null };
    } else if (place.row !== this.below.row) {
      if (this.below.gap !== null && this.below.gap !== place.gap) {
        events.push({ type: "trick", trick: "slalom", position });
      }

      this.below.row = place.row;
      this.below.gap = place.gap;
    }
  }

  private velocity(): Vector3 {
    return directionOf(this.yaw, 0).multiplyScalar(this.speed).setY(this.climb);
  }

  private carry(body: PigeonBody): void {
    this.seat.copy(this.position);
    this.seat.y += BOARD.height / 2 + body.radius;
    body.standOnBoard(this.seat, this.yaw - STANCE, this.velocity());
  }

  private leave(body: PigeonBody, velocity: Vector3): void {
    this.isRidden = false;
    this.isAirborne = false;
    this.climb = 0;
    this.spin = 0;
    this.untilMount = PAUSE;
    body.leap(velocity);
  }

  private remember(): void {
    this.previous.position.copy(this.position);
    this.previous.yaw = this.yaw;
    this.previous.pitch = this.pitch;
    this.previous.lean = this.lean;
  }
}
