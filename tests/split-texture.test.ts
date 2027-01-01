// @ts-expect-error three.js has no types for the reader and writer that its loader uses
import { createDefaultContainer, read, write } from "three/addons/libs/ktx-parse.module.js";
import { describe, expect, it } from "vitest";
import { halveTexture, isWhole, joinTexture, pictureSize, splitTexture } from "../src/world/split-texture.ts";

const bytes = (size: number, seed: number) => Uint8Array.from({ length: size }, (_, index) => (index * 7 + seed) % 256);

/** A picture as the encoder makes it, with random content: 64 x 32 pixels and four mipmaps. */
function createPicture(): ArrayBuffer {
  const container = createDefaultContainer();
  const sizes = [901, 233, 64, 17];

  Object.assign(container, { pixelWidth: 64, pixelHeight: 32, levelCount: 4, supercompressionScheme: 1 });
  container.keyValue = { KTXwriter: "test" };
  container.levels = sizes.map((size, level) => ({ levelData: bytes(size, level), uncompressedByteLength: 0 }));

  container.globalData = {
    endpointCount: 3,
    selectorCount: 5,

    imageDescs: sizes.map((size, level) => ({
      imageFlags: level,
      rgbSliceByteOffset: 0,
      rgbSliceByteLength: size,
      alphaSliceByteOffset: 0,
      alphaSliceByteLength: 0,
    })),

    endpointsData: bytes(41, 50),
    selectorsData: bytes(67, 60),
    tablesData: bytes(13, 70),
    extendedData: bytes(0, 0),
  };

  return new Uint8Array(write(container)).buffer;
}

describe("a picture in two files", () => {
  const picture = createPicture();
  const [half, rest] = splitTexture(picture);

  it("has nothing but the largest mipmap in the second one", () => {
    expect(new Uint8Array(rest)).toEqual(bytes(901, 0));
    expect(half.byteLength + rest.byteLength).toBe(picture.byteLength);
  });

  it("is the same as before when they are joined", () => {
    expect(new Uint8Array(joinTexture(half, rest))).toEqual(new Uint8Array(picture));
  });

  it("knows its size and whether something is missing", () => {
    expect(pictureSize(half)).toEqual({ width: 64, height: 32 });
    expect([picture, half].map(isWhole)).toEqual([true, false]);
  });

  it("is a complete picture of half the size without the second one", () => {
    const whole = read(new Uint8Array(picture));
    const halved = halveTexture(half);
    const result = read(new Uint8Array(halved));

    expect(isWhole(halved)).toBe(true);
    expect(result).toMatchObject({ pixelWidth: 32, pixelHeight: 16, levelCount: 3, supercompressionScheme: 1 });
    expect(result.levels).toEqual(whole.levels.slice(1));
    expect(result.keyValue).toEqual(whole.keyValue);
    expect(result.dataFormatDescriptor).toEqual(whole.dataFormatDescriptor);
    expect(result.globalData).toEqual({ ...whole.globalData!, imageDescs: whole.globalData!.imageDescs.slice(1) });
  });
});
