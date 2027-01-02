import type { DecodedGeometry } from "./geometry-decoder.ts";
import type { CollisionData, GeometryRequest, GeometryResponse, GeometryTask } from "./geometry.worker.ts";
import { retry } from "./retry.ts";
import type { GeometryInfo, LayerInfo } from "./tile-format.ts";

const WORKERS = 3;

/** Spreads geometry downloads and decoding over background workers. */
export class GeometryPool {
  private readonly workers: Worker[];
  private readonly waiting = new Map<number, { resolve(value: GeometryResponse): void; reject(error: Error): void }>();
  private readonly baseUrl: string;
  private nextId = 0;

  constructor(baseUrl: string) {
    this.baseUrl = new URL(baseUrl, location.href).href;

    this.workers = Array.from({ length: WORKERS }, () => {
      const worker = new Worker(new URL("./geometry.worker.ts", import.meta.url), { type: "module" });

      worker.addEventListener("message", ({ data }: MessageEvent<GeometryResponse>) => {
        const pending = this.waiting.get(data.id);
        this.waiting.delete(data.id);

        if ("error" in data) {
          pending?.reject(new Error(data.error));
        } else {
          pending?.resolve(data);
        }
      });

      return worker;
    });
  }

  async loadVisual(info: GeometryInfo, softness?: number): Promise<DecodedGeometry> {
    return ((await retry(() => this.request({ kind: "visual", info, softness }))) as { visual: DecodedGeometry }).visual;
  }

  async loadLayers(layers: LayerInfo[], softness?: number): Promise<DecodedGeometry> {
    return ((await retry(() => this.request({ kind: "layers", layers, softness }))) as { visual: DecodedGeometry }).visual;
  }

  async loadCollision(info: GeometryInfo, kind: "collision" | "surface" = "collision"): Promise<CollisionData> {
    return ((await retry(() => this.request({ kind, info }))) as { collision: CollisionData }).collision;
  }

  private request(task: GeometryTask): Promise<GeometryResponse> {
    const id = this.nextId++;
    const request: GeometryRequest = { ...task, id, baseUrl: this.baseUrl };

    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      this.workers[id % this.workers.length].postMessage(request);
    });
  }
}
