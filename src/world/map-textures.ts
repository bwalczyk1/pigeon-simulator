import type { CompressedTexture, WebGLRenderer } from "three";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { TextureUploader } from "./texture-uploader.ts";

const WORKERS = 3;

/** Downloads, transcodes and uploads the textures of a map without interrupting the game. */
export class MapTextures {
  private readonly loader: KTX2Loader;
  private readonly uploader: TextureUploader;
  private readonly baseUrl: string;

  constructor(renderer: WebGLRenderer, baseUrl: string) {
    this.baseUrl = baseUrl;
    this.uploader = new TextureUploader(renderer);

    this.loader = new KTX2Loader()
      .setTranscoderPath(`${import.meta.env.BASE_URL}basis/`)
      .setWorkerLimit(WORKERS)
      .detectSupport(renderer);
  }

  async load(file: string): Promise<CompressedTexture> {
    const texture = await this.loader.loadAsync(`${this.baseUrl}/${file}`);
    texture.anisotropy = 8;
    await this.uploader.add(texture);

    return texture;
  }

  /** Call once per frame. */
  update(): void {
    this.uploader.update();
  }
}

/** Bytes used on the graphics card. */
export function textureSize(texture: { mipmaps?: unknown[] | null } | null): number {
  const mipmaps = (texture?.mipmaps ?? []) as { data: { byteLength: number } }[];

  return mipmaps.reduce((sum, { data }) => sum + data.byteLength, 0);
}
