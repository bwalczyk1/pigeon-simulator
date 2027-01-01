import { describe, expect, it } from "vitest";
import { findSeenBlocks, smoothUnseen } from "../tools/map/unseen.ts";

const WIDTH = 64;
const HEIGHT = 48;

/** Corners in texels as uvs of the tile format. */
const uvs = (...corners: [x: number, y: number][]) =>
  corners.flatMap(([x, y]) => [Math.round((x / WIDTH) * 65535), Math.round((y / HEIGHT) * 65535)]);

/** Numbers of the marked blocks as "column,row". */
const marked = (blocks: Uint8Array, columns: number) =>
  [...blocks.keys()].filter((block) => blocks[block]).map((block) => `${block % columns},${Math.floor(block / columns)}`);

describe("findSeenBlocks", () => {
  it("finds the block around a small triangle", () => {
    expect(marked(findSeenBlocks(uvs([9.5, 9.5], [10.5, 9.5], [10, 10.5]), WIDTH, HEIGHT), 16)).toEqual(["2,2"]);
  });

  it("adds the neighbour whose texels are mixed in at the edge", () => {
    expect(marked(findSeenBlocks(uvs([8.2, 9.5], [10.5, 9.5], [10, 10.5]), WIDTH, HEIGHT), 16)).toEqual(["1,2", "2,2"]);
  });

  it("follows the slanted side of a triangle, whatever way round it is", () => {
    const corners: [number, number][] = [[2, 2], [46, 2], [2, 46]];
    const blocks = findSeenBlocks(uvs(...corners), WIDTH, HEIGHT);

    expect(findSeenBlocks(uvs(...corners.toReversed()), WIDTH, HEIGHT)).toEqual(blocks);
    expect(marked(blocks, 16)).toContain("5,5");
    expect(marked(blocks, 16)).not.toContain("7,7");
  });

  it("finds a triangle that is as thin as a line", () => {
    expect(marked(findSeenBlocks(uvs([10, 2], [10, 14], [10, 8]), WIDTH, HEIGHT), 16)).toEqual(["2,0", "2,1", "2,2", "2,3"]);
  });

  it("stays inside of the picture", () => {
    const blocks = findSeenBlocks(uvs([0, 0], [WIDTH, 0], [WIDTH, HEIGHT]), WIDTH, HEIGHT);

    expect(blocks.length).toBe(16 * 12);
    expect(blocks[16 * 12 - 1]).toBe(1);
  });
});

describe("smoothUnseen", () => {
  const noise = Uint8Array.from({ length: WIDTH * HEIGHT * 3 }, (_, index) => (index * 7919) % 256);
  const texel = (pixels: Uint8Array, x: number, y: number) => [...pixels.subarray((y * WIDTH + x) * 3, (y * WIDTH + x) * 3 + 3)];

  it("keeps what is seen, with a margin of a block, and flattens the rest", () => {
    const smooth = smoothUnseen(noise, WIDTH, HEIGHT, uvs([9.5, 9.5], [10.5, 9.5], [10, 10.5]));

    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        const isKept = x >= 4 && x < 16 && y >= 4 && y < 16;

        if (isKept) {
          expect(texel(smooth, x, y)).toEqual(texel(noise, x, y));
        } else {
          expect(texel(smooth, x, y)).toEqual(texel(smooth, x - (x % 4), y - (y % 4)));
        }
      }
    }
  });

  it("continues the colours of the nearest seen parts", () => {
    const halves = Uint8Array.from({ length: WIDTH * HEIGHT * 3 }, (_, index) => (Math.floor(index / 3) % WIDTH < WIDTH / 2 ? 40 : 200));
    const smooth = smoothUnseen(halves, WIDTH, HEIGHT, [...uvs([2, 2], [6, 2], [2, 6]), ...uvs([60, 2], [62, 2], [60, 6])]);

    expect(texel(smooth, 1, 20)).toEqual([40, 40, 40]);
    expect(texel(smooth, WIDTH - 2, 20)).toEqual([200, 200, 200]);
  });

  it("leaves the picture alone that it was given", () => {
    const before = noise.slice();
    smoothUnseen(noise, WIDTH, HEIGHT, uvs([2, 2], [6, 2], [2, 6]));

    expect(noise).toEqual(before);
  });

  it("copes with sizes that are no multiples of a block", () => {
    const smooth = smoothUnseen(noise.slice(0, 7 * 5 * 3), 7, 5, [0, 0, 3000, 0, 0, 3000]);

    expect(smooth.length).toBe(7 * 5 * 3);
  });
});
