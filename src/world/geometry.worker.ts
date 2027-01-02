import { BufferAttribute, BufferGeometry } from "three";
import { MeshBVH, type SerializedBVH } from "three-mesh-bvh";
import { type DecodedGeometry, loadGeometry, loadLayers } from "./geometry-decoder.ts";
import { softNormals } from "./soft-normals.ts";
import { type GeometryInfo, type LayerInfo, POSITION_STEP, POSITION_STRIDE, VERTEX_STRIDE } from "./tile-format.ts";

/** "surface" is a collision mesh made of drawable geometry. `softness` asks for normals smoothed in so many rounds. */
export type GeometryTask =
  | { kind: "visual"; info: GeometryInfo; softness?: number }
  | { kind: "collision" | "surface"; info: GeometryInfo }
  | { kind: "layers"; layers: LayerInfo[]; softness?: number };

export type GeometryRequest = GeometryTask & { id: number; baseUrl: string };

export interface CollisionData {
  positions: Float32Array<ArrayBuffer>;
  bvh: SerializedBVH;
}

export type GeometryResponse =
  | { id: number; visual: DecodedGeometry }
  | { id: number; collision: CollisionData }
  | { id: number; error: string };

const post = (response: GeometryResponse, transfer: Transferable[] = []) =>
  (self as unknown as Worker).postMessage(response, transfer);

async function loadCollision(baseUrl: string, info: GeometryInfo, stride: number): Promise<CollisionData> {
  const { vertices, indices } = await loadGeometry(baseUrl, info, stride);
  const { steps = [POSITION_STEP, POSITION_STEP, POSITION_STEP] } = info;
  const packed = new Int16Array(vertices);
  const positions = new Float32Array(info.vertices * 3);

  for (let vertex = 0; vertex < info.vertices; vertex++) {
    for (let axis = 0; axis < 3; axis++) {
      positions[vertex * 3 + axis] = packed[(vertex * stride) / 2 + axis] * steps[axis];
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setIndex(new BufferAttribute(indices, 1));

  return { positions, bvh: MeshBVH.serialize(new MeshBVH(geometry), { cloneBuffers: false }) };
}

self.addEventListener("message", async ({ data: request }: MessageEvent<GeometryRequest>) => {
  try {
    if (request.kind === "visual" || request.kind === "layers") {
      const visual =
        request.kind === "layers"
          ? await loadLayers(request.baseUrl, request.layers)
          : await loadGeometry(request.baseUrl, request.info, VERTEX_STRIDE);

      const { softness } = request;
      const normals = softness === undefined ? undefined : softNormals(visual.vertices, visual.indices, softness);

      post({ id: request.id, visual: { ...visual, normals } }, [visual.vertices, visual.indices.buffer, ...(normals ? [normals.buffer] : [])]);
    } else {
      const stride = request.kind === "surface" ? VERTEX_STRIDE : POSITION_STRIDE;
      const collision = await loadCollision(request.baseUrl, request.info, stride);

      post({ id: request.id, collision }, [
        collision.positions.buffer,
        collision.bvh.index!.buffer as ArrayBuffer,
        ...(collision.bvh.roots as ArrayBuffer[]),
      ]);
    }
  } catch (error) {
    post({ id: request.id, error: String(error) });
  }
});
