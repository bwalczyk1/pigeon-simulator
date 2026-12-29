import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { sopotMolo } from "../maps/sopot-molo/map.config.ts";
import { type SurfEvent, Surfboard } from "../src/life/surfboard.ts";
import { directionOf, IDLE_CONTROLS, PigeonBody, type PigeonControls } from "../src/pigeon/pigeon-body.ts";
import { GULL } from "../src/pigeon/species.ts";
import { WoodenPier } from "../src/props/pier.ts";
import { Collider } from "../src/world/collider.ts";
import { Shore } from "../src/world/shore.ts";
import { Water } from "../src/world/water.ts";

const STEP = 1 / 60;
const [longPier] = sopotMolo.sea!.piers;
const shore = new Shore({ level: 0.05, coast: [[303, 558], [160, 297], [131, 176], [116, 64], [90, 7], [48, -35], [-3, -80], [-87, -196], [-196, -362]], piers: [longPier] });
const pier = new WoodenPier(longPier, shore);
const collider = new Collider();
pier.addTo(collider);
new Water(shore).addTo(collider);

function createRide() {
  const clock = { time: 0 };
  const waves = (x: number, z: number) => shore.surfaceAt(x, z, clock.time);
  const body = new PigeonBody(collider, { minX: -500, maxX: 640, minZ: -520, maxZ: 400 }, GULL.tuning);
  body.waves = waves;
  const board = new Surfboard(collider, shore, pier, waves);
  const events: SurfEvent[] = [];

  /** Steers with the view, like the player does. */
  const ride = (seconds: number, controls: (time: number) => Partial<PigeonControls> = () => ({})) => {
    for (let time = 0; time < seconds; time += STEP) {
      clock.time += STEP;
      const all = { ...IDLE_CONTROLS, aimYaw: board.yaw, ...controls(time) };
      body.step(all, STEP);
      events.push(...board.step(body, all, STEP));
    }
  };

  const mount = () => {
    body.place(board.position.clone().add(new Vector3(0, 0.9, 0)), board.yaw);
    ride(1.2, () => ({ brake: true }));
  };

  const tricks = () => events.flatMap((event) => (event.type === "trick" ? [event.trick] : []));

  return { body, board, events, ride, mount, tricks, waves };
}

describe("the surfboard", () => {
  it("floats beside the pier, off the beach and free of piles", () => {
    const { board, ride, waves } = createRide();
    const { x, z } = board.home;
    ride(5);

    expect(shore.offshoreAt(x, z)).toBeGreaterThan(15);
    expect(shore.offshoreAt(x, z)).toBeLessThan(30);
    expect(pier.below(x, z)).toBeNull();
    expect(Math.min(...pier.piles.map(([px, pz]) => Math.hypot(px - x, pz - z)))).toBeLessThan(9);
    expect(Math.hypot(board.position.x - x, board.position.z - z)).toBeLessThan(1);
    expect(Math.abs(board.position.y - waves(board.position.x, board.position.z))).toBeLessThan(0.2);
  });

  it("is boarded by landing on it or by swimming up to it", () => {
    const { board, body, events, mount } = createRide();
    mount();
    expect(events.map(({ type }) => type)).toContain("boarded");
    expect(body.mode).toBe("riding");

    const swimmer = createRide();
    const { x, y, z } = swimmer.board.position;
    swimmer.body.place(new Vector3(x + 3, y + 1, z), 0);
    swimmer.ride(2, () => ({ brake: true }));
    expect(swimmer.body.mode).toBe("swimming");
    swimmer.ride(5, () => ({ aimYaw: Math.PI / 2, walkForward: 1 }));
    expect(swimmer.body.mode).toBe("riding");
    expect(board.isRidden).toBe(true);
  });

  it("gets faster with beating wings and stops with the brake", () => {
    const { board, mount, ride } = createRide();
    mount();
    // Away from the beach and the pier.
    ride(6, () => ({ aimYaw: -2.4, walkForward: 1 }));
    expect(board.speed).toBeGreaterThan(4);
    ride(3, () => ({ aimYaw: -2.4, walkForward: -1 }));
    expect(board.speed).toBeLessThan(0.7);
  });

  it("follows the steepest waves on its way", () => {
    const { board, mount, ride, waves } = createRide();
    mount();
    const heights: number[] = [];

    for (let i = 0; i < 30 * 60; i++) {
      const { x, z } = board.position;
      ride(STEP / 2, () => ({ aimYaw: shore.offshoreAt(x, z) > 24 ? 2.9 : -2.5, walkForward: 1 }));
      heights.push(board.position.y - waves(board.position.x, board.position.z));
    }

    expect(board.isRidden).toBe(true);
    // Neither below the water nor above it.
    expect(Math.min(...heights)).toBeGreaterThan(0.065);
    expect(Math.max(...heights)).toBeLessThan(0.115);
  });

  it("jumps higher from the crest of a wave, with a full turn when it is fast", () => {
    const { board, mount, ride, tricks, events } = createRide();
    mount();

    // Along the coast, where the waves are, until one comes that is high enough.
    ride(45, () => {
      const { x, y, z } = board.position;
      const isCrest = y - shore.level > 0.2 && board.speed > 4.4 && !board.isAirborne && !tricks().includes("spin");

      return { aimYaw: shore.offshoreAt(x, z) > 24 ? 2.9 : -2.5, walkForward: 1, takeoff: isCrest };
    });

    expect(tricks()).toContain("spin");
    expect(events.map(({ type }) => type)).toContain("splashed");
  });

  it("counts weaving between the piles, and crossing below the pier", () => {
    const { board, body, mount, ride, tricks, events } = createRide();
    mount();
    const { from: [ax, az], to: [bx, bz] } = pier.lane;
    const axis = new Vector3(bx - ax, 0, bz - az).normalize();
    // Straight across, a little beside the rows of piles.
    const start = pier.piles.find(([x, z]) => shore.offshoreAt(x, z) > 45)!;
    const across = new Vector3(-axis.z, 0, axis.x);
    const from = new Vector3(start[0], 0, start[1]).addScaledVector(axis, 3.7).addScaledVector(across, -14);
    board.position.set(from.x, shore.level, from.z);
    board.yaw = Math.atan2(-across.x, -across.z);
    body.position.copy(board.position);
    ride(9, () => ({ aimYaw: Math.atan2(-across.x, -across.z), walkForward: 1 }));

    expect(events.map(({ type }) => type)).not.toContain("wipedOut");
    expect(tricks()).toContain("under");
  });

  it("throws the gull off when it hits a pile", () => {
    const { board, body, mount, ride, events } = createRide();
    mount();
    const [x, z] = pier.piles.find(([px, pz]) => shore.offshoreAt(px, pz) > 45)!;
    const { from: [ax, az], to: [bx, bz] } = pier.lane;
    const heading = Math.atan2(-(bx - ax), -(bz - az));
    const back = directionOf(heading, 0).multiplyScalar(-6);
    board.position.set(x + back.x, shore.level, z + back.z);
    board.yaw = heading;
    board.speed = 6;
    ride(1.5, () => ({ aimYaw: heading, walkForward: 1 }));

    expect(events.map(({ type }) => type)).toContain("wipedOut");
    expect(body.mode).not.toBe("riding");
  });

  it("comes back when it was left behind", () => {
    const { board, body, ride } = createRide();
    board.position.set(200, shore.level, 100);
    body.place(new Vector3(-200, 40, 200), 0);
    ride(0.1);

    expect(Math.hypot(board.position.x - board.home.x, board.position.z - board.home.z)).toBeLessThan(0.5);
  });
});
