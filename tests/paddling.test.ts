import { describe, expect, it } from "vitest";
import { Paddling, strokeAt } from "../src/pigeon/paddling.ts";
import { PigeonModel } from "../src/pigeon/pigeon-model.ts";
import { GULL } from "../src/pigeon/species.ts";

const DT = 1 / 60;

/** Angles of both legs in every frame. */
const paddle = (paddling: Paddling, seconds: number, effort: number | null) =>
  Array.from({ length: Math.round(seconds / DT) }, () => {
    paddling.update(effort, DT);

    return [paddling.legAt(0), paddling.legAt(1)];
  });

const swingOf = (angles: number[][]) => Math.max(...angles.map(([a]) => a)) - Math.min(...angles.map(([a]) => a));

/** How often the first leg turns from coming forwards to pushing back. */
const strokesIn = (angles: number[][]) => angles.filter(([a], i) => i > 1 && a > angles[i - 1][0] && angles[i - 1][0] <= angles[i - 2][0]).length;

describe("paddling legs", () => {
  it("push back faster than they come forward", () => {
    const phases = Array.from({ length: 100 }, (_, i) => i / 100);
    const pushing = phases.filter((phase) => strokeAt(phase + 0.005) > strokeAt(phase));

    expect(pushing.length).toBeGreaterThan(25);
    expect(pushing.length).toBeLessThan(45);
    expect(Math.min(...phases.map(strokeAt))).toBeCloseTo(-1, 2);
    expect(Math.max(...phases.map(strokeAt))).toBeCloseTo(1, 1);
  });

  it("take turns, faster and further when the bird swims away", () => {
    const paddling = new Paddling();
    paddle(paddling, 1, 0);
    const calm = paddle(paddling, 5, 0);
    paddle(paddling, 1, 1);
    const fast = paddle(paddling, 5, 1);

    expect(swingOf(calm)).toBeGreaterThan(0.6);
    expect(swingOf(fast)).toBeGreaterThan(swingOf(calm) * 1.4);
    expect(strokesIn(calm)).toBeLessThanOrEqual(4);
    expect(strokesIn(fast)).toBeGreaterThanOrEqual(9);
    // Hardly ever at the same place.
    expect(fast.filter(([left, right]) => Math.abs(left - right) > 0.3).length).toBeGreaterThan(fast.length / 2);
  });

  it("begin and stop without a jerk", () => {
    const paddling = new Paddling();
    expect(paddling.legAt(0)).toBeCloseTo(0, 5);
    const frames = [...paddle(paddling, 1, 1), ...paddle(paddling, 2, null)];
    const steps = frames.slice(1).map(([a], i) => Math.abs(a - frames[i][0]));

    expect(Math.max(...steps)).toBeLessThan(0.25);
    expect(swingOf(paddle(paddling, 1, null))).toBeLessThan(0.001);
    expect(paddling.sway).toBeCloseTo(0, 5);
  });

  it("belong to the model of the bird, which stands still on the ground", () => {
    const model = new PigeonModel(GULL.look);
    const [torso] = model.object.children;
    // The only parts that hang from the hips.
    const legs = torso.children.filter(({ position }) => Math.abs(Math.abs(position.x) - 0.036) < 1e-6);
    const pose = { grounded: true, flapping: false, diving: false, braking: false, takingOff: false, speed: 0, pitch: 0, pecking: false, skating: null };
    model.update({ ...pose, swimming: null }, 0.2);
    expect(legs.map(({ rotation }) => rotation.x)).toEqual([0, 0]);
    model.update({ ...pose, swimming: 1 }, 0.2);

    expect(legs).toHaveLength(2);
    expect(Math.abs(legs[0].rotation.x - legs[1].rotation.x)).toBeGreaterThan(0.2);
  });
});
