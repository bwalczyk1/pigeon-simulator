import { DirectionalLight, HemisphereLight, type Scene, type Vector3, type WebGLRenderer } from "three";
import { CLOTH_HALL_OPENINGS, ClothHall } from "../props/cloth-hall.ts";
import type { Settings } from "../settings.ts";
import { Collider } from "./collider.ts";
import { GeometryPool } from "./geometry-pool.ts";
import type { LodSettings } from "./lod.ts";
import { MapTextures } from "./map-textures.ts";
import { retry } from "./retry.ts";
import { Sky } from "./sky.ts";
import { Square } from "./square.ts";
import { Streets } from "./streets.ts";
import { SUN_DIRECTION } from "./sun.ts";
import type { MapManifest } from "./tile-format.ts";
import { TileStreamer } from "./tile-streamer.ts";

/** Everything static: the scanned city, the sky and collisions. */
export class World {
  readonly collider = new Collider(CLOTH_HALL_OPENINGS);
  readonly tiles: TileStreamer;
  readonly square: Square | null;
  readonly streets: Streets;
  private readonly hall = new ClothHall();
  readonly manifest: MapManifest;
  collisionTiles = 0;
  /** Lights only our own models; the scanned map is unlit. */
  private readonly sun = new DirectionalLight("#fff4e0", 2.2);
  private readonly sky: Sky;
  private readonly pool: GeometryPool;
  private readonly textures: MapTextures;
  private readonly settings: Settings;
  private readonly lod: LodSettings;

  private constructor(
    renderer: WebGLRenderer,
    scene: Scene,
    baseUrl: string,
    manifest: MapManifest,
    settings: Settings,
  ) {
    this.manifest = manifest;
    this.settings = settings;
    this.lod = { distances: settings.level.tileDistances, hysteresis: 20 };
    this.pool = new GeometryPool(baseUrl);
    this.textures = new MapTextures(renderer, baseUrl);
    this.tiles = new TileStreamer(this.textures, manifest, this.pool, this.lod, CLOTH_HALL_OPENINGS);
    this.square = manifest.square ? new Square(manifest.square, baseUrl, this.pool, this.textures) : null;
    this.streets = new Streets(manifest, this.pool, this.textures);
    this.sky = new Sky(scene);
    this.sun.position.copy(SUN_DIRECTION);
    scene.add(this.tiles.group, this.streets.group, this.hall.group, this.sun, new HemisphereLight("#dfeaff", "#b9b0a4", 1.6));

    if (this.square) {
      scene.add(this.square.group);

      Promise.all([this.square.loadSurface(), this.square.showProps(renderer)]).catch((error) => {
        console.error("the square failed to load", error);
      });
    }
  }

  /** Whether the collisions of the whole map are loaded. */
  get isSolid(): boolean {
    return this.collisionTiles === this.manifest.tiles.length;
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

  static manifestUrl(mapId: string): string {
    return `${import.meta.env.BASE_URL}maps/${mapId}/manifest.json`;
  }

  static async load(renderer: WebGLRenderer, scene: Scene, mapId: string, settings: Settings): Promise<World> {
    const baseUrl = `${import.meta.env.BASE_URL}maps/${mapId}`;
    const response = await retry(() => fetch(World.manifestUrl(mapId)));

    if (!response.ok || !response.headers.get("content-type")?.includes("json")) {
      throw new Error(`map ${mapId} is not built, run "npm run map:build"`);
    }

    return new World(renderer, scene, baseUrl, await response.json(), settings);
  }

  async loadCollisions(start: Vector3): Promise<void> {
    await this.square?.loadCollision(this.collider);
    await this.streets.loadCollisions(this.collider);
    this.hall.addTo(this.collider);

    await this.collider.loadMap(this.manifest, this.pool, start, (done) => {
      this.collisionTiles = done;
    });

    await this.square?.shadeProps(this.collider);
  }

  update(viewpoint: Vector3): void {
    const { level } = this.settings;
    this.lod.distances = level.tileDistances;
    this.streets.reach = level.streetDistance;
    this.textures.update();
    this.tiles.update(viewpoint);
    this.streets.update(viewpoint);
    this.square?.update(viewpoint, level);
    this.hall.update(viewpoint, level.propDistance);
    this.sky.update(viewpoint);
  }
}
