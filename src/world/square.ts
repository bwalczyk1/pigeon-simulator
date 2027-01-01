import { Group, type InstancedMesh, Mesh, type Texture, Vector3, type WebGLRenderer } from "three";
import { drawShadowMask } from "../props/shadow-mask.ts";
import type { Collider } from "./collider.ts";
import type { GeometryPool } from "./geometry-pool.ts";
import { type MapTextures, textureSize } from "./map-textures.ts";
import { createPavingMaterial, NO_SHADOWS, SQUARE_SLAB } from "./paving-material.ts";
import type { SquareInfo } from "./tile-format.ts";
import { createTexturedGeometry } from "./tile-geometry.ts";

/** The open space of the map: a smooth paved surface in place of the scanned one. */
export class Square {
  readonly group = new Group();
  readonly info: SquareInfo;
  textureBytes = 0;
  private readonly pool: GeometryPool;
  private readonly textures: MapTextures;
  private readonly shadows: { value: Texture } = { value: NO_SHADOWS };

  constructor(info: SquareInfo, pool: GeometryPool, textures: MapTextures) {
    this.info = info;
    this.pool = pool;
    this.textures = textures;
  }

  async loadSurface(): Promise<void> {
    const { surface, texture, center, bounds, pavingAngle, rosettes } = this.info;
    const look = { bounds, angle: pavingAngle, slab: SQUARE_SLAB, rosette: rosettes[0] };
    const [decoded, map] = await Promise.all([this.pool.loadVisual(surface), this.textures.load([texture])]);
    const mesh = new Mesh(createTexturedGeometry(decoded), createPavingMaterial(look, map, this.shadows));
    mesh.position.set(center.x, 0, center.z);
    mesh.scale.set(...surface.steps!);
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    this.group.add(mesh);
    this.textureBytes = textureSize(map);
  }

  /** Lets our own models cast shadows on the paving. */
  castShadows(renderer: WebGLRenderer, meshes: InstancedMesh[]): void {
    this.shadows.value = drawShadowMask(renderer, meshes, this.info);
  }

  async loadCollision(collider: Collider): Promise<void> {
    const { surface, center } = this.info;
    collider.addSerialized(await this.pool.loadCollision(surface, "surface"), new Vector3(center.x, 0, center.z), "ground");
  }
}
