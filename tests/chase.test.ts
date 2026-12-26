import { BoxGeometry, PlaneGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { Chase, type ChaseEvent } from "../src/life/chase.ts";
import { Ground } from "../src/life/ground.ts";
import { Person } from "../src/life/person.ts";
import { IDLE_CONTROLS, PigeonBody, type PigeonControls } from "../src/pigeon/pigeon-body.ts";
import { TUNING } from "../src/pigeon/tuning.ts";
import { Collider } from "../src/world/collider.ts";

const DT = 1 / 60;

function createScene({ size = 0.67, distance = 6, wall = false } = {}) {
  const collider = new Collider();
  collider.addGeometry(new PlaneGeometry(200, 200).rotateX(-Math.PI / 2), new Vector3(), "ground");

  if (wall) {
    collider.addGeometry(new BoxGeometry(10, 3, 0.3), new Vector3(0, 1.5, distance / 2));
  }

  const ground = new Ground(collider);
  const body = new PigeonBody(collider, { minX: -90, maxX: 90, minZ: -90, maxZ: 90 });
  body.place(new Vector3(0, TUNING.radius, 0), 0, "grounded");
  const child = new Person(() => 0.5, size);
  child.place(ground.openAir(0, distance)!);
  const chase = new Chase(ground, () => 0.5);
  const events: ChaseEvent[] = [];

  /** Runs until something happens or the time is up. */
  const run = (seconds: number, controls: Partial<PigeonControls> = {}, isTugging = false) => {
    for (let time = 0; time < seconds; time += DT) {
      body.step({ ...IDLE_CONTROLS, ...controls }, DT);
      child.step(ground, DT);
      const event = chase.step(body, [child], isTugging, DT);

      if (event) {
        events.push(event);

        return time;
      }
    }

    return seconds;
  };

  /** Runs until the child is on its way. */
  const wait = () => {
    for (let i = 0; i < 600 && chase.state !== "running"; i++) {
      run(DT);
    }

    expect(chase.state).toBe("running");
  };

  return { body, child, chase, events, run, wait };
}

describe("Chase", () => {
  it("ends in the hands of the child when the pigeon stays, and then in the air", () => {
    const { body, child, chase, events, run } = createScene();
    expect(run(10)).toBeGreaterThan(2.5);
    expect(events).toEqual(["caught"]);
    expect(body.mode).toBe("held");
    expect(body.position.y).toBeGreaterThan(0.6);
    expect(child.mood).toBe("holding");

    expect(run(10)).toBeCloseTo(2.2, 1);
    expect(events).toEqual(["caught", "freed"]);
    expect(body.mode).toBe("flying");
    expect(body.velocity.y).toBeGreaterThan(3);
    expect(chase.child).toBeNull();
    expect(child.mood).toBe("standing");
  });

  it("lets go sooner when the pigeon struggles", () => {
    const { events, run } = createScene();
    run(10);
    expect(run(10, {}, true)).toBeLessThan(0.3);
    expect(events).toEqual(["caught", "freed"]);
  });

  it("cannot be outrun on foot", () => {
    const { events, run, wait } = createScene({ distance: 4 });
    wait();
    run(10, { walkForward: 1, run: true });

    expect(events).toEqual(["caught"]);
  });

  it("is over when the pigeon takes off, which is narrow at the last moment only", () => {
    const early = createScene({ distance: 7 });
    early.wait();
    expect(early.child.mood).toBe("chasing");
    early.run(1, { takeoff: true, flap: true });
    expect(early.events).toEqual([]);
    expect(early.chase.child).toBeNull();

    const late = createScene();

    while (Math.hypot(late.child.x - late.body.position.x, late.child.z - late.body.position.z) > 1) {
      late.run(DT);
    }

    late.run(1, { takeoff: true, flap: true });
    expect(late.events).toEqual(["escaped"]);
  });

  it("is over when a dropping hits the child", () => {
    const { child, chase, events, run, wait } = createScene();
    wait();
    child.hit();
    run(1);

    expect(chase.child).toBeNull();
    expect(events).toEqual([]);
    expect(["shocked", "fleeing"]).toContain(child.mood);
  });

  it("leaves the pigeon alone for a while afterwards", () => {
    const { events, run } = createScene();
    run(10);
    run(10);
    expect(run(15)).toBe(15);
    expect(events).toHaveLength(2);
  });

  it("is for children who can see the pigeon only", () => {
    for (const scene of [createScene({ size: 1 }), createScene({ wall: true }), createScene({ distance: 12 })]) {
      // Nobody walks anywhere else in the meantime.
      for (let i = 0; i < 40; i++) {
        scene.chase.step(scene.body, [scene.child], false, 0.1);
        scene.body.step(IDLE_CONTROLS, DT);
      }

      expect(scene.chase.child).toBeNull();
    }
  });
});
