import { gunzipSync } from "node:zlib";
import { MeshoptDecoder } from "meshoptimizer";
import { beforeAll, describe, expect, it } from "vitest";
import { type DecodedGeometry, decodeLayers } from "../src/world/geometry-decoder.ts";
import { POSITION_STEP } from "../src/world/tile-format.ts";
import type { WeldedMesh } from "../tools/map/geometry.ts";
import { encodeLayers } from "../tools/map/layers.ts";

const SIZE = 12;

/** Two bumpy squares with a picture of their own, whose common column exists in both, like at the edge of a photograph. */
function twoPatches(): WeldedMesh {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (const patch of [0, 1]) {
    const first = positions.length / 3;

    for (let row = 0; row <= SIZE; row++) {
      for (let column = 0; column <= SIZE; column++) {
        const x = patch * SIZE + column;
        positions.push(x, Math.sin(x * 0.7) * Math.cos(row * 0.5), row);
        uvs.push((patch + column / SIZE) * 0.4, row / SIZE);

        if (row < SIZE && column < SIZE) {
          const at = first + row * (SIZE + 1) + column;
          indices.push(at, at + SIZE + 1, at + 1, at + 1, at + SIZE + 1, at + SIZE + 2);
        }
      }
    }
  }

  return {
    positions: Float32Array.from(positions),
    uvs: Float32Array.from(uvs),
    materials: new Uint8Array(positions.length / 3),
    indices: Uint32Array.from(indices),
  };
}

/** What is stored of a vertex: its position and uvs in the units of the file. */
function describeVertex({ positions, uvs }: WeldedMesh, vertex: number): string {
  const position = [...positions.subarray(vertex * 3, vertex * 3 + 3)].map((value) => Math.round(value / POSITION_STEP));
  const uv = [Math.round(uvs[vertex * 2] * 65535), Math.round((1 - uvs[vertex * 2 + 1]) * 65535)];

  return [...position, ...uv].join();
}

function describeDecoded({ vertices }: DecodedGeometry, vertex: number): string {
  const position = new Int16Array(vertices, vertex * 12, 3);
  const uv = new Uint16Array(vertices, vertex * 12 + 8, 2);

  return [...position, ...uv].join();
}

/** Triangles as text, in any order and beginning with any corner, because the encoder may turn them. */
function trianglesOf(indices: Uint32Array, describeCorner: (vertex: number) => string): string[] {
  return Array.from({ length: indices.length / 3 }, (_, triangle) => {
    const corners = [...indices.subarray(triangle * 3, triangle * 3 + 3)].map(describeCorner);
    const first = corners.indexOf(corners.toSorted()[0]);

    return [...corners.slice(first), ...corners.slice(0, first)].join(" ");
  }).sort();
}

function expectSame(decoded: DecodedGeometry, mesh: WeldedMesh, indices: Uint32Array): void {
  expect(trianglesOf(decoded.indices, (vertex) => describeDecoded(decoded, vertex))).toEqual(
    trianglesOf(indices, (vertex) => describeVertex(mesh, vertex)),
  );

  expect(decoded.vertices.byteLength / 12).toBe(new Set(indices).size);
}

describe("layers of a tile", () => {
  beforeAll(() => MeshoptDecoder.ready);

  const mesh = twoPatches();
  const everySecond = mesh.indices.filter((_, corner) => Math.floor(corner / 3) % 2 === 0);

  const decode = (near: Uint32Array, half: Uint32Array, source = mesh) => {
    const layers = encodeLayers(source, near, half).map((layer) => ({ ...layer, file: "" }));
    const files = layers.map(({ bytes }) => gunzipSync(bytes));

    return { layers, half: decodeLayers(files.slice(0, 1), layers.slice(0, 1)), near: decodeLayers(files, layers) };
  };

  it("gives both levels back", () => {
    const decoded = decode(mesh.indices, everySecond);

    expectSame(decoded.half, mesh, everySecond);
    expectSame(decoded.near, mesh, mesh.indices);
  });

  it("numbers the vertices of the finest level in the order of their first use", () => {
    const { indices } = decode(mesh.indices, everySecond).near;
    const firstUses = [...new Set(indices)];

    expect(firstUses).toEqual(firstUses.toSorted((a, b) => a - b));
  });

  it("stores shared vertices and positions only once", () => {
    const [half, rest] = decode(mesh.indices, everySecond).layers;

    expect(half.vertices).toBe(new Set(everySecond).size);
    expect(rest.shared).toBe(half.vertices);
    expect(rest.vertices).toBe(new Set(mesh.indices).size - half.vertices);
    expect(half.positions + rest.positions).toBeLessThan(half.vertices + rest.vertices);
  });

  it("keeps vertices of the half level that the finest one does not have", () => {
    const withoutBeginning = mesh.indices.slice(60);
    const decoded = decode(withoutBeginning, everySecond);

    expect(decoded.layers[1].shared).toBeLessThan(decoded.layers[0].vertices);
    expectSame(decoded.half, mesh, everySecond);
    expectSame(decoded.near, mesh, withoutBeginning);
  });

  it("tells vertices apart that are the same after rounding", () => {
    // Every vertex of the second patch comes to lie on one of the first patch, but never exactly.
    const count = mesh.positions.length / 3 / 2;
    const flat = { ...mesh, positions: mesh.positions.slice(), uvs: mesh.uvs.slice() };

    for (let vertex = 0; vertex < count; vertex++) {
      flat.positions.set(mesh.positions.subarray(vertex * 3, vertex * 3 + 3).map((value) => value + 1e-5), (vertex + count) * 3);
      flat.uvs.set(mesh.uvs.subarray(vertex * 2, vertex * 2 + 2), (vertex + count) * 2);
    }

    const second = flat.indices.slice(flat.indices.length / 2);
    const decoded = decode(flat.indices, second, flat);

    expect(decoded.layers[1]).toMatchObject({ shared: count, vertices: count });
    expectSame(decoded.half, flat, second);
    expectSame(decoded.near, flat, flat.indices);
  });
});
