import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  Group,
  Mesh,
  type MeshBasicMaterial,
  SRGBColorSpace,
  type Vector3,
} from "three";
import type { GeometryPool } from "./geometry-pool.ts";
import { chooseLevel, distanceToTile, farLevel, type LodSettings } from "./lod.ts";
import { createMapMaterial } from "./map-material.ts";
import { type MapTextures, textureSize } from "./map-textures.ts";
import { Openings } from "./opening.ts";
import { NEXT_CHANCE } from "./retry.ts";
import { type MapManifest, POSITION_STEP, type TileInfo } from "./tile-format.ts";
import { createTexturedGeometry, createTileGeometry } from "./tile-geometry.ts";

const MAX_PARALLEL_LOADS = 3;
/** Rounds in which the directions of a surface are smoothed, by level: the finer, the shorter are the ways to a neighbour. */
const SOFTNESS = [4, 3, 1];

export const SRGB_TO_LINEAR = Uint16Array.from({ length: 256 }, (_, value) => {
  const c = value / 255;

  return Math.round((c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4) * 65535);
});

interface TileState {
  info: TileInfo;
  distance: number;
  wanted: number;
  shown: number;
  loading: boolean;
  /** Levels that could not be loaded, with the time in milliseconds at which they get another chance. */
  failed: Map<number, number>;
  mesh?: Mesh;
}

const hasFailed = ({ failed }: TileState, level: number) => (failed.get(level) ?? 0) > performance.now();

/** Keeps every tile at the level of detail that suits its distance from the camera. */
export class TileStreamer {
  readonly group = new Group();
  textureBytes = 0;
  private readonly tiles: TileState[];
  private readonly textures: MapTextures;
  private readonly manifest: MapManifest;
  private readonly pool: GeometryPool;
  private readonly settings: LodSettings;
  private readonly openings: Openings;
  private readonly isSnowy: boolean;
  private loads = 0;

  /** `isSnowy` for a map that always lies in the snow, which needs to know where a surface looks up on the whole. */
  constructor(textures: MapTextures, manifest: MapManifest, pool: GeometryPool, settings: LodSettings, openings: Openings, isSnowy = false) {
    this.isSnowy = isSnowy;
    this.openings = openings;
    this.textures = textures;
    this.manifest = manifest;
    this.pool = pool;
    this.settings = settings;

    const far = farLevel(settings);
    this.tiles = manifest.tiles.map((info) => ({
      info,
      distance: 0,
      wanted: far,
      shown: -1,
      loading: false,
      failed: new Map<number, number>(),
    }));

    this.group.add(this.createWarmUpMesh(null), this.createWarmUpMesh(new Openings([])));
  }

  /** Share of tiles that already show the level they should, 0..1. */
  get progress(): number {
    return this.tiles.filter((tile) => tile.shown === tile.wanted).length / this.tiles.length;
  }

  get levels(): number[] {
    return this.tiles.map((tile) => tile.shown);
  }

  update(viewpoint: Vector3): void {
    for (const tile of this.tiles) {
      tile.distance = distanceToTile(tile.info, this.manifest.tileSize, viewpoint);
      const current = tile.shown < 0 ? farLevel(this.settings) : tile.shown;
      tile.wanted = chooseLevel(tile.distance, current, this.settings);

      while (hasFailed(tile, tile.wanted) && tile.wanted < farLevel(this.settings)) {
        tile.wanted++;
      }
    }

    const queue = this.tiles
      .filter((tile) => !tile.loading && tile.shown !== tile.wanted && !hasFailed(tile, tile.wanted))
      .sort((a, b) => Number(a.shown >= 0) - Number(b.shown >= 0) || a.distance - b.distance);

    for (const tile of queue.slice(0, MAX_PARALLEL_LOADS - this.loads)) {
      const far = farLevel(this.settings);
      // An empty spot is filled with the light far level first.
      void this.load(tile, tile.shown < 0 && !hasFailed(tile, far) ? far : tile.wanted);
    }
  }

  private async load(tile: TileState, level: number): Promise<void> {
    tile.loading = true;
    this.loads++;

    try {
      const mesh =
        level < farLevel(this.settings) ? await this.loadTextured(tile.info, level) : await this.loadColored(tile.info);

      this.replace(tile, mesh);
      tile.shown = level;
    } catch (error) {
      console.error(`tile ${tile.info.key} level ${level} failed to load`, error);
      tile.failed.set(level, performance.now() + NEXT_CHANCE);
    } finally {
      tile.loading = false;
      this.loads--;
    }
  }

  private async loadTextured(info: TileInfo, level: number): Promise<Mesh> {
    const source = info.textured[level];

    const [geometry, textures] = await Promise.all([
      this.pool.loadLayers(source.layers, this.isSnowy ? SOFTNESS[level] : undefined),
      Promise.all(source.groups.map((group) => this.textures.load(group.texture))),
    ]);

    const buffer = createTexturedGeometry(geometry);

    const openings = this.openingsIn(info);

    const materials = source.groups.map((group, index) => {
      buffer.addGroup(group.start, group.count, index);

      return createMapMaterial({ map: textures[index] }, { openings, isSoft: this.isSnowy });
    });

    return this.createMesh(info, buffer, materials);
  }

  private async loadColored(info: TileInfo): Promise<Mesh> {
    const geometry = await this.pool.loadVisual(info.colored, this.isSnowy ? SOFTNESS[2] : undefined);
    const bytes = new Uint8Array(geometry.vertices);
    const colors = new Uint16Array(info.colored.vertices * 3);

    for (let vertex = 0; vertex < info.colored.vertices; vertex++) {
      for (let channel = 0; channel < 3; channel++) {
        colors[vertex * 3 + channel] = SRGB_TO_LINEAR[bytes[vertex * 12 + 8 + channel]];
      }
    }

    const buffer = createTileGeometry(geometry);
    buffer.setAttribute("color", new BufferAttribute(colors, 3, true));

    return this.createMesh(info, buffer, createMapMaterial({ vertexColors: true }, { openings: this.openingsIn(info), isSoft: this.isSnowy }));
  }

  private openingsIn({ center }: TileInfo): Openings | null {
    // Roofs and trees of a tile reach a little beyond its square.
    return this.openings.within(center.x, center.z, this.manifest.tileSize / 2 + 5);
  }

  /**
   * An invisible triangle that uses a shader of textured tiles from the first frame on. Preparing a shader
   * stops drawing for about a second, which must not happen when the first tile gets its textures.
   */
  private createWarmUpMesh(openings: Openings | null): Mesh {
    const map = new DataTexture(new Uint8Array(4), 1, 1);
    map.colorSpace = SRGBColorSpace;
    map.needsUpdate = true;

    const normals = this.isSnowy ? new Int8Array(3 * 4) : undefined;
    const geometry = createTexturedGeometry({ vertices: new ArrayBuffer(3 * 12), indices: new Uint32Array(3), normals });

    const mesh = new Mesh(geometry, createMapMaterial({ map }, { openings, isSoft: this.isSnowy }));
    mesh.frustumCulled = false;

    return mesh;
  }

  private createMesh(info: TileInfo, geometry: BufferGeometry, material: MeshBasicMaterial | MeshBasicMaterial[]): Mesh {
    const mesh = new Mesh(geometry, material);
    mesh.name = info.key;
    mesh.scale.setScalar(POSITION_STEP);
    mesh.position.set(info.center.x, info.center.y ?? 0, info.center.z);
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();

    return mesh;
  }

  private replace(tile: TileState, mesh: Mesh): void {
    if (tile.mesh) {
      this.group.remove(tile.mesh);
      tile.mesh.geometry.dispose();

      for (const material of [tile.mesh.material].flat() as MeshBasicMaterial[]) {
        this.textureBytes -= textureSize(material.map);
        material.map?.dispose();
        material.dispose();
      }
    }

    for (const material of [mesh.material].flat() as MeshBasicMaterial[]) {
      this.textureBytes += textureSize(material.map);
    }

    tile.mesh = mesh;
    this.group.add(mesh);
  }
}
