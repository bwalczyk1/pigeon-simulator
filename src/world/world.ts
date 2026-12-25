import { DirectionalLight, HemisphereLight, type Scene, type Vector3, type WebGLRenderer } from "three";
import { Collider } from "./collider.ts";
import { GeometryPool } from "./geometry-pool.ts";
import type { LodSettings } from "./lod.ts";
import { Sky, SUN_DIRECTION } from "./sky.ts";
import type { MapManifest } from "./tile-format.ts";
import { TileStreamer } from "./tile-streamer.ts";

const LOD: LodSettings = { distances: [45, 320], hysteresis: 20 };

/** Everything static: the scanned city, the sky and collisions. */
export class World {
  readonly collider = new Collider();
  readonly tiles: TileStreamer;
  readonly manifest: MapManifest;
  collisionTiles = 0;
  /** Lights only our own models; the scanned map is unlit. */
  private readonly sun = new DirectionalLight("#fff4e0", 2.2);
  private readonly sky: Sky;
  private readonly pool: GeometryPool;

  private constructor(renderer: WebGLRenderer, scene: Scene, baseUrl: string, manifest: MapManifest) {
    this.manifest = manifest;
    this.pool = new GeometryPool(baseUrl);
    this.tiles = new TileStreamer(renderer, baseUrl, manifest, this.pool, LOD);
    this.sky = new Sky(scene);
    this.sun.position.copy(SUN_DIRECTION);
    scene.add(this.tiles.group, this.sun, new HemisphereLight("#dfeaff", "#b9b0a4", 1.6));
  }

  /** Horizontal extent of the map in metres. */
  get area(): { minX: number; maxX: number; minZ: number; maxZ: number } {
    const half = this.manifest.tileSize / 2;
    const xs = this.manifest.tiles.map((tile) => tile.center.x);
    const zs = this.manifest.tiles.map((tile) => tile.center.z);

    return {
      minX: Math.min(...xs) - half,
      maxX: Math.max(...xs) + half,
      minZ: Math.min(...zs) - half,
      maxZ: Math.max(...zs) + half,
    };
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
