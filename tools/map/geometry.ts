import { gzipSync } from "node:zlib";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import { POSITION_STEP, POSITION_STRIDE, type PositionSteps, VERTEX_STRIDE } from "../../src/world/tile-format.ts";
import type { Simplification } from "../../maps/map-config.ts";
import type { ObjMesh } from "./obj.ts";

await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);

export interface WeldedMesh {
  /** Tile-space positions, three floats per vertex. */
  positions: Float32Array;
  uvs: Float32Array;
  /** Index of the material group every vertex belongs to. */
  materials: Uint8Array;
  indices: Uint32Array;
}

export interface PositionMesh {
  positions: Float32Array;
  indices: Uint32Array;
}

export interface EncodedGeometry {
  bytes: Uint8Array;
  vertices: number;
  indices: number;
  vertexBytes: number;
}

/** Shifts positions so that they are relative to the tile centre. */
function tilePositions(mesh: ObjMesh, center: { x: number; z: number }): Float32Array {
  const positions = new Float32Array(mesh.positions.length);

  for (let i = 0; i < positions.length; i += 3) {
    positions[i] = mesh.positions[i] - center.x;
    positions[i + 1] = mesh.positions[i + 1];
    positions[i + 2] = mesh.positions[i + 2] - center.z;
  }

  return positions;
}

/** The source has a separate uv per corner; merges the corners that are in fact identical. */
export function weld(mesh: ObjMesh, center: { x: number; z: number }): WeldedMesh {
  const source = tilePositions(mesh, center);
  const corners = mesh.cornerPositions.length;
  const indices = new Uint32Array(corners);
  const positions = new Float32Array(corners * 3);
  const uvs = new Float32Array(corners * 2);
  const materials = new Uint8Array(corners);

  // Vertices sharing a position form a linked list, so no hashing is needed.
  const first = new Int32Array(source.length / 3).fill(-1);
  const next = new Int32Array(corners).fill(-1);
  let count = 0;

  for (const [material, group] of mesh.groups.entries()) {
    for (let corner = group.start; corner < group.start + group.count; corner++) {
      const position = mesh.cornerPositions[corner];
      const u = mesh.uvs[mesh.cornerUvs[corner] * 2];
      const v = mesh.uvs[mesh.cornerUvs[corner] * 2 + 1];
      let vertex = first[position];

      while (vertex >= 0 && (uvs[vertex * 2] !== u || uvs[vertex * 2 + 1] !== v || materials[vertex] !== material)) {
        vertex = next[vertex];
      }

      if (vertex < 0) {
        vertex = count++;
        positions.set(source.subarray(position * 3, position * 3 + 3), vertex * 3);
        uvs[vertex * 2] = u;
        uvs[vertex * 2 + 1] = v;
        materials[vertex] = material;
        next[vertex] = first[position];
        first[position] = vertex;
      }

      indices[corner] = vertex;
    }
  }

  return {
    positions: positions.slice(0, count * 3),
    uvs: uvs.slice(0, count * 2),
    materials: materials.slice(0, count),
    indices,
  };
}

/** The bare surface without texture seams, which simplifies much better. */
export function surface(mesh: ObjMesh, center: { x: number; z: number }): PositionMesh {
  return { positions: tilePositions(mesh, center), indices: mesh.cornerPositions };
}

const targetOf = ({ indices }: PositionMesh, share: number) => Math.floor((indices.length * share) / 3) * 3;

/** Joins triangles as long as the surface stays close to where it was. */
export function simplify(mesh: PositionMesh, { share, maxError }: Simplification): Uint32Array {
  const [indices] = MeshoptSimplifier.simplify(mesh.indices, mesh.positions, 3, targetOf(mesh, share), maxError, [
    "LockBorder",
    "ErrorAbsolute",
  ]);

  return indices;
}

/** The same for a mesh with a picture, which stays close to where it was, too, if the map asks for it. */
export function simplifyTextured(mesh: WeldedMesh, simplification: Simplification): Uint32Array {
  const { share, maxError, pictureWeight } = simplification;

  if (pictureWeight === undefined) {
    return simplify(mesh, simplification);
  }

  const { indices, positions, uvs } = mesh;
  const weights = [pictureWeight, pictureWeight];

  const [simplified] = MeshoptSimplifier.simplifyWithAttributes(indices, positions, 3, uvs, 2, weights, null, targetOf(mesh, share), maxError, [
    "LockBorder",
    "ErrorAbsolute",
  ]);

  return simplified;
}

/** Groups triangles by material, returning the reordered indices and the range of every material. */
export function groupByMaterial(
  indices: Uint32Array,
  materials: Uint8Array,
): { indices: Uint32Array; groups: { material: number; start: number; count: number }[] } {
  const buckets = new Map<number, number[]>();

  for (let i = 0; i < indices.length; i += 3) {
    const material = materials[indices[i]];
    const bucket = buckets.get(material) ?? [];
    bucket.push(indices[i], indices[i + 1], indices[i + 2]);
    buckets.set(material, bucket);
  }

  const ordered = new Uint32Array(indices.length);
  const groups: { material: number; start: number; count: number }[] = [];
  let start = 0;

  for (const [material, bucket] of [...buckets].sort(([a], [b]) => a - b)) {
    ordered.set(bucket, start);
    groups.push({ material, start, count: bucket.length });
    start += bucket.length;
  }

  return { indices: ordered, groups };
}

type VertexWriter = (view: DataView, offset: number, vertex: number) => void;

/** Vertices in the units of the file and in the order in which the triangles use them. */
export interface PackedMesh {
  bytes: Uint8Array;
  indices: Uint32Array;
  /** Number that every vertex had before. */
  sources: Uint32Array;
}

function pack(
  positions: Float32Array,
  source: Uint32Array,
  stride: number,
  writeExtra: VertexWriter,
  steps: PositionSteps = [POSITION_STEP, POSITION_STEP, POSITION_STEP],
): PackedMesh {
  const indices = source.slice();
  const [remap, unique] = MeshoptEncoder.reorderMesh(indices, true, false);
  const bytes = new Uint8Array(unique * stride);
  const view = new DataView(bytes.buffer);
  const sources = new Uint32Array(unique);

  for (let vertex = 0; vertex < remap.length; vertex++) {
    if (remap[vertex] === 0xffffffff) {
      continue;
    }

    const offset = remap[vertex] * stride;
    sources[remap[vertex]] = vertex;

    for (let axis = 0; axis < 3; axis++) {
      const value = Math.round(positions[vertex * 3 + axis] / steps[axis]);

      if (value < -32768 || value > 32767) {
        throw new Error(`position ${positions[vertex * 3 + axis]} m does not fit into the tile format`);
      }

      view.setInt16(offset + axis * 2, value, true);
    }

    writeExtra(view, offset + 8, vertex);
  }

  return { bytes, indices, sources };
}

export const encodeVertices = (bytes: Uint8Array, stride: number) =>
  MeshoptEncoder.encodeVertexBuffer(bytes, bytes.length / stride, stride);

export const encodeIndices = (indices: Uint32Array) =>
  MeshoptEncoder.encodeIndexBuffer(new Uint8Array(indices.buffer, indices.byteOffset, indices.byteLength), indices.length, 4);

/** Meshopt only shortens the numbers; what repeats among them is left to gzip. */
export const compress = (streams: Uint8Array[]): Uint8Array => gzipSync(Buffer.concat(streams), { level: 9 });

function encode({ bytes, indices, sources }: PackedMesh, stride: number): EncodedGeometry {
  const vertices = encodeVertices(bytes, stride);

  return {
    bytes: compress([vertices, encodeIndices(indices)]),
    vertices: sources.length,
    indices: indices.length,
    vertexBytes: vertices.length,
  };
}

export function packTextured(mesh: WeldedMesh, indices: Uint32Array, steps?: PositionSteps): PackedMesh {
  const writeUv: VertexWriter = (view, offset, vertex) => {
    // KTX2 images start at the top, OBJ texture coordinates at the bottom.
    view.setUint16(offset, Math.round(mesh.uvs[vertex * 2] * 65535), true);
    view.setUint16(offset + 2, Math.round((1 - mesh.uvs[vertex * 2 + 1]) * 65535), true);
  };

  return pack(mesh.positions, indices, VERTEX_STRIDE, writeUv, steps);
}

export function encodeTextured(mesh: WeldedMesh, indices: Uint32Array, steps?: PositionSteps): EncodedGeometry {
  return encode(packTextured(mesh, indices, steps), VERTEX_STRIDE);
}

export function encodeColored(positions: Float32Array, colors: Uint8Array, indices: Uint32Array): EncodedGeometry {
  const writeColor: VertexWriter = (view, offset, vertex) => {
    for (let channel = 0; channel < 3; channel++) {
      view.setUint8(offset + channel, colors[vertex * 3 + channel]);
    }

    view.setUint8(offset + 3, 255);
  };

  return encode(pack(positions, indices, VERTEX_STRIDE, writeColor), VERTEX_STRIDE);
}

export function encodeCollision(positions: Float32Array, indices: Uint32Array): EncodedGeometry {
  return encode(pack(positions, indices, POSITION_STRIDE, () => undefined), POSITION_STRIDE);
}
