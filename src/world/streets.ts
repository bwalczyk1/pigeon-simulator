import { Group, Mesh, Vector3 } from "three";
import type { Collider } from "./collider.ts";
import type { GeometryPool } from "./geometry-pool.ts";
import { type MapTextures, textureSize } from "./map-textures.ts";
import { createPavingMaterial, NO_SHADOWS, STREET_SLAB } from "./paving-material.ts";
import { type MapManifest, POSITION_STEP } from "./tile-format.ts";
import { createTexturedGeometry } from "./tile-geometry.ts";

/** Smooth surfaces of all streets, which replace the scanned ones with their melted cars and people. */
export class Streets {
  readonly group = new Group();
  textureBytes = 0;
  private readonly manifest: MapManifest;
  private readonly pool: GeometryPool;
  private readonly textures: MapTextures;

  constructor(manifest: MapManifest, pool: GeometryPool, textures: MapTextures) {
    this.manifest = manifest;
    this.pool = pool;
    this.textures = textures;
  }

  /** Loads the surfaces one after another, the ones closest to `start` first. */
  async load(start: Vector3): Promise<void> {
    const half = this.manifest.tileSize / 2;
    const angle = this.manifest.square?.pavingAngle ?? 0;

    for (const { center, street } of this.byDistance(start)) {
      const [decoded, map] = await Promise.all([this.pool.loadVisual(street.surface), this.textures.load(street.texture)]);

      const bounds = {
        minX: center.x - half,
        maxX: center.x + half,
        minZ: center.z - half,
        maxZ: center.z + half,
      };

      const material = createPavingMaterial({ bounds, angle, slab: STREET_SLAB }, map, { value: NO_SHADOWS });
      const mesh = new Mesh(createTexturedGeometry(decoded), material);
      mesh.position.set(center.x, 0, center.z);
      mesh.scale.setScalar(POSITION_STEP);
      mesh.updateMatrix();
      mesh.matrixAutoUpdate = false;
      this.group.add(mesh);
      this.textureBytes += textureSize(map);
    }
  }

  async loadCollisions(collider: Collider, start: Vector3): Promise<void> {
    await Promise.all(
      this.byDistance(start).map(async ({ center, street }) => {
        collider.addSerialized(await this.pool.loadCollision(street.surface, "surface"), new Vector3(center.x, 0, center.z));
      }),
    );
  }

  private byDistance(start: Vector3) {
    const distance = ({ center }: { center: { x: number; z: number } }) =>
      Math.hypot(center.x - start.x, center.z - start.z);

    return this.manifest.tiles
      .flatMap(({ center, street }) => (street ? [{ center, street }] : []))
      .sort((a, b) => distance(a) - distance(b));
  }
}
