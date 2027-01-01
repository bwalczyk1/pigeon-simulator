import { Group, MathUtils, Matrix4, Vector3 } from "three";
import type { Note } from "../engine/trumpet.ts";
import { PEDESTAL } from "../props/town.ts";
import type { Turned } from "../world/prop-layout.ts";
import { ActorMesh, type ActorLook } from "./actor-mesh.ts";
import { ARTIST_DEFORMATION, createAccordionist, createNeptune, NEPTUNE_PAINT } from "./artist-models.ts";
import { PERSON_LOOK } from "./crowd.ts";
import type { Ground, Spot } from "./ground.ts";
import type { MealKind } from "./meals.ts";
import { createPerson, type PersonKind, SNACKS } from "./person-model.ts";
import { notesWithin, WALTZ, WALTZ_BASS, WALTZ_TIME } from "./town-tunes.ts";
import { canLeave, Local } from "./townspeople.ts";

/** Metres from which the accordion is played for somebody. */
const EARSHOT = 70;
/** Seconds that he grumbles about a dropping. */
const GRUMBLE = 6.5;
/** Seconds until somebody in the audience has bought something new to eat. */
const RESTOCK = 30;
/** Who listens, the more often the more there are. */
const VISITORS: readonly PersonKind[] = ["lady", "stroller", "iceCreamEater", "tourist", "lady", "waffleEater", "stroller"];
/** Distance between two listeners, and the height from which they look at the artist. */
const ELBOW_ROOM = 0.95;
const EYES = 1.55;
const TRIES = 420;
/** Metres from the middle of the pedestal to where the statue comes down. */
const BESIDE = 1.35;

const { damp, lerp } = MathUtils;

/** A man who plays the accordion in the street while somebody is near. */
export class Accordionist extends Local {
  readonly role = "musician";
  /** Animation: seconds, and from 0 for standing to 1 for playing. */
  clock = 0;
  playing = 0;
  /** Seconds of his waltz so far. */
  music = 0;
  private grumbling = 0;
  private isHeard = false;

  constructor(place: Turned, spot: Spot, random: () => number) {
    super(place, spot, random, 1.04, { shirt: "#f4f1e8", trousers: "#3b4a6b", hair: "#5b3a22" });
  }

  get isPlaying(): boolean {
    return this.isHeard && this.isSettled && this.grumbling === 0;
  }

  /** Where the sound comes from. */
  get instrument(): Vector3 {
    return new Vector3(this.x - Math.sin(this.yaw) * 0.3, this.y + 1.15, this.z - Math.cos(this.yaw) * 0.3);
  }

  override hit(): void {
    super.hit();
    this.grumbling = GRUMBLE;
  }

  override goHome(): void {
    super.goHome();
    this.grumbling = 0;
  }

  /** Returns what begins to sound within this step. */
  perform(ground: Ground, player: { x: number; z: number }, dt: number): Note[] {
    this.step(ground, dt);
    this.clock += dt;
    this.grumbling = Math.max(0, this.grumbling - dt);
    this.isHeard = Math.hypot(player.x - this.x, player.z - this.z) < EARSHOT;
    this.playing = damp(this.playing, Number(this.isPlaying), 7, dt);

    if (!this.isPlaying) {
      return [];
    }

    const now = this.music % WALTZ_TIME;
    this.music += dt;

    // One round follows the other without a pause.
    return [now, now - WALTZ_TIME].flatMap((time) => [...notesWithin(WALTZ, time, dt), ...notesWithin(WALTZ_BASS, time, dt)]);
  }

  /** He is startled, but nobody drives him away from his case with the coins. */
  protected override changeMood(): void {
    if (this.mood === "shocked") {
      this.mood = "standing";
      this.timer = Infinity;
    } else {
      super.changeMood();
    }
  }
}

/** A man painted silver, who does not move at all until something hits him. */
export class Statue extends Local {
  readonly role = "statue";
  protected override readonly hop = 0.5;

  constructor({ x, y, z, yaw }: Turned, door: Spot, random: () => number) {
    super({ x, y: y + PEDESTAL.height, z, yaw }, door, random, 1.08, NEPTUNE_PAINT);
    this.pace = 1.5;
  }

  override get isStar(): boolean {
    return this.isSettled && this.mood === "standing";
  }

  /** Whoever wants to be a statue does not even blink. */
  override duck(): void {
    if (!this.isSettled) {
      super.duck();
    }
  }
}

/** Somebody who stops to listen or to look, and moves with the music. */
export class Listener extends Local {
  readonly role = "person";
  kind: PersonKind;
  /** From 0 to 1: swaying, and arms in the air. */
  sway = 0;
  cheer = 0;
  beat: number;
  private readonly own: PersonKind;
  private readonly isFan: boolean;
  /** Where somebody looks while nothing happens. */
  private readonly aside: number;
  private isWatching = true;
  private untilSnack = 0;

  constructor(place: Turned, spot: Spot, kind: PersonKind, random: () => number) {
    super(place, spot, random, 0.92 + random() * 0.14);
    this.kind = kind;
    this.own = kind;
    this.isFan = random() < 0.4;
    this.aside = (random() - 0.5) * 3.4;
    this.beat = random() * 0.5;
  }

  override get snack(): MealKind | null {
    return SNACKS[this.kind] ?? null;
  }

  override letGo(): MealKind | null {
    const { snack } = this;

    if (snack) {
      this.kind = "robbed";
      this.untilSnack = RESTOCK;
    }

    return snack;
  }

  override goHome(): void {
    super.goHome();
    this.kind = this.own ?? this.kind;
  }

  /** `isWatching` while there is somebody to look at, `music` from 0 to 1 for how much it moves people. */
  listen(ground: Ground, isWatching: boolean, music: number, dt: number): void {
    this.isWatching = isWatching;
    this.step(ground, dt);
    const isListening = this.isSettled && music > 0;
    this.beat += dt;
    this.sway = damp(this.sway, isListening ? 1 : 0, 2.5, dt);
    this.cheer = damp(this.cheer, isListening && this.isFan ? music : 0, 2, dt);
    this.untilSnack = Math.max(0, this.untilSnack - dt);

    if (this.kind === "robbed" && this.untilSnack === 0 && this.isSettled) {
      this.kind = this.own;
    }
  }

  protected override get facing(): number {
    return super.facing + (this.isWatching ? 0 : this.aside);
  }
}

/** How many people stand around an artist: metres from him, and the angle to both sides of where he looks. */
export interface AudiencePlan {
  nearest: number;
  farthest: number;
  spread: number;
  /** Angle to both sides that stays free, so that others can see the artist, too. */
  gap: number;
  most: number;
}

/** Listeners in free places from which one can see the artist, the nearest ones first. */
export function gatherAudience(ground: Ground, artist: Turned, { nearest, farthest, spread, gap, most }: AudiencePlan, random: () => number): Listener[] {
  const listeners: Listener[] = [];

  for (let i = 0; i < TRIES && listeners.length < most; i++) {
    const angle = artist.yaw + (random() < 0.5 ? -1 : 1) * lerp(gap, spread, random());
    const distance = Math.min(farthest, lerp(nearest, farthest, (i / TRIES) * 1.5) + random() * 0.8);
    const spot = ground.openAir(artist.x - Math.sin(angle) * distance, artist.z - Math.cos(angle) * distance);
    const isGood = spot && Math.abs(spot.y - artist.y) < 1.2 && listeners.every(({ x, z }) => Math.hypot(x - spot.x, z - spot.z) > ELBOW_ROOM);

    if (isGood && ground.isOpen(spot, { ...artist, sunny: true }, EYES) && canLeave(ground, spot)) {
      const { x, y, z } = spot;
      const yaw = Math.atan2(x - artist.x, z - artist.z);
      listeners.push(new Listener({ x, y, z, yaw }, spot, VISITORS[listeners.length % VISITORS.length], random));
    }
  }

  return listeners;
}

/** The place beside the pedestal to which the statue jumps down. */
export function findStep(ground: Ground, { x, y, z, yaw }: Turned): Spot {
  const turns = [0.9, -0.9, 1.8, -1.8, 2.7, -2.7, 0];
  const spots = turns.map((turn) => ground.openAir(x - Math.sin(yaw + turn) * BESIDE, z - Math.cos(yaw + turn) * BESIDE));

  return spots.find((spot) => spot && canLeave(ground, spot)) ?? { x, y, z, sunny: true };
}

const ACCORDIONIST_LOOK: ActorLook<Accordionist> = {
  ...PERSON_LOOK,
  deformation: ARTIST_DEFORMATION,

  pose(person, matrix, motion, light) {
    PERSON_LOOK.pose(person, matrix, motion, light);
    motion.set(person.clock, -person.playing, person.panic, person.splat);
  },
};

const LISTENER_LOOK: ActorLook<Listener> = {
  ...PERSON_LOOK,

  pose(person, matrix, motion, light) {
    const { beat, sway, cheer } = person;
    PERSON_LOOK.pose(person, matrix, motion, light);
    // Leans to the left and to the right without moving the feet.
    const lean = Math.sin(beat * 3.34) * 0.075 * sway;
    matrix.multiply(new Matrix4().makeRotationZ(lean));
    motion.z = Math.max(motion.z, cheer * 0.85);
  },
};

export const createAccordionistMesh = (): ActorMesh<Accordionist> => new ActorMesh(createAccordionist(), ACCORDIONIST_LOOK, 1);
export const createStatueMesh = (): ActorMesh<Statue> => new ActorMesh<Statue>(createNeptune(), PERSON_LOOK, 1);

/** Draws everybody who listens. */
export class ListenerMeshes {
  readonly group = new Group();
  private readonly meshes: { kind: PersonKind; mesh: ActorMesh<Listener> }[];

  constructor(capacity: number) {
    this.meshes = [...new Set<PersonKind>([...VISITORS, "robbed"])].map((kind) => ({ kind, mesh: new ActorMesh<Listener>(createPerson(kind), LISTENER_LOOK, Math.max(1, capacity)) }));
    this.group.add(...this.meshes.map(({ mesh }) => mesh.group));
  }

  update(listeners: readonly Listener[], viewpoint: Vector3, contourDistance: number): void {
    for (const { kind, mesh } of this.meshes) {
      mesh.update(listeners.filter((listener) => listener.kind === kind), viewpoint, contourDistance);
    }
  }
}
