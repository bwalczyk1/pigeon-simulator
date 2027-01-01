import { Group, Vector3 } from "three";
import type { PropReach } from "../props/prop-set.ts";
import type { TownPlan } from "../props/town.ts";
import type { Turned } from "../world/prop-layout.ts";
import { Accordionist, type AudiencePlan, createAccordionistMesh, createStatueMesh, findStep, gatherAudience, type Listener, ListenerMeshes, Statue } from "./artists.ts";
import { Cafes } from "./cafes.ts";
import { Concert, type ConcertEvent, ConcertStage } from "./concert.ts";
import type { Ground } from "./ground.ts";
import { repeated } from "./hejnal.ts";
import { MusicNotes } from "./music-notes.ts";
import { WALTZ, WALTZ_TIME } from "./town-tunes.ts";
import type { Townsperson } from "./townspeople.ts";

export type TownEvent = Exclude<ConcertEvent, { type: "clapped" | "booed" }> | { type: "clapped" | "booed"; position: Vector3 };

const AUDIENCES: Record<keyof TownPlan, AudiencePlan> = {
  musician: { nearest: 2.5, farthest: 4.6, spread: 1.25, gap: 0.42, most: 5 },
  statue: { nearest: 2.3, farthest: 4, spread: 1.5, gap: 0.35, most: 5 },
  stage: { nearest: 3.7, farthest: 11, spread: 1.25, gap: 0, most: 18 },
};

/** Metres up to which everybody is drawn, and up to which they move. */
const VISIBLE = 160;
const AWAKE = 180;
/** Whoever does not find the way back is there again after some seconds, if the player is not near. */
const LOST = { after: 45, distance: 50 };

const isWithin = (reach: number, from: { x: number; z: number }) => ({ x, z }: { x: number; z: number }) => Math.hypot(x - from.x, z - from.z) < reach;

/** Everybody in the town who has something to do: guests and waiters of the cafés, artists and those who listen to them. */
export class Town {
  readonly group = new Group();
  readonly cafes: Cafes;
  readonly accordionist: Accordionist;
  readonly statue: Statue;
  readonly concert: Concert;
  /** Who stands around whom. */
  readonly audiences: Record<keyof TownPlan, readonly Listener[]>;
  private readonly ground: Ground;
  private readonly random: () => number;
  private readonly listeners: readonly Listener[];
  private readonly listenerMeshes: ListenerMeshes;
  private readonly accordionistMesh = createAccordionistMesh();
  private readonly statueMesh = createStatueMesh();
  private readonly concertStage: ConcertStage;
  private readonly notes: MusicNotes;

  constructor({ musician, statue, stage }: TownPlan, tables: readonly Turned[], ground: Ground, random: () => number = Math.random) {
    this.ground = ground;
    this.random = random;
    this.cafes = new Cafes(tables, ground, random);
    this.accordionist = new Accordionist(musician, ground.openAir(musician.x, musician.z) ?? { ...musician, sunny: true }, random);
    this.statue = new Statue(statue, findStep(ground, statue), random);
    this.concert = new Concert(stage, random);

    this.audiences = {
      musician: gatherAudience(ground, musician, AUDIENCES.musician, random),
      statue: gatherAudience(ground, statue, AUDIENCES.statue, random),
      stage: gatherAudience(ground, stage, AUDIENCES.stage, random),
    };

    this.listeners = Object.values(this.audiences).flat();
    this.listenerMeshes = new ListenerMeshes(this.listeners.length);
    this.concertStage = new ConcertStage(stage);
    this.notes = new MusicNotes(repeated(WALTZ, 2, WALTZ_TIME - WALTZ.at(-1)!.start - WALTZ.at(-1)!.length), [-Math.sin(musician.yaw) * 1.4, -Math.cos(musician.yaw) * 1.4]);
    this.group.add(this.cafes.group, this.listenerMeshes.group, this.accordionistMesh.group, this.statueMesh.group, this.concertStage.group, this.notes.group);
  }

  /** Everybody who can be met. */
  get people(): readonly Townsperson[] {
    return [...this.cafes.people, this.accordionist, this.statue, ...this.concert.people, ...this.listeners];
  }

  reset(): void {
    this.cafes.reset();
    this.concert.reset();

    for (const person of [this.accordionist, this.statue, ...this.listeners]) {
      person.goHome();
    }
  }

  /** Concerts are only given while somebody plays. */
  step(player: { x: number; z: number }, isPlaying: boolean, dt: number): TownEvent[] {
    const { ground, accordionist, statue, concert, audiences } = this;
    const isNear = isWithin(AWAKE, player);
    const events: TownEvent[] = [];
    this.cafes.step(player, dt);

    if (isNear(accordionist)) {
      const position = accordionist.instrument;
      events.push(...accordionist.perform(ground, player, dt).map(({ pitch, length }): TownEvent => ({ type: "tone", instrument: "accordion", pitch, length, position })));
    }

    if (isNear(statue) || statue.awayFor > 0) {
      statue.step(ground, dt);
    }

    for (const event of isPlaying ? concert.step(ground, dt) : []) {
      if (event.type === "clapped" || event.type === "booed") {
        events.push(...this.shout(event.type));
      } else {
        events.push(event);
      }
    }

    const isWatching = { musician: accordionist.isPlaying, statue: statue.isSettled, stage: concert.isOn };
    const music = { musician: accordionist.isPlaying ? 0.2 : 0, statue: 0, stage: concert.act === "playing" ? 1 : concert.act === "bowing" ? 0.9 : 0 };

    for (const key of ["musician", "statue", "stage"] as const) {
      for (const listener of audiences[key].filter((person) => isNear(person) || person.awayFor > 0)) {
        listener.listen(ground, isWatching[key], music[key], dt);
      }
    }

    for (const person of [statue, ...this.listeners]) {
      if (person.awayFor > LOST.after && !isWithin(LOST.distance, player)(person)) {
        person.goHome();
      }
    }

    return events;
  }

  /** Slow devices only show those who are near. */
  render(viewpoint: Vector3, { propDistance, contourDistance }: PropReach): void {
    const { accordionist, statue } = this;
    const isVisible = isWithin(VISIBLE * propDistance, viewpoint);
    this.cafes.update(viewpoint, { propDistance, contourDistance });
    this.listenerMeshes.update(this.listeners.filter(isVisible), viewpoint, contourDistance);
    this.accordionistMesh.update([accordionist].filter(isVisible), viewpoint, contourDistance);
    this.statueMesh.update([statue].filter(isVisible), viewpoint, contourDistance);
    this.concertStage.render(this.concert, viewpoint, contourDistance);
    const { music, isPlaying, instrument } = accordionist;
    // The last notes of one round are still in the air when the next one begins.
    this.notes.render(isPlaying ? (music % WALTZ_TIME) + (music < WALTZ_TIME ? 0 : WALTZ_TIME) : null, instrument, viewpoint);
  }

  /** Somebody in front of the stage says something. */
  private shout(type: "clapped" | "booed"): TownEvent[] {
    const present = this.audiences.stage.filter(({ isSettled }) => isSettled);
    const person = present[Math.floor(this.random() * present.length)];

    return person ? [{ type, position: new Vector3(person.x, person.y + person.height, person.z) }] : [];
  }
}
