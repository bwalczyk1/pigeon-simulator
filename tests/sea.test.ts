import { describe, expect, it } from "vitest";
import { Grid } from "../tools/map/grid.ts";
import type { ObjMesh } from "../tools/map/obj.ts";
import type { OsmObject, Point } from "../tools/map/osm.ts";
import { clearedBy, cutWater, findSea, findWaterline, isOnPier, showsGround, slopeIntoSea } from "../tools/map/sea.ts";
import { findStreets } from "../tools/map/streets.ts";

const shape = Grid.covering({ minX: -40, maxX: 40, minZ: -20, maxZ: 20 }, 0.5);
const way = (id: number, tags: Record<string, string>, points: Point[]): OsmObject => ({ id, tags, points });

const HARBOUR: Point[] = [[17, -18], [60, -18], [60, 18], [17, 18]];
const PIER: Point[] = [[-12, -3], [30, -3], [30, 3], [-12, 3]];

/** Water in the east and a beach in the west, with a pier leading from one to the other. */
const osm = [
  way(1, { natural: "coastline" }, [[0, 100], [0, 0]]),
  way(2, { natural: "coastline" }, [[0, 0], [0, -100]]),
  way(3, { natural: "beach" }, [[-30, -100], [2, -100], [2, 100], [-30, 100], [-30, -100]]),
];

const sea = findSea(shape, osm, { level: 0, coast: [1, 2], offshore: [[500, -100], [500, 100]], harbours: [HARBOUR], scrap: [[-22, 10, 3]], piers: [{ outline: PIER, deck: 4 }] });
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
    expect(clearedBy(sea, at(-22, 11))).toBeGreaterThan(0);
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

describe("boats", () => {
  /** A square of the given size at a height, and the way down to `foot` along one side. */
  const plate = (x: number, size: number, y: number, foot = y): ObjMesh => ({
    positions: Float64Array.from([x, y, 0, x + size, y, 0, x + size, y, size, x, y, size, x, foot, 0, x + size, foot, 0]),
    uvs: new Float32Array(12),
    cornerPositions: Uint32Array.from([0, 2, 1, 0, 3, 2, ...(foot < y ? [0, 1, 5, 0, 5, 4] : [])]),
    cornerUvs: Uint32Array.from([0, 2, 1, 0, 3, 2, ...(foot < y ? [0, 1, 5, 0, 5, 4] : [])]),
    groups: [{ material: "m", start: 0, count: foot < y ? 12 : 6 }],
  });

  const heights = ({ positions, cornerPositions }: ObjMesh) => [...cornerPositions].map((point) => positions[point * 3 + 1]);

  const waterline = shape.map(() => 0.2);

  it("rise from the water of the game", () => {
    const boat = cutWater(plate(30, 4, 1.5, -0.4), sea.offshore, waterline, 0);

    expect(Math.max(...heights(boat))).toBe(1.5);
    // The hull is cut just above the surface and goes straight on below it.
    expect(Math.min(...heights(boat))).toBeCloseTo(-0.4, 5);
    expect(heights(boat).some((y) => Math.abs(y - 0.2) < 1e-6)).toBe(true);
  });

  it("are not made of waves", () => {
    expect(cutWater(plate(30, 4, -0.1), sea.offshore, waterline, 0).groups).toEqual([]);
    expect(cutWater(plate(30, 4, 0.3), sea.offshore, waterline, 0).groups).toEqual([]);
    expect(cutWater(plate(-30, 4, 0.3), sea.offshore, waterline, 0).cornerPositions).toHaveLength(6);
  });

  it("are told from water that was scanned too high by their colours", () => {
    const high = shape.map(() => 0.8);
    const colors = new Float32Array(high.data.length * 3);

    for (let i = 0; i < high.data.length; i++) {
      colors.set(shape.x(i % shape.width) < 30 ? [45, 80, 78] : [210, 215, 220], i * 3);
    }

    const found = findWaterline(high, colors, sea);
    expect(found.sample(24, 0)).toBeGreaterThan(1);
    expect(found.sample(24, 0)).toBeLessThan(2);
    expect(found.sample(36, 0)).toBeCloseTo(0.2, 5);
    // Outside of the harbour there is nothing but water.
    expect(found.sample(8, 0)).toBeGreaterThan(50);
    // A deck this dark, but higher than any wave.
    expect(findWaterline(high.map(() => 2), colors, sea).sample(24, 0)).toBeCloseTo(0.2, 5);
  });
});

it("stops where a bank of sand would be deeper than anybody can see", () => {
  expect(slopeIntoSea(shape.map(() => 0), sea).data[at(39, 10)]).toBeLessThan(-1.4);
  expect(showsGround(sea, at(-20, 15))).toBe(true);
  expect(showsGround(sea, at(-6, 0))).toBe(false);
});
