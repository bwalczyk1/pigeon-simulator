import { type LayerInfo, POSITION_STRIDE, UV_STRIDE, VERTEX_STRIDE } from "../../src/world/tile-format.ts";
import { compress, encodeIndices, encodeVertices, packTextured, type WeldedMesh } from "./geometry.ts";

export type EncodedLayer = Omit<LayerInfo, "file"> & { bytes: Uint8Array };

function pick(vertices: Uint8Array, numbers: number[]): Uint8Array {
  const picked = new Uint8Array(numbers.length * VERTEX_STRIDE);

  for (const [at, number] of numbers.entries()) {
    picked.set(vertices.subarray(number * VERTEX_STRIDE, (number + 1) * VERTEX_STRIDE), at * VERTEX_STRIDE);
  }

  return picked;
}

function encodeLayer(vertices: Uint8Array, indices: Uint32Array, order = new Uint8Array(), shared = 0): EncodedLayer {
  const count = vertices.length / VERTEX_STRIDE;
  const view = new DataView(vertices.buffer);
  const numbers = new Map<number, number>();
  const positions = new Uint8Array(count * POSITION_STRIDE);
  const uvs = new Uint8Array(count * UV_STRIDE);
  const references = new Uint32Array(count);

  for (let vertex = 0; vertex < count; vertex++) {
    const offset = vertex * VERTEX_STRIDE;
    const position = view.getUint32(offset, true) + view.getUint16(offset + 4, true) * 2 ** 32;
    const number = numbers.get(position);

    if (number === undefined) {
      positions.set(vertices.subarray(offset, offset + POSITION_STRIDE), numbers.size * POSITION_STRIDE);
      numbers.set(position, numbers.size);
    } else {
      references[vertex] = numbers.size - number;
    }

    uvs.set(vertices.subarray(offset + POSITION_STRIDE, offset + VERTEX_STRIDE), vertex * UV_STRIDE);
  }

  const streams = [
    encodeVertices(positions.subarray(0, numbers.size * POSITION_STRIDE), POSITION_STRIDE),
    encodeVertices(uvs, UV_STRIDE),
    encodeVertices(new Uint8Array(references.buffer), 4),
    encodeIndices(indices),
  ];

  return {
    bytes: compress([...streams, order]),
    vertices: count,
    positions: numbers.size,
    shared,
    indices: indices.length,
    streams: streams.map(({ length }) => length) as LayerInfo["streams"],
  };
}

/**
 * Stores the finest level as an addition to the half one, whose vertices are nearly all among its own. They are matched
 * by their numbers in the welded mesh, because two different vertices may look the same once they are rounded.
 */
export function encodeLayers(mesh: WeldedMesh, near: Uint32Array, half: Uint32Array): [half: EncodedLayer, rest: EncodedLayer] {
  const finest = packTextured(mesh, near);
  const coarse = packTextured(mesh, half);
  const unmatched = new Map(Array.from(coarse.sources, (source, vertex) => [source, vertex]));
  const order = new Uint8Array(Math.ceil(finest.sources.length / 8));
  const stored: number[] = [];
  const added: number[] = [];

  for (const [vertex, source] of finest.sources.entries()) {
    const twin = unmatched.get(source);

    if (twin === undefined) {
      added.push(vertex);
    } else {
      stored.push(twin);
      unmatched.delete(source);
      order[vertex >> 3] |= 1 << (vertex & 7);
    }
  }

  const shared = stored.length;

  // Only the half level has these.
  for (const vertex of unmatched.values()) {
    stored.push(vertex);
  }

  const renumbered = new Uint32Array(stored.length);

  for (const [now, before] of stored.entries()) {
    renumbered[before] = now;
  }

  return [
    encodeLayer(pick(coarse.bytes, stored), coarse.indices.map((vertex) => renumbered[vertex])),
    encodeLayer(pick(finest.bytes, added), finest.indices, order, shared),
  ];
}
