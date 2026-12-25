import { MeshoptDecoder } from "meshoptimizer";
import type { GeometryInfo } from "./tile-format.ts";

export interface DecodedGeometry {
  vertices: ArrayBuffer;
  indices: Uint32Array<ArrayBuffer>;
}

/** Downloads and unpacks one geometry file of the map pipeline. */
export async function loadGeometry(baseUrl: string, info: GeometryInfo, stride: number): Promise<DecodedGeometry> {
  const response = await fetch(`${baseUrl}/${info.file}`);

  if (!response.ok) {
    throw new Error(`${info.file}: ${response.status}`);
  }

  const [bytes] = await Promise.all([response.arrayBuffer(), MeshoptDecoder.ready]);
  const vertices = new Uint8Array(info.vertices * stride);
  const indices = new Uint32Array(info.indices);

  MeshoptDecoder.decodeVertexBuffer(vertices, info.vertices, stride, new Uint8Array(bytes, 0, info.vertexBytes));
  MeshoptDecoder.decodeIndexBuffer(
    new Uint8Array(indices.buffer),
    info.indices,
    4,
    new Uint8Array(bytes, info.vertexBytes),
  );

  return { vertices: vertices.buffer, indices };
}
