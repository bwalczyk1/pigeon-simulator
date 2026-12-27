import { PlaneGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { Ground } from "../src/life/ground.ts";
import { KRAKOWIAK, KRAKOWIAK_TIME } from "../src/life/krakowiak.ts";
import { Person } from "../src/life/person.ts";
import { Procession, type ProcessionEvent, type Surroundings } from "../src/life/procession.ts";
import { Collider } from "../src/world/collider.ts";

const DT = 1 / 60;

function createScene() {
  const collider = new Collider();
  collider.addGeometry(new PlaneGeometry(900, 900).rotateX(-Math.PI / 2), new Vector3(0, 1.4, 0), "ground");
  const ground = new Ground(collider);
  const procession = new Procession(ground, () => 0.5);
  const around: { -readonly [K in keyof Surroundings]: Surroundings[K] } = { pigeon: new Vector3(75, 10, 25), people: [], carriages: [], isQuiet: true };
  const events: ProcessionEvent[] = [];

  /** Runs until something is true or the time is over; returns the seconds. */
  const run = (seconds: number, isDone: () => boolean = () => false) => {
    for (let time = 0; time < seconds; time += DT) {
      if (isDone()) {
        return time;
      }

      events.push(...procession.step(around, DT));
    }

    return seconds;
  };

  return { ground, procession, around, events, run };
}

describe("Procession", () => {
  it("comes after a while, dances to St. Mary's and leaves", () => {
    const { procession, events, run } = createScene();
    const { leader } = procession;
    expect(run(200, () => procession.isOut)).toBeGreaterThan(40);
    expect(events[0].type).toBe("processionStarted");
    expect(leader.isTarget).toBe(true);
    expect(leader.scale).toBeLessThan(0.2);

    run(10);
    expect(leader.scale).toBe(1);
    expect(procession.marchers).toHaveLength(7);
    expect(leader.y).toBeCloseTo(1.4);

    // Everybody else walks behind him.
    for (const marcher of procession.marchers) {
      const distance = Math.hypot(marcher.x - leader.x, marcher.z - leader.z);
      expect(distance).toBeGreaterThan(1.5);
      expect(distance).toBeLessThan(10);
    }

    let nearest = Infinity;

    const time = run(200, () => {
      nearest = Math.min(nearest, Math.hypot(leader.x - 80, leader.z - 4));

      return !procession.isOut;
    });

    expect(nearest).toBeLessThan(3);
    expect(time).toBeGreaterThan(70);
    expect(time).toBeLessThan(130);
    expect(procession.marchers).toHaveLength(0);
    expect(procession.timer).toBeGreaterThan(100);
  });

  it("waits for the trumpeter and does not appear in front of the pigeon", () => {
    const { procession, around, run } = createScene();
    around.isQuiet = false;
    run(150);
    expect(procession.isOut).toBe(false);
    around.isQuiet = true;
    around.pigeon.set(20, 5, 150);
    run(5);
    expect(procession.isOut).toBe(false);
    around.pigeon.set(80, 5, 0);
    run(1);
    expect(procession.isOut).toBe(true);
  });

  it("plays the whole tune in time, and nothing while the trumpet sounds", () => {
    const { procession, around, events, run } = createScene();
    run(200, () => procession.isOut);
    events.length = 0;
    run(KRAKOWIAK_TIME * 2);
    const notes = events.filter(({ type }) => type === "note");
    expect(Math.abs(notes.length - KRAKOWIAK.length * 2)).toBeLessThanOrEqual(1);
    around.isQuiet = false;
    events.length = 0;
    run(5);
    expect(events).toEqual([]);
  });

  it("can be hit anywhere, but only once", () => {
    const { procession, run } = createScene();
    run(200, () => procession.isOut);
    run(6);
    const { leader } = procession;
    expect(leader.contains({ x: leader.x, y: leader.y + 0.5, z: leader.z })).toBe(true);
    expect(leader.contains({ x: leader.x, y: leader.y + 2.2, z: leader.z })).toBe(true);
    expect(leader.contains({ x: leader.x + 2, y: leader.y + 1, z: leader.z })).toBe(false);
    const before = { x: leader.x, z: leader.z };
    leader.hit();
    expect(leader.isTarget).toBe(false);
    run(1.2);
    expect(leader.splat).toBeGreaterThan(0.9);
    expect(Math.hypot(leader.x - before.x, leader.z - before.z)).toBeLessThan(2.5);
    // He gets over it and dances on.
    run(6);
    expect(Math.hypot(leader.x - before.x, leader.z - before.z)).toBeGreaterThan(5);
  });

  it("lets carriages pass and asks people to step aside", () => {
    const { ground, procession, around, run } = createScene();
    run(200, () => procession.isOut);
    run(8);
    const { leader } = procession;
    const stop = { x: leader.x, z: leader.z - 4 };
    around.carriages = [{ horses: stop, body: stop }];
    run(2);
    const at = { x: leader.x, z: leader.z };
    run(2);
    expect(Math.hypot(leader.x - at.x, leader.z - at.z)).toBeLessThan(0.6);
    around.carriages = [];

    const person = new Person(() => 0.5);
    person.place(ground.openAir(leader.x + 1, leader.z)!);
    around.people = [person];
    run(DT * 2);
    expect(person.mood).toBe("walking");
  });
});
