import { BoxGeometry, PlaneGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { type SkateEvent, Skateboard } from "../src/life/skateboard.ts";
import { IDLE_CONTROLS, PigeonBody, type PigeonControls } from "../src/pigeon/pigeon-body.ts";
import { TUNING } from "../src/pigeon/tuning.ts";
import { BASIN_PLACE, createRepairs } from "../src/props/szczepanski-square.ts";
import { Collider } from "../src/world/collider.ts";

const DT = 1 / 60;

/** A pigeon on the board, which stands at a place and points north, with the shape of a prop on the way. */
function createScene({ at = new Vector3(), bench = 0, aside = 0, wall = 0 } = {}) {
  const collider = new Collider();
  collider.addGeometry(new PlaneGeometry(900, 900).rotateX(-Math.PI / 2), new Vector3(), "ground");

  if (bench) {
    // As high and as long as the benches of the map.
    collider.addGeometry(new BoxGeometry(1.9, 0.47, 3), new Vector3(at.x + aside, 0.235, at.z - bench), "prop");
  }

  if (wall) {
    collider.addGeometry(new BoxGeometry(20, 5, 1), new Vector3(at.x, 2.5, at.z - wall - 0.5));
  }

  const [basin] = createRepairs();
  const water = basin.model.collision.clone();
  collider.addGeometry(water, new Vector3(basin.at.x, 0, basin.at.z), "prop");

  const body = new PigeonBody(collider, { minX: -440, maxX: 440, minZ: -440, maxZ: 440 });
  const board = new Skateboard(collider);
  board.reset();
  board.position.set(at.x, 0, at.z);
  board.yaw = 0;
  body.place(new Vector3(at.x, TUNING.radius, at.z), 0, "grounded");
  const events: SkateEvent[] = [];

  const step = (controls: Partial<PigeonControls> = {}) => {
    const all = { ...IDLE_CONTROLS, ...controls };
    body.step(all, DT);
    events.push(...board.step(body, all, DT));
  };

  const run = (seconds: number, controls: Partial<PigeonControls> = {}) => {
    for (let time = 0; time < seconds; time += DT) {
      step(controls);
    }
  };

  const types = () => events.map((event) => (event.type === "trick" ? event.trick : event.type));

  return { body, board, step, run, types };
}

describe("Skateboard", () => {
  it("takes the pigeon that steps onto it, and rolls when pushed", () => {
    const { body, board, run, types } = createScene();
    run(0.1);
    expect(types()).toEqual(["mounted"]);
    expect(body.mode).toBe("riding");

    run(3, { walkForward: 1 });
    expect(board.speed).toBeGreaterThan(4);
    expect(board.speed).toBeLessThan(7);
    expect(body.position.z).toBeLessThan(-6);
    expect(body.position.y).toBeCloseTo(0.22, 2);

    run(1.5, { brake: true, walkForward: -1 });
    expect(board.speed).toBe(0);
  });

  it("turns to where the player looks", () => {
    const { board, run } = createScene();
    run(1, { walkForward: 1 });
    run(2, { walkForward: 1, aimYaw: Math.PI / 2 });
    expect(board.yaw).toBeCloseTo(Math.PI / 2, 1);
    expect(board.position.x).toBeLessThan(-3);
  });

  it("jumps higher than a bench, but not much", () => {
    const { board, step, run, types } = createScene();
    run(1, { walkForward: 1 });
    step({ takeoff: true });
    let highest = 0;

    for (let time = 0; time < 1; time += DT) {
      step();
      highest = Math.max(highest, board.position.y);
    }

    expect(highest).toBeGreaterThan(0.55);
    expect(highest).toBeLessThan(0.8);
    expect(types()).toEqual(["mounted", "ollie", "rolled"]);
    expect(board.isAirborne).toBe(false);
  });

  it("gets onto a bench, along it and down again", () => {
    const { body, board, step, run, types } = createScene({ bench: 9 });
    run(0.1);

    // The front of the bench is 7.5 m away.
    while (board.position.z > -6.4) {
      step({ walkForward: 1 });
    }

    step({ takeoff: true });
    let onBench = 0;

    for (let time = 0; time < 2; time += DT) {
      step({ walkForward: 1 });
      onBench += Number(!board.isAirborne && Math.abs(board.position.y - 0.47) < 0.03) * DT;
    }

    expect(types()).toContain("bench");
    expect(onBench).toBeGreaterThan(0.2);
    expect(board.position.z).toBeLessThan(-11);
    expect(board.position.y).toBeCloseTo(0, 1);
    expect(body.mode).toBe("riding");
  });

  it("is drawn to a bench that it would just miss", () => {
    const { board, step, run, types } = createScene({ bench: 9, aside: 1.2 });
    run(0.1);

    while (board.position.z > -6.4) {
      step({ walkForward: 1 });
    }

    step({ takeoff: true });
    run(0.8, { walkForward: 1 });
    expect(types()).toContain("bench");
  });

  it("does not get onto a bench without a jump", () => {
    const { board, run, types } = createScene({ bench: 4 });
    run(2.5, { walkForward: 1 });
    expect(board.position.z).toBeGreaterThan(-2.5);
    expect(types()).not.toContain("bench");
  });

  it("jumps into the fountain and out of it", () => {
    const { x, z } = BASIN_PLACE;
    const { body, board, step, run, types } = createScene({ at: new Vector3(x + 2, 0, z + 11) });
    run(0.1);

    // The rim is 4.5 m from the middle; beside it stands the nozzle.
    while (board.position.z > z + 5.2) {
      step({ walkForward: 1 });
    }

    step({ takeoff: true });
    run(0.8, { walkForward: 1 });
    expect(types()).toContain("fountain");
    expect(board.position.y).toBeCloseTo(0.34, 1);
    expect(Math.hypot(board.position.x - x, board.position.z - z)).toBeLessThan(BASIN_PLACE.radius);

    while (board.position.z > z - 2.4) {
      step({ walkForward: 1 });
    }

    step({ takeoff: true });
    run(1.2, { walkForward: 1 });
    expect(board.position.z).toBeLessThan(z - 4.6);
    expect(board.position.y).toBeCloseTo(0, 1);
    expect(body.mode).toBe("riding");
  });

  it("throws the pigeon off when it hits a wall at full speed", () => {
    const { body, board, run, types } = createScene({ wall: 14 });
    run(5, { walkForward: 1 });
    expect(types()).toContain("crashed");
    expect(board.position.z).toBeGreaterThan(-14);
    expect(body.mode).not.toBe("riding");
  });

  it("lets the pigeon fly away with a second jump", () => {
    const { body, board, step, run, types } = createScene();
    run(1, { walkForward: 1 });
    step({ takeoff: true });
    run(0.1);
    step({ takeoff: true });
    expect(types().at(-1)).toBe("left");
    expect(body.mode).toBe("flying");
    expect(body.velocity.y).toBeGreaterThan(3);
    run(1, { flap: true, aimPitch: 0.4 });
    expect(body.position.y).toBeGreaterThan(1);
    // The board goes on alone and comes to rest.
    run(30, { flap: true, aimPitch: 0.4 });
    expect(Math.abs(board.speed)).toBeLessThan(0.05);
  });

  it("returns to its place when it was left far away", () => {
    const { body, board, run } = createScene({ at: new Vector3(100, 0, 100) });
    run(0.1);
    body.place(new Vector3(300, 50, 300), 0);
    run(0.1);
    expect(board.isRidden).toBe(false);
    expect(Math.hypot(board.position.x + 143.9, board.position.z + 266.6)).toBeLessThan(0.01);
  });
});
