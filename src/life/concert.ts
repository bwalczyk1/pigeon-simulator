import { Group, MathUtils, Vector3 } from "three";
import { placeBeside, PODIUM, SCREEN } from "../props/town.ts";
import type { Place, Turned } from "../world/prop-layout.ts";
import { ActorMesh, type ActorLook } from "./actor-mesh.ts";
import { ARTIST_DEFORMATION, createGuitarist, createSinger } from "./artist-models.ts";
import { PERSON_LOOK } from "./crowd.ts";
import type { Ground } from "./ground.ts";
import { MusicNotes } from "./music-notes.ts";
import type { Target } from "./score.ts";
import { notesWithin, SONG, SONG_CHORDS, SONG_TIME } from "./town-tunes.ts";
import { Townsperson } from "./townspeople.ts";

/** Seconds until the first concert, and from the end of one until the next. */
const FIRST = [30, 60] as const;
const NEXT = [90, 150] as const;
/** Seconds that the artists have to get to their places, to bow and to recover from a shock. */
const COMING = 4.6;
const BOW = 3.6;
const SHOCK = 2.4;
/** Seconds that a guitar is silent after a hit. */
const SILENCE = 3;
const PACE = 1.35;
/** Everybody waits behind the screen, and steps out from there. */
const BACKSTAGE = { right: SCREEN.right + 0.4, ahead: SCREEN.ahead - 0.65 };
/** Places on the stage, to the right of its middle and ahead of it, and what is worn there. */
const MARKS: { kind: ArtistKind; right: number; ahead: number; clothes: ConstructorParameters<typeof Townsperson>[2] }[] = [
  { kind: "singer", right: 0.25, ahead: 0.75, clothes: { shirt: "#d8343a", hair: "#3a2a20", skin: "#f6cfae" } },
  { kind: "guitarist", right: -1.2, ahead: 0.05, clothes: { shirt: "#f4f1e8", trousers: "#2f3c66", hair: "#22201f", skin: "#d99c72" } },
  { kind: "guitarist", right: 1.95, ahead: 0.1, clothes: { shirt: "#3f9ea8", trousers: "#3a3a44", hair: "#8a5a2c", skin: "#f8d9c0" } },
];
/** Metres above the mouth of the singer where the notes come from, which would hide her. */
const NOTES = 0.65;
/** When the audience claps, in seconds of the bow. */
const APPLAUSE = [0.3, 1.1, 1.9];

type Act = "away" | "coming" | "playing" | "bowing" | "shocked" | "leaving";
type ArtistKind = "singer" | "guitarist";

export type Instrument = "voice" | "guitar" | "accordion";

export type ConcertEvent =
  | { type: "concertStarted"; position: Vector3 }
  | { type: "tone"; instrument: Instrument; pitch: number; length: number; position: Vector3 }
  /** Something for the audience to shout. */
  | { type: "clapped" }
  | { type: "booed" };

const { clamp, damp, lerp, smoothstep } = MathUtils;

/** Somebody who performs on the stage and only leaves it for the place behind the screen. */
export class Artist extends Townsperson {
  readonly kind: ArtistKind;
  /** Animation: seconds, and walking (1) down to playing (-1) and bowing (-2). */
  clock: number;
  action = 0;
  /** From 0 to 1 on the first steps. */
  scale = 0;
  /** Nobody counts twice in one concert. */
  wasHit = false;
  /** Seconds until he goes on playing. */
  silence = 0;
  private readonly from: Place;
  private readonly to: Place;
  private readonly length: number;
  private readonly front: number;
  /** Metres from behind the screen. */
  private walked = 0;

  constructor({ kind, clothes }: Pick<(typeof MARKS)[number], "kind" | "clothes">, from: Place, to: Place, front: number, random: () => number) {
    super(random, kind === "singer" ? 1 : 1.03, clothes);
    this.kind = kind;
    this.from = from;
    this.to = to;
    this.front = front;
    this.length = Math.hypot(to.x - from.x, to.z - from.z);
    this.clock = random();
    this.hide();
  }

  get role(): Target {
    return this.wasHit ? "person" : this.kind === "singer" ? "singer" : "musician";
  }

  override get isStar(): boolean {
    return this.kind === "singer" && !this.wasHit;
  }

  /** Whether anybody can see and meet this artist. */
  get isOut(): boolean {
    return this.scale > 0.5;
  }

  /** Where the sound comes from. */
  get source(): Vector3 {
    const height = this.kind === "singer" ? 1.4 : 0.95;

    return new Vector3(this.x - Math.sin(this.yaw) * 0.3, this.y + height, this.z - Math.cos(this.yaw) * 0.3);
  }

  override hit(): void {
    super.hit();
    this.wasHit = true;
    this.silence = SILENCE;
  }

  /** Is behind the screen at once. */
  hide(): void {
    this.place({ ...this.from, sunny: true });
    this.timer = Infinity;
    this.yaw = this.front;
    this.walked = 0;
    this.scale = 0;
    this.action = 0;
    this.wasHit = false;
    this.silence = 0;
  }

  /** Nobody pushes an artist off the stage. */
  override nudge(_x: number, _z: number): void {}

  /** Walks to the own place or back behind the screen, and plays there or bows. */
  act(ground: Ground, isWanted: boolean, action: number, dt: number): void {
    super.step(ground, dt);
    this.clock += dt;
    this.silence = Math.max(0, this.silence - dt);
    const before = this.walked;
    const isStartled = this.mood === "shocked";
    this.walked = clamp(before + (isStartled ? 0 : isWanted ? PACE : -PACE) * dt, 0, this.length);
    const { from, to, walked, length } = this;
    const moved = walked - before;
    const share = walked / length;
    this.x = lerp(from.x, to.x, share);
    this.z = lerp(from.z, to.z, share);
    this.scale = smoothstep(walked, 0.02, 0.5);
    const isWalking = Math.abs(moved) > 1e-5;
    const heading = Math.atan2(from.x - to.x, from.z - to.z) + (moved < 0 ? Math.PI : 0);
    this.turnTo(isWalking ? heading : this.front, dt);
    this.action = damp(this.action, isWalking ? 1 : isStartled || this.silence > 0 ? 0 : action, 7, dt);
  }

  /** They are startled, but nobody runs away in front of an audience. */
  protected override changeMood(): void {
    this.mood = "standing";
    this.timer = Infinity;
  }
}

/** A singer with two guitarists, who give a concert in the shell now and then. */
export class Concert {
  act: Act = "away";
  readonly singer: Artist;
  readonly artists: readonly Artist[];
  /** The middle of the stage, on its planks. */
  readonly middle: Vector3;
  /** Seconds since the act began, and how long it takes. */
  private elapsed = 0;
  private length = 0;
  private hasBooed = true;
  private readonly random: () => number;

  constructor(stage: Turned, random: () => number = Math.random) {
    this.random = random;
    const floor = { ...stage, y: stage.y + PODIUM.height };
    this.middle = new Vector3(floor.x, floor.y, floor.z);
    const from = placeBeside(floor, BACKSTAGE.right, BACKSTAGE.ahead);
    this.artists = MARKS.map((mark) => new Artist(mark, from, placeBeside(floor, mark.right, mark.ahead), stage.yaw, random));
    this.singer = this.artists[0];
    this.begin("away", FIRST);
  }

  /** Whether there is something to see that the player could interrupt. */
  get isOn(): boolean {
    return (this.act === "coming" || this.act === "playing" || this.act === "bowing") && !this.singer.wasHit;
  }

  /** Seconds since the first note, or null when nothing is played. */
  get playedFor(): number | null {
    return this.act === "playing" ? this.elapsed : null;
  }

  /** Everybody on the stage. */
  get people(): readonly Artist[] {
    return this.artists.filter(({ isOut }) => isOut);
  }

  reset(): void {
    this.begin("away", FIRST);
    this.hasBooed = true;

    for (const artist of this.artists) {
      artist.hide();
    }
  }

  step(ground: Ground, dt: number): ConcertEvent[] {
    const before = this.elapsed;
    this.elapsed += dt;
    const events: ConcertEvent[] = [];

    if (this.singer.wasHit && (this.act === "coming" || this.act === "playing" || this.act === "bowing")) {
      this.begin("shocked", [SHOCK, SHOCK]);
      this.hasBooed = false;
    } else if (this.elapsed >= this.length) {
      this.changeAct();

      if (this.act === "coming") {
        events.push({ type: "concertStarted", position: this.middle.clone() });
      }
    } else if (this.act === "playing") {
      events.push(...this.play(before, dt));
    } else if (this.act === "bowing") {
      events.push(...APPLAUSE.filter((time) => time >= before && time < this.elapsed).map((): ConcertEvent => ({ type: "clapped" })));
    }

    if (this.act === "shocked" && !this.hasBooed && this.elapsed > 1) {
      this.hasBooed = true;
      events.push({ type: "booed" });
    }

    const isWanted = this.act !== "away" && this.act !== "leaving";

    for (const artist of this.artists) {
      artist.act(ground, isWanted, this.act === "playing" ? -1 : this.act === "bowing" ? -2 : 0, dt);
    }

    return events;
  }

  private play(time: number, dt: number): ConcertEvent[] {
    const [singer, ...guitarists] = this.artists;
    const melody = notesWithin(SONG, time, dt).map(({ pitch, length }): ConcertEvent => ({ type: "tone", instrument: "voice", pitch, length, position: singer.source }));

    const chords = notesWithin(SONG_CHORDS, time, dt).flatMap((note): ConcertEvent[] => {
      const guitarist = guitarists[SONG_CHORDS.indexOf(note) % guitarists.length];

      return guitarist.silence > 0 ? [] : [{ type: "tone", instrument: "guitar", pitch: note.pitch, length: note.length * 2, position: guitarist.source }];
    });

    return [...melody, ...chords];
  }

  private changeAct(): void {
    switch (this.act) {
      case "away":
        for (const artist of this.artists) {
          artist.hide();
        }

        this.begin("coming", [COMING, COMING]);
        break;

      case "coming":
        this.begin("playing", [SONG_TIME, SONG_TIME]);
        break;

      case "playing":
        this.begin("bowing", [BOW, BOW]);
        break;

      case "bowing":
      case "shocked":
        this.begin("leaving", [COMING, COMING]);
        break;

      case "leaving":
        this.begin("away", NEXT);
    }
  }

  private begin(act: Act, [shortest, longest]: readonly [number, number]): void {
    this.act = act;
    this.elapsed = 0;
    this.length = lerp(shortest, longest, this.random());
  }
}

const ARTIST_LOOK: ActorLook<Artist> = {
  ...PERSON_LOOK,
  deformation: ARTIST_DEFORMATION,

  pose(artist, matrix, motion, light) {
    PERSON_LOOK.pose(artist, matrix, motion, light);
    const { scale } = artist;
    matrix.scale(new Vector3(scale, scale, scale));
    motion.set(artist.clock, artist.action, artist.panic, artist.splat);
  },
};

/** Draws the artists and the music in the air. */
export class ConcertStage {
  readonly group = new Group();

  private readonly meshes = [
    { kind: "singer", mesh: new ActorMesh<Artist>(createSinger(), ARTIST_LOOK, 1) },
    { kind: "guitarist", mesh: new ActorMesh<Artist>(createGuitarist(), ARTIST_LOOK, MARKS.length) },
  ] as const;

  private readonly notes: MusicNotes;

  constructor({ yaw }: Turned) {
    // Over the heads of the audience.
    this.notes = new MusicNotes(SONG, [-Math.sin(yaw) * 2, -Math.cos(yaw) * 2]);
    this.group.add(...this.meshes.map(({ mesh }) => mesh.group), this.notes.group);
  }

  render({ artists, singer, playedFor }: Concert, viewpoint: Vector3, contourDistance: number): void {
    for (const { kind, mesh } of this.meshes) {
      mesh.update(artists.filter((artist) => artist.kind === kind && artist.scale > 0.01), viewpoint, contourDistance);
    }

    const { source } = singer;
    this.notes.render(playedFor, source.setY(source.y + NOTES), viewpoint);
  }
}
