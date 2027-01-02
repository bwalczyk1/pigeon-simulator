import { DirectionalLight, HemisphereLight, type Scene, type Vector3, type WebGLRenderer } from "three";
import type { Target } from "../life/score.ts";
import type { Landmark, MapPlan } from "../maps/map-plan.ts";
import { Beach } from "../props/beach.ts";
import { WoodenPier } from "../props/pier.ts";
import type { FlightArea } from "../pigeon/pigeon-body.ts";
import type { Settings } from "../settings.ts";
import { Breeze, type Updraft } from "./breeze.ts";
import { Collider } from "./collider.ts";
import { Furniture } from "./furniture.ts";
import { GeometryPool } from "./geometry-pool.ts";
import type { LodSettings } from "./lod.ts";
import { MAP_LOOK } from "./map-material.ts";
import { MapTextures } from "./map-textures.ts";
import { Openings } from "./opening.ts";
import type { PropLayout } from "./prop-layout.ts";
import { type LightSource, drawLampLights, LAMP_COLOR } from "./lamp-lights.ts";
import { retry } from "./retry.ts";
import { SEASON } from "./season.ts";
import { Shore } from "./shore.ts";
import { Sky } from "./sky.ts";
import { SlopeWind } from "./slope-wind.ts";
import { Snowfall } from "./snowfall.ts";
import { Square } from "./square.ts";
import { Streets } from "./streets.ts";
import { pointSun, SUN_DIRECTION } from "./sun.ts";
import { Terrain } from "./terrain.ts";
import type { MapManifest } from "./tile-format.ts";
import { TileStreamer } from "./tile-streamer.ts";
import { Water } from "./water.ts";

/** Lights for our own models: the sun, and the sky with what the ground gives back. */
const LIGHTS: Record<"day" | "evening" | "winterDay", { sun: [color: string, intensity: number]; sky: [above: string, below: string, intensity: number] }> = {
  day: { sun: ["#fff4e0", 2.2], sky: ["#dfeaff", "#b9b0a4", 1.6] },
  evening: { sun: ["#8ea3e6", 0.55], sky: ["#7f92d8", "#5b5f94", 1.05] },
  // The snow gives a lot of light back.
  winterDay: { sun: ["#fff6ea", 2.1], sky: ["#e2edff", "#cfd9ea", 1.75] },
};

/** Share of the flakes that fall on a bright winter day. */
const SINGLE_FLAKES = 0.22;

/** Everything static: the scanned city, the sky and collisions. */
export class World {
  readonly plan: MapPlan;
  readonly collider: Collider;
  readonly tiles: TileStreamer;
  readonly square: Square | null;
  readonly streets: Streets;
  readonly furniture: Furniture;
  readonly shore: Shore | null;
  /** The ground beyond the tiles, where more than haze can be seen there. */
  readonly terrain: Terrain | null;
  /** Where the wind carries birds up. */
  readonly updraft: Updraft | null;
  private readonly water: Water | null;
  private readonly breeze: Breeze | null;
  private readonly landmarks: Landmark[];
  readonly manifest: MapManifest;
  collisionTiles = 0;
  /** Lights only our own models; the scanned map is unlit. */
  private readonly sun = new DirectionalLight();
  private readonly skylight = new HemisphereLight();
  private readonly snowfall: Snowfall;
  private readonly sky: Sky;
  private readonly pool: GeometryPool;
  private readonly textures: MapTextures;
  private readonly settings: Settings;
  private readonly renderer: WebGLRenderer;
  private readonly lod: LodSettings;

  private constructor(
    renderer: WebGLRenderer,
    scene: Scene,
    baseUrl: string,
    plan: MapPlan,
    manifest: MapManifest,
    settings: Settings,
    terrain: Terrain | null,
  ) {
    const openings = new Openings(plan.openings);
    pointSun(manifest.sun);
    this.plan = plan;
    MAP_LOOK.exposure.value = plan.exposure;
    this.collider = new Collider(openings);
    this.manifest = manifest;
    this.renderer = renderer;
    this.settings = settings;
    this.lod = { distances: settings.level.tileDistances, hysteresis: 20 };
    this.pool = new GeometryPool(baseUrl);
    this.textures = new MapTextures(renderer, baseUrl);
    this.tiles = new TileStreamer(this.textures, manifest, this.pool, this.lod, openings, plan.season === "winter");
    this.square = manifest.square ? new Square(manifest.square, this.pool, this.textures) : null;
    this.furniture = new Furniture(plan, `${baseUrl}/${manifest.props ?? manifest.square?.props}`);
    this.streets = new Streets(manifest, this.pool, this.textures, plan.paving);
    this.shore = manifest.shore ? new Shore(manifest.shore) : null;
    this.water = this.shore && new Water(this.shore);
    this.terrain = terrain;
    this.updraft = this.shore ?? (terrain && plan.wind ? new SlopeWind(terrain, plan.wind) : null);
    this.breeze = this.updraft && new Breeze(this.updraft);
    this.landmarks = plan.createLandmarks(manifest, this.shore);
    this.snowfall = new Snowfall(this.landmarks.flatMap(({ roofs = [] }) => roofs));
    this.sky = new Sky(scene, plan.haze, terrain !== null);
    this.sun.position.copy(SUN_DIRECTION);
    scene.add(this.tiles.group, this.streets.group, this.furniture.group, ...this.landmarks.map(({ group }) => group));
    scene.add(this.sun, this.skylight, this.snowfall.points);
    this.christmas = settings.get("christmas");

    if (this.water) {
      scene.add(this.water.group);
    }

    if (this.breeze) {
      scene.add(this.breeze.mesh);
    }

    if (terrain) {
      scene.add(terrain.group);
    }

    if (this.square) {
      scene.add(this.square.group);
    }

    Promise.all([this.square?.loadSurface(), this.furniture.show()])
      .then(([, meshes]) => this.square?.castShadows(renderer, meshes))
      .catch((error) => console.error("the square failed to load", error));
  }

  /** Switches between the day of the photographs and the evening before Christmas, where the map has one. */
  set christmas(isWanted: boolean) {
    const { season } = this.plan;
    const isEvening = isWanted && season === "choice";
    const look = isEvening ? "evening" : season === "winter" ? "winterDay" : "day";
    const { sun, sky } = LIGHTS[look];
    SEASON.winter.value = Number(look !== "day");
    SEASON.evening.value = Number(isEvening);
    this.sun.color.set(sun[0]);
    this.sun.intensity = sun[1];
    this.skylight.color.set(sky[0]);
    this.skylight.groundColor.set(sky[1]);
    this.skylight.intensity = sky[2];
    this.sky.look = look;
    this.snowfall.points.visible = look !== "day";
    this.furniture.christmas = isEvening;
  }

  /** What of the landmarks was hit from above. */
  targetAt(x: number, z: number): Target | null {
    for (const landmark of this.landmarks) {
      const target = landmark.targetAt?.(x, z);

      if (target) {
        return target;
      }
    }

    return null;
  }

  /** The longest pier, if there is one. */
  get pier(): WoodenPier | null {
    return this.landmarks.find((landmark) => landmark instanceof WoodenPier) ?? null;
  }

  /** What stands and lies on the sand, if there is any. */
  get beach(): Beach | null {
    return this.landmarks.find((landmark) => landmark instanceof Beach) ?? null;
  }

  /** Metres up to which anything can be seen. */
  get farthest(): number {
    return Math.max(2000, this.plan.haze?.[1] ?? 0);
  }

  /** Whether the collisions of the whole map are loaded. */
  get isSolid(): boolean {
    return this.collisionTiles === this.manifest.tiles.length;
  }

  /** Horizontal extent of the map in metres. */
  get area(): FlightArea {
    if (this.plan.area) {
      return this.plan.area;
    }

    const half = this.manifest.tileSize / 2;
    const xs = this.manifest.tiles.map((tile) => tile.center.x);
    const zs = this.manifest.tiles.map((tile) => tile.center.z);

    return {
      minX: Math.min(...xs) - half,
      maxX: Math.max(...xs) + half,
      minZ: Math.min(...zs) - half,
      maxZ: Math.max(...zs) + half,
      // Beyond the others there is solid ground, too.
      parts: this.terrain ? xs.map((x, i) => ({ minX: x - half, maxX: x + half, minZ: zs[i] - half, maxZ: zs[i] + half })) : undefined,
    };
  }

  /** Everything that lights up its surroundings in the evening. */
  private lightSources({ lamps, streetLamps }: PropLayout): LightSource[] {
    return [
      ...lamps.map(({ x, z }) => ({ x, z, reach: 15, color: LAMP_COLOR })),
      ...streetLamps.map(({ x, z }) => ({ x, z, reach: 11, color: LAMP_COLOR })),
      ...(this.furniture.market?.lights ?? []),
      ...this.landmarks.flatMap(({ lights = [] }) => lights),
    ];
  }

  static manifestUrl(mapId: string): string {
    return `${import.meta.env.BASE_URL}maps/${mapId}/manifest.json`;
  }

  static async load(renderer: WebGLRenderer, scene: Scene, plan: MapPlan, settings: Settings): Promise<World> {
    const baseUrl = `${import.meta.env.BASE_URL}maps/${plan.id}`;
    const response = await retry(() => fetch(World.manifestUrl(plan.id)));

    if (!response.ok || !response.headers.get("content-type")?.includes("json")) {
      throw new Error(`map ${plan.id} is not built, run "npm run map:build"`);
    }

    const manifest = (await response.json()) as MapManifest;

    return new World(renderer, scene, baseUrl, plan, manifest, settings, manifest.terrain ? await Terrain.load(baseUrl, manifest, plan.season === "winter") : null);
  }

  async loadCollisions(start: Vector3): Promise<void> {
    await this.square?.loadCollision(this.collider);
    await this.furniture.loadCollision(this.collider);
    drawLampLights(this.renderer, this.lightSources(await this.furniture.layout), this.area);
    await this.streets.loadCollisions(this.collider);

    this.collider.sky = Math.max(this.collider.sky, ...this.manifest.tiles.map(({ maxY }) => maxY + 20));
    this.water?.addTo(this.collider);
    this.terrain?.addTo(this.collider);

    for (const landmark of this.landmarks) {
      landmark.addTo(this.collider);
    }

    await this.collider.loadMap(this.manifest, this.pool, start, (done) => {
      this.collisionTiles = done;
    });

    await this.furniture.shade(this.collider);
  }

  /** Nothing moves by itself when `dt` is 0. */
  update(viewpoint: Vector3, pictureHeight: number, dt: number): void {
    const { level } = this.settings;
    SEASON.time.value = (SEASON.time.value + dt) % 3600;
    this.snowfall.update(viewpoint, level.flakes * (this.plan.season === "winter" ? SINGLE_FLAKES : 1), pictureHeight);
    this.breeze?.update(viewpoint, dt);
    this.lod.distances = level.tileDistances;
    this.streets.reach = level.streetDistance;
    this.textures.update();
    this.tiles.update(viewpoint);
    this.streets.update(viewpoint);
    this.furniture.update(viewpoint, level);

    for (const landmark of this.landmarks) {
      landmark.update?.(viewpoint, level);
    }

    this.sky.update(viewpoint);
  }
}
