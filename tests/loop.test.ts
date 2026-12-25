import { describe, expect, it } from "vitest";
import { FixedStepClock } from "../src/engine/loop.ts";

describe("FixedStepClock", () => {
  it("runs the same number of steps regardless of the frame rate", () => {
    for (const fps of [30, 60, 144]) {
      const clock = new FixedStepClock();
      let steps = 0;

      for (let i = 0; i < fps * 2; i++) {
        steps += clock.advance(1 / fps).steps;
      }

      expect(Math.abs(steps - 120)).toBeLessThanOrEqual(1);
    }
  });

  it("drops time after a long pause instead of catching up", () => {
    expect(new FixedStepClock().advance(30).steps).toBeLessThanOrEqual(6);
  });
});
