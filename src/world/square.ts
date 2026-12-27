import { Group, Mesh, type Texture, Vector3, type WebGLRenderer } from "three";
import type { PropReach } from "../props/prop-set.ts";
import { ChristmasMarket } from "../props/christmas-market.ts";
import { Props, sunlightTest } from "../props/props.ts";
import { drawShadowMask } from "../props/shadow-mask.ts";
import { isRealCar } from "../props/szczepanski-square.ts";
import type { Collider } from "./collider.ts";
import type { GeometryPool } from "./geometry-pool.ts";
import { type MapTextures, textureSize } from "./map-textures.ts";
import type { PropLayout } from "./prop-layout.ts";
import { createPavingMaterial, NO_SHADOWS, SQUARE_SLAB } from "./paving-material.ts";
import { retry } from "./retry.ts";
import type { SquareInfo } from "./tile-format.ts";
import { createTexturedGeometry } from "./tile-geometry.ts";

/** The open space of the map: a smooth paved surface in place of the scanned one, with our own models on it. */
export class Square {
  readonly group = new Group();
  readonly info: SquareInfo;
  /** Where our models stand. */
  readonly layout: Promise<PropLayout>;
  textureBytes = 0;
  private readonly baseUrl: string;
  private readonly pool: GeometryPool;
  private readonly textures: MapTextures;
  private readonly shadows: { value: Texture } = { value: NO_SHADOWS };
  private readonly props: Promise<Props>;
  private shown: Props | null = null;
  /** Known as soon as the height of the paving is. */
  market: ChristmasMarket | null = null;
  private isWinter = false;

  constructor(info: SquareInfo, baseUrl: string, pool: GeometryPool, textures: MapTextures) {
    this.info = info;
    this.baseUrl = baseUrl;
    this.pool = pool;
    this.textures = textures;
    this.layout = this.loadLayout();
    this.props = this.layout.then((layout) => new Props(layout));
  }

  async loadSurface(): Promise<void> {
    const { surface, texture, center, bounds, pavingAngle, rosettes } = this.info;
    const look = { bounds, angle: pavingAngle, slab: SQUARE_SLAB, rosette: rosettes[0] };
    const [decoded, map] = await Promise.all([this.pool.loadVisual(surface), this.textures.load(texture)]);
    const mesh = new Mesh(createTexturedGeometry(decoded), createPavingMaterial(look, map, this.shadows));
    mesh.position.set(center.x, 0, center.z);
    mesh.scale.set(...surface.steps!);
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    this.group.add(mesh);
    this.textureBytes = textureSize(map);
  }

  async showProps(renderer: WebGLRenderer): Promise<void> {
    const props = await this.props;
    this.shadows.value = drawShadowMask(renderer, props.meshes, this.info);
    this.group.add(props.group);
    this.shown = props;
  }

  set winter(isWinter: boolean) {
    this.isWinter = isWinter;
    this.shown?.recolor();

    if (this.market) {
      this.market.open = isWinter;
    }
  }

  update(viewpoint: Vector3, reach: PropReach): void {
    this.shown?.update(viewpoint, reach);
    this.market?.update(viewpoint, reach);
  }

  async loadCollision(collider: Collider): Promise<void> {
    const { surface, center } = this.info;
    const [data, props] = await Promise.all([this.pool.loadCollision(surface, "surface"), this.props]);
    collider.addSerialized(data, new Vector3(center.x, 0, center.z), "ground");
    props.addTo(collider);
    this.market = new ChristmasMarket(await this.layout, (x, z) => collider.groundBelow(new Vector3(x, 60, z), 100)?.point.y ?? 1);
    this.market.addTo(collider);
    this.market.open = this.isWinter;
    this.group.add(this.market.group);
  }

  /** Call when the buildings can be hit by rays. */
  async shadeProps(collider: Collider): Promise<void> {
    (await this.props).shade(sunlightTest(collider));
  }

  private loadLayout(): Promise<PropLayout> {
    return retry(async () => {
      const response = await fetch(`${this.baseUrl}/${this.info.props}`);

      if (!response.ok) {
        throw new Error(`${this.info.props}: ${response.status}`);
      }

      const layout = (await response.json()) as PropLayout;

      return { ...layout, cars: layout.cars.filter(isRealCar) };
    });
  }
}
