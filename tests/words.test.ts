import { describe, expect, it } from "vitest";
import { KRAKOW } from "../src/maps/krakow.ts";
import type { MapPlan } from "../src/maps/map-plan.ts";
import { PLANS } from "../src/maps/plans.ts";
import { SOPOT } from "../src/maps/sopot.ts";
import { complaintsAbout, courseLabels, hitLabels, raceLabels, raceResult, remarkOf, stopwatch } from "../src/ui/texts.ts";

describe("words", () => {
  const said = ({ words, species }: MapPlan) =>
    [...Object.values(words), ...hitLabels("person", words), ...courseLabels(words), ...complaintsAbout(species.id)].join(" ");

  it("of Kraków are not used in Sopot", () => {
    expect(said(KRAKOW)).toMatch(/Krakowa.*Plant.*Gołębie/);
    expect(said(SOPOT)).not.toMatch(/krak|plant|goł[ąę]b|golab/i);
    expect(said(SOPOT)).toContain("Mewy!!!");
  });

  it("of every map are its own", () => {
    for (const key of ["greeting", "souvenir", "champion", "fileName"] as const) {
      expect(new Set(PLANS.map(({ words }) => words[key])).size).toBe(PLANS.length);
    }
  });
});

const RACES = PLANS.flatMap(({ race }) => race ?? []);

describe("words of the race", () => {
  it("tell the place and the time", () => {
    expect(stopwatch(112.34)).toBe("1:52,3");
    expect(stopwatch(59.96)).toBe("1:00,0");
    expect(raceResult(1, 112.34, true)).toBe("🥇 1. miejsce, czas 1:52,3 – nowy rekord!");
    expect(raceResult(5, 141, false)).toBe("🏁 5. miejsce, czas 2:21,0");

    for (const { words } of RACES) {
      expect(raceLabels(1, words)).toBe(words.victory);
      expect(raceLabels(2, words)).not.toEqual(raceLabels(3, words));
      expect(raceLabels(6, words).length).toBeGreaterThan(0);
    }
  });

  it("belong to everybody who can be hit or pass by", () => {
    const rivals = RACES.flatMap((race) => race.rivals);
    expect(new Set(rivals.map(({ id }) => id)).size).toBe(rivals.length);

    for (const { id, detours = [] } of rivals) {
      for (const { topic } of detours) {
        expect(topic === undefined || remarkOf(id, topic) !== "").toBe(true);
      }

      expect(remarkOf(id, "hit")).toMatch(/^.+: .+$/);
      expect(remarkOf(id, "passing")).not.toBe("");
    }

    expect(remarkOf("cwaniak", "shortCut")).toContain("Cwaniak");
    expect(remarkOf("surfer", "dunked")).toContain("Surfer");
    expect(remarkOf("zenek", "eating")).toBe("");
  });
});
