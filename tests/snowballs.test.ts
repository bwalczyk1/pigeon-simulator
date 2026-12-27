import { BoxGeometry, PlaneGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { Ground } from "../src/life/ground.ts";
import { Person } from "../src/life/person.ts";
import { type SnowballEvent, Snowballs } from "../src/life/snowballs.ts";
import { IDLE_CONTROLS, PigeonBody, type PigeonControls } from "../src/pigeon/pigeon-body.ts";
import { Collider } from "../src/world/collider.ts";

const DT = 1 / 60;

/** A child 8 m in front of a pigeon; `luck` decides about every random number. */
function createScene({ size = 0.67, height = 4, luck = 0.5, wall = false } = {}) {
  const collider = new Collider();
  collider.addGeometry(new PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new Vector3(), "ground");

  if (wall) {
    collider.addGeometry(new BoxGeometry(30, 20, 0.5), new Vector3(0, 10, -4));
  }

  const ground = new Ground(collider);
  const body = new PigeonBody(collider, { minX: -190, maxX: 190, minZ: -190, maxZ: 190 });
  body.place(new Vector3(0, height, 0), 0);
  const child = new Person(() => 0.5, size);
  child.place(ground.openAir(0, -8)!);
  const snowballs = new Snowballs(collider, () => luck);
  const events: SnowballEvent[] = [];

  /** `hover` keeps the pigeon where it is until something hits it. */
  const run = (seconds: number, { hover = true, controls = {} }: { hover?: boolean; controls?: Partial<PigeonControls> } = {}) => {
    for (let time = 0; time < seconds; time += DT) {
      if (hover && !body.isLimp && events.every(({ type }) => type !== "hit")) {
        body.velocity.set(0, 0, 0);
      } else {
        body.step({ ...IDLE_CONTROLS, ...controls }, DT);
      }

      child.step(ground, DT);
      events.push(...snowballs.step(body, [child], DT));
    }
  };

  return { body, child, collider, snowballs, events, run };
}

describe("Snowballs", () => {
  it("hit a pigeon that stays where it is", () => {
    const { child, snowballs, events, run } = createScene();
    run(0.3);
    expect(child.isThrowing).toBe(true);
    expect(child.panic).toBeGreaterThan(0.5);
    run(1.6);
    expect(events.map(({ type }) => type)).toEqual(["hit"]);
    expect(child.isThrowing).toBe(false);
    expect(snowballs.balls).toHaveLength(0);
    // Nobody throws right after that.
    run(8, { hover: false, controls: { flap: true, aimPitch: 0.2 } });
    expect(snowballs.thrower).toBeNull();
  });

  it("are aimed at where the pigeon will be", () => {
    const { body, events, run } = createScene({ luck: 0 });
    // Straight past the child at a steady speed.
    body.place(new Vector3(-6, 4, -3), -Math.PI / 2);

    for (let time = 0; time < 2 && events.length === 0; time += DT) {
      body.velocity.set(7, 0, 0);
      run(DT / 2, { hover: false, controls: {} });
      body.position.y = 4;
    }

    expect(events.map(({ type }) => type)).toEqual(["hit"]);
  });

  it("come from children only, and only at pigeons flying low within sight", () => {
    for (const scene of [{ size: 1 }, { height: 14 }, { wall: true }]) {
      const { snowballs, events, run } = createScene(scene);
      run(3);
      expect(snowballs.balls).toHaveLength(0);
      expect(events).toEqual([]);
    }

    // Nobody finds snow below a roof.
    const { collider, ...hall } = createScene();
    collider.addGeometry(new BoxGeometry(6, 0.3, 6), new Vector3(0, 7, -9));
    hall.run(3);
    expect(hall.snowballs.balls).toHaveLength(0);

    const { body, snowballs, run } = createScene();
    body.place(new Vector3(0, 0.12, 0), 0, "grounded");
    run(3);
    expect(snowballs.balls).toHaveLength(0);
  });

  it("can be dodged", () => {
    const { body, events, run } = createScene();

    // Moves aside as soon as the ball is on its way.
    for (let time = 0; time < 3; time += DT) {
      run(DT / 2);

      if (time > 0.75 && body.position.x < 0.7) {
        body.position.x += 6 * DT;
      }
    }

    expect(events.map(({ type }) => type)).toEqual(["dodged"]);
    expect(body.isLimp).toBe(false);
  });
});

describe("a pigeon that was hit", () => {
  it("falls limply, rolls over once and flies on", () => {
    const { body } = createScene({ height: 30 });
    body.velocity.set(0, 0, -10);
    body.knock(new Vector3(2, 0, 0));
    let lowest = Infinity;

    for (let time = 0; time < 0.85; time += DT) {
      body.step({ ...IDLE_CONTROLS, flap: true, aimPitch: 1 }, DT);
      expect(body.isLimp && body.stunned).toBe(true);
      lowest = Math.min(lowest, body.velocity.y);
    }

    expect(lowest).toBeLessThan(-7);
    expect(body.position.y).toBeLessThan(27.5);

    for (let time = 0; time < 3; time += DT) {
      body.step({ ...IDLE_CONTROLS, flap: true, aimPitch: 0.5 }, DT);
    }

    expect(body.isLimp).toBe(false);
    expect(Math.abs(body.roll)).toBeLessThan(0.1);
    expect(body.velocity.y).toBeGreaterThan(0);
  });

  it("lands when the ground comes first", () => {
    const { body } = createScene({ height: 1.5 });
    body.knock(new Vector3(0, 0, 2));

    for (let time = 0; time < 1.5; time += DT) {
      body.step(IDLE_CONTROLS, DT);
    }

    expect(body.mode).toBe("grounded");
    expect(body.isLimp).toBe(false);
    expect(Math.abs(body.roll)).toBeLessThan(0.3);
  });
});
