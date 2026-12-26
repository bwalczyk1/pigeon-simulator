import { describe, expect, it } from "vitest";
import { Bugler, CALL, CALL_TIME } from "../src/life/bugler.ts";
import { Score } from "../src/life/score.ts";

const STEP = 1 / 60;

/** Lets the time pass until something happens and returns the seconds. */
function wait(bugler: Bugler, until: () => boolean, longest = 200): number {
  for (let time = 0; time < longest; time += STEP) {
    if (until()) {
      return time;
    }

    bugler.step(STEP);
  }

  throw new Error("nothing happened");
}

describe("Bugler", () => {
  it("comes out, plays everything, waves and goes back", () => {
    const bugler = new Bugler(() => 0.5);
    expect(bugler.isOutside).toBe(false);
    expect(wait(bugler, () => bugler.act === "playing")).toBeLessThan(45);
    expect(bugler.isOutside && bugler.isTarget).toBe(true);
    expect(wait(bugler, () => bugler.act === "waving")).toBeCloseTo(CALL_TIME, 1);
    expect(CALL.at(-1)!.start).toBeLessThan(CALL_TIME);
    wait(bugler, () => bugler.act === "away");
    expect(bugler.isOutside).toBe(false);
    expect(wait(bugler, () => bugler.act === "playing")).toBeGreaterThan(60);
  });

  it("reports the first note once", () => {
    const bugler = new Bugler(() => 0);
    let started = 0;

    for (let i = 0; i < 60 * 60; i++) {
      started += Number(bugler.step(STEP));
    }

    expect(started).toBe(1);
  });

  it("stops when hit, cannot be hit again and plays another time", () => {
    const bugler = new Bugler(() => 0.5);
    wait(bugler, () => (bugler.playedFor ?? 0) > 5);
    const chest = { x: bugler.x, y: bugler.y + 1, z: bugler.z };
    expect(bugler.contains(chest)).toBe(true);
    expect(bugler.contains({ ...chest, x: chest.x - 2 })).toBe(false);

    bugler.hit();
    expect(bugler.playedFor).toBeNull();
    expect(bugler.isTarget).toBe(false);
    wait(bugler, () => bugler.splat > 0.9);
    wait(bugler, () => bugler.act === "away");
    expect(bugler.splat).toBe(0);
    wait(bugler, () => bugler.isTarget);
  });

  it("is worth more than anything else", () => {
    const [bugler, monument] = (["bugler", "monument"] as const).map((target) => new Score().hit(target, 0).points);

    expect(bugler).toBeGreaterThanOrEqual(monument * 5);
  });
});
