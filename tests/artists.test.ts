import { BoxGeometry, PlaneGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import type { Note } from "../src/engine/trumpet.ts";
import { Accordionist, findStep, gatherAudience, Statue } from "../src/life/artists.ts";
import { createAccordionist, createGuitarist, createNeptune, createSinger } from "../src/life/artist-models.ts";
import { Ground } from "../src/life/ground.ts";
import { Score } from "../src/life/score.ts";
import { notesWithin, SONG, SONG_CHORDS, SONG_TIME, WALTZ, WALTZ_BASS, WALTZ_TIME } from "../src/life/town-tunes.ts";
import { randomFrom } from "../src/props/parts.ts";
import { PEDESTAL, TownProps } from "../src/props/town.ts";
import { Collider } from "../src/world/collider.ts";

const STEP = 1 / 30;
const PLAN = {
  musician: { x: -30, y: 1, z: 0, yaw: 0.4 },
  statue: { x: 0, y: 1, z: 0, yaw: -1.2 },
  stage: { x: 40, y: 1, z: 0, yaw: 2 },
};

/** Square with a house, and everything that the artists stand on. */
function createSquare() {
  const collider = new Collider();
  collider.addGeometry(new PlaneGeometry(300, 300).rotateX(-Math.PI / 2), new Vector3(0, 1, 0), "ground");
  collider.addGeometry(new BoxGeometry(6, 8, 6), new Vector3(-33.5, 5, -4), "city");
  new TownProps(PLAN).addTo(collider);
  const ground = new Ground(collider);
  const statue = new Statue(PLAN.statue, findStep(ground, PLAN.statue), randomFrom(3));
  const accordionist = new Accordionist(PLAN.musician, ground.openAir(PLAN.musician.x, PLAN.musician.z)!, randomFrom(5));

  return { ground, statue, accordionist };
}

describe.each([["waltz", WALTZ, WALTZ_TIME], ["bass of the waltz", WALTZ_BASS, WALTZ_TIME], ["song", SONG, SONG_TIME], ["chords of the song", SONG_CHORDS, SONG_TIME]] as const)("the %s", (_, notes, time) => {
  it("goes on without gaps until the end", () => {
    for (const [i, { start, length }] of notes.slice(1).entries()) {
      expect(start).toBeGreaterThanOrEqual(notes[i].start + notes[i].length);
      expect(start - notes[i].start - notes[i].length).toBeLessThan(0.3);
      expect(length).toBeGreaterThan(0.1);
    }

    expect(notes[0].start).toBe(0);
    expect(notes.at(-1)!.start + notes.at(-1)!.length).toBeLessThanOrEqual(time);
  });

  it("is cut into steps without losing or repeating a note", () => {
    const played: Note[] = [];

    for (let now = 0; now < time; now += 1 / 60) {
      played.push(...notesWithin(notes, now, 1 / 60));
    }

    expect(Math.abs(played.length - notes.length)).toBeLessThanOrEqual(1);
  });
});

describe("the man with the accordion", () => {
  it("plays his waltz over and over while somebody is near", () => {
    const { ground, accordionist } = createSquare();
    const perform = (seconds: number, x: number) => Array.from({ length: Math.round(seconds / STEP) }, () => accordionist.perform(ground, { x, z: 0 }, STEP)).flat();
    expect(perform(10, 200)).toHaveLength(0);
    const notes = perform(WALTZ_TIME * 2, -20);
    expect(Math.abs(notes.length - 2 * (WALTZ.length + WALTZ_BASS.length))).toBeLessThanOrEqual(2);
    expect(accordionist.playing).toBeGreaterThan(0.95);
  });

  it("stops for a while after a hit, but does not leave his place", () => {
    const { ground, accordionist } = createSquare();
    const perform = (seconds: number) => Array.from({ length: Math.round(seconds / STEP) }, () => accordionist.perform(ground, { x: -20, z: 0 }, STEP)).flat();
    perform(2);
    const { x, z } = accordionist;
    accordionist.hit();
    expect(perform(5)).toHaveLength(0);
    expect(accordionist.splat).toBeGreaterThan(0.9);
    expect(perform(4).length).toBeGreaterThan(3);
    expect(Math.hypot(accordionist.x - x, accordionist.z - z)).toBeLessThan(0.05);
  });
});

describe("the living statue", () => {
  it("stands still on its pedestal whoever flies past", () => {
    const { ground, statue } = createSquare();
    expect(statue.y).toBeCloseTo(1 + PEDESTAL.height);
    const before = { x: statue.x, y: statue.y, z: statue.z, yaw: statue.yaw };
    statue.duck();

    for (let time = 0; time < 20; time += STEP) {
      statue.step(ground, STEP);
      expect(statue.panic).toBeLessThan(0.01);
      expect(statue.walk).toBeLessThan(0.01);
    }

    expect({ x: statue.x, y: statue.y, z: statue.z, yaw: statue.yaw }).toEqual(before);
    expect(statue.isStar).toBe(true);
  });

  it.each(["hit", "startle"] as const)("jumps down after a %s, runs away and climbs up again", (what) => {
    const { ground, statue } = createSquare();
    statue[what]();
    expect(statue.isDirty).toBe(what === "hit");
    let highest = 0;
    let farthest = 0;
    let time = 0;

    for (; time < 90 && (time < 3 || !statue.isSettled); time += STEP) {
      statue.step(ground, STEP);
      highest = Math.max(highest, statue.y);
      farthest = Math.max(farthest, Math.hypot(statue.x, statue.z));

      if (time > 2 && time < 2.1) {
        expect(statue.y).toBeCloseTo(1, 1);
        expect(statue.isStar).toBe(false);
      }
    }

    expect(highest).toBeGreaterThan(1.1 + PEDESTAL.height);
    expect(farthest).toBeGreaterThan(5);
    expect(time).toBeGreaterThan(7);
    expect(time).toBeLessThan(90);
    expect(Math.hypot(statue.x, statue.z)).toBeLessThan(0.1);
    expect(statue.y).toBeCloseTo(1 + PEDESTAL.height, 1);
  });
});

describe("an audience", () => {
  it("stands in free places, sees the artist and leaves room for others", () => {
    const { ground } = createSquare();
    const { x, z, yaw } = PLAN.musician;
    const listeners = gatherAudience(ground, PLAN.musician, { nearest: 2.5, farthest: 6, spread: 1.6, gap: 0.4, most: 9 }, randomFrom(2));
    expect(listeners).toHaveLength(9);

    for (const [i, listener] of listeners.entries()) {
      const [dx, dz] = [listener.x - x, listener.z - z];
      const angle = Math.atan2(-dx, -dz) - yaw;
      expect(Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)))).toBeGreaterThan(0.39);
      expect(Math.hypot(dx, dz)).toBeGreaterThan(2.4);
      expect(ground.openAir(listener.x, listener.z)).not.toBeNull();
      // Looks at him.
      expect(-Math.sin(listener.yaw) * dx - Math.cos(listener.yaw) * dz).toBeLessThan(-2.4);
      expect(listeners.slice(0, i).every((other) => Math.hypot(other.x - listener.x, other.z - listener.z) > 0.9)).toBe(true);
    }
  });

  it("sways only with music, runs away when it gets dirty, and comes back", () => {
    const { ground } = createSquare();
    const [listener] = gatherAudience(ground, PLAN.statue, { nearest: 2.5, farthest: 5, spread: 1, gap: 0, most: 3 }, randomFrom(2));
    const { x, z } = listener;

    const listen = (seconds: number, music: number, isDone = () => false) => {
      for (let time = 0; time < seconds && !isDone(); time += STEP) {
        listener.listen(ground, true, music, STEP);
      }
    };

    listen(3, 0);
    expect(listener.sway).toBe(0);
    listen(3, 1);
    expect(listener.sway).toBeGreaterThan(0.9);
    listener.hit();
    listen(4, 1);
    expect(listener.sway).toBeLessThan(0.1);
    expect(Math.hypot(listener.x - x, listener.z - z)).toBeGreaterThan(3);
    listen(60, 1, () => listener.isSettled);
    expect(Math.hypot(listener.x - x, listener.z - z)).toBeLessThan(0.1);
  });
});

describe("models of artists", () => {
  it.each([["accordionist", createAccordionist], ["singer", createSinger], ["guitarist", createGuitarist], ["Neptune", createNeptune]] as const)("%s stands on the ground and knows all limbs", (_, create) => {
    const geometry = create();
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    expect(Math.abs(min.y)).toBeLessThan(0.06);
    expect(max.y).toBeGreaterThan(1.7);
    expect(max.y).toBeLessThan(2.5);
    expect(geometry.attributes.part.count).toBe(geometry.attributes.position.count);
  });

  it("are worth more than passers-by and less than the singer", () => {
    const worth = (["person", "musician", "statue", "singer", "bugler"] as const).map((target) => new Score().hit(target, 0).points);
    expect(worth).toEqual([...worth].sort((a, b) => a - b));
    expect(worth[1]).toBeGreaterThan(worth[0]);
    expect(worth[3]).toBe(worth[4]);
  });
});
