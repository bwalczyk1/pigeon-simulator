import { describe, expect, it } from "vitest";
import { SOPOT } from "../src/maps/sopot.ts";
import { Hints } from "../src/ui/hints.ts";

const situation = (mode: "flying" | "grounded", speed: number) => ({
  body: { mode, speed },
  stamina: { isHungry: false, droppings: 5 },
  eating: false,
  flapping: mode === "flying",
  usesTouch: false,
  species: "pigeon" as const,
  updraft: 0,
  race: null as "near" | "counting" | null,
});

describe("Hints", () => {
  /** Lets the seconds pass and returns the last hint. */
  const wait = (hints: Hints, seconds: number, mode: "flying" | "grounded", speed: number) => {
    let hint = "";

    for (let i = 0; i < seconds * 10; i++) {
      hint = hints.choose(situation(mode, speed), 0.1);
    }

    return hint;
  };

  it("explain the take-off also to somebody who walks, until it was done once", () => {
    const hints = new Hints();
    wait(hints, 5, "flying", 10);
    expect(wait(hints, 3, "grounded", 0.9)).toBe("");
    expect(wait(hints, 2, "grounded", 0.9)).toContain("start");
    expect(wait(hints, 1, "flying", 10)).toBe("");
    expect(wait(hints, 10, "grounded", 0.9)).toBe("");
    expect(wait(hints, 5, "grounded", 0)).toContain("start");
  });

  it("invite to a race, and tempt nobody into a false start", () => {
    const hints = new Hints();
    wait(hints, 5, "flying", 10);
    const near = () => hints.choose({ ...situation("flying", 10), race: "near" }, 0.1);
    expect(near()).toContain("podeście");

    for (let i = 0; i < 110; i++) {
      near();
    }

    expect(near()).toBe("");
    expect(wait(hints, 5, "grounded", 0)).toContain("start");
    expect(hints.choose({ ...situation("grounded", 0), race: "counting" }, 0.1)).toContain("zaraz start");
  });

  it("tell about the wind above the beach for a while", () => {
    const hints = new Hints();
    wait(hints, 5, "flying", 10);
    const soar = () => hints.choose({ ...situation("flying", 10), updraft: 2.5, wind: SOPOT.words.wind }, 0.1);
    expect(soar()).toContain("Wiatr");

    for (let i = 0; i < 100; i++) {
      soar();
    }

    expect(soar()).toBe("");
  });
});
