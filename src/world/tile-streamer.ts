import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  Group,
  Mesh,
  type MeshBasicMaterial,
  SRGBColorSpace,
  type Texture,
  type Vector3,
  type WebGLRenderer,
} from "three";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import type { DecodedGeometry } from "./geometry-decoder.ts";
import type { GeometryPool } from "./geometry-pool.ts";
import { chooseLevel, distanceToTile, farLevel, type LodSettings } from "./lod.ts";
import { createMapMaterial } from "./map-material.ts";
import { TextureUploader } from "./texture-uploader.ts";
import { type MapManifest, POSITION_STEP, type TileInfo } from "./tile-format.ts";

const MAX_PARALLEL_LOADS = 3;

const SRGB_TO_LINEAR = Uint16Array.from({ length: 256 }, (_, value) => {
  const c = value / 255;

  return Math.round((c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4) * 65535);
});

interface TileState {
  info: TileInfo;
  distance: number;
  wanted: number;
  shown: number;
  loading: boolean;
  /** Levels that could not be loaded; the next coarser one is used instead. */
  failed: Set<number>;
  mesh?: Mesh;
}

/** Keeps every tile at the level of detail that suits its distance from the camera. */
export class TileStreamer {
  readonly group = new Group();
  textureBytes = 0;
  private readonly tiles: TileState[];
  private readonly ktx2: KTX2Loader;
  private readonly uploader: TextureUploader;
  private readonly baseUrl: string;
  private readonly manifest: MapManifest;
  private readonly pool: GeometryPool;
  private readonly settings: LodSettings;
  private loads = 0;

  constructor(
    renderer: WebGLRenderer,
    baseUrl: string,
    manifest: MapManifest,
    pool: GeometryPool,
    settings: LodSettings,
  ) {
    this.uploader = new TextureUploader(renderer);
    this.baseUrl = baseUrl;
    this.manifest = manifest;
    this.pool = pool;
    this.settings = settings;
    this.ktx2 = new KTX2Loader().setTranscoderPath("/basis/").setWorkerLimit(3).detectSupport(renderer);

    const far = farLevel(settings);
    this.tiles = manifest.tiles.map((info) => ({
      info,
      distance: 0,
      wanted: far,
      shown: -1,
      loading: false,
      failed: new Set<number>(),
    }));

    this.group.add(this.createWarmUpMesh());
  }

  /** Share of tiles that already show the level they should, 0..1. */
  get progress(): number {
    return this.tiles.filter((tile) => tile.shown === tile.wanted).length / this.tiles.length;
  }

  get levels(): number[] {
    return this.tiles.map((tile) => tile.shown);
  }

  update(viewpoint: Vector3): void {
    this.uploader.update();

    for (const tile of this.tiles) {
      tile.distance = distanceToTile(tile.info, this.manifest.tileSize, viewpoint);
      const current = tile.shown < 0 ? farLevel(this.settings) : tile.shown;
      tile.wanted = chooseLevel(tile.distance, current, this.settings);

      while (tile.failed.has(tile.wanted) && tile.wanted < farLevel(this.settings)) {
        tile.wanted++;
      }
    }

    const queue = this.tiles
      .filter((tile) => !tile.loading && tile.shown !== tile.wanted && !tile.failed.has(tile.wanted))
      .sort((a, b) => Number(a.shown >= 0) - Number(b.shown >= 0) || a.distance - b.distance);

    for (const tile of queue.slice(0, MAX_PARALLEL_LOADS - this.loads)) {
      // An empty spot is filled with the light far level first.
      void this.load(tile, tile.shown < 0 ? farLevel(this.settings) : tile.wanted);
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
      tile.failed.add(level);
    } finally {
      tile.loading = false;
      this.loads--;
    }
  }

  private async loadTextured(info: TileInfo, level: number): Promise<Mesh> {
    const source = info.textured[level];

    const [geometry, textures] = await Promise.all([
      this.pool.loadVisual(source),
      Promise.all(source.groups.map((group) => this.loadTexture(group.texture))),
    ]);

    const buffer = this.createGeometry(geometry);
    buffer.setAttribute("uv", this.attribute(new Uint16Array(geometry.vertices), 2, 4));

    const materials = source.groups.map((group, index) => {
      buffer.addGroup(group.start, group.count, index);

      return createMapMaterial({ map: textures[index] });
    });

    return this.createMesh(info, buffer, materials);
  }

  private async loadColored(info: TileInfo): Promise<Mesh> {
    const geometry = await this.pool.loadVisual(info.colored);
    const bytes = new Uint8Array(geometry.vertices);
    const colors = new Uint16Array(info.colored.vertices * 3);

    for (let vertex = 0; vertex < info.colored.vertices; vertex++) {
      for (let channel = 0; channel < 3; channel++) {
        colors[vertex * 3 + channel] = SRGB_TO_LINEAR[bytes[vertex * 12 + 8 + channel]];
      }
    }

    const buffer = this.createGeometry(geometry);
    buffer.setAttribute("color", new BufferAttribute(colors, 3, true));

    return this.createMesh(info, buffer, createMapMaterial({ vertexColors: true }));
  }

  private async loadTexture(file: string): Promise<Texture> {
    const texture = await this.ktx2.loadAsync(`${this.baseUrl}/${file}`);
    texture.anisotropy = 8;
    await this.uploader.add(texture);

    return texture;
  }

  /** Copies one attribute out of the packed 12-byte vertices (six 16-bit values each). */
  private attribute(packed: Uint16Array, size: number, offset: number): BufferAttribute {
    const values = new Uint16Array((packed.length / 6) * size);

    for (let vertex = 0; vertex < packed.length / 6; vertex++) {
      for (let item = 0; item < size; item++) {
        values[vertex * size + item] = packed[vertex * 6 + offset + item];
      }
    }

    return new BufferAttribute(values, size, true);
  }

  private createGeometry({ vertices, indices }: DecodedGeometry): BufferGeometry {
    const packed = new Int16Array(vertices);
    const positions = new Int16Array((packed.length / 6) * 4);

    for (let vertex = 0; vertex < packed.length / 6; vertex++) {
      positions[vertex * 4] = packed[vertex * 6];
      positions[vertex * 4 + 1] = packed[vertex * 6 + 1];
      positions[vertex * 4 + 2] = packed[vertex * 6 + 2];
    }

    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(positions, 4));
    geometry.setIndex(new BufferAttribute(indices, 1));
    geometry.computeBoundingSphere();

    return geometry;
  }

  /**
   * An invisible triangle that uses the shader of textured tiles from the first frame on. Preparing a shader
   * stops drawing for about a second, which must not happen when the first tile gets its textures.
   */
  private createWarmUpMesh(): Mesh {
    const map = new DataTexture(new Uint8Array(4), 1, 1);
    map.colorSpace = SRGBColorSpace;
    map.needsUpdate = true;

    const geometry = this.createGeometry({ vertices: new ArrayBuffer(3 * 12), indices: new Uint32Array(3) });
    geometry.setAttribute("uv", new BufferAttribute(new Uint16Array(3 * 2), 2, true));

    const mesh = new Mesh(geometry, createMapMaterial({ map }));
    mesh.frustumCulled = false;

    return mesh;
  }

  private createMesh(info: TileInfo, geometry: BufferGeometry, material: MeshBasicMaterial | MeshBasicMaterial[]): Mesh {
    const mesh = new Mesh(geometry, material);
    mesh.name = info.key;
    mesh.scale.setScalar(POSITION_STEP);
    mesh.position.set(info.center.x, 0, info.center.z);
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

function textureSize(texture: Texture | null): number {
  const mipmaps = (texture?.mipmaps ?? []) as { data: { byteLength: number } }[];

  return mipmaps.reduce((sum, { data }) => sum + data.byteLength, 0);
}
