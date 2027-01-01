import { describe, expect, it } from "vitest";
import { findCars, overlaps, paintCar, standsFree } from "../tools/map/cars.ts";
import { flattenWalls } from "../tools/map/flatten.ts";
import { Grid } from "../tools/map/grid.ts";
import { findLevels } from "../tools/map/levels.ts";
import type { ObjMesh } from "../tools/map/obj.ts";
import { distanceToLines } from "../tools/map/open-space.ts";
import type { OsmObject } from "../tools/map/osm.ts";
import { drawShadow, hull } from "../tools/map/photo.ts";
import { findStreets } from "../tools/map/streets.ts";

const area = Grid.covering({ minX: 0, maxX: 40, minZ: 0, maxZ: 40 }, 0.25);

type Box = { x: number; z: number; angle: number; length: number; width: number; height: number };

/** Height map of a street with the given things on it. */
const streetWith = (...boxes: Box[]) =>
  area.map((_, i) => {
    const x = area.x(i % area.width);
    const z = area.z(Math.floor(i / area.width));

    return Math.max(
      0,
      ...boxes.map((box) => {
        const along = (x - box.x) * Math.cos(box.angle) + (z - box.z) * Math.sin(box.angle);
        const across = (z - box.z) * Math.cos(box.angle) - (x - box.x) * Math.sin(box.angle);

        return Math.abs(along) < box.length / 2 && Math.abs(across) < box.width / 2 ? box.height : 0;
      }),
    );
  });

const car = (x: number, z: number, angle = 0): Box => ({ x, z, angle, length: 4.2, width: 1.8, height: 1.5 });

describe("findCars", () => {
  it("finds every car of a parked row with its place and direction", () => {
    const found = findCars(streetWith(car(8, 10, 0.4), car(12.7, 12, 0.4), car(17.4, 14, 0.4)), () => 0.4);

    expect(found).toHaveLength(3);

    for (const { x, z, angle } of found) {
      expect(Math.abs(Math.tan(angle - 0.4))).toBeLessThan(0.05);
      expect(Math.min(...[[8, 10], [12.7, 12], [17.4, 14]].map(([u, v]) => Math.hypot(u - x, v - z)))).toBeLessThan(0.35);
    }
  });

  it("tells cars standing side by side apart", () => {
    const row = [0, 1, 2, 3].map((i) => car(10 + i * 2.5, 20, Math.PI / 2));

    expect(findCars(streetWith(...row), () => 0)).toHaveLength(4);
  });

  it("never lets two cars overlap", () => {
    const crowd = [car(10, 10), car(13, 11, 0.5), car(16, 10.5, 0.2), car(12, 13.5, 1.2)];
    const found = findCars(streetWith(...crowd), () => 0);

    for (const [i, one] of found.entries()) {
      expect(found.slice(i + 1).some((other) => overlaps(one, other))).toBe(false);
    }
  });

  it("ignores people, walls and umbrellas", () => {
    const person = { x: 10, z: 10, angle: 0, length: 0.6, width: 0.5, height: 1.75 };
    const wall = { x: 20, z: 25, angle: 0, length: 18, width: 0.4, height: 1.6 };
    const umbrella = { x: 30, z: 10, angle: 0, length: 3, width: 3, height: 2.7 };

    expect(findCars(streetWith(person, wall, umbrella), () => 0)).toHaveLength(0);
  });

  it("looks for them on streets only", () => {
    expect(findCars(streetWith(car(10, 10)), () => null)).toHaveLength(0);
  });

  it("recognises vans by their size", () => {
    const [van] = findCars(streetWith({ x: 20, z: 20, angle: 0, length: 5.4, width: 2, height: 2.3 }), () => 0);

    expect(van.height).toBeCloseTo(2.3, 1);
    expect(van.length).toBeGreaterThan(4.8);
  });
});

describe("findStreets", () => {
  const block = (x: number, z: number, length: number, width: number, height: number) => ({ x, z, angle: 0, length, width, height });

  const osm: OsmObject[] = [
    { id: 1, tags: { highway: "residential" }, points: [[0, 20], [40, 20]] },
    { id: 2, tags: { building: "house" }, points: [[0, 0], [40, 0], [40, 10], [0, 10]] },
    { id: 3, tags: { building: "roof", layer: "1" }, points: [[10, 10], [30, 10], [30, 13], [10, 13]] },
  ];

  const heights = streetWith(block(20, 5, 40, 10, 15), block(20, 11.5, 20, 3, 3.4), car(12, 18), block(30, 30, 3, 3, 2.8), block(8, 32, 3, 3, 7));
  const view = { low: heights, high: heights, colors: new Float32Array(heights.data.length * 3) };
  const { space, clutter } = findStreets(osm, view, null);

  it("covers the ground up to the walls and to low roofs on posts", () => {
    expect(space.inside.sample(5, 12)).toBeGreaterThan(1);
    expect(space.inside.sample(20, 5)).toBeLessThan(0);
    expect(space.inside.sample(20, 11.5)).toBeLessThan(0);
    expect(space.ground.sample(12, 18)).toBeCloseTo(0, 1);
  });

  it("leaves alone what the map asks to keep", () => {
    const pavilion: [number, number][] = [[24, 18], [36, 18], [36, 24], [24, 24]];

    expect(space.inside.sample(30, 21)).toBeGreaterThan(1);
    expect(findStreets(osm, view, null, [pavilion]).space.inside.sample(30, 21)).toBeLessThan(0);
  });

  it("removes cars and umbrellas but keeps trees", () => {
    expect(clutter.heights.sample(12, 18)).toBeCloseTo(1.5, 1);
    expect(clutter.heights.sample(30, 30)).toBeCloseTo(2.8, 1);
    expect(space.inside.sample(8, 32)).toBeLessThan(0);
  });

  it("finds the ground of a steep street up to its upper end", () => {
    const climb = heights.map((height, i) => height + area.x(i % area.width) * 0.15);
    const steep = findStreets(osm, { ...view, low: climb, high: climb }, null, [], null, true);

    for (const [x, z] of [[2, 20], [12, 18], [30, 30], [38.5, 22]]) {
      expect(Math.abs(steep.space.ground.sample(x, z) - x * 0.15)).toBeLessThan(0.12);
    }

    expect(Math.abs(steep.clutter.heights.sample(12, 18) - 1.5)).toBeLessThan(0.2);
  });
});

describe("findLevels", () => {
  /** A road along z = 20 on a bridge over a river, 3 m above it, with a car on it and a terrace beside the road. */
  const heights = streetWith(car(8, 20), { x: 30, z: 33, angle: 0, length: 16, width: 10, height: 2.5 }).map((height, i) => {
    const x = area.x(i % area.width);
    const z = area.z(Math.floor(i / area.width));
    const isRiver = x > 15 && x < 25 && Math.abs(z - 20) > 4;

    return height + x * 0.08 - (isRiver ? 3 : 0);
  });

  const { ground, isOther } = findLevels(heights, () => true, [[[0, 20], [40, 20]]], []);
  const isKept = (x: number, z: number) => isOther[area.indexAt(x, z)] > 0;

  it("follows the road across a bridge and below cars", () => {
    for (const x of [3, 8, 14, 20, 26, 37]) {
      expect(Math.abs(ground.sample(x, 20) - x * 0.08)).toBeLessThan(0.08);
      expect(isKept(x, 20)).toBe(false);
    }
  });

  it("leaves rivers, terraces and the edges of bridges alone", () => {
    expect(isKept(20, 5)).toBe(true);
    expect(isKept(30, 33)).toBe(true);
    expect(isKept(8, 30)).toBe(false);
  });
});

describe("standsFree", () => {
  const wall = { x: 20, z: 12, angle: 0, length: 30, width: 2, height: 1.5 };
  const found = { ...car(20, 12), length: 4.3, width: 1.75 };

  it("tells a car from a strip along a wall", () => {
    const isOpen = (_: number, z: number) => z > 11;

    expect(standsFree(found, streetWith(wall), isOpen)).toBe(false);
    expect(standsFree(found, streetWith(car(20, 12)), isOpen)).toBe(true);
  });

  it("accepts a car between two others", () => {
    expect(standsFree(found, streetWith(car(20, 12), car(20, 14.2), car(20, 9.8)), () => true)).toBe(true);
  });
});

describe("paintCar", () => {
  const found = car(0, 0);

  it("picks clean paint, also for cars photographed in the shade", () => {
    expect(paintCar(found, [170, 58, 50], false).color).toBe("#d9443a");
    expect(paintCar(found, [68, 27, 32], true).color).toBe("#d9443a");
    expect(paintCar(found, [228, 226, 220], false).color).toBe("#f4f2ec");
    expect(paintCar(found, [90, 106, 133], true).color).toBe("#f4f2ec");
  });
});

describe("shadows in the photograph", () => {
  it("puts an outline around points", () => {
    expect(hull([[0, 0], [2, 0], [1, 1], [2, 2], [0, 2], [1, 0.5]])).toHaveLength(4);
  });

  it("darkens sunlit ground inside of the outline only, and never twice", () => {
    const colors = new Uint8Array(area.data.length * 3).fill(190);
    const outline = hull([[10, 10], [20, 10], [20, 20], [10, 20]]);
    const at = (x: number, z: number) => colors[area.indexAt(x, z) * 3];
    drawShadow(colors, area, outline, 0.2);
    const once = at(15, 15);

    expect(once).toBeLessThan(90);
    expect(at(25, 15)).toBe(190);

    drawShadow(colors, area, outline, 0.2);
    expect(at(15, 15)).toBeGreaterThan(once * 0.8);
  });
});

describe("distanceToLines", () => {
  it("measures to the nearest side of a bent line", () => {
    const field = distanceToLines(area, [[[5, 5], [25, 5], [25, 30]]], 10);

    expect(field.sample(15, 9)).toBeCloseTo(4, 1);
    expect(field.sample(29, 20)).toBeCloseTo(4, 1);
    expect(field.sample(5, 35)).toBe(10);
  });
});

describe("Grid.crop", () => {
  it("keeps the values in their places and stops at the edge", () => {
    const numbered = area.map((_, i) => i);
    const part = numbered.crop({ minX: 30, maxX: 60, minZ: 10, maxZ: 20 });

    expect([part.width, part.height]).toEqual([40, 40]);
    expect(part.sample(33.1, 14.2)).toBeCloseTo(numbered.sample(33.1, 14.2), 3);
  });
});

describe("flattenWalls", () => {
  /** A wall and a flat roof meeting at a right angle, both scanned with some noise. */
  function scan(noise: number): ObjMesh {
    const size = 24;
    const step = 0.5;
    const positions: number[] = [];
    const corners: number[] = [];
    const wobble = (i: number) => Math.sin(i * 12.9898) * noise;

    for (let row = 0; row <= size * 2; row++) {
      for (let column = 0; column <= size; column++) {
        const at = positions.length;
        const x = column * step;

        // Up the wall first, then back over the roof.
        if (row <= size) {
          positions.push(x, row * step, wobble(at));
        } else {
          positions.push(x, size * step + wobble(at), -(row - size) * step);
        }

        if (row < size * 2 && column < size) {
          const a = row * (size + 1) + column;
          corners.push(a, a + 1, a + size + 1, a + 1, a + size + 2, a + size + 1);
        }
      }
    }

    const cornerPositions = Uint32Array.from(corners);

    return {
      positions: Float64Array.from(positions),
      uvs: new Float32Array(2),
      cornerPositions,
      cornerUvs: new Uint32Array(corners.length),
      groups: [{ material: "all", start: 0, count: corners.length }],
    };
  }

  const roughness = ({ positions }: ObjMesh) => {
    let worst = 0;

    for (let i = 0; i < positions.length; i += 3) {
      const [, y, z] = positions.subarray(i, i + 3);
      worst = Math.max(worst, Math.min(Math.abs(z), Math.abs(y - 12)));
    }

    return worst;
  };

  it("removes the noise from walls and roofs", () => {
    expect(roughness(scan(0.08))).toBeGreaterThan(0.07);
    expect(roughness(flattenWalls(scan(0.08)))).toBeLessThan(0.02);
  });

  it("leaves the border of a sheet alone if its neighbour has the same points", () => {
    const mesh = scan(0.08);
    const flat = flattenWalls(mesh, true);
    const last = mesh.positions.length / 3 - 1;

    for (const point of [0, 12, 25 * 10, last]) {
      expect(flat.positions.slice(point * 3, point * 3 + 3)).toEqual(mesh.positions.slice(point * 3, point * 3 + 3));
    }

    expect(flat.positions[(25 * 10 + 12) * 3 + 2]).not.toBe(mesh.positions[(25 * 10 + 12) * 3 + 2]);
  });

  it("keeps ornaments that stand out", () => {
    const mesh = scan(0.02);
    const bump = 8 * 25 + 12;
    mesh.positions[bump * 3 + 2] = 0.9;

    expect(flattenWalls(mesh).positions[bump * 3 + 2]).toBeGreaterThan(0.5);
  });
});
