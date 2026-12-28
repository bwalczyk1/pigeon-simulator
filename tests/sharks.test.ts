import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { sopotMolo } from "../maps/sopot-molo/map.config.ts";
import { type SharkEvent, Sharks } from "../src/life/sharks.ts";
import { IDLE_CONTROLS, PigeonBody, type PigeonControls } from "../src/pigeon/pigeon-body.ts";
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

/** South of the pier, on the way of the waves, and close to the beach. */
const OUT = { x: 160, z: 30 };
const NEAR = { x: 104, z: 20 };

function createSwim({ x, z } = OUT) {
  const clock = { time: 0 };
  const waves = (px: number, pz: number) => shore.surfaceAt(px, pz, clock.time);
  const body = new PigeonBody(collider, { minX: -500, maxX: 640, minZ: -520, maxZ: 400 }, GULL.tuning);
  body.waves = waves;
  const sharks = new Sharks(collider, shore, waves, () => 0.5);
  const events: SharkEvent["type"][] = [];
  const seen: { offshore: number; distance: number; fin: number; isBelowPier: boolean; state: Sharks["state"] }[] = [];

  /** Runs until something happens that is asked for, or the time is up, and returns the seconds. */
  const run = (seconds: number, { until = () => false, tug = false, ...controls }: Partial<PigeonControls> & { until?: () => boolean; tug?: boolean } = {}) => {
    let time = 0;

    for (; time < seconds && !until(); time += STEP) {
      clock.time += STEP;
      body.step({ ...IDLE_CONTROLS, ...controls }, STEP);
      events.push(...sharks.step(body, { view: 0, isTugging: tug }, STEP).map(({ type }) => type));

      for (const { position, isHidden } of sharks.state === "away" ? [] : sharks.items) {
        if (!isHidden) {
          seen.push({
            offshore: shore.offshoreAt(position.x, position.z),
            distance: Math.hypot(position.x - body.position.x, position.z - body.position.z),
            fin: position.y + 0.88 - waves(position.x, position.z),
            isBelowPier: pier.below(position.x, position.z) !== null,
            state: sharks.state,
          });
        }
      }
    }

    return time;
  };

  const settleDown = () => {
    body.place(new Vector3(x, 1, z), 0);
    run(2, { until: () => body.mode === "swimming", brake: true });
    expect(body.mode).toBe("swimming");
  };

  const waitFor = (type: SharkEvent["type"], seconds = 60) => run(seconds, { until: () => events.includes(type) });
  const attacked = () => run(60, { until: () => sharks.state === "attacking" });

  return { body, sharks, events, seen, run, settleDown, waitFor, attacked };
}

describe("sharks", () => {
  it("come from the open sea after a while and get closer for some seconds", () => {
    const { settleDown, waitFor, attacked, seen, sharks } = createSwim();
    settleDown();
    expect(waitFor("sharksCame")).toBeCloseTo(15, 0);
    expect(sharks.isHunting).toBe(true);
    expect(attacked()).toBeGreaterThan(11);

    const circling = seen.filter(({ state }) => state === "circling");
    expect(Math.min(...circling.slice(0, 60).map(({ distance }) => distance))).toBeGreaterThan(20);
    expect(circling.at(-1)!.distance).toBeLessThan(11);
    // Nobody gets touched before the attack.
    expect(Math.min(...circling.map(({ distance }) => distance))).toBeGreaterThan(2.5);
    // The fin can be seen for most of the time.
    expect(circling.filter(({ fin }) => fin > 0.25).length / circling.length).toBeGreaterThan(0.8);
  });

  it("catch the gull that stays, and spit it out again", () => {
    const { settleDown, waitFor, attacked, body, sharks, events, run } = createSwim();
    settleDown();
    attacked();
    // Time enough to get away.
    const attack = waitFor("sharkBit");
    expect(attack).toBeGreaterThan(1.1);
    expect(attack).toBeLessThan(2.5);
    expect(body.mode).toBe("held");
    run(0.6);
    expect(body.position.y).toBeGreaterThan(0.4);
    expect(body.position.distanceTo(sharks.items.map(({ jaws }) => jaws).sort((a, b) => a.distanceTo(body.position) - b.distanceTo(body.position))[0])).toBeLessThan(0.15);
    expect(waitFor("sharkSpat")).toBeLessThan(2);
    expect(body.mode).toBe("flying");
    expect(body.velocity.y).toBeGreaterThan(4);
    expect(events).toEqual(["sharksCame", "sharkBit", "sharkSpat", "splashed"]);
  });

  it("let go earlier when the gull struggles", () => {
    const { settleDown, waitFor, run, body } = createSwim();
    settleDown();
    waitFor("sharkBit");
    expect(run(3, { until: () => body.mode === "flying", tug: true })).toBeLessThan(0.3);
  });

  it("snap at nothing when it takes off in time", () => {
    const { settleDown, attacked, events, run, body, sharks } = createSwim();
    settleDown();
    attacked();
    run(STEP, { takeoff: true });
    expect(body.mode).toBe("flying");
    let highest = 0;

    run(6, {
      flap: true,
      aimPitch: 0.5,
      until: () => {
        highest = Math.max(highest, ...sharks.items.map(({ position }) => position.y));

        return sharks.state === "leaving";
      },
    });

    expect(events).toEqual(["sharksCame", "splashed", "sharkMissed", "splashed"]);
    expect(highest).toBeGreaterThan(0.9);
    expect(body.mode).toBe("flying");
  });

  it("have no chance against a surfboard, and give up when nobody comes back", () => {
    const rider = createSwim();
    rider.settleDown();
    rider.attacked();
    rider.body.standOnBoard(rider.body.position.clone(), 0, new Vector3());
    rider.run(STEP * 2);
    expect(rider.events).toEqual(["sharksCame", "sharkMissed"]);
    rider.run(8);
    expect(rider.sharks.state).toBe("away");

    const flyer = createSwim();
    flyer.settleDown();
    flyer.waitFor("sharksCame");
    flyer.run(4);
    flyer.run(STEP, { takeoff: true });
    flyer.run(1, { flap: true, aimPitch: 0.4 });
    expect(flyer.sharks.state).toBe("circling");
    flyer.run(3, { flap: true, aimPitch: 0.4 });
    expect(flyer.sharks.state).toBe("leaving");
    expect(flyer.events).toEqual(["sharksCame"]);
  });

  it("do not care about anybody near the beach, in the air or on a board", () => {
    const { settleDown, run, events, body, sharks } = createSwim(NEAR);
    settleDown();
    expect(shore.offshoreAt(body.position.x, body.position.z)).toBeLessThan(9);
    run(40);
    body.place(new Vector3(OUT.x, 6, OUT.z), 0);
    run(30, { flap: true });
    body.standOnBoard(new Vector3(OUT.x, 0.5, OUT.z), 0, new Vector3());
    run(30);
    expect(events).toEqual([]);
    expect(sharks.state).toBe("away");
  });

  it("are not fooled by a short hop, but forget the gull after a longer flight", () => {
    const { settleDown, run, sharks, body } = createSwim();
    settleDown();
    run(12);
    body.place(new Vector3(OUT.x, 4, OUT.z), 0);
    run(1, { flap: true });
    expect(sharks.onWater).toBeGreaterThan(8);
    run(5, { flap: true, aimPitch: 0.3 });
    expect(sharks.onWater).toBe(0);
  });

  it("leave a pause before they come again", () => {
    const { settleDown, waitFor, run, events, sharks } = createSwim();
    settleDown();
    waitFor("sharkSpat");
    settleDown();
    events.length = 0;
    expect(run(60, { until: () => events.includes("sharksCame") })).toBeGreaterThan(27);
    sharks.reset();
    expect(sharks.state).toBe("away");
    expect(waitFor("sharkBit", 5)).toBeGreaterThan(4.9);
  });

  it("never swim ashore, and dive below the pier", () => {
    // Close to the beach and close to the pier.
    for (const place of [{ x: 122, z: 12 }, { x: 150, z: -72 }]) {
      const { settleDown, waitFor, run, seen, events } = createSwim(place);
      settleDown();
      waitFor("sharkSpat", 70);
      run(5);
      expect(events).toContain("sharkBit");
      expect(Math.min(...seen.map(({ offshore }) => offshore))).toBeGreaterThan(5.5);
      const below = seen.filter(({ isBelowPier, state }) => isBelowPier && state === "circling");
      expect(below.filter(({ fin }) => fin > 0.2).length).toBeLessThan(5);
    }
  });
});
