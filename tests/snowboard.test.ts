import { BoxGeometry, PlaneGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { Piste } from "../src/life/piste.ts";
import { HALF_WIDTH, PisteBed } from "../src/life/piste-bed.ts";
import { KICKER } from "../src/life/piste-model.ts";
import { Score, TRICKS } from "../src/life/score.ts";
import { type SnowEvent, Snowboard } from "../src/life/snowboard.ts";
import { IDLE_CONTROLS, PigeonBody, type PigeonControls } from "../src/pigeon/pigeon-body.ts";
import { RAVEN } from "../src/pigeon/species.ts";
import { Collider } from "../src/world/collider.ts";

const DT = 1 / 60;
const STEEPNESS = 0.25;
const { radius } = RAVEN.tuning;

/** A raven on the board at the top of a slope that goes down to the north. */
function createScene({ wall = 0 } = {}) {
  const collider = new Collider();
  const heightAt = (_x: number, z: number) => z * STEEPNESS;
  collider.addGeometry(new PlaneGeometry(400, 1200).rotateX(-Math.PI / 2 - Math.atan(STEEPNESS)));
  const piste = new Piste(collider, { way: [[0, 0], [0, -120], [0, -240], [0, -360]], kickers: [80, 160], finish: 300 }, heightAt);

  if (wall) {
    collider.addGeometry(new BoxGeometry(40, 12, 1), new Vector3(0, heightAt(0, -wall), -wall));
  }

  const body = new PigeonBody(collider, { minX: -400, maxX: 400, minZ: -700, maxZ: 400 }, RAVEN.tuning);
  const board = new Snowboard(collider, piste);
  const events: SnowEvent[] = [];
  body.place(board.position.clone().setY(board.position.y + radius), 0, "grounded");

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

  /** Goes down to a place, counted in metres from the top. */
  const rideTo = (way: number, controls: Partial<PigeonControls> = { walkForward: 1 }) => {
    for (let time = 0; time < 60; time += DT) {
      if (-board.position.z >= way) {
        return;
      }

      // The gate stands in the middle, and the board lies a little beside it.
      step({ aimYaw: Math.atan2(board.position.x, 12), ...controls });
    }

    throw new Error(`stuck at ${board.position.toArray().map((value) => value.toFixed(1)).join(", ")} after ${types().join(", ")}`);
  };

  const types = () => events.map((event) => (event.type === "trick" ? event.trick : event.type));

  return { body, board, piste, collider, step, run, rideTo, types };
}

describe("Piste", () => {
  it("lies smoothly on the slope and ends where the plan says", () => {
    const { piste } = createScene();
    expect(piste.length).toBeCloseTo(360, 0);

    for (const way of [20, 130, 250, 340]) {
      for (const aside of [-HALF_WIDTH, 0, 3]) {
        const point = piste.at(way, aside);
        expect(point.x).toBeCloseTo(aside, 1);
        expect(point.y + way * STEEPNESS).toBeGreaterThan(0.1);
        expect(point.y + way * STEEPNESS).toBeLessThan(0.5);
      }
    }

    expect(piste.wayAt(3, -100)).toBeCloseTo(100, 0);
    expect(piste.wayAt(HALF_WIDTH + 1, -100)).toBeNull();
  });

  it("keeps leaning to the side like the slope where the scan has holes and trees", () => {
    const heightAt = (x: number, z: number) => {
      const isHole = x > 4 && z < -100 && z > -116;
      const isTree = Math.hypot(x + 7, z + 200) < 3;

      return z * STEEPNESS + x * 0.1 - (isHole ? 5 : 0) + (isTree ? 9 : 0);
    };

    const bed = new PisteBed({ way: [[0, 0], [0, -150], [0, -300]] }, heightAt);

    for (const way of [30, 105, 110, 200, 260]) {
      for (const aside of [-HALF_WIDTH, 0, HALF_WIDTH]) {
        expect(Math.abs(bed.at(way, aside).y - (aside * 0.1 - way * STEEPNESS))).toBeLessThan(0.25);
      }
    }
  });

  it("has kickers that end in the air", () => {
    const { piste, collider } = createScene();
    const heightOver = (way: number) => collider.groundBelow(new Vector3(0, 20, -way), 200)!.point.y - piste.at(way).y;
    expect(heightOver(79.8)).toBeGreaterThan(KICKER.height * 0.85);
    expect(heightOver(80 - KICKER.length - 0.5)).toBeLessThan(0.05);
    expect(heightOver(80.5)).toBeLessThan(0.05);
    // People walk on everything that counts as ground.
    expect(collider.groundBelow(new Vector3(0, 20, -50), 200)!.kind).toBe("prop");
  });
});

describe("Snowboard", () => {
  it("takes the raven down the slope, which is faster than pushing alone", () => {
    const { body, board, run, types } = createScene();
    run(0.1);
    expect(types()).toEqual(["strapped"]);
    expect(body.mode).toBe("riding");

    run(7, { walkForward: 1 });
    expect(board.speed).toBeGreaterThan(9);
    expect(board.speed).toBeLessThan(18);
    expect(body.position.y).toBeCloseTo(board.position.y + radius + 0.05, 1);
  });

  it("is also taken by a raven that comes down onto it", () => {
    const { body, board, run, types } = createScene();
    body.place(board.position.clone().add(new Vector3(0, 1.4, 0.6)), 0);
    body.velocity.set(0, -1.5, -1);
    run(0.8, { brake: true });
    expect(types()).toContain("strapped");
  });

  it("stops when braked and turns to where the player looks", () => {
    const { board, run, rideTo } = createScene();
    rideTo(40);
    run(1, { aimYaw: 0.6 });
    expect(board.yaw).toBeCloseTo(0.6, 1);
    expect(board.position.x).toBeLessThan(-1);
    run(3, { walkForward: -1, brake: true, aimYaw: 0.6 });
    expect(board.speed).toBe(0);
  });

  it("flies off a kicker by itself", () => {
    const { board, rideTo, types } = createScene();
    rideTo(83);
    expect(board.isAirborne).toBe(true);
    rideTo(125);
    expect(types()).toEqual(["strapped", "touchedDown", "air"]);
  });

  it("turns over with the wings at work, and around without", () => {
    for (const [walkForward, trick] of [[1, "backflip"], [0, "twist"]] as const) {
      const { body, board, step, rideTo, types } = createScene();
      rideTo(79);
      step({ takeoff: true, walkForward });
      let highest = 0;

      for (let time = 0; time < 1.4; time += DT) {
        step({ walkForward });
        highest = Math.max(highest, body.position.y - board.position.y);
      }

      // Upside down in the middle of a backflip, when the board is above its head.
      expect(highest).toBeCloseTo(trick === "backflip" ? 0.44 : 0.24, 1);
      rideTo(130);
      expect(types()).toEqual(["strapped", "jumped", "touchedDown", trick]);
    }
  });

  it("does not turn over during a small jump", () => {
    const { step, run, rideTo, types } = createScene();
    rideTo(50);
    step({ takeoff: true, walkForward: 1 });
    run(1.2, { walkForward: 1 });
    expect(types()).toEqual(["strapped", "jumped", "touchedDown"]);
  });

  it("counts the whole way down once, and slows down below the finish", () => {
    const { board, rideTo, run, types } = createScene();
    rideTo(299);
    expect(types()).not.toContain("descent");
    rideTo(303);
    expect(types().filter((type) => type === "descent")).toHaveLength(1);
    rideTo(345);
    expect(board.speed).toBeLessThan(8);
    run(6);
    expect(types()).not.toContain("crashed");
  });

  it("does not count a way that began further down", () => {
    const { body, board, piste, rideTo, types } = createScene();
    board.position.copy(piste.at(100));
    body.place(board.position.clone().setY(board.position.y + radius), 0, "grounded");
    rideTo(310);
    expect(types()).not.toContain("descent");
  });

  it("throws the raven off when it hits a wall", () => {
    const { body, step, types } = createScene({ wall: 60 });

    for (let time = 0; time < 12 && !types().includes("crashed"); time += DT) {
      step({ walkForward: 1 });
    }

    expect(types()).toEqual(["strapped", "crashed"]);
    expect(body.mode).toBe("flying");
  });

  it("lets the raven take off from it, and returns to the top when nobody is near", () => {
    const { body, board, step, run, rideTo, types } = createScene();
    const home = board.position.clone();
    rideTo(50);
    step({ takeoff: true });
    run(0.1);
    step({ takeoff: true });
    expect(types().at(-1)).toBe("left");
    expect(body.mode).toBe("flying");
    run(3);
    expect(board.position.distanceTo(home)).toBeGreaterThan(30);

    body.place(new Vector3(200, 60, -60), 0);
    run(0.1, { flap: true });
    expect(board.position.distanceTo(home)).toBeLessThan(0.01);
  });

  it("is worth points in a row with the hits", () => {
    const score = new Score();
    score.trick("backflip");
    expect(score.points).toBe(TRICKS.backflip * 2);
    score.trick("descent");
    expect(score.points).toBe(TRICKS.backflip * 2 + TRICKS.descent * 3);
  });
});
