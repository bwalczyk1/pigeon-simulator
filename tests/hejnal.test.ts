import { describe, expect, it } from "vitest";
import { carry } from "../src/engine/trumpet.ts";
import { HEJNAL, HEJNAL_TIME } from "../src/life/hejnal.ts";

describe("the Hejnał", () => {
  it("uses five tones one after another and breaks off on a short one", () => {
    expect(new Set(HEJNAL.map(({ pitch }) => pitch)).size).toBe(5);

    for (const [i, note] of HEJNAL.slice(1).entries()) {
      expect(note.start).toBeGreaterThanOrEqual(HEJNAL[i].start + HEJNAL[i].length - 1e-9);
    }

    expect(HEJNAL.at(-1)!.length).toBeLessThan(0.3);
    expect(HEJNAL_TIME).toBeGreaterThan(20);
  });

  it("gets louder on the way to the tower and is still there at the edge of the map", () => {
    const volumes = [5, 60, 120, 400].map(carry);

    expect(volumes).toEqual([...volumes].sort((a, b) => b - a));
    expect(volumes[0]).toBeGreaterThan(0.95);
    expect(volumes[3]).toBeGreaterThan(0.02);
    expect(volumes[3]).toBeLessThan(0.1);
  });
});
