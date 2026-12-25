import { describe, expect, it } from "vitest";
import { Press } from "../src/engine/press.ts";
import { TouchSteering } from "../src/engine/touch-steering.ts";
import { Pigeon } from "../src/pigeon/pigeon.ts";

const controlsWith = (...held: string[]) => {
  const isHeld = (...codes: string[]) => codes.some((code) => held.includes(code));
  const axis = (negative: string, positive: string) => Number(isHeld(positive)) - Number(isHeld(negative));

  return Pigeon.controlsFrom({ isHeld, axis, wasPressed: isHeld }, 0.4, -0.1);
};

describe("controls", () => {
  it("treat the left mouse button exactly like W", () => {
    expect(controlsWith("Mouse0")).toEqual(controlsWith("KeyW"));
    expect(controlsWith("Mouse0", "KeyS")).toEqual(controlsWith("KeyW", "KeyS"));
    expect(controlsWith("Mouse0", "ShiftLeft", "KeyA")).toEqual(controlsWith("KeyW", "ShiftLeft", "KeyA"));
  });

  it("treat a finger on the screen exactly like W, too", () => {
    expect(controlsWith("Touch")).toEqual(controlsWith("KeyW"));
  });

  it("take off with a click or a tap like with the space bar", () => {
    expect(controlsWith("Click").takeoff).toBe(true);
    expect(controlsWith("Space").takeoff).toBe(true);
  });

  it("flap and walk ahead while it is held, without taking off", () => {
    expect(controlsWith("Mouse0")).toMatchObject({ flap: true, walkForward: 1, takeoff: false });
    expect(controlsWith()).toMatchObject({ flap: false, walkForward: 0 });
    expect(controlsWith("Space")).toMatchObject({ flap: true, walkForward: 0, takeoff: true });
  });
});

describe("Press", () => {
  it("is a click when it is short and still", () => {
    const press = new Press(16);
    press.begin(1000);
    press.move(5, 5);

    expect(press.end(1150)).toBe(true);
  });

  it("is no click when it is held or dragged", () => {
    const press = new Press(16);
    press.begin(1000);
    expect(press.end(1400)).toBe(false);

    press.begin(2000);
    press.move(30, 0);
    expect(press.end(2100)).toBe(false);
  });

  it("does not count an end without a beginning", () => {
    expect(new Press(16).end(100)).toBe(false);
  });
});

describe("TouchSteering", () => {
  it("turns swipes into mouse movement", () => {
    const steering = new TouchSteering();
    steering.begin(200, 300);
    const look = steering.move(180, 320);

    expect(look.x).toBeLessThan(-40);
    expect(look.y).toBeGreaterThan(30);
  });

  it("keeps turning while the finger rests beside its starting point", () => {
    const steering = new TouchSteering();
    steering.begin(200, 300);
    steering.move(215, 300);
    expect(steering.turn).toBe(0);

    steering.move(110, 300);
    expect(steering.turn).toBeLessThan(-0.4);

    steering.move(20, 300);
    expect(steering.turn).toBe(-1);
  });

  it("answers at once when the finger turns back after a long way", () => {
    const steering = new TouchSteering();
    steering.begin(350, 300);
    steering.move(10, 300);
    steering.move(100, 300);

    expect(steering.turn).toBeGreaterThan(-0.05);
  });
});
