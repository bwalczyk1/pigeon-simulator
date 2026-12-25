import { PerspectiveCamera } from "three";
import { describe, expect, it } from "vitest";
import { PigeonCamera } from "../src/engine/pigeon-camera.ts";
import { Collider } from "../src/world/collider.ts";

/** Holds the given keys for a while. */
function hold(view: PigeonCamera, seconds: number, ...keys: string[]): void {
  const input = {
    axis: (negative: string, positive: string) => Number(keys.includes(positive)) - Number(keys.includes(negative)),
    touchTurn: 0,
  };

  for (let i = 0; i < Math.round(seconds * 60); i++) {
    view.turn(input, 1 / 60);
  }
}

describe("arrow keys", () => {
  const create = () => new PigeonCamera(new PerspectiveCamera(), new Collider());

  it("turn the view like the mouse does", () => {
    const view = create();
    hold(view, 1, "ArrowLeft");
    expect(view.yaw).toBeGreaterThan(1.4);

    const right = create();
    hold(right, 1, "ArrowRight");
    expect(right.yaw).toBeCloseTo(-view.yaw);
  });

  it("are matched by a finger resting on the right or left", () => {
    const [keys, finger] = [create(), create()];
    hold(keys, 1, "ArrowRight");

    for (let i = 0; i < 60; i++) {
      finger.turn({ axis: () => 0, touchTurn: 1 }, 1 / 60);
    }

    expect(finger.yaw).toBeCloseTo(keys.yaw);
  });

  it("raise and lower the beak within the same limits as the mouse", () => {
    const view = create();
    hold(view, 0.5, "ArrowUp");
    expect(view.pitch).toBeGreaterThan(0.1);
    hold(view, 9, "ArrowUp");
    expect(view.pitch).toBe(1.05);
    hold(view, 9, "ArrowDown");
    expect(view.pitch).toBe(-1.35);
  });

  it("make a tap a small correction and stop when released", () => {
    const view = create();
    hold(view, 0.06, "ArrowLeft");
    hold(view, 1);
    expect(view.yaw).toBeLessThan(0.16);

    const settled = view.yaw;
    hold(view, 1);
    expect(view.yaw).toBeCloseTo(settled, 3);
  });
});
