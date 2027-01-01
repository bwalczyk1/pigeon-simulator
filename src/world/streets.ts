import { Group, Mesh, Vector3 } from "three";
import type { MapPlan } from "../maps/map-plan.ts";
import type { Collider } from "./collider.ts";
import type { GeometryPool } from "./geometry-pool.ts";
import { type MapTextures, textureSize } from "./map-textures.ts";
import { createPavingMaterial, GRAINS, NO_SHADOWS, type PavingLook, STREET_SLAB } from "./paving-material.ts";
import { NEXT_CHANCE } from "./retry.ts";
import { type MapManifest, POSITION_STEP, type TileCenter, type TileInfo } from "./tile-format.ts";
import { createTexturedGeometry } from "./tile-geometry.ts";

type StreetTile = { center: TileCenter; street: NonNullable<TileInfo["street"]> };

/** Smooth surfaces of all streets, which replace the scanned ones with their melted cars and people. */
export class Streets {
  readonly group = new Group();
  textureBytes = 0;
  /** Streets are loaded when the viewer comes this close to their tile. */
  reach = Infinity;
  private readonly manifest: MapManifest;
  private readonly pool: GeometryPool;
  private readonly textures: MapTextures;
  private readonly tiles: StreetTile[];
  /** Tiles whose surface is not drawn yet. */
  private readonly missing: StreetTile[];
  private readonly slab: PavingLook["slab"];
  private loading = false;

  constructor(manifest: MapManifest, pool: GeometryPool, textures: MapTextures, paving: MapPlan["paving"] = "slabs") {
    this.slab = paving === "slabs" ? STREET_SLAB : GRAINS;
    this.manifest = manifest;
    this.pool = pool;
    this.textures = textures;
    this.tiles = [...manifest.tiles, ...(manifest.cleared ?? [])].flatMap(({ center, street }) => (street ? [{ center, street }] : []));
    this.missing = [...this.tiles];
  }

  /** Loads the nearest missing street, one at a time. */
  update(viewpoint: { x: number; z: number }): void {
    if (this.loading || this.missing.length === 0) {
      return;
    }

    this.missing.sort((a, b) => this.distance(a, viewpoint) - this.distance(b, viewpoint));

    if (this.distance(this.missing[0], viewpoint) < this.reach) {
      this.loading = true;
      const tile = this.missing.shift()!;

      this.load(tile)
        .catch((error) => {
          console.error("a street failed to load", error);
          setTimeout(() => this.missing.push(tile), NEXT_CHANCE);
        })
        .finally(() => {
          this.loading = false;
        });
    }
  }

  async loadCollisions(collider: Collider): Promise<void> {
    await Promise.all(
      this.tiles.map(async ({ center, street }) => {
        const data = await this.pool.loadCollision(street.surface, "surface");
        collider.addSerialized(data, new Vector3(center.x, center.y ?? 0, center.z), "ground");
      }),
    );
  }

  /** Metres to the edge of a tile. */
  private distance({ center }: StreetTile, { x, z }: { x: number; z: number }): number {
    const half = this.manifest.tileSize / 2;

    return Math.hypot(Math.max(0, Math.abs(x - center.x) - half), Math.max(0, Math.abs(z - center.z) - half));
  }

  private async load({ center, street }: StreetTile): Promise<void> {
    const half = this.manifest.tileSize / 2;
    const angle = this.manifest.square?.pavingAngle ?? 0;
    const [decoded, map] = await Promise.all([this.pool.loadVisual(street.surface), this.textures.load([street.texture])]);

    const bounds = {
      minX: center.x - half,
      maxX: center.x + half,
      minZ: center.z - half,
      maxZ: center.z + half,
    };

    const material = createPavingMaterial({ bounds, angle, slab: this.slab }, map, { value: NO_SHADOWS });
    const mesh = new Mesh(createTexturedGeometry(decoded), material);
    mesh.position.set(center.x, center.y ?? 0, center.z);
    mesh.scale.setScalar(POSITION_STEP);
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    this.group.add(mesh);
    this.textureBytes += textureSize(map);
  }
}
