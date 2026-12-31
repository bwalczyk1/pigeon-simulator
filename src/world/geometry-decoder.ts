import { MeshoptDecoder } from "meshoptimizer";
import type { GeometryInfo } from "./tile-format.ts";

export interface DecodedGeometry {
  vertices: ArrayBuffer;
  indices: Uint32Array<ArrayBuffer>;
}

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

/** Downloads and unpacks one geometry file of the map pipeline. */
export async function loadGeometry(baseUrl: string, info: GeometryInfo, stride: number): Promise<DecodedGeometry> {
  const bytes = await download(`${baseUrl}/${info.file}`);
  const vertices = new Uint8Array(info.vertices * stride);
  const indices = new Uint32Array(info.indices);

  MeshoptDecoder.decodeVertexBuffer(vertices, info.vertices, stride, bytes.subarray(0, info.vertexBytes));
  MeshoptDecoder.decodeIndexBuffer(
    new Uint8Array(indices.buffer),
    info.indices,
    4,
    bytes.subarray(info.vertexBytes),
  );

  return { vertices: vertices.buffer, indices };
}
