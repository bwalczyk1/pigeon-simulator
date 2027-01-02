import { describe, expect, it } from "vitest";
import { softNormals } from "../src/world/soft-normals.ts";

/** Packed vertices of a wall along x, 10 x 10 squares, whose points stick out to z here and there; seams are doubled. */
function wall(bump: (x: number, y: number) => number): { vertices: ArrayBuffer; indices: Uint32Array } {
  const corners: number[] = [];
  const indices: number[] = [];

  for (let x = 0; x < 10; x++) {
    for (let y = 0; y < 10; y++) {
      const first = corners.length / 6;
      // Every square has vertices of its own, as at the edges of a photograph.
      corners.push(...[[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]].flatMap(([u, v]) => [u * 64, v * 64, bump(u, v), 0, u, v]));
      indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }
  }

  return { vertices: new Int16Array(corners).buffer, indices: Uint32Array.from(indices) };
}

const steepness = (normals: Int8Array) => Array.from({ length: normals.length / 4 }, (_, i) => normals[i * 4 + 1] / 127);

describe("softNormals", () => {
  it("looks straight ahead on a flat wall", () => {
    const { vertices, indices } = wall(() => 0);
    const normals = softNormals(vertices, indices, 3);

    expect(normals).toHaveLength((vertices.byteLength / 12) * 4);
    expect([...normals.subarray(0, 3)]).toEqual([0, 0, 127]);
  });

  it("does not take a lump on a wall for a roof", () => {
    const lump = wall((x, y) => (x === 5 && y === 5 ? 90 : 0));
    const [raw, soft] = [0, 4].map((rounds) => Math.max(...steepness(softNormals(lump.vertices, lump.indices, rounds))));

    expect(raw).toBeGreaterThan(0.25);
    expect(soft).toBeLessThan(0.16);
  });

  it("gives all vertices at the same place the same direction", () => {
    const { vertices, indices } = wall((x, y) => ((x * 7 + y * 3) % 5) * 12);
    const packed = new Int16Array(vertices);
    const normals = softNormals(vertices, indices, 2);
    const seen = new Map<string, string>();

    for (let i = 0; i < packed.length / 6; i++) {
      const place = packed.slice(i * 6, i * 6 + 3).join();
      const direction = normals.slice(i * 4, i * 4 + 3).join();
      expect(seen.get(place) ?? direction).toBe(direction);
      seen.set(place, direction);
    }

    expect(seen.size).toBe(121);
  });
});
