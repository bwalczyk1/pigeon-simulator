import { BoxGeometry, PlaneGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { createCarriageCollision } from "../src/life/carriage-model.ts";
import { Score, TRICKS } from "../src/life/score.ts";
import { type SkateEvent, Skateboard, type Trick } from "../src/life/skateboard.ts";
import { IDLE_CONTROLS, PigeonBody, type PigeonControls } from "../src/pigeon/pigeon-body.ts";
import { TUNING } from "../src/pigeon/tuning.ts";
import { BASIN_PLACE, createRepairs } from "../src/props/szczepanski-square.ts";
import { Collider } from "../src/world/collider.ts";

const DT = 1 / 60;

/** A pigeon on the board, which stands at a place and points north, with the shape of a prop on the way. */
function createScene({ at = new Vector3(), bench = 0, benches = 1, aside = 0, wall = 0, hollow = 0 } = {}) {
  const collider = new Collider();

  if (hollow) {
    // A gap of 60 cm right across the way.
    collider.addGeometry(new PlaneGeometry(900, 450).rotateX(-Math.PI / 2), new Vector3(0, 0, 225 - hollow), "ground");
    collider.addGeometry(new PlaneGeometry(900, 450).rotateX(-Math.PI / 2), new Vector3(0, 0, -225 - hollow - 0.6), "ground");
  } else {
    collider.addGeometry(new PlaneGeometry(900, 900).rotateX(-Math.PI / 2), new Vector3(), "ground");
  }

  if (bench) {
    // As high and as long as the benches of the map.
    for (let i = 0; i < benches; i++) {
      collider.addGeometry(new BoxGeometry(1.9, 0.47, 3), new Vector3(at.x + aside, 0.235, at.z - bench - i * 3.6), "prop");
    }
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

  if (bench) {
    board.benches = Array.from({ length: benches }, (_, i) => ({ x: at.x + aside, z: at.z - bench - i * 3.6, yaw: Math.PI / 2, length: 3 }));
  }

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

  /** Runs until something is true, but not forever. */
  const until = (isDone: () => boolean, controls: () => Partial<PigeonControls> = () => ({ walkForward: 1 })) => {
    for (let time = 0; time < 15; time += DT) {
      if (isDone()) {
        return;
      }

      step(controls());
    }

    throw new Error(`stuck at ${board.position.x.toFixed(1)}, ${board.position.y.toFixed(2)}, ${board.position.z.toFixed(1)} after ${types().join(", ")}`);
  };

  const types = () => events.map((event) => (event.type === "trick" ? event.trick : event.type));

  return { body, board, collider, step, run, until, types };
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
    const { body, board, step, run, until, types } = createScene({ bench: 9 });
    run(0.1);

    // The front of the bench is 7.5 m away.
    until(() => board.position.z <= -6.4);

    step({ takeoff: true });
    let onBench = 0;

    for (let time = 0; time < 2; time += DT) {
      step({ walkForward: 1 });
      onBench += Number(!board.isAirborne && Math.abs(board.position.y - 0.47) < 0.03) * DT;
    }

    expect(types()).toEqual(["mounted", "ollie", "bench", "down"]);
    expect(onBench).toBeGreaterThan(0.2);
    expect(board.position.z).toBeLessThan(-11);
    expect(board.position.y).toBeCloseTo(0, 1);
    expect(body.mode).toBe("riding");
  });

  it("turns the board over below the pigeon when it jumps down from a bench", () => {
    const { body, board, step, run, until, types } = createScene({ bench: 9 });
    run(0.1);
    until(() => board.position.z <= -6.4);
    step({ walkForward: 1, takeoff: true });
    expect(board.turned).toBe(0);
    until(() => !board.isAirborne);
    // Up there, and off its end again.
    step({ walkForward: 1, takeoff: true });
    const above: number[] = [];

    until(() => {
      above.push(body.position.y - board.position.y);

      return !board.isAirborne;
    });

    expect(types()).toEqual(["mounted", "ollie", "bench", "ollie", "kickflip"]);
    expect(Math.max(...above)).toBeGreaterThan(0.3);
    expect(board.turned).toBe(0);
    expect(body.position.y - board.position.y).toBeCloseTo(0.22, 1);
  });

  it("does not turn over on level ground or where something is in the way", () => {
    const level = createScene();
    level.run(1, { walkForward: 1 });
    level.step({ takeoff: true });
    level.run(0.3);
    expect(level.board.turned).toBe(0);

    // A wall right behind the bench.
    const { board, collider, step, run, until, types } = createScene({ bench: 9 });
    collider.addGeometry(new BoxGeometry(20, 5, 1), new Vector3(0, 2.5, -12.4));
    run(0.1);
    until(() => board.position.z <= -6.4);
    step({ walkForward: 1, takeoff: true });
    until(() => !board.isAirborne);
    step({ takeoff: true });
    run(0.3);
    expect(board.turned).toBe(0);
    run(2);
    expect(types()).not.toContain("kickflip");
  });

  it("counts a flip twice in a row", () => {
    const score = new Score();
    expect(score.trick("bench")).toEqual({ points: TRICKS.bench, multiplier: 1 });
    expect(score.trick("kickflip")).toEqual({ points: TRICKS.kickflip * 3, multiplier: 3 });
    expect(score.combo).toBe(3);
  });

  it("makes a row of jumping from bench to bench", () => {
    const { board, run, until, types } = createScene({ bench: 9, benches: 4 });
    run(0.1);

    until(() => board.position.z <= -6.4);

    // Jumps again right after every landing until all benches are behind it.
    until(() => board.position.z <= -21.8, () => ({ walkForward: 1, takeoff: !board.isAirborne }));

    run(1);
    const tricks = types().filter((type) => !["mounted", "ollie", "rolled"].includes(type));
    expect(tricks[0]).toBe("bench");
    expect(["down", "kickflip"]).toContain(tricks.at(-1));
    expect(tricks.slice(1, -1).length).toBeGreaterThan(0);
    expect(tricks.slice(1, -1).every((trick) => trick === "hop")).toBe(true);

    const score = new Score();
    const points = tricks.slice(0, -1).map((trick) => score.trick(trick as Trick));
    expect(points.map(({ multiplier }) => multiplier)).toEqual(points.map((_, i) => i + 1));
    expect(points[1].points).toBe(TRICKS.hop * 2);
    // Nothing pushes the board aside while it is above a bench.
    expect(Math.abs(board.position.x)).toBeLessThan(0.05);
  });

  it("does not count jumping on the spot, on one bench or rolling to the next", () => {
    const { board, step, run, until, types } = createScene({ bench: 9, benches: 2 });
    run(0.1);
    board.position.set(0, 0.47, -8);
    run(0.1);

    for (let i = 0; i < 3; i++) {
      step({ takeoff: true });
      run(1);
    }

    expect(types().filter((type) => type === "hop" || type === "bench")).toEqual([]);

    // Over the gap of 60 cm at full speed.
    board.position.set(0, 0.47, -8);
    board.speed = 6.8;
    until(() => board.position.z <= -12);
    expect(types().filter((type) => type === "hop")).toEqual([]);
  });

  it("passes below a carriage from one side to the other", () => {
    const { board, collider, run, until, types } = createScene();
    const carriage = collider.addMoving(createCarriageCollision(), "carriage");
    // Across the way, with the gap between its wheels in front of the board.
    carriage.place(0.2, 0, -9, Math.PI / 2);
    run(0.1);

    until(() => board.position.z <= -13);

    expect(types()).toEqual(["mounted", "carriage"]);
    expect(TRICKS.carriage).toBeGreaterThan(10 * TRICKS.bench);

    // The wheels are solid.
    const other = createScene();
    other.collider.addMoving(createCarriageCollision(), "carriage").place(-0.8, 0, -9, Math.PI / 2);
    other.run(4, { walkForward: 1 });
    expect(other.types()).not.toContain("carriage");
    expect(other.board.position.z).toBeGreaterThan(-9);
  });

  it("is drawn to a bench that it would just miss", () => {
    const { board, step, run, until, types } = createScene({ bench: 9, aside: 1.2 });
    run(0.1);

    until(() => board.position.z <= -6.4);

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
    const { body, board, step, run, until, types } = createScene({ at: new Vector3(x + 2, 0, z + 11) });
    run(0.1);

    // The rim is 4.5 m from the middle; beside it stands the nozzle.
    until(() => board.position.z <= z + 5.2);

    step({ takeoff: true });
    run(0.8, { walkForward: 1 });
    expect(types()).toContain("fountain");
    expect(board.position.y).toBeCloseTo(0.34, 1);
    expect(Math.hypot(board.position.x - x, board.position.z - z)).toBeLessThan(BASIN_PLACE.radius);

    until(() => board.position.z <= z - 2.4);

    step({ takeoff: true });
    run(1.2, { walkForward: 1 });
    expect(board.position.z).toBeLessThan(z - 4.6);
    expect(board.position.y).toBeCloseTo(0, 1);
    expect(body.mode).toBe("riding");
  });

  it("never falls out of the world where the scan is hollow", () => {
    const fast = createScene({ hollow: 14 });
    fast.run(5, { walkForward: 1 });
    expect(fast.types()).toContain("crashed");
    expect(fast.board.position.y).toBeCloseTo(0, 1);
    expect(fast.board.position.z).toBeGreaterThan(-14.1);

    const slow = createScene({ hollow: 1.5 });
    slow.run(4, { walkForward: 1 });
    expect(slow.types()).toEqual(["mounted"]);
    expect(slow.body.mode).toBe("riding");
    expect(slow.board.position.y).toBeCloseTo(0, 1);
    expect(slow.board.position.z).toBeGreaterThan(-1.6);
    slow.run(2, { walkForward: 1, aimYaw: Math.PI });
    expect(slow.board.position.z).toBeGreaterThan(1);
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
