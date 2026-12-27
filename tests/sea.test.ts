import { describe, expect, it } from "vitest";
import { Grid } from "../tools/map/grid.ts";
import type { OsmObject, Point } from "../tools/map/osm.ts";
import { clearedBy, findSea, isOnPier, showsGround, slopeIntoSea } from "../tools/map/sea.ts";
import { findStreets } from "../tools/map/streets.ts";

const shape = Grid.covering({ minX: -40, maxX: 40, minZ: -20, maxZ: 20 }, 0.5);
const way = (id: number, tags: Record<string, string>, points: Point[]): OsmObject => ({ id, tags, points });

/** Water in the east and a beach in the west, with a pier leading from one to the other. */
const osm = [
  way(1, { natural: "coastline" }, [[0, 100], [0, 0]]),
  way(2, { natural: "coastline" }, [[0, 0], [0, -100]]),
  way(3, { man_made: "pier" }, [[-12, -3], [30, -3], [30, 3], [-12, 3], [-12, -3]]),
  way(4, { natural: "beach" }, [[-30, -100], [2, -100], [2, 100], [-30, 100], [-30, -100]]),
];

const sea = findSea(shape, osm, { level: 0, coast: [1, 2], offshore: [[500, -100], [500, 100]], piers: [{ way: 3, deck: 4 }] });
const at = (x: number, z: number) => shape.indexAt(x, z);

describe("the sea", () => {
  it("lies on the right side of the coastline", () => {
    expect(sea.offshore.data[at(10, 10)]).toBeCloseTo(10, 0);
    expect(sea.offshore.data[at(-10, 10)]).toBeCloseTo(-10, 0);
  });

  it("takes the place of the scan together with the piers", () => {
    expect(clearedBy(sea, at(20, 15))).toBeGreaterThan(0);
    expect(clearedBy(sea, at(-6, 0))).toBeGreaterThan(0);
    expect(clearedBy(sea, at(-6, 15))).toBeLessThan(0);
  });

  it("tells the game where its piers are", () => {
    expect(sea.shore.coast).toEqual([[0, 100], [0, 0], [0, 0], [0, -100]]);
    expect(sea.shore.piers).toMatchObject([{ deck: 4 }]);
    expect(isOnPier(sea, [10, 0])).toBe(true);
    expect(isOnPier(sea, [10, 8])).toBe(false);
  });

  it("is reached by an even slope", () => {
    const bumpy = shape.map((_, i) => 1.5 + Math.sin(i) * 0.2);
    const ground = slopeIntoSea(bumpy, sea);
    const along = [-20, -8, -4, 0, 4, 10, 20].map((x) => ground.data[at(x, 10)]);

    expect(along[0]).toBe(bumpy.data[at(-20, 10)]);
    expect(along[3]).toBeCloseTo(0, 1);
    expect([...along.slice(1)].sort((a, b) => b - a)).toEqual(along.slice(1));
  });
});

describe("beaches", () => {
  /** Sand at 1 m, a deck at 4 m, waves around 0 and somebody lying in the sun. */
  const heights = shape.map((_, i) => {
    if (sea.piers.data[i] > 0) {
      return 4;
    }

    const x = shape.x(i % shape.width);
    const z = shape.z(Math.floor(i / shape.width));

    return x > 0 ? Math.sin(i) * 0.3 : Math.hypot(x + 15, z - 10) < 1 ? 1.6 : 1;
  });

  const { space, clutter } = findStreets(osm, { low: heights, high: heights, colors: new Float32Array(heights.data.length * 3) }, null, [], sea);

  it("are cleaned like streets, below piers, too", () => {
    expect(space.inside.data[at(-15, 10)]).toBeGreaterThan(1);
    expect(space.ground.data[at(-15, 10)]).toBeCloseTo(1, 1);
    expect(space.inside.data[at(-10, 0)]).toBeGreaterThan(0.5);
    expect(space.ground.data[at(-10, 0)]).toBeLessThan(1.3);
    expect(space.inside.data[at(-38, 0)]).toBeLessThan(0);
  });

  it("only have things standing on the sand", () => {
    expect(clutter.heights.data[at(-15, 10)]).toBeCloseTo(0.6, 1);
    expect(clutter.heights.data[at(20, 0)]).toBe(0);
    expect(clutter.heights.data[at(20, 15)]).toBe(0);
  });
});

it("stops where a bank of sand would be deeper than anybody can see", () => {
  expect(slopeIntoSea(shape.map(() => 0), sea).data[at(39, 10)]).toBeLessThan(-1.4);
  expect(showsGround(sea, at(-20, 15))).toBe(true);
  expect(showsGround(sea, at(-6, 0))).toBe(false);
});
