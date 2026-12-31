import { MathUtils, Vector3 } from "three";
import type { PigeonMode } from "../pigeon/pigeon-body.ts";
import { passes, type Ring, type VisibleRing } from "./courses.ts";
import { type Character, type Field, Rival, RIVAL_HEIGHT, type Sea, type Seat } from "./rival.ts";
import { Track, type TrackPoint } from "./track.ts";

/** A place in the air with the radius of the ring there, or of the free space where there is none. */
export type AirSpot = [x: number, y: number, z: number, radius: number];

/** Another way than that of the others from one ring to a later one, both given by their number from 1 on. */
export interface Detour {
  from: number;
  to: number;
  way: readonly AirSpot[];
  /** Which place on the way it lands on to eat. */
  meal?: number;
  /** What it says when it turns off. */
  topic?: RemarkTopic;
}

export interface Entrant extends Character {
  detours?: readonly Detour[];
}

/** Where a race leads on one map, and against whom. */
export interface RacePlan {
  /** Middle of the stage from which everybody takes off, and the direction of the first ring. */
  stage: { x: number; z: number; yaw: number };
  /** One after the other; the last one hangs above the stage. */
  rings: readonly AirSpot[];
  /** What leads the rivals around walls that the player can see, by the number of rings before. */
  bends?: Readonly<Record<number, readonly AirSpot[]>>;
  /** From the last ring down to the stage. */
  landing: readonly AirSpot[];
  /** Five of them, from the left end of the row to the right one. */
  rivals: readonly Entrant[];
  /** Metres per second at which they fly, and the share of it that is left when they are far in front of the player. */
  cruise: number;
  patience: number;
  /** Where sharks wait for those who fly low above the sea. */
  sharks?: readonly [x: number, z: number][];
  /** What the last ring is made of. */
  finish: "pretzel" | "lifebuoy";
  /** The race with its icon, and what somebody hears who wins it. */
  words: { name: string; victory: string[] };
}

/** The round stage where everybody sits. */
export const STAGE = { radius: 2.1, height: 0.36 };
/** Seats in a row that is a bit in front of its middle; the free one is for the player. */
export const ROW = { ahead: 0.55, distance: 0.56, free: 3 };

/** Share of the radius of a ring in which rivals fly. */
const LANES = 0.55;
/** Seconds that a meal takes. */
const MEAL_TIME = 2.6;

/** Seconds on the stage until somebody starts counting, and what is counted. */
const SETTLING = 0.6;
const COUNT = 3;
/** Seconds until the next attempt after a false start, and after a race. */
const PAUSE = { falseStart: 1.5, over: 6 };
/** The race goes on without somebody this far away from the next ring, or this many seconds behind all others. */
const LOST = { distance: 140, time: 40 };
/** Seconds between two remarks, and metres from which the player can hear them. */
const REMARKS = { pause: 5, reach: 22 };

/** What a rival has something to say about. */
export type RemarkTopic = "start" | "passing" | "eating" | "shortCut" | "lost" | "dunked" | "bitten" | "hit";

export type RaceEvent =
  | { type: "raceAnnounced" | "falseStart" | "raceLost" }
  | { type: "raceCounted"; count: number; position: Vector3 }
  | { type: "raceStarted"; position: Vector3 }
  | { type: "raceRing"; index: number; ring: Ring }
  | { type: "raceFinished"; place: number; time: number; ring: Ring }
  | { type: "rivalAte"; position: Vector3 }
  | { type: "rivalDunked"; position: Vector3 }
  | { type: "remark"; rival: Rival; topic: RemarkTopic };

/** Metres of the race at which every ring hangs, along straight lines. */
function marksOf(places: readonly Vector3[]): number[] {
  const marks = [0];

  for (const [i, place] of places.slice(1).entries()) {
    marks.push(marks[i] + place.distanceTo(places[i]));
  }

  return marks;
}

const place = ([x, y, z]: AirSpot): Vector3 => new Vector3(x, y, z);
const free = (spot: AirSpot, stop?: number): TrackPoint => ({ at: place(spot), room: Math.max(0, spot[3] * LANES), stop });

/** The way that one of the rivals takes from its seat and back. */
export function createTrack({ rings, bends = {}, landing }: RacePlan, seat: Vector3, marks: readonly number[], detours: readonly Detour[] = []): Track {
  const points: TrackPoint[] = [{ at: seat, room: 0, mark: 0 }];

  for (const [i, ring] of rings.entries()) {
    const number = i + 1;

    if (detours.some(({ from, to }) => number > from && number < to)) {
      continue;
    }

    points.push({ ...free(ring), mark: marks[number] });
    const detour = detours.find(({ from }) => from === number);
    points.push(...(detour?.way ?? bends[number] ?? []).map((spot, k) => free(spot, k === detour?.meal ? MEAL_TIME : undefined)));
  }

  return new Track([...points, ...landing.map((spot) => free(spot)), { at: seat, room: 0, mark: marks.at(-1)! + 100 }]);
}

/** Five other birds wait on a stage until the player sits down between them, and race through a row of rings. */
export class Race {
  readonly plan: RacePlan;
  readonly rings: Ring[];
  readonly rivals: Rival[];
  /** Middle of the upper side of the stage. */
  readonly stage: Vector3;
  /** Seat for the player. */
  readonly seat: Seat;
  state: "open" | "counting" | "running" | "closed" = "open";
  /** Rings that the player has passed. */
  passed = 0;
  /** Seconds since the start. */
  time = 0;
  /** Whether the player knows by now what the stage is for. */
  wasFlown = false;
  private readonly marks: number[];
  private readonly last = new Vector3();
  private clock = 0;
  private untilRemark = 0;
  private sinceAll = 0;

  /** `ground` is the height of the paving around the stage, and `size` that of the birds compared with a pigeon. */
  constructor(plan: RacePlan, ground: number, { size = 1, sea = null as Sea | null } = {}, random: () => number = Math.random) {
    const { rivals, cruise, patience } = plan;
    const { x, z, yaw } = plan.stage;
    this.plan = plan;
    this.stage = new Vector3(x, ground + STAGE.height, z);
    this.rings = createRings(plan, this.stage);
    this.marks = marksOf([this.stage, ...this.rings.map(({ position }) => position)]);

    const seats = Array.from({ length: rivals.length + 1 }, (_, i): Seat => {
      const side = (i - rivals.length / 2) * ROW.distance;
      const position = new Vector3(x - Math.sin(yaw) * ROW.ahead + Math.cos(yaw) * side, this.stage.y, z - Math.cos(yaw) * ROW.ahead - Math.sin(yaw) * side);

      return { position, yaw };
    });

    [this.seat] = seats.splice(ROW.free, 1);

    const field: Field = { finish: this.marks.at(-1)!, cruise, patience, size, sea };

    this.rivals = rivals.map((entrant, i) => {
      const seat = { ...seats[i], position: seats[i].position.clone().setY(this.stage.y + RIVAL_HEIGHT * size) };
      const lane = (i / (rivals.length - 1)) * 2 - 1;

      return new Rival(entrant, createTrack(plan, seat.position, this.marks, entrant.detours), seat, lane, field, random);
    });
  }

  get isRunning(): boolean {
    return this.state === "running";
  }

  /** The ring to fly through. */
  get next(): Ring | null {
    return this.isRunning ? this.rings[this.passed] : null;
  }

  /** That one and the one behind it, so that the player knows where to turn. */
  get visible(): VisibleRing[] {
    const { rings, passed } = this;

    return this.isRunning ? rings.slice(passed, passed + 2).map((ring, i) => ({ ring, isStart: i === 0, isFinish: ring === rings.at(-1) })) : [];
  }

  /** The place of the player among all birds, from 1 on. */
  get place(): number {
    const { mark } = this;

    return 1 + this.rivals.filter((rival) => rival.hasFinished || rival.mark > mark).length;
  }

  /** How far the player has come, in metres of the race. */
  get mark(): number {
    const { marks, passed, rings, last } = this;
    const [from, to] = [marks[passed], marks[Math.min(marks.length - 1, passed + 1)]];
    const left = passed < rings.length ? last.distanceTo(rings[passed].position) : 0;

    return MathUtils.clamp(to - left, from, to);
  }

  reset(): void {
    this.state = "open";
    this.passed = 0;
    this.time = 0;
    this.clock = 0;
    this.untilRemark = 0;

    for (const rival of this.rivals) {
      rival.sitDown();
    }
  }

  /** Whether somebody stands on the stage. */
  isOnStage({ x, y, z }: { x: number; y: number; z: number }): boolean {
    const { stage } = this;

    return Math.hypot(x - stage.x, z - stage.z) < STAGE.radius + 0.15 && y > stage.y - 0.1 && y < stage.y + 0.6;
  }

  /** `isBusy` while the player does something else that a race would disturb. */
  step(player: { position: Vector3; mode: PigeonMode } | null, isBusy: boolean, dt: number): RaceEvent[] {
    const events: RaceEvent[] = [];
    this.untilRemark = Math.max(0, this.untilRemark - dt);

    if (player) {
      const isReady = !isBusy && player.mode === "grounded" && this.isOnStage(player.position);

      if (this.isRunning) {
        this.race(player.position, events, dt);
      } else {
        this.count(isReady, player.position, events, dt);
      }

      this.last.copy(player.position);
    }

    this.moveRivals(player?.position ?? null, events, dt);

    return events;
  }

  /** Lets a rival say something, if the player is close enough to hear it and nobody else has just spoken. */
  remark(rival: Rival, topic: RemarkTopic, events: RaceEvent[], isUrgent = false): void {
    if ((this.untilRemark === 0 || isUrgent) && rival.position.distanceTo(this.last) < REMARKS.reach) {
      this.untilRemark = REMARKS.pause;
      events.push({ type: "remark", rival, topic });
    }
  }

  private count(isReady: boolean, position: Vector3, events: RaceEvent[], dt: number): void {
    if (this.state === "closed") {
      this.clock -= dt;

      if (this.clock <= 0 && this.rivals.every(({ isHome }) => isHome)) {
        this.state = "open";
        this.clock = 0;
      }

      return;
    }

    if (!isReady) {
      if (this.state === "counting") {
        events.push({ type: "falseStart" });
        this.close(PAUSE.falseStart);
      }

      this.clock = this.state === "open" ? 0 : this.clock;

      return;
    }

    const before = this.clock;
    this.clock += dt;

    if (this.state === "open" && this.clock >= SETTLING) {
      this.state = "counting";
      this.clock = 0;
      events.push({ type: "raceAnnounced" }, { type: "raceCounted", count: COUNT, position: position.clone() });
    } else if (this.state === "counting" && Math.floor(this.clock) > Math.floor(before)) {
      const left = COUNT - Math.floor(this.clock);

      if (left > 0) {
        events.push({ type: "raceCounted", count: left, position: position.clone() });
      } else {
        this.begin(position, events);
      }
    }
  }

  private begin(position: Vector3, events: RaceEvent[]): void {
    this.state = "running";
    this.wasFlown = true;
    this.passed = 0;
    this.time = 0;
    this.sinceAll = 0;
    this.untilRemark = 0;
    this.last.copy(position);
    events.push({ type: "raceStarted", position: position.clone() });

    for (const rival of this.rivals) {
      rival.start();
    }

    this.remark(this.rivals[0], "start", events);
  }

  private race(position: Vector3, events: RaceEvent[], dt: number): void {
    this.time += dt;
    const ring = this.rings[this.passed];

    // Whoever missed it comes back from the other side, which is far enough.
    if (passes(ring, this.last, position) || passes(ring, position, this.last)) {
      const { place, time } = this;
      this.passed++;

      if (this.passed === this.rings.length) {
        events.push({ type: "raceFinished", place, time, ring });
        this.close(PAUSE.over);
      } else {
        events.push({ type: "raceRing", index: this.passed, ring });
      }

      return;
    }

    this.sinceAll += this.rivals.every(({ hasFinished }) => hasFinished) ? dt : 0;

    if (this.sinceAll > LOST.time || position.distanceTo(ring.position) > LOST.distance) {
      events.push({ type: "raceLost" });
      this.close(PAUSE.over);
    }
  }

  private close(pause: number): void {
    this.state = "closed";
    this.clock = pause;
  }

  private moveRivals(position: Vector3 | null, events: RaceEvent[], dt: number): void {
    const { mark, marks } = this;
    const player = position && this.isRunning ? { position, mark } : null;

    for (const [i, rival] of this.rivals.entries()) {
      const { isEating, mark: before } = rival;
      const event = rival.step(player, dt);

      if (event) {
        const position = rival.position.clone();
        events.push(event === "ate" ? { type: "rivalAte", position } : { type: "rivalDunked", position });
      }

      if (!player) {
        continue;
      }

      const detour = this.plan.rivals[i].detours?.find(({ from }) => before < marks[from] && rival.mark >= marks[from]);

      if (rival.isEating && !isEating) {
        this.remark(rival, "eating", events);
      } else if (event === "dunked") {
        this.remark(rival, "dunked", events);
      } else if (detour?.topic) {
        this.remark(rival, detour.topic, events);
      } else if (before <= mark && rival.mark > mark && this.time > 6) {
        this.remark(rival, "passing", events);
      }
    }
  }
}

function createRings({ rings }: RacePlan, stage: Vector3): Ring[] {
  const positions = rings.map(place);

  return positions.map((position, i) => {
    const direction = (positions[i + 1] ?? position).clone().sub(positions[i - 1] ?? stage);
    // Upright rings are easier to read than tilted ones.
    direction.y *= 0.4;

    return { position, direction: direction.normalize(), radius: rings[i][3] };
  });
}
