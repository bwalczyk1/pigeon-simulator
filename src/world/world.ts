import { type Scene, Vector3, type WebGLRenderer } from "three";
import { Collider } from "./collider.ts";
import { GeometryPool } from "./geometry-pool.ts";
import type { LodSettings } from "./lod.ts";
import { Sky } from "./sky.ts";
import type { MapManifest } from "./tile-format.ts";
import { TileStreamer } from "./tile-streamer.ts";

const LOD: LodSettings = { distances: [45, 320], hysteresis: 20 };

/** Everything static: the scanned city, the sky and collisions. */
export class World {
  readonly collider = new Collider();
  readonly tiles: TileStreamer;
  readonly manifest: MapManifest;
  collisionTiles = 0;
  private readonly sky: Sky;
  private readonly pool: GeometryPool;

  private constructor(renderer: WebGLRenderer, scene: Scene, baseUrl: string, manifest: MapManifest) {
    this.manifest = manifest;
    this.pool = new GeometryPool(baseUrl);
    this.tiles = new TileStreamer(renderer, baseUrl, manifest, this.pool, LOD);
    this.sky = new Sky(scene);
    scene.add(this.tiles.group);
  }

  static async load(renderer: WebGLRenderer, scene: Scene, mapId: string): Promise<World> {
    const baseUrl = `/maps/${mapId}`;
    const response = await fetch(`${baseUrl}/manifest.json`);

    if (!response.ok || !response.headers.get("content-type")?.includes("json")) {
      throw new Error(`map ${mapId} is not built, run "npm run map:build"`);
    }

    return new World(renderer, scene, baseUrl, await response.json());
  }

  loadCollisions(start: Vector3): Promise<void> {
    return this.collider.loadMap(this.manifest, this.pool, start, (done) => {
      this.collisionTiles = done;
    });
  }

  update(viewpoint: Vector3): void {
    this.tiles.update(viewpoint);
    this.sky.update(viewpoint);
  }
}
