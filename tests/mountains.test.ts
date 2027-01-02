import { describe, expect, it } from "vitest";
import { zakopane } from "../maps/zakopane/map.config.ts";
import { GIEWONT, PEAKS } from "../maps/zakopane/mountains.ts";
import { heightBetween, parseHeights } from "../tools/map/heights.ts";
import { findLifts, raise } from "../tools/map/terrain.ts";

const ORIGIN = { e: 568900, n: 159500, h: 800 };
const BOUNDS = { minX: -300, maxX: 300, minZ: -300, maxZ: 300 };

/** Heights of an even slope as the file has them, without some places. */
function fileOf(heightAt: (x: number, z: number) => number, isMissing = (_x: number, _z: number) => false): string {
  const lines: string[] = [];

  for (let x = -600; x <= 600; x += 100) {
    for (let z = -600; z <= 600; z += 100) {
      if (!isMissing(x, z)) {
        lines.push(`${(ORIGIN.e + x).toFixed(1)} ${(ORIGIN.n - z).toFixed(1)} ${(heightAt(x, z) + ORIGIN.h).toFixed(1)}`);
      }
    }
  }

  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

describe("measured heights", () => {
  it("are read with the mark at the beginning of the file, as far as they are wanted", () => {
    const grid = parseHeights(fileOf((x, z) => x * 0.2 - z * 0.1), ORIGIN, BOUNDS);
    expect(grid.data.every(Number.isFinite)).toBe(true);
    expect(grid.width).toBeLessThan(10);
    expect(grid.data[grid.indexAt(-300, 200)]).toBeCloseTo(-80, 1);
  });

  it("lie on a smooth surface that passes through them", () => {
    const grid = parseHeights(fileOf((x, z) => 100 * Math.cos(x / 200) + z * 0.1), ORIGIN, BOUNDS);
    expect(heightBetween(grid, 100, 200)).toBeCloseTo(100 * Math.cos(0.5) + 20, 1);
    expect(Math.abs(heightBetween(grid, 50, 30) - (100 * Math.cos(0.25) + 3))).toBeLessThan(1);
    // No edge where one pair of them ends and the next one begins.
    const slopeAt = (x: number) => (heightBetween(grid, x + 1, 0) - heightBetween(grid, x - 1, 0)) / 2;
    expect(Math.abs(slopeAt(98) - slopeAt(102))).toBeLessThan(0.02);
  });

  it("end at the border", () => {
    const grid = parseHeights(fileOf(() => 10, (x) => x > 100), ORIGIN, BOUNDS);
    expect(heightBetween(grid, 90, 0)).toBeCloseTo(10, 1);
    expect(heightBetween(grid, 130, 0)).toBe(Infinity);
    expect(heightBetween(grid, 9000, 0)).toBe(Infinity);
  });
});

describe("peaks", () => {
  const measuredAt = (x: number, z: number) => 1000 - Math.hypot(x - 60, z) * 0.5;
  const config = { origin: ORIGIN };

  it("are put on top of the highest place nearby", () => {
    const lifts = findLifts(config, [[ORIGIN.e, ORIGIN.n, ORIGIN.h + 1040]], [], measuredAt);
    expect(lifts).toHaveLength(1);
    expect(Math.abs(lifts[0].x - 60)).toBeLessThan(26);
    expect(measuredAt(lifts[0].x, lifts[0].z) + raise(lifts, lifts[0].x, lifts[0].z)).toBeCloseTo(1040, 3);
    expect(raise(lifts, lifts[0].x + 400, 0)).toBe(0);
  });

  it("are left out where the heights say something else", () => {
    expect(findLifts(config, [[ORIGIN.e, ORIGIN.n, ORIGIN.h + 1400], [ORIGIN.e, ORIGIN.n, ORIGIN.h + 900]], [], measuredAt)).toHaveLength(0);
  });

  it("make a ridge as high as it is all along", () => {
    const ridge: [number, number, number][] = [[ORIGIN.e - 100, ORIGIN.n, ORIGIN.h + 1000], [ORIGIN.e + 100, ORIGIN.n, ORIGIN.h + 1020]];
    const lifts = findLifts(config, [], ridge, measuredAt);

    for (const x of [-100, -40, 20, 80]) {
      expect(measuredAt(x, 0) + raise(lifts, x, 0)).toBeCloseTo(1010 + x * 0.1, 3);
    }
  });

  it("of Zakopane have their real heights", () => {
    expect(Math.max(...GIEWONT.map(([, , height]) => height))).toBe(1895);
    expect(PEAKS.map(([, , height]) => height)).toEqual(expect.arrayContaining([1987, 2301, 2499]));
    expect(zakopane.surroundings!.landmark.ridge).toBe(GIEWONT);

    for (const [e, n] of GIEWONT) {
      const { minX, maxX, minZ, maxZ } = zakopane.surroundings!.landmark;
      const [x, z] = [e - zakopane.origin.e, zakopane.origin.n - n];
      expect(x > minX + 200 && x < maxX - 200 && z > minZ + 200 && z < maxZ - 200).toBe(true);
    }
  });
});
