import { describe, expect, it } from "vitest";
import { Resolution } from "../src/engine/resolution.ts";
import { Records } from "../src/records.ts";
import { Round, ROUND_TIME } from "../src/round.ts";

describe("Round", () => {
  it("ends once when the time is up", () => {
    const round = new Round();
    round.start("timed");
    expect(round.step(ROUND_TIME - 1)).toBe(false);
    expect(round.step(2)).toBe(true);
    expect(round.timeLeft).toBe(0);
    expect(round.step(1)).toBe(false);
  });

  it("never ends in free flight", () => {
    const round = new Round();
    round.start("free");

    expect(round.step(1e6)).toBe(false);
  });
});

describe("Records", () => {
  const memory = () => {
    const values = new Map<string, string>();

    return {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
    };
  };

  it("keeps the best result", () => {
    const store = memory();
    const records = new Records(store);

    expect(records.submit({ points: 300, combo: 2 })).toBe(true);
    expect(records.submit({ points: 200, combo: 4 })).toBe(false);
    expect(new Records(store)).toMatchObject({ points: 300, combo: 4 });
  });

  it("keeps the fastest race beside the points", () => {
    const store = memory();
    const records = new Records(store);
    records.submit({ points: 300, combo: 2 });

    expect(records.submitRace(130.2)).toBe(true);
    expect(records.submitRace(131)).toBe(false);
    expect(records.submitRace(119.5)).toBe(true);
    expect(new Records(store)).toMatchObject({ points: 300, combo: 2, race: 119.5 });
    expect(new Records(store, "sopot-molo").race).toBe(0);
  });

  it("does not celebrate nothing", () => {
    expect(new Records(null).submit({ points: 0, combo: 0 })).toBe(false);
  });
});

describe("Resolution", () => {
  /** Runs a device whose frames take `fixed` seconds plus a part that depends on the number of pixels. */
  const run = (fixed: number, perPicture: number, frames = 3000) => {
    const resolution = new Resolution();

    for (let i = 0; i < frames; i++) {
      resolution.update(fixed + perPicture * resolution.scale ** 2);
    }

    return resolution.scale;
  };

  it("stays full on fast devices", () => {
    expect(run(0.004, 0.012)).toBe(1);
  });

  it("drops until the game is smooth", () => {
    const scale = run(0.004, 0.03);

    expect(scale).toBeLessThan(0.85);
    expect(0.004 + 0.03 * scale ** 2).toBeLessThan(0.024);
  });

  it("stays full where fewer pixels do not help, e.g. when the browser saves power", () => {
    expect(run(1 / 30, 0)).toBe(1);
  });

  it("ignores single long frames", () => {
    const resolution = new Resolution();

    for (let i = 0; i < 2000; i++) {
      resolution.update(i % 20 === 0 ? 0.3 : 0.016);
    }

    expect(resolution.scale).toBe(1);
  });
});
