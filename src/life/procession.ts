import { CatmullRomCurve3, Color, Group, MathUtils, Vector3 } from "three";
import type { Note } from "../engine/trumpet.ts";
import { angleTo } from "../pigeon/pigeon-body.ts";
import { daylight } from "../world/shade.ts";
import { ActorMesh, type ActorLook } from "./actor-mesh.ts";
import type { Ground } from "./ground.ts";
import { repeated } from "./hejnal.ts";
import { DRUM_TIME, KRAKOWIAK, KRAKOWIAK_TIME } from "./krakowiak.ts";
import { createLajkonik, createMarcher, LAJKONIK_DEFORMATION, LAJKONIK_HEIGHT, MARCHER_DEFORMATION, type MarcherKind } from "./lajkonik-model.ts";
import { MusicNotes } from "./music-notes.ts";
import { PERSON_HEIGHT, type Person } from "./person.ts";

/**
 * From Grodzka street, past St. Adalbert's Church and Mickiewicz to St. Mary's Basilica and into Floriańska street.
 * Found by looking for the widest free path between everything that stands there, in both seasons.
 */
const ROUTE: [x: number, z: number][] = [
  [19.5, 156], [19, 143], [19.5, 130], [19, 118], [24, 104], [32, 94.5], [37, 86], [40.5, 78], [45, 66], [51, 58], [56, 44],
  [64.7, 36.6], [75.3, 28.5], [73.5, 17.5], [80, 4], [84.5, -5], [92, -15], [103, -20.5], [113, -31], [123, -41], [133, -51], [135, -57],
];

const SPEED = 2.8;
/** In front of St. Mary's he dances around in a circle for a while. */
const SHOW = { x: 80, z: 4, time: 12, radius: 2.2, turn: 1.9 };
/** Metres to both sides that he sways on the way. */
const SWAY = 0.75;
/** Seconds until he comes for the first time, and from the end of one procession until the next. */
const FIRST = [50, 85] as const;
const NEXT = [150, 240] as const;
/** Nobody appears or disappears right in front of the player. */
const DISCREET = 30;
/** Metres at both ends of the way in which everybody grows and shrinks. */
const DOORSTEP = 1.6;
const SHOCK_TIME = 2.2;
const DIRTY_TIME = 60;
/** A carriage that comes this close goes first. */
const GIVE_WAY = 4.2;
const ELBOW_ROOM = 2.1;

/** Who follows him, how far behind and how far to the right. */
const RETINUE: [kind: MarcherKind, behind: number, right: number][] = [
  ["tatar", 3, -1.25], ["tatar", 3, 1.25],
  ["bearer", 5, -1], ["bearer", 5, 1],
  ["fiddler", 7.1, -1.2], ["drummer", 7.1, 0], ["accordionist", 7.1, 1.2],
];

const CLOTHES: Record<MarcherKind, [shirt: string, trousers: string]> = {
  tatar: ["#c9252f", "#8d2a86"],
  bearer: ["#24345c", "#c9252f"],
  fiddler: ["#f4f1e8", "#24345c"],
  drummer: ["#24345c", "#c9252f"],
  accordionist: ["#f4f1e8", "#c9252f"],
};

const HAIR = ["#3a2a20", "#22201f", "#8a5a2c", "#5b3a22"];

export type ProcessionEvent =
  | { type: "processionStarted"; position: Vector3 }
  | { type: "note"; pitch: number; length: number; position: Vector3 }
  | { type: "drum"; position: Vector3 };

/** What the procession has to know about its surroundings. */
export interface Surroundings {
  pigeon: Vector3;
  people: readonly Person[];
  carriages: readonly { horses: { x: number; z: number }; body: { x: number; z: number } }[];
  /** Whether the trumpeter leaves the air to the band. */
  isQuiet: boolean;
}

const { damp, lerp, smoothstep } = MathUtils;

/** Everything that the leader and the others have in common. */
abstract class Marching {
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  /** 0 to 1 at the ends of the way. */
  scale = 0;
  light = 1;
  panic = 0;
  splat = 0;
  protected shock = 0;
  protected dirty = 0;
  readonly size = 1;
  abstract readonly height: number;

  get isDirty(): boolean {
    return this.dirty > 0;
  }

  get isShocked(): boolean {
    return this.shock > 0;
  }

  hit(isDropping = true): void {
    this.shock = SHOCK_TIME;
    this.dirty = isDropping ? DIRTY_TIME : this.dirty;
  }

  clean(): void {
    this.shock = 0;
    this.dirty = 0;
    this.panic = 0;
    this.splat = 0;
  }

  protected calmDown(dt: number): void {
    this.shock = Math.max(0, this.shock - dt);
    this.dirty = Math.max(0, this.dirty - dt);
    this.panic = damp(this.panic, Number(this.isShocked), this.isShocked ? 14 : 4, dt);
    this.splat = damp(this.splat, Number(this.isDirty), this.isDirty ? 9 : 0.8, dt);
  }
}

/** The rider with the small horse around his hips. */
export class Lajkonik extends Marching {
  readonly height = LAJKONIK_HEIGHT;
  readonly radius = 0.62;
  /** Animation: beats of the music and how much he dances. */
  beats = 0;
  dance = 0;
  /** Nobody is hit twice during one procession. */
  isTarget = false;

  override hit(isDropping = true): void {
    super.hit(isDropping);
    this.isTarget = false;
  }

  /** Tells whether a point is inside of him or his horse. */
  contains({ x, y, z }: { x: number; y: number; z: number }): boolean {
    return this.scale > 0.5 && y > this.y && y < this.y + this.height && Math.hypot(x - this.x, z - this.z) < this.radius + 0.2;
  }

  animate(dt: number): void {
    this.calmDown(dt);
    this.beats += dt / DRUM_TIME;
    this.dance = damp(this.dance, this.isShocked ? 0.1 : 1, 6, dt);
  }
}

/** One of those who follow him. */
export class Marcher extends Marching {
  readonly height = PERSON_HEIGHT;
  readonly kind: MarcherKind;
  readonly behind: number;
  readonly right: number;
  readonly hair: Color;
  stride: number;
  walk = 0;
  /** Seconds until the next pigeon passing by counts again. */
  calm = 0;
  private ducking = 0;

  constructor([kind, behind, right]: (typeof RETINUE)[number], index: number) {
    super();
    this.kind = kind;
    this.behind = behind;
    this.right = right;
    this.hair = new Color(HAIR[index % HAIR.length]);
    this.stride = index * 1.7;
  }

  duck(): void {
    this.ducking = 0.7;
  }

  /** They hold instruments, not pretzels. */
  readonly snack = null;

  letGo(): null {
    return null;
  }

  /** Nobody interrupts a procession. */
  stepAside(): boolean {
    return true;
  }

  animate(speed: number, dt: number): void {
    this.calmDown(dt);
    this.calm = Math.max(0, this.calm - dt);
    this.ducking = Math.max(0, this.ducking - dt);
    this.panic = Math.max(this.panic, this.ducking > 0 ? 0.6 : 0);
    // They mark time when the way is blocked.
    this.walk = damp(this.walk, Math.max(0.45, Math.min(1.3, speed / 2)), 6, dt);
    this.stride += (Math.PI / DRUM_TIME) * dt;
  }
}

function createRoute(): CatmullRomCurve3 {
  const route = new CatmullRomCurve3(ROUTE.map(([x, z]) => new Vector3(x, 0, z)), false, "centripetal");
  route.arcLengthDivisions = 600;

  return route;
}

/** Lajkonik and his retinue, who dance across the square now and then. */
export class Procession {
  readonly leader = new Lajkonik();
  readonly route = createRoute();
  readonly length = this.route.getLength();
  isOut = false;
  /** Seconds of music so far. */
  music = 0;
  /** Seconds until the next procession. */
  timer = 0;
  private readonly retinue = RETINUE.map((item, i) => new Marcher(item, i));
  private readonly floor: { y: number; sunny: boolean }[];
  private readonly show: number;
  private readonly ground: Ground;
  private readonly random: () => number;
  private readonly asked = new WeakMap<Person, number>();
  private way = 0;
  private speed = 0;
  private shown = 0;
  private time = 0;

  constructor(ground: Ground, random: () => number = Math.random) {
    this.ground = ground;
    this.random = random;
    let last = { y: 1.4, sunny: true };

    this.floor = Array.from({ length: Math.ceil(this.length) + 1 }, (_, i) => {
      const { x, z } = this.at(i);
      const spot = ground.openAir(x, z);
      last = spot ? { y: spot.y, sunny: spot.sunny } : last;

      return last;
    });

    const distances = this.floor.map((_, i) => Math.hypot(this.at(i).x - SHOW.x, this.at(i).z - SHOW.z));
    this.show = distances.indexOf(Math.min(...distances));
    this.reset();
  }

  /** Everybody on the way right now. */
  get marchers(): Marcher[] {
    return this.isOut ? this.retinue.filter(({ scale }) => scale > 0.5) : [];
  }

  /** Where the music comes from. */
  get band(): Vector3 {
    const { x, y, z } = this.retinue.find(({ kind }) => kind === "drummer")!;

    return new Vector3(x, y + 1.6, z);
  }

  reset(): void {
    this.isOut = false;
    this.timer = lerp(...FIRST, this.random());
    this.speed = 0;
  }

  step({ pigeon, people, carriages, isQuiet }: Surroundings, dt: number): ProcessionEvent[] {
    this.time += dt;

    if (!this.isOut) {
      this.timer -= dt;
      const start = this.at(0);

      if (this.timer > 0 || !isQuiet || Math.hypot(pigeon.x - start.x, pigeon.z - start.z) < DISCREET) {
        return [];
      }

      this.begin();
      this.move(0, dt);

      return [{ type: "processionStarted", position: start }];
    }

    const { leader } = this;
    const isShowing = this.way >= this.show && this.shown < SHOW.time;
    const next = this.at(this.way + 2.5);
    const isBlocked = carriages.some(({ horses, body }) => [horses, body].some(({ x, z }) => Math.hypot(x - next.x, z - next.z) < GIVE_WAY));

    if (isShowing && !leader.isShocked) {
      this.shown += dt;
    }

    this.speed = damp(this.speed, isShowing || isBlocked || leader.isShocked ? 0 : SPEED, 4, dt);
    this.way += this.speed * dt;
    leader.animate(dt);

    for (const marcher of this.retinue) {
      marcher.animate(this.speed, dt);
    }

    this.move(this.speed, dt);
    this.makeRoom(people);

    if (this.way - Math.max(...RETINUE.map(([, behind]) => behind)) > this.length) {
      this.isOut = false;
      this.timer = lerp(...NEXT, this.random());
    }

    return isQuiet ? this.play(dt) : [];
  }

  private begin(): void {
    this.isOut = true;
    this.way = 0;
    this.speed = 0;
    this.shown = 0;
    this.music = 0;
    this.leader.clean();
    this.leader.isTarget = true;

    for (const marcher of this.retinue) {
      marcher.clean();
    }
  }

  /** Plays everything that begins within this step. */
  private play(dt: number): ProcessionEvent[] {
    const before = this.music % KRAKOWIAK_TIME;
    const drums = Math.floor(this.music / DRUM_TIME);
    this.music += dt;
    const position = this.band;
    const isNow = ({ start }: Note) => (start >= before && start < before + dt) || start + KRAKOWIAK_TIME < before + dt;
    const events: ProcessionEvent[] = KRAKOWIAK.filter(isNow).map(({ pitch, length }) => ({ type: "note", pitch, length, position }));

    if (Math.floor(this.music / DRUM_TIME) > drums) {
      events.push({ type: "drum", position });
    }

    return events;
  }

  private move(speed: number, dt: number): void {
    const { leader } = this;
    const middle = this.place(leader, this.way);
    const ahead = this.direction(this.way);
    const progress = Math.min(1, this.shown / 1.2, (SHOW.time - this.shown) / 1.2);
    const circle = SHOW.radius * smoothstep(progress, 0, 1);
    const angle = this.shown * SHOW.turn;
    const sway = Math.sin(this.time * 1.5) * SWAY * Math.min(1, speed / SPEED);
    const x = middle.x - ahead.z * sway + Math.cos(angle) * circle;
    const z = middle.z + ahead.x * sway + Math.sin(angle) * circle;
    const [dx, dz] = [x - leader.x, z - leader.z];
    const isJump = Math.hypot(dx, dz) > 1;
    // He looks where he goes.
    const wanted = isJump || Math.hypot(dx, dz) < 0.2 * dt ? Math.atan2(-ahead.x, -ahead.z) : Math.atan2(-dx, -dz);
    leader.yaw = isJump ? wanted : leader.yaw + angleTo(leader.yaw, wanted) * (1 - Math.exp(-7 * dt));
    leader.x = x;
    leader.z = z;

    for (const marcher of this.retinue) {
      const way = this.way - marcher.behind;
      const at = this.place(marcher, way);
      const direction = this.direction(way);
      marcher.x = at.x - direction.z * marcher.right;
      marcher.z = at.z + direction.x * marcher.right;
      marcher.yaw = Math.atan2(-direction.x, -direction.z);
    }
  }

  /** Sets the height, the light and the size at a place of the way, which it returns. */
  private place(who: Marching, way: number): Vector3 {
    const { y, sunny } = this.floor[Math.round(MathUtils.clamp(way, 0, this.floor.length - 1))];
    who.y = who.scale > 0 ? lerp(who.y, y, 0.1) : y;
    who.light = lerp(who.light, Number(sunny), 0.05);
    who.scale = smoothstep(way, -0.2, DOORSTEP) * (1 - smoothstep(way, this.length - DOORSTEP, this.length));

    return this.at(way);
  }

  private at(way: number): Vector3 {
    return this.route.getPointAt(MathUtils.clamp(way / this.length, 0, 1));
  }

  private direction(way: number): Vector3 {
    return this.route.getTangentAt(MathUtils.clamp(way / this.length, 0, 1));
  }

  /** Whoever stands in the way walks a few steps aside. */
  private makeRoom(people: readonly Person[]): void {
    const all = [this.leader, ...this.marchers];

    for (const person of people) {
      const near = all.find(({ x, z }) => Math.hypot(person.x - x, person.z - z) < ELBOW_ROOM);

      if (near && (this.asked.get(person) ?? 0) <= this.time) {
        this.asked.set(person, this.time + 1.2);
        const [dx, dz] = [person.x - near.x, person.z - near.z];
        const distance = Math.hypot(dx, dz) || 1;
        person.stepAside(this.ground, dx / distance, dz / distance);
      }
    }
  }
}

const LEADER_LOOK: ActorLook<Lajkonik> = {
  deformation: LAJKONIK_DEFORMATION,
  tints: {},

  pose({ x, y, z, yaw, scale, beats, dance, panic, splat, light }, matrix, motion, color) {
    matrix.makeRotationY(yaw).scale({ x: scale, y: scale, z: scale } as Vector3).setPosition(x, y, z);
    motion.set(beats, dance, panic, splat);
    daylight(light, color);
  },
};

const MARCHER_LOOK: ActorLook<Marcher> = {
  deformation: MARCHER_DEFORMATION,

  tints: {
    shirt: ({ kind }) => new Color(CLOTHES[kind][0]),
    trousers: ({ kind }) => new Color(CLOTHES[kind][1]),
    hair: ({ hair }) => hair,
    skin: () => new Color("#eebb94"),
  },

  pose({ x, y, z, yaw, scale, stride, walk, panic, splat, light }, matrix, motion, color) {
    matrix.makeRotationY(yaw).scale({ x: scale, y: scale, z: scale } as Vector3).setPosition(x, y, z);
    motion.set(stride, walk, panic, splat);
    daylight(light, color);
  },
};

/** Draws the procession and its music. */
export class ProcessionStage {
  readonly group = new Group();
  private readonly leader = new ActorMesh(createLajkonik(), LEADER_LOOK, 1);
  private readonly marchers = new Map<MarcherKind, ActorMesh<Marcher>>();
  private readonly notes: MusicNotes;

  constructor() {
    for (const kind of new Set(RETINUE.map(([kind]) => kind))) {
      const mesh = new ActorMesh(createMarcher(kind), MARCHER_LOOK, RETINUE.filter(([other]) => other === kind).length);
      this.marchers.set(kind, mesh);
      this.group.add(mesh.group);
    }

    const last = KRAKOWIAK.at(-1)!;
    this.notes = new MusicNotes(repeated(KRAKOWIAK, 20, KRAKOWIAK_TIME - last.start - last.length));
    this.group.add(this.leader.group, this.notes.group);
  }

  render({ isOut, leader, marchers, music, band }: Procession, isPlaying: boolean, viewpoint: Vector3, contourDistance: number): void {
    this.group.visible = isOut;

    if (!isOut) {
      return;
    }

    this.leader.update(leader.scale > 0.02 ? [leader] : [], viewpoint, contourDistance);

    for (const [kind, mesh] of this.marchers) {
      mesh.update(marchers.filter((marcher) => marcher.kind === kind), viewpoint, contourDistance);
    }

    this.notes.render(isPlaying ? music : null, band, viewpoint);
  }
}
