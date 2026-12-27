import { describe, expect, it } from "vitest";
import { KRAKOW } from "../src/maps/krakow.ts";
import type { MapPlan } from "../src/maps/map-plan.ts";
import { PLANS } from "../src/maps/plans.ts";
import { SOPOT } from "../src/maps/sopot.ts";
import { complaintsAbout, courseLabels, hitLabels } from "../src/ui/texts.ts";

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
