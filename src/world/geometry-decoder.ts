import { MeshoptDecoder } from "meshoptimizer";
import { type GeometryInfo, type LayerInfo, POSITION_STRIDE, UV_STRIDE, VERTEX_STRIDE } from "./tile-format.ts";

export interface DecodedGeometry {
  vertices: ArrayBuffer;
  indices: Uint32Array<ArrayBuffer>;
  /** Where snow needs them: see softNormals. */
  normals?: Int8Array<ArrayBuffer>;
}

/** Numbers of 32 bits in a vertex: two for the position, one for the uvs. */
const VERTEX_WORDS = VERTEX_STRIDE / 4;

async function download(url: string): Promise<Uint8Array> {
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`${url}: ${response.status}`);
  }

  return unzip(response.body!);
}

export async function unzip(body: ReadableStream<Uint8Array<ArrayBuffer>>): Promise<Uint8Array> {
  const unzipped = new Response(body.pipeThrough(new DecompressionStream("gzip")));
  const [bytes] = await Promise.all([unzipped.arrayBuffer(), MeshoptDecoder.ready]);

  return new Uint8Array(bytes);
}

function decodeVertices(source: Uint8Array, count: number, stride: number): Uint32Array<ArrayBuffer> {
  const vertices = new Uint32Array((count * stride) / 4);
  MeshoptDecoder.decodeVertexBuffer(new Uint8Array(vertices.buffer), count, stride, source);

  return vertices;
}

function decodeIndices(source: Uint8Array, count: number): Uint32Array<ArrayBuffer> {
  const indices = new Uint32Array(count);
  MeshoptDecoder.decodeIndexBuffer(new Uint8Array(indices.buffer), count, 4, source);

  return indices;
}

/** Downloads and unpacks one geometry file of the map pipeline. */
export async function loadGeometry(baseUrl: string, info: GeometryInfo, stride: number): Promise<DecodedGeometry> {
  const bytes = await download(`${baseUrl}/${info.file}`);

  return {
    vertices: decodeVertices(bytes.subarray(0, info.vertexBytes), info.vertices, stride).buffer,
    indices: decodeIndices(bytes.subarray(info.vertexBytes), info.indices),
  };
}

interface Level {
  vertices: Uint32Array<ArrayBuffer>;
  indices: Uint32Array<ArrayBuffer>;
}

/** Puts the next layer on top of the vertices of the one below it. */
function addLayer(below: Uint32Array, bytes: Uint8Array, info: LayerInfo): Level {
  let end = 0;
  const take = (size: number) => bytes.subarray(end, (end += size));
  const positions = decodeVertices(take(info.streams[0]), info.positions, POSITION_STRIDE);
  const uvs = decodeVertices(take(info.streams[1]), info.vertices, UV_STRIDE);
  const references = decodeVertices(take(info.streams[2]), info.vertices, 4);
  const indices = decodeIndices(take(info.streams[3]), info.indices);
  const order = bytes.subarray(end);
  const count = info.shared + info.vertices;
  const vertices = new Uint32Array(count * VERTEX_WORDS);
  let shared = 0;
  let own = 0;
  let known = 0;

  for (let vertex = 0; vertex < count; vertex++) {
    const at = vertex * VERTEX_WORDS;

    if (info.shared > 0 && (order[vertex >> 3] >> (vertex & 7)) & 1) {
      for (let word = 0; word < VERTEX_WORDS; word++) {
        vertices[at + word] = below[shared++];
      }
    } else {
      const position = references[own] === 0 ? known++ : known - references[own];
      vertices[at] = positions[position * 2];
      vertices[at + 1] = positions[position * 2 + 1];
      vertices[at + 2] = uvs[own++];
    }
  }

  return { vertices, indices };
}

/** Unpacks a level of detail that consists of several files, from the coarsest layer up. */
export function decodeLayers(files: Uint8Array[], layers: LayerInfo[]): DecodedGeometry {
  let level: Level = { vertices: new Uint32Array(), indices: new Uint32Array() };

  for (const [index, info] of layers.entries()) {
    level = addLayer(level.vertices, files[index], info);
  }

  return { vertices: level.vertices.buffer, indices: level.indices };
}

export async function loadLayers(baseUrl: string, layers: LayerInfo[]): Promise<DecodedGeometry> {
  return decodeLayers(await Promise.all(layers.map(({ file }) => download(`${baseUrl}/${file}`))), layers);
}
