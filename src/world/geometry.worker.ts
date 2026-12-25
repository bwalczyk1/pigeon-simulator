import { BufferAttribute, BufferGeometry } from "three";
import { MeshBVH, type SerializedBVH } from "three-mesh-bvh";
import { type DecodedGeometry, loadGeometry } from "./geometry-decoder.ts";
import { COLLISION_STRIDE, type GeometryInfo, POSITION_STEP, VERTEX_STRIDE } from "./tile-format.ts";

export type GeometryRequest = {
  id: number;
  /** "surface" is a collision mesh made of drawable geometry. */
  kind: "visual" | "collision" | "surface";
  baseUrl: string;
  info: GeometryInfo;
};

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

async function loadCollision(request: GeometryRequest): Promise<CollisionData> {
  const stride = request.kind === "surface" ? VERTEX_STRIDE : COLLISION_STRIDE;
  const { vertices, indices } = await loadGeometry(request.baseUrl, request.info, stride);
  const { steps = [POSITION_STEP, POSITION_STEP, POSITION_STEP] } = request.info;
  const packed = new Int16Array(vertices);
  const positions = new Float32Array(request.info.vertices * 3);

  for (let vertex = 0; vertex < request.info.vertices; vertex++) {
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
    if (request.kind === "visual") {
      const visual = await loadGeometry(request.baseUrl, request.info, VERTEX_STRIDE);
      post({ id: request.id, visual }, [visual.vertices, visual.indices.buffer]);
    } else {
      const collision = await loadCollision(request);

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
