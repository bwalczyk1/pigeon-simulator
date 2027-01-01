import { describe, expect, it } from "vitest";
import { cutMesh } from "../tools/map/cut.ts";
import { blur, fillHoles, Grid, highest, lowest } from "../tools/map/grid.ts";
import type { ObjMesh } from "../tools/map/obj.ts";
import { distanceField, eavesFoot, findGround, wallFoot } from "../tools/map/open-space.ts";
import type { Point } from "../tools/map/osm.ts";
import { castShadows, repairRosette } from "../tools/map/photo.ts";
import { kindOf } from "../tools/map/props.ts";

const area = (size: number, step: number) => Grid.covering({ minX: 0, maxX: size, minZ: 0, maxZ: size }, step);

const rectangle = (left: number, top: number, right: number, bottom: number): Point[] => [
  [left, top], [right, top], [right, bottom], [left, bottom],
];

describe("Grid", () => {
  it("interpolates between the middles of its cells", () => {
    const slope = area(10, 0.5).map((_, i) => (i % 20) * 0.5 + 0.25);

    expect(slope.sample(3.1, 7)).toBeCloseTo(3.1, 5);
    expect(slope.sample(-5, 7)).toBeCloseTo(0.25, 5);
  });

  it("fills holes smoothly and leaves the rest alone", () => {
    const slope = area(32, 1).map((_, i) => (i % 32) + 0.5);
    const isHole = (i: number) => i % 32 > 12 && i % 32 < 18 && i > 32 * 10 && i < 32 * 16;
    const filled = fillHoles(slope.map((value, i) => (isHole(i) ? 999 : value)), isHole);

    for (let i = 0; i < slope.data.length; i++) {
      expect(Math.abs(filled.data[i] - slope.data[i])).toBeLessThan(isHole(i) ? 2.5 : 1e-6);
    }
  });
});

describe("sliding windows", () => {
  const { sin, cos } = Math;
  const wavy = new Grid({ minX: 0, minZ: 0, step: 1, width: 37, height: 23 }).map((_, i) => sin(i * 1.7) * 5 + cos(i * 0.31) * 3);

  /** What the fast versions have to agree with. */
  const slowly = (radius: number, combine: (values: number[]) => number) =>
    wavy.map((_, i) => {
      const values: number[] = [];

      for (let row = Math.floor(i / 37) - radius; row <= Math.floor(i / 37) + radius; row++) {
        for (let column = (i % 37) - radius; column <= (i % 37) + radius; column++) {
          if (row >= 0 && column >= 0 && row < 23 && column < 37) {
            values.push(wavy.data[row * 37 + column]);
          }
        }
      }

      return combine(values);
    });

  it.each([1, 3, 6, 11, 30])("find the lowest and highest value within %i cells", (radius) => {
    expect([...lowest(wavy, radius).data]).toEqual([...slowly(radius, (values) => Math.min(...values)).data]);
    expect([...highest(wavy, radius).data]).toEqual([...slowly(radius, (values) => Math.max(...values)).data]);
  });

  it("keeps the average when blurring", () => {
    const flat = blur(wavy.map(() => 4), 5);

    expect(Math.max(...flat.data.map((value) => Math.abs(value - 4)))).toBeLessThan(1e-5);
  });
});

describe("open space", () => {
  it("measures the distance to the edge of several outlines together", () => {
    const field = distanceField(area(20, 0.25), [rectangle(2, 2, 10, 18), rectangle(9, 6, 18, 14)]);

    expect(field.sample(4, 10)).toBeCloseTo(2, 1);
    expect(field.sample(1, 10)).toBeCloseTo(-1, 1);
    expect(field.sample(17, 10)).toBeCloseTo(1, 1);
    expect(field.sample(19.9, 1)).toBeLessThan(-4);
  });

  it("finds the ground below umbrellas and over pits, following the slope", () => {
    const slope = (x: number) => 1 + x * 0.02;
    const shape = area(60, 0.5);

    const heights = shape.map((_, i) => {
      const x = shape.x(i % shape.width);
      const z = shape.z(Math.floor(i / shape.width));
      const umbrella = Math.abs(x - 20) < 4 && Math.abs(z - 30) < 9 ? 2.8 : 0;
      const pit = Math.abs(x - 45) < 2 && Math.abs(z - 20) < 2 ? -3 : 0;

      return slope(x) + umbrella + pit;
    });

    const ground = findGround(heights, () => true);

    for (const [x, z] of [[20, 30], [45, 20], [10, 50], [23, 22]]) {
      expect(Math.abs(ground.sample(x, z) - slope(x))).toBeLessThan(0.06);
    }
  });
});

describe("cutMesh", () => {
  /** Flat floor of `size` x `size` metres with a wall along x = size. */
  const room = (size: number): ObjMesh => {
    const positions = [0, 0, 0, size, 0, 0, size, 0, size, 0, 0, size, size, 3, 0, size, 3, size];
    const corners = Uint32Array.from([0, 3, 1, 1, 3, 2, 1, 2, 4, 4, 2, 5]);

    return {
      positions: Float64Array.from(positions),
      uvs: Float32Array.from(positions.flatMap((value, i) => (i % 3 === 1 ? [] : [value / size]))),
      cornerPositions: corners,
      cornerUvs: corners,
      groups: [{ material: "all", start: 0, count: 12 }],
    };
  };

  const triangles = ({ positions, cornerPositions }: ObjMesh) =>
    Array.from({ length: cornerPositions.length / 3 }, (_, i) =>
      [0, 1, 2].map((k) => {
        const at = cornerPositions[i * 3 + k] * 3;

        return [...positions.subarray(at, at + 3)];
      }),
    );

  const floorArea = (mesh: ObjMesh) =>
    triangles(mesh).reduce(
      (sum, [a, b, c]) => sum + ((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])) / 2,
      0,
    );

  it("removes exactly the marked part and keeps the direction of all faces", () => {
    const mesh = cutMesh(room(10), (x, _, z) => 3 - Math.hypot(x - 5, z - 5));

    expect(floorArea(mesh)).toBeCloseTo(100 - Math.PI * 9, 0);
    expect(Math.min(...triangles(mesh).flat().map(([x, , z]) => Math.hypot(x - 5, z - 5)))).toBeGreaterThan(2.9);
  });

  it("does not touch a mesh outside of the cut", () => {
    const mesh = cutMesh(room(10), () => -100);

    expect([...mesh.cornerPositions]).toEqual([...room(10).cornerPositions]);
  });

  it("closes the gap below a wall whose foot is gone", () => {
    const cut = (_: number, y: number) => 1 - y;
    const open = cutMesh(room(10), cut);
    const closed = cutMesh(room(10), cut, () => -0.1);

    expect(Math.min(...triangles(open).flat().map(([, y]) => y))).toBeCloseTo(1, 5);
    expect(Math.min(...triangles(closed).flat().map(([, y]) => y))).toBeCloseTo(-0.1, 5);

    // The curtain faces the same way as the wall above it.
    for (const [a, b, c] of triangles(closed)) {
      const facing = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
      expect(facing).toBeLessThanOrEqual(1e-9);
    }
  });
});

describe("eavesFoot", () => {
  const shape = area(20, 0.25);
  const space = { inside: shape.map((_, i) => shape.x(i % shape.width) - 10), ground: shape.map(() => 50) };

  it("brings walls down to the ground below wide eaves, but no awnings", () => {
    // 1.2 m in front of the outline, where the lower part of the wall has been cut off.
    expect(wallFoot(space, 11.2, 52.3, 5)).toBeNull();
    expect(eavesFoot(space, 11.2, 52.3, 5, 0.1)).toBeCloseTo(49.9, 5);
    expect(eavesFoot(space, 11.2, 52.3, 5, 0.9)).toBeNull();
    expect(eavesFoot(space, 11.2, 53.5, 5, 0.1)).toBeNull();
  });

  it("does the same as elsewhere at the foot of a wall", () => {
    expect(eavesFoot(space, 10.2, 51, 5, 0.9)).toBe(wallFoot(space, 10.2, 51, 5));
  });
});

describe("photograph of the ground", () => {
  it("throws shadows away from the sun, which shines from the south", () => {
    const shape = area(20, 0.25);
    const post = shape.map((_, i) => (i === 40 * shape.width + 40 ? 2 : 0));
    const shadows = castShadows(post);
    const length = shadows.data.reduce((sum, value) => sum + value, 0) * 0.25;

    expect(shadows.sample(10, 9)).toBeGreaterThan(0);
    expect(shadows.sample(10.1, 11.5)).toBe(0);
    expect(length).toBeGreaterThan(2.2);
    expect(length).toBeLessThan(3.4);
  });

  it("repairs an ornament with its turned copies", () => {
    const heights = area(20, 0.25);
    const { width } = heights;
    const middle = 10;
    const colors = new Uint8Array(heights.data.length * 3);

    for (let i = 0; i < heights.data.length; i++) {
      const angle = Math.atan2(heights.z(Math.floor(i / width)) - middle, heights.x(i % width) - middle);
      colors.fill(180 + Math.round(40 * Math.cos(angle * 4)), i * 3, i * 3 + 3);
    }

    const original = colors.slice();
    const holes = new Float32Array(heights.data.length);

    for (let i = 0; i < holes.length; i++) {
      if (heights.x(i % width) > 12 && Math.abs(heights.z(Math.floor(i / width)) - middle) < 3) {
        holes[i] = 1;
        colors.fill(0, i * 3, i * 3 + 3);
      }
    }

    repairRosette({ heights, colors }, holes, { x: middle, z: middle, radius: 8 });
    const at = 42 * width + 60;

    expect(holes[at]).toBe(0);
    expect(Math.abs(colors[at * 3] - original[at * 3])).toBeLessThan(12);
  });
});

describe("kindOf", () => {
  it("recognises umbrellas in the sun and in the shade", () => {
    expect(kindOf([240, 230, 212])).toBe("cafe");
    expect(kindOf([95, 135, 175])).toBe("cafe");
    expect(kindOf([237, 228, 146])).toBe("flowers");
    expect(kindOf([76, 98, 60])).toBe("plant");
  });
});
