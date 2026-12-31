import { Color, Euler, MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import { angleTo } from "../pigeon/pigeon-body.ts";
import type { Track } from "./track.ts";

const { clamp, damp, lerp } = MathUtils;

/** Larger than the birds around, so that they can be told apart from far away. */
export const RIVAL_SIZE = 1.2;
/** Of the middle of a bird above its feet. */
export const RIVAL_HEIGHT = 0.12 * RIVAL_SIZE;

/** Metres per second in level flight; the player reaches 15 with beating wings. */
const CRUISE = 13.4;
/** How much faster it goes down and slower up, for a slope of one. */
const SLOPE = 0.85;
/** Fastest dive, compared with level flight. */
const DIVE = 1.6;
/** Radians per second that a bird can turn; it slows down for anything tighter. */
const TURN = 2.5;
/** How quickly the speed changes, and the deceleration before a stop. */
const RESPONSE = 1.7;
const BRAKING = 9;
/** Slowest approach to a place on the ground. */
const TOUCHDOWN = 0.5;

/** The one in front waits a little for the player, the one behind hurries: metres apart for the whole effect. */
const COMPANY = { ahead: 60, slowest: 0.88, behind: 45, fastest: 1.03 };

/** Hit by a dropping: seconds until it flies on, what is left of its speed, and metres that it sinks. */
const HIT = { time: 2.4, speed: 0.3, drop: 0.9 };
/** Sphere around the body that a dropping has to touch, a little larger than the wings. */
const TARGET = 0.6;
/** Metres that everybody keeps from the player. */
const ELBOW_ROOM = 1.1;
/** Metres after the start and before the end in which a bird comes to its lane and leaves it. */
const MERGING = 14;

export type RivalId = "turbo" | "cwaniak" | "lasuch" | "zenek" | "krysia";

export interface Character {
  id: RivalId;
  /** Colour of the scarf and of the sign above. */
  scarf: Color;
  feathers: Color;
  /** Share of the usual speed, by the share of the race that is behind. */
  pace(share: number): number;
  /** Seconds until it notices the start. */
  reaction: number;
}

/** From the front row's left end to its right end. */
export const CHARACTERS: readonly Character[] = [
  // Nobody is faster at the start, and nobody more tired at the end.
  { id: "turbo", scarf: new Color("#e8413c"), feathers: new Color("#ffffff"), pace: (share) => lerp(1.16, 0.92, clamp((share - 0.3) / 0.35, 0, 1)), reaction: 0.05 },
  // Knows the shortest way.
  { id: "cwaniak", scarf: new Color("#9b4fd0"), feathers: new Color("#b9bccb"), pace: () => 0.92, reaction: 0.3 },
  // Would win easily if there was nothing to eat.
  { id: "lasuch", scarf: new Color("#ff9d2b"), feathers: new Color("#e6cdbb"), pace: () => 1.08, reaction: 0.25 },
  { id: "zenek", scarf: new Color("#3f8fd2"), feathers: new Color("#d6dae6"), pace: () => 0.89, reaction: 0.4 },
  // Takes it easy until the last third.
  { id: "krysia", scarf: new Color("#45b35c"), feathers: new Color("#f3ead8"), pace: (share) => lerp(0.87, 1.09, clamp((share - 0.55) / 0.2, 0, 1)), reaction: 0.6 },
];

export interface Seat {
  /** Middle of the bird that sits there. */
  position: Vector3;
  yaw: number;
}

/** Another pigeon in the race. It follows a track, but in its own way. */
export class Rival {
  readonly character: Character;
  readonly track: Track;
  readonly position = new Vector3();
  readonly matrix = new Matrix4();
  yaw = 0;
  pitch = 0;
  roll = 0;
  /** Animation: wing beat, spread wings and pecking. */
  beat: number;
  air = 0;
  peck = 0;
  speed = 0;
  /** Metres flown on its track. */
  way = 0;
  hasFinished = false;
  isDirty = false;
  private readonly seat: Seat;
  /** Place beside the others, from -1 on the left to 1 on the right. */
  private readonly lane: number;
  /** Metres at which the race is over. */
  private readonly finish: number;
  private readonly previous = new Vector3();
  /** Metres that it keeps out of the way of the player. */
  private readonly dodge = new Vector3();
  private isFlying = false;
  private wait = 0;
  private sinceHit = Infinity;
  /** Stops that are behind it. */
  private served = 0;
  private clock: number;

  /** `finish` is the mark on the track where the race is over. */
  constructor(character: Character, track: Track, seat: Seat, lane: number, finish: number, random: () => number = Math.random) {
    this.character = character;
    this.track = track;
    this.seat = seat;
    this.lane = lane;
    this.finish = finish;
    this.beat = random() * 6;
    this.clock = random() * 10;
    this.sitDown();
  }

  // The drawing code sorts by these.
  get x(): number {
    return this.position.x;
  }

  get z(): number {
    return this.position.z;
  }

  get isHome(): boolean {
    return !this.isFlying;
  }

  /** How far it has come, in metres of the race. */
  get mark(): number {
    return this.track.markAt(this.way);
  }

  /** Whether it eats while the others fly on. */
  get isEating(): boolean {
    return this.isFlying && this.served < this.track.stops.length && this.wait > 0 && this.way > 0;
  }

  /** Takes off for the race. */
  start(): void {
    this.sitDown();
    this.isFlying = true;
    this.wait = this.character.reaction;
  }

  /** Back to the seat, at once. */
  sitDown(): void {
    const { position, yaw } = this.seat;
    this.isFlying = false;
    this.isDirty = false;
    this.hasFinished = false;
    this.way = 0;
    this.speed = 0;
    this.wait = 0;
    this.served = 0;
    this.sinceHit = Infinity;
    this.dodge.set(0, 0, 0);
    this.position.copy(position);
    this.previous.copy(position);
    this.yaw = yaw;
    this.pitch = 0;
    this.roll = 0;
    this.air = 0;
  }

  contains(point: Vector3): boolean {
    return this.isFlying && point.distanceTo(this.position) < TARGET;
  }

  /** A dropping landed on its back, so it tumbles for a moment. */
  hit(): void {
    this.isDirty = true;
    this.sinceHit = 0;
    this.wait += this.isEating ? HIT.time : 0;
  }

  /**
   * `player` is where the player is and how far along the race; null while nobody races.
   * Returns whether it has just eaten up something.
   */
  step(player: { position: Vector3; mark: number } | null, dt: number): boolean {
    this.clock += dt;
    this.sinceHit += dt;
    this.previous.copy(this.position);

    if (!this.isFlying) {
      this.rest(dt);

      return false;
    }

    if (this.wait > 0) {
      return this.pause(dt);
    }

    this.fly(player, dt);
    this.hasFinished ||= this.mark >= this.finish;

    return false;
  }

  /** `alpha` is the position between the last two steps. */
  updateMatrix(alpha: number): void {
    const place = this.previous.clone().lerp(this.position, alpha);
    // Turns over once when it was hit.
    const tumble = this.sinceHit < HIT.time ? Math.sin(Math.min(1, this.sinceHit / 0.9) * Math.PI * 0.5) * Math.PI * 2 : 0;
    this.matrix.compose(
      place,
      new Quaternion().setFromEuler(new Euler(this.pitch, this.yaw, this.roll + tumble, "YXZ")),
      new Vector3(RIVAL_SIZE, RIVAL_SIZE, RIVAL_SIZE),
    );
  }

  /** Sits on the stage, looks around and pecks at crumbs. */
  private rest(dt: number): void {
    const { yaw } = this.seat;
    const mood = Math.sin(this.clock * 0.7 + this.lane * 5);
    this.yaw += angleTo(this.yaw, yaw + Math.sin(this.clock * 0.9 + this.lane * 3) * 0.35) * Math.min(1, 5 * dt);
    this.pose(0, mood > 0.55 ? 0.6 + Math.sin(this.clock * 13) * 0.3 : 0, dt);
  }

  /** Waits for the start or finishes its meal. */
  private pause(dt: number): boolean {
    const hasLanded = this.way > 0;
    this.wait -= dt;
    this.speed = 0;
    this.pose(0, hasLanded ? 0.72 + Math.sin(this.clock * 20) * 0.28 : 0, dt);

    if (this.wait > 0 || !hasLanded) {
      return false;
    }

    this.served++;

    return true;
  }

  private pose(pitch: number, peck: number, dt: number): void {
    this.pitch = damp(this.pitch, pitch, 10, dt);
    this.roll = damp(this.roll, 0, 10, dt);
    this.air = damp(this.air, 0, 12, dt);
    this.peck = damp(this.peck, peck, 18, dt);
  }

  private fly(player: { position: Vector3; mark: number } | null, dt: number): void {
    const { track } = this;
    const stop = track.stops[this.served];
    const end = stop?.way ?? track.length;
    this.speed = Math.min(damp(this.speed, this.wantedSpeed(player), RESPONSE, dt), Math.sqrt(2 * BRAKING * Math.max(0, end - this.way)) + TOUCHDOWN);
    this.way = Math.min(end, this.way + this.speed * dt);
    this.place(player?.position ?? null, dt);

    if (this.way < end) {
      return;
    }

    if (stop) {
      this.wait = stop.seconds;
    } else {
      this.isFlying = false;
    }
  }

  private wantedSpeed(player: { mark: number } | null): number {
    const { track, way, character, sinceHit } = this;
    // Looks a little ahead, as one does before a corner.
    const slope = track.directionAt(way + 2).y;
    const bend = Math.max(track.bendAt(way + 1), track.bendAt(way + 4), 1e-3);
    const effort = clamp(1 - slope * SLOPE, 0.55, DIVE) * character.pace(this.mark / this.finish);
    const lead = player ? this.mark - player.mark : 0;
    const company = lead > 0 ? lerp(1, COMPANY.slowest, Math.min(1, lead / COMPANY.ahead)) : lerp(1, COMPANY.fastest, Math.min(1, -lead / COMPANY.behind));
    const speed = Math.min(CRUISE * effort * company, TURN / bend);

    return sinceHit < HIT.time ? speed * lerp(HIT.speed, 1, (sinceHit / HIT.time) ** 3) : speed;
  }

  /** Moves to where the track is now, in its own lane and out of the way of the player. */
  private place(player: Vector3 | null, dt: number): void {
    const { track, way, position, dodge, clock, lane, sinceHit } = this;
    const direction = track.directionAt(way);
    const side = new Vector3(-direction.z, 0, direction.x).normalize();
    const middle = track.at(way);
    const room = track.roomAt(way);

    if (player) {
      const apart = position.clone().sub(player);
      const distance = apart.length();
      const push = distance < ELBOW_ROOM && distance > 0.01 ? apart.multiplyScalar((ELBOW_ROOM - distance) / distance) : apart.set(0, 0, 0);
      dodge.lerp(dodge.clone().add(push).clampLength(0, Math.min(ELBOW_ROOM, room)), 1 - Math.exp(-10 * dt));
    }

    dodge.multiplyScalar(Math.exp(-1.5 * dt));

    // Everybody has a lane in the air, but only one place on the ground.
    const ends = [way, track.length - way, ...track.stops.map((stop) => Math.abs(stop.way - way))];
    const sinking = sinceHit < HIT.time ? Math.sin((sinceHit / HIT.time) * Math.PI) * HIT.drop : 0;
    const offset = side.multiplyScalar((lane + Math.sin(clock * 0.6 + lane * 4) * 0.18) * room).add(dodge);
    offset.y += (Math.sin(clock * 0.8 + lane * 9) * 0.35 - sinking) * Math.min(1, room);
    position.copy(middle).addScaledVector(offset, MathUtils.smoothstep(Math.min(...ends), 0, MERGING));
    this.turn(dt, direction.y);
  }

  /** Attitude that follows from the way since the last step. */
  private turn(dt: number, slope: number): void {
    const moved = this.position.clone().sub(this.previous);

    if (moved.lengthSq() < 1e-8) {
      return;
    }

    const turn = angleTo(this.yaw, Math.atan2(-moved.x, -moved.z));
    this.yaw += turn * Math.min(1, 9 * dt);
    this.roll = damp(this.roll, clamp(turn * 1.6, -1, 1), 6, dt);
    this.pitch = damp(this.pitch, clamp(Math.atan2(moved.y, Math.hypot(moved.x, moved.z)) * 0.8, -0.8, 0.8), 8, dt);
    this.air = damp(this.air, 1, 14, dt);
    this.peck = damp(this.peck, 0, 14, dt);

    if (slope < -0.12) {
      // Glides down with the wings spread.
      this.beat += angleTo(this.beat, 0.1) * Math.min(1, 10 * dt);
    } else {
      this.beat += dt * Math.PI * 2 * (6.2 + slope * 3);
    }
  }
}
