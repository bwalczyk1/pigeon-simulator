import type { CompressedTexture, WebGLRenderer } from "three";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { retry } from "./retry.ts";
import { halveTexture, isWhole, joinTexture, pictureSize } from "./split-texture.ts";
import { TextureUploader } from "./texture-uploader.ts";

const WORKERS = 3;

/** Downloads, transcodes and uploads the textures of a map without interrupting the game. */
export class MapTextures {
  private readonly loader: KTX2Loader;
  private readonly uploader: TextureUploader;
  private readonly baseUrl: string;
  private readonly maxSize: number;

  constructor(renderer: WebGLRenderer, baseUrl: string) {
    this.baseUrl = baseUrl;
    this.maxSize = renderer.capabilities.maxTextureSize;
    this.uploader = new TextureUploader(renderer);

    this.loader = new KTX2Loader()
      .setTranscoderPath(`${import.meta.env.BASE_URL}basis/`)
      .setWorkerLimit(WORKERS)
      .detectSupport(renderer);
  }

  /** Loads a picture that is stored in one file, or in two: without the second one it has half the size. */
  async load(files: readonly string[]): Promise<CompressedTexture> {
    const texture = await retry(async () => this.transcode(await this.download(files)));
    this.fit(texture);
    texture.anisotropy = 8;
    await this.uploader.add(texture);

    return texture;
  }

  /** Call once per frame. */
  update(): void {
    this.uploader.update();
  }

  private async download([first, second]: readonly string[]): Promise<ArrayBuffer> {
    const file = await this.fetchFile(first);

    if (isWhole(file)) {
      return file;
    }

    const { width, height } = pictureSize(file);

    // Nobody has to wait for a size that the graphics card cannot take.
    if (!second || Math.max(width, height) > this.maxSize) {
      return halveTexture(file);
    }

    return joinTexture(file, await this.fetchFile(second));
  }

  private async fetchFile(file: string): Promise<ArrayBuffer> {
    const response = await fetch(`${this.baseUrl}/${file}`);

    if (!response.ok) {
      throw new Error(`${file}: ${response.status}`);
    }

    return response.arrayBuffer();
  }

  private transcode(file: ArrayBuffer): Promise<CompressedTexture> {
    return new Promise((resolve, reject) => {
      this.loader.parse(file, resolve, reject);
    });
  }

  /** Leaves out the mipmaps that are too large for the graphics card, as on some phones. */
  private fit(texture: CompressedTexture): void {
    const mipmaps = texture.mipmaps as { width: number; height: number }[];
    const fitting = mipmaps.filter(({ width, height }) => Math.max(width, height) <= this.maxSize);

    if (fitting.length < mipmaps.length) {
      const [{ width, height }] = fitting;
      texture.mipmaps = fitting as typeof texture.mipmaps;
      Object.assign(texture.image as object, { width, height });
    }
  }
}

/** Bytes used on the graphics card. */
export function textureSize(texture: { userData: Record<string, unknown> } | null): number {
  return (texture?.userData.bytes as number | undefined) ?? 0;
}
