import { MeshoptDecoder } from "meshoptimizer";
import { describe, expect, it } from "vitest";
import { POSITION_STEP, VERTEX_STRIDE } from "../src/world/tile-format.ts";
import { encodeTextured, groupByMaterial, simplify, surface, weld } from "../tools/map/geometry.ts";
import type { ObjMesh } from "../tools/map/obj.ts";

const CENTER = { x: 0, z: 0 };

/** A bumpy square of `size` x `size` quads, split into two materials along x. */
function bumpyGrid(size: number): ObjMesh {
  const positions: number[] = [];
  const uvs: number[] = [];
  const corners: number[][] = [[], []];

  for (let z = 0; z <= size; z++) {
    for (let x = 0; x <= size; x++) {
      positions.push(x, Math.sin(x * 0.7) * Math.cos(z * 0.5) * 0.2, z);
      uvs.push(x / size, z / size);
    }
  }

  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      const a = z * (size + 1) + x;
      corners[x < size / 2 ? 0 : 1].push(a, a + size + 1, a + 1, a + 1, a + size + 1, a + size + 2);
    }
  }

  const all = Uint32Array.from([...corners[0], ...corners[1]]);

  return {
    positions: Float64Array.from(positions),
    uvs: Float32Array.from(uvs),
    cornerPositions: all,
    cornerUvs: all.slice(),

    groups: [
      { material: "a", start: 0, count: corners[0].length },
      { material: "b", start: corners[0].length, count: corners[1].length },
    ],
  };
}

function borderVertices(positions: Float32Array, indices: Uint32Array, size: number): Set<string> {
  const border = new Set<string>();

  for (const index of indices) {
    const [x, y, z] = positions.subarray(index * 3, index * 3 + 3);

    if (x === 0 || z === 0 || x === size || z === size) {
      border.add(`${x} ${y} ${z}`);
    }
  }

  return border;
}

describe("weld", () => {
  it("merges identical corners and keeps material seams apart", () => {
    const mesh = weld(bumpyGrid(10), CENTER);

    // 11 x 11 vertices, the seam column exists once per material.
    expect(mesh.positions.length / 3).toBe(11 * 11 + 11);
    expect(mesh.indices.length).toBe(10 * 10 * 6);
  });

  it("makes positions relative to the tile centre", () => {
    const mesh = weld(bumpyGrid(2), { x: 100, z: -50 });

    expect(mesh.positions[0]).toBe(-100);
    expect(mesh.positions[2]).toBe(50);
  });
});

describe("simplify", () => {
  it("removes triangles but never touches the tile border", () => {
    const size = 24;
    const bare = surface(bumpyGrid(size), CENTER);
    const simplified = simplify(bare, 0.2, 0.3);

    expect(simplified.length).toBeLessThan(bare.indices.length * 0.5);
    expect(borderVertices(bare.positions, simplified, size)).toEqual(borderVertices(bare.positions, bare.indices, size));
  });

  it("keeps every triangle within one material", () => {
    const mesh = weld(bumpyGrid(24), CENTER);
    const simplified = simplify(mesh, 0.2, 0.3);

    for (let i = 0; i < simplified.length; i += 3) {
      const materials = new Set([0, 1, 2].map((k) => mesh.materials[simplified[i + k]]));

      expect(materials.size).toBe(1);
    }
  });
});

describe("groupByMaterial", () => {
  it("covers all indices with contiguous ranges", () => {
    const mesh = weld(bumpyGrid(6), CENTER);
    const { indices, groups } = groupByMaterial(mesh.indices, mesh.materials);

    expect(groups.map((group) => group.start)).toEqual([0, groups[0].count]);
    expect(groups[0].count + groups[1].count).toBe(indices.length);

    for (const { material, start, count } of groups) {
      expect([...indices.slice(start, start + count)].every((index) => mesh.materials[index] === material)).toBe(true);
    }
  });
});

describe("encodeTextured", () => {
  it("survives a round trip within half a grid step", async () => {
    await MeshoptDecoder.ready;
    const mesh = weld(bumpyGrid(8), CENTER);
    const encoded = encodeTextured(mesh, mesh.indices);
    const vertices = new Uint8Array(encoded.vertices * VERTEX_STRIDE);
    const indices = new Uint32Array(encoded.indices);

    MeshoptDecoder.decodeVertexBuffer(
      vertices,
      encoded.vertices,
      VERTEX_STRIDE,
      encoded.bytes.subarray(0, encoded.vertexBytes),
    );

    MeshoptDecoder.decodeIndexBuffer(
      new Uint8Array(indices.buffer),
      encoded.indices,
      4,
      encoded.bytes.subarray(encoded.vertexBytes),
    );

    const packed = new Int16Array(vertices.buffer);
    const corner = (x: number, y: number, z: number) => [x, y, z].map((value) => Math.round(value / POSITION_STEP)).join();

    const decoded = [...indices].map((index) => packed.slice(index * 6, index * 6 + 3).join()).sort();
    const expected = [...mesh.indices].map((index) => corner(...(mesh.positions.slice(index * 3, index * 3 + 3) as unknown as [number, number, number]))).sort();

    expect(decoded).toEqual(expected);
  });
});
