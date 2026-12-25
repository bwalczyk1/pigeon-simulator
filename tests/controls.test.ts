import { describe, expect, it } from "vitest";
import { Pigeon } from "../src/pigeon/pigeon.ts";

const controlsWith = (...held: string[]) => {
  const isHeld = (...codes: string[]) => codes.some((code) => held.includes(code));
  const axis = (negative: string, positive: string) => Number(isHeld(positive)) - Number(isHeld(negative));

  return Pigeon.controlsFrom({ isHeld, axis, wasPressed: (code) => held.includes(code) }, 0.4, -0.1);
};

describe("controls", () => {
  it("treat the left mouse button exactly like W", () => {
    expect(controlsWith("Mouse0")).toEqual(controlsWith("KeyW"));
    expect(controlsWith("Mouse0", "KeyS")).toEqual(controlsWith("KeyW", "KeyS"));
    expect(controlsWith("Mouse0", "ShiftLeft", "KeyA")).toEqual(controlsWith("KeyW", "ShiftLeft", "KeyA"));
  });

  it("flap and walk ahead with it, but take off with the space bar only", () => {
    expect(controlsWith("Mouse0")).toMatchObject({ flap: true, walkForward: 1, takeoff: false });
    expect(controlsWith()).toMatchObject({ flap: false, walkForward: 0 });
    expect(controlsWith("Space")).toMatchObject({ flap: true, walkForward: 0, takeoff: true });
  });
});
