import { type CompressedTexture, RGBAFormat, SRGBColorSpace, type WebGLRenderer, WebGLUtils } from "three";

/**
 * Data sent to the graphics card in one frame. A whole 8192 px texture at once stops drawing for about a second,
 * and 4 MB already drops a frame.
 */
const BYTES_PER_FRAME = 2 * 1024 * 1024;

/** All formats the KTX2 transcoder produces use blocks of 4x4 pixels. */
const BLOCK = 4;

interface Mipmap {
  data: Uint8Array;
  width: number;
  height: number;
}

export interface TextureStrip extends Mipmap {
  level: number;
  y: number;
}

/** Cuts block-compressed mipmaps into full-width strips of at most `maxBytes` (but at least one row of blocks). */
export function cutIntoStrips(mipmaps: Mipmap[], maxBytes: number): TextureStrip[] {
  return mipmaps.flatMap(({ data, width, height }, level) => {
    const rows = Math.ceil(height / BLOCK);
    const rowBytes = data.byteLength / rows;
    const rowsPerStrip = Math.max(1, Math.floor(maxBytes / rowBytes));

    return Array.from({ length: Math.ceil(rows / rowsPerStrip) }, (_, index) => {
      const start = index * rowsPerStrip;
      const y = start * BLOCK;

      return {
        level,
        y,
        width,
        height: Math.min(height - y, rowsPerStrip * BLOCK),
        data: data.subarray(start * rowBytes, (start + rowsPerStrip) * rowBytes),
      };
    });
  });
}

/** The graphics card has its own copy, and hundreds of megabytes are more than a phone can spare. */
function forgetPixels(texture: CompressedTexture): void {
  const mipmaps = texture.mipmaps as Mipmap[];
  texture.userData.bytes = mipmaps.reduce((sum, { data }) => sum + data.byteLength, 0);

  for (const mipmap of mipmaps) {
    mipmap.data = new Uint8Array();
  }
}

interface Upload {
  texture: CompressedTexture;
  strips: TextureStrip[];
  done(): void;
}

/** Sends textures to the graphics card piece by piece, so that loading never interrupts the flight. */
export class TextureUploader {
  private readonly renderer: WebGLRenderer;
  private readonly gl: WebGL2RenderingContext;
  private readonly utils: WebGLUtils;
  private readonly queue: Upload[] = [];

  constructor(renderer: WebGLRenderer) {
    this.renderer = renderer;
    this.gl = renderer.getContext() as WebGL2RenderingContext;
    this.utils = new WebGLUtils(this.gl, renderer.extensions);
  }

  /** Resolves when the whole texture is on the graphics card. */
  add(texture: CompressedTexture): Promise<void> {
    return new Promise((done) => {
      // Uncompressed textures (a fallback for old devices) have no blocks to cut along.
      const strips =
        (texture.format as number) === RGBAFormat ? [] : cutIntoStrips(texture.mipmaps as Mipmap[], BYTES_PER_FRAME);

      // Makes three.js only reserve the memory.
      texture.source.dataReady = strips.length === 0;
      this.queue.push({ texture, strips, done });
    });
  }

  /** Call once per frame. */
  update(): void {
    let budget = BYTES_PER_FRAME;

    while (this.queue.length > 0) {
      const [{ texture, strips, done }] = this.queue;

      // Does nothing after the first strip.
      this.renderer.initTexture(texture);

      while (strips.length > 0) {
        if (strips[0].data.byteLength > budget) {
          return;
        }

        const strip = strips.shift()!;
        budget -= strip.data.byteLength;
        this.send(texture, strip);
      }

      this.queue.shift();
      forgetPixels(texture);
      done();
    }
  }

  private send(texture: CompressedTexture, { level, y, width, height, data }: TextureStrip): void {
    const { gl } = this;
    const { state, properties } = this.renderer;
    const { __webglTexture: target } = properties.get(texture) as { __webglTexture: WebGLTexture };

    // renderer.copyTextureToTexture() would do, but it ignores the colour space and fails for sRGB textures.
    const format = this.utils.convert(texture.format, SRGBColorSpace)!;

    state.activeTexture(gl.TEXTURE0);
    state.bindTexture(gl.TEXTURE_2D, target);
    gl.compressedTexSubImage2D(gl.TEXTURE_2D, level, 0, y, width, height, format, data);
    state.unbindTexture();
  }
}
