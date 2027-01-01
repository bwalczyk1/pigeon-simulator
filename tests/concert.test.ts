import { PlaneGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { Concert, type ConcertEvent } from "../src/life/concert.ts";
import { Ground } from "../src/life/ground.ts";
import { SONG, SONG_CHORDS, SONG_TIME } from "../src/life/town-tunes.ts";
import { randomFrom } from "../src/props/parts.ts";
import { placeBeside, PODIUM, SCREEN } from "../src/props/town.ts";
import { Collider } from "../src/world/collider.ts";

const STEP = 1 / 60;
const STAGE = { x: 10, y: 3, z: -20, yaw: -1.9 };

function createConcert(random: () => number = () => 0.5) {
  const collider = new Collider();
  collider.addGeometry(new PlaneGeometry(200, 200).rotateX(-Math.PI / 2), new Vector3(0, 3, 0), "ground");
  const ground = new Ground(collider);
  const concert = new Concert(STAGE, random);
  const events: ConcertEvent[] = [];

  const run = (seconds: number, isDone: () => boolean = () => false) => {
    for (let time = 0; time < seconds; time += STEP) {
      if (isDone()) {
        return time;
      }

      events.push(...concert.step(ground, STEP));
    }

    return seconds;
  };

  const tones = (instrument: string) => events.filter((event) => event.type === "tone" && event.instrument === instrument);

  return { concert, events, run, tones };
}

/** Metres to the right of the middle of the stage and ahead of it. */
function onStage({ x, z }: { x: number; z: number }): [right: number, ahead: number] {
  const [dx, dz] = [x - STAGE.x, z - STAGE.z];

  return [dx * Math.cos(STAGE.yaw) - dz * Math.sin(STAGE.yaw), -dx * Math.sin(STAGE.yaw) - dz * Math.cos(STAGE.yaw)];
}

describe("a place beside somebody", () => {
  it("is to the right of and ahead of where that person looks", () => {
    expect(placeBeside({ x: 1, y: 2, z: 3, yaw: 0 }, 0.5, 2)).toEqual({ x: 1.5, y: 2, z: 1 });
    expect(onStage(placeBeside(STAGE, 1.5, -0.7)).map((value) => value.toFixed(3))).toEqual(["1.500", "-0.700"]);
  });
});

describe("a concert", () => {
  it.each([0, 1])("begins after half a minute to a minute and comes again", (chance) => {
    const { concert, events, run } = createConcert(() => chance);
    const first = run(120, () => concert.act !== "away");
    expect(first).toBeGreaterThan(29);
    expect(first).toBeLessThan(61);
    expect(events).toMatchObject([{ type: "concertStarted" }]);
    run(120, () => concert.act === "away");
    const next = run(200, () => concert.act !== "away");
    expect(next).toBeGreaterThan(89);
    expect(next).toBeLessThan(151);
  });

  it("brings everybody to the front of the stage, plays the whole song and ends with applause", () => {
    const { concert, events, run, tones } = createConcert();
    run(100, () => concert.act === "coming");
    expect(concert.people).toHaveLength(0);
    run(20, () => concert.act === "playing");
    expect(concert.people).toHaveLength(3);
    expect(concert.isOn).toBe(true);

    for (const { x, y, z, yaw } of concert.artists) {
      const [right, ahead] = onStage({ x, z });
      expect(Math.abs(right)).toBeLessThan(PODIUM.width / 2 - 0.9);
      expect(Math.abs(ahead)).toBeLessThan(PODIUM.depth / 2 - 0.4);
      expect(y).toBeCloseTo(STAGE.y + PODIUM.height);
      expect(Math.abs(Math.sin(yaw - STAGE.yaw))).toBeLessThan(0.1);
    }

    expect(run(60, () => concert.act === "bowing")).toBeCloseTo(SONG_TIME, 1);
    expect(tones("voice")).toHaveLength(SONG.length);
    expect(tones("guitar")).toHaveLength(SONG_CHORDS.length);
    run(20, () => concert.act === "away");
    expect(concert.people).toHaveLength(0);
    expect(events.filter(({ type }) => type === "clapped")).toHaveLength(3);
    expect(events.filter(({ type }) => type === "concertStarted")).toHaveLength(1);
  });

  it("does not lead anybody through the screen", () => {
    const { concert, run } = createConcert();
    run(100, () => concert.act === "coming");

    run(6, () => {
      for (const artist of concert.people) {
        const [right, ahead] = onStage(artist);
        const isInside = Math.abs(ahead - SCREEN.ahead) < 0.12 && Math.abs(right - SCREEN.right) < SCREEN.width / 2;
        expect(isInside).toBe(false);
      }

      return false;
    });
  });

  it.each(["hit", "startle"] as const)("is over after a %s of the singer, which counts once", (what) => {
    const { concert, events, run, tones } = createConcert();
    run(100, () => (concert.playedFor ?? 0) > 5);
    const { singer } = concert;
    expect(singer.role).toBe("singer");
    expect(singer.isStar).toBe(true);
    singer[what]();
    expect(singer.role).toBe("person");
    expect(singer.isStar).toBe(false);
    run(STEP * 2);
    const { length } = tones("voice");
    expect(concert.playedFor).toBeNull();
    expect(concert.isOn).toBe(false);
    run(20, () => concert.act === "away");
    expect(tones("voice")).toHaveLength(length);
    expect(events.filter(({ type }) => type === "booed")).toHaveLength(1);
    expect(events.some(({ type }) => type === "clapped")).toBe(false);
    run(200, () => concert.act === "playing");
    expect(singer.role).toBe("singer");
    expect(singer.isDirty).toBe(false);
  });

  it("goes on when only a guitarist is hit, who misses some tones", () => {
    const { concert, run, tones } = createConcert();
    run(100, () => (concert.playedFor ?? 0) > 5);
    const [, guitarist] = concert.artists;
    expect(guitarist.role).toBe("musician");
    expect(guitarist.isStar).toBe(false);
    guitarist.hit();
    expect(run(60, () => concert.act === "bowing")).toBeGreaterThan(20);
    expect(tones("voice")).toHaveLength(SONG.length);
    expect(tones("guitar").length).toBeLessThan(SONG_CHORDS.length);
    expect(tones("guitar").length).toBeGreaterThan(SONG_CHORDS.length * 0.8);
  });

  it("starts anew with a new game", () => {
    const { concert, run } = createConcert(randomFrom(4));
    run(100, () => concert.act === "playing");
    concert.reset();
    expect(concert.act).toBe("away");
    expect(concert.people).toHaveLength(0);
    expect(run(100, () => concert.act !== "away")).toBeGreaterThan(29);
  });
});
