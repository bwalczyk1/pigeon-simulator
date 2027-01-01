import { describe, expect, it } from "vitest";
import { krakowRynek } from "../maps/krakow-rynek/map.config.ts";
import { MAPS, mapNamed, wantedMaps } from "../maps/maps.ts";
import { sopotMolo } from "../maps/sopot-molo/map.config.ts";
import { zakopane } from "../maps/zakopane/map.config.ts";
import { sheetBounds, tileBounds, tileCenter, tileKey } from "../tools/map/sheets.ts";
import { districtOf, mapBounds } from "../tools/map/streets.ts";

describe("sheets", () => {
  it("are known by their column and row", () => {
    expect(tileKey("7125_74238_55478")).toBe("74238_55478");
    expect(tileKey("116273_Tile-154-52-1-1")).toBe("154_52");
    expect(() => tileKey("something else")).toThrow("something else");
  });

  it("of Kraków lie on a grid of 200 m", () => {
    expect(tileBounds(krakowRynek, "74238_55478")).toEqual({ minX: -120, maxX: 80, minZ: -190, maxZ: 10 });
    expect(tileCenter(krakowRynek, "74238_55478")).toEqual({ x: -20, z: -90 });
  });

  it("of Sopot cover what was measured in them", () => {
    // Corners of sheets 154-52 and 160-55 in the coordinates of the source.
    const measured = [
      { sheet: "116273_Tile-154-52-1-1", west: 6536899.12, east: 6536998.4, south: 6035192.05, north: 6035290.87 },
      { sheet: "116498_Tile-160-55-1-1", west: 6537492.5, east: 6537591.55, south: 6035487.91, north: 6035586.72 },
    ];

    for (const { sheet, west, east, south, north } of measured) {
      const { minX, maxX, minZ, maxZ } = sheetBounds(sopotMolo, sheet);
      const { e, n } = sopotMolo.origin;

      expect(minX).toBeLessThanOrEqual(west - e);
      expect(maxX).toBeGreaterThanOrEqual(east - e);
      expect(minZ).toBeLessThanOrEqual(n - north);
      expect(maxZ).toBeGreaterThanOrEqual(n - south);
    }
  });

  it.each(MAPS.map((map) => [map.id, map] as const))("of %s leave no gaps between their tiles", (_, map) => {
    const tiles = new Map(map.sheets.map((sheet) => [tileKey(sheet), tileBounds(map, tileKey(sheet))]));

    // Sheets of Kraków are numbered in hundreds of metres, so every other number is left out.
    const next = Math.round(map.grid.size.e / map.grid.step.e);
    let neighbours = 0;

    for (const [key, { maxX, minZ }] of tiles) {
      const [column, row] = key.split("_").map(Number);
      const east = tiles.get(`${column + next}_${row}`);
      const north = tiles.get(`${column}_${row + next}`);
      neighbours += Number(Boolean(east)) + Number(Boolean(north));

      expect(east?.minX ?? maxX).toBe(maxX);
      expect(north?.maxZ ?? minZ).toBe(minZ);
      expect(Number.isInteger(maxX) && Number.isInteger(minZ)).toBe(true);
    }

    expect(neighbours).toBeGreaterThan(map.sheets.length);
  });
});

describe("districts", () => {
  it("are the whole map where it is flat", () => {
    expect(districtOf(sopotMolo, "154_52")).toEqual({ name: "", bounds: mapBounds(sopotMolo), core: mapBounds(sopotMolo) });
  });

  it("are single sheets with their surroundings in the mountains", () => {
    const { name, bounds, core } = districtOf(zakopane, "5688_1594");

    expect(name).toBe("5688_1594.");
    expect(core).toEqual(tileBounds(zakopane, "5688_1594"));
    expect(core.minX - bounds.minX).toBe(64);
    expect(bounds.maxZ - core.maxZ).toBe(64);
  });
});

describe("maps", () => {
  it("are found by their names", () => {
    expect(mapNamed("sopot-molo")).toBe(sopotMolo);
    expect(() => mapNamed("gdansk")).toThrow("krakow-rynek, sopot-molo");
  });

  it("are all built unless some are named", () => {
    expect(wantedMaps(["node", "build.ts", "--geometry-only"])).toBe(MAPS);
    expect(wantedMaps(["node", "build.ts", "sopot-molo", "--geometry-only"])).toEqual([sopotMolo]);
  });
});
