import { Euler, Matrix4, MeshBasicMaterial, Quaternion, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { SantaHat } from "../src/pigeon/santa-hat.ts";

const DT = 1 / 60;
const ONE = new Vector3(1, 1, 1);

/** Moves a head for some seconds and returns where the tip is, seen from the head; its front is -z. */
function wear(seconds: number, velocity: Vector3, turn = 0): { tip: Vector3; swing: number } {
  const hat = new SantaHat([new MeshBasicMaterial()]);
  const place = new Vector3();
  let [lowest, highest] = [Infinity, -Infinity];

  for (let time = 0; time < seconds; time += DT) {
    place.addScaledVector(velocity, DT);
    const facing = new Quaternion().setFromEuler(new Euler(0, turn * time, 0));
    hat.update(new Matrix4().compose(place, facing, ONE), velocity.length(), DT);

    if (time > seconds / 2) {
      lowest = Math.min(lowest, hat.tip.y);
      highest = Math.max(highest, hat.tip.y);
    }
  }

  return { tip: hat.tip.clone(), swing: highest - lowest };
}

describe("SantaHat", () => {
  const still = wear(3, new Vector3());
  const flying = wear(3, new Vector3(0, 0, -14));

  it("hangs to one side when the pigeon stands", () => {
    expect(Math.hypot(still.tip.x, still.tip.z)).toBeGreaterThan(0.03);
    expect(still.tip.y).toBeLessThan(0.1);
    expect(still.swing).toBeLessThan(0.002);
  });

  it("is blown backwards and flutters in flight", () => {
    expect(flying.tip.z).toBeGreaterThan(still.tip.z + 0.02);
    expect(flying.swing).toBeGreaterThan(still.swing * 3);
  });

  it("swings outwards when the head turns", () => {
    const { tip } = wear(2, new Vector3(), 9);

    expect(tip.distanceTo(still.tip)).toBeGreaterThan(0.01);
  });

  it("stays in one piece whatever happens", () => {
    const hat = new SantaHat([new MeshBasicMaterial()]);
    hat.update(new Matrix4(), 0, 0);
    hat.update(new Matrix4(), 0, DT);
    // Put somewhere else at once, and then a long frame.
    hat.update(new Matrix4().makeTranslation(300, 40, -200), 30, DT);
    hat.update(new Matrix4().makeTranslation(300, 40, -200), 30, 2);

    expect(hat.tip.length()).toBeGreaterThan(0.02);
    expect(hat.tip.length()).toBeLessThan(0.2);
  });
});
