import { BoxGeometry, PlaneGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { Collider } from "../src/world/collider.ts";
import { chooseLevel, distanceToTile, type LodSettings } from "../src/world/lod.ts";
import { retry } from "../src/world/retry.ts";
import { cutIntoStrips } from "../src/world/texture-uploader.ts";
import type { TileInfo } from "../src/world/tile-format.ts";

const settings: LodSettings = { distances: [45, 320], hysteresis: 20 };

describe("level of detail", () => {
  const tile = { center: { x: 100, z: 0 }, minY: 0, maxY: 50 } as TileInfo;

  it("measures distance to the tile box", () => {
    expect(distanceToTile(tile, 200, { x: 50, y: 10, z: 20 })).toBe(0);
    expect(distanceToTile(tile, 200, { x: -30, y: 90, z: 0 })).toBe(50);
  });

  it("gets coarser with distance", () => {
    expect([0, 100, 400].map((distance) => chooseLevel(distance, 2, settings))).toEqual([0, 1, 2]);
  });

  it("does not flicker around a threshold", () => {
    expect(chooseLevel(50, 0, settings)).toBe(0);
    expect(chooseLevel(50, 1, settings)).toBe(1);
  });
});

describe("retry", () => {
  it("tries again until it works", async () => {
    let attempts = 0;

    const result = await retry(async () => {
      if (++attempts < 3) {
        throw new Error("no signal");
      }

      return "tile";
    }, [0, 0, 0]);

    expect([result, attempts]).toEqual(["tile", 3]);
  });

  it("gives up in the end", async () => {
    let attempts = 0;

    const failing = retry(async () => {
      attempts++;

      throw new Error("no signal");
    }, [0, 0]);

    await expect(failing).rejects.toThrow("no signal");
    expect(attempts).toBe(3);
  });
});

describe("texture strips", () => {
  /** Block-compressed picture with 8 bytes per 4x4 pixels, every byte different from its neighbours. */
  const mipmap = (width: number, height: number) => ({
    width,
    height,
    data: Uint8Array.from({ length: Math.ceil(width / 4) * Math.ceil(height / 4) * 8 }, (_, index) => index % 251),
  });

  it("covers every mipmap exactly once and in order", () => {
    const mipmaps = [mipmap(64, 40), mipmap(32, 20), mipmap(16, 10), mipmap(2, 2)];
    const strips = cutIntoStrips(mipmaps, 300);

    for (const [level, { width, height, data }] of mipmaps.entries()) {
      const own = strips.filter((strip) => strip.level === level);
      let y = 0;

      for (const strip of own) {
        expect(strip.y).toBe(y);
        expect(strip.width).toBe(width);
        y += strip.height;
      }

      expect(y).toBe(height);
      expect(own.flatMap((strip) => [...strip.data])).toEqual([...data]);
    }
  });

  it("starts strips at block borders and keeps them within the limit", () => {
    const strips = cutIntoStrips([mipmap(64, 40)], 300);

    expect(strips.map(({ y, height }) => [y, height])).toEqual([
      [0, 8],
      [8, 8],
      [16, 8],
      [24, 8],
      [32, 8],
    ]);

    expect(Math.max(...strips.map(({ data }) => data.byteLength))).toBeLessThanOrEqual(300);
  });

  it("sends at least one row of blocks when the limit is too small", () => {
    expect(cutIntoStrips([mipmap(64, 12)], 10)).toHaveLength(3);
  });
});

describe("Collider", () => {
  /** Floor at y = 0 and a 1 cm thin wall at x = 5. */
  const collider = new Collider();
  collider.addGeometry(new PlaneGeometry(100, 100).rotateX(-Math.PI / 2));
  collider.addGeometry(new BoxGeometry(0.01, 20, 100), new Vector3(5, 10, 0));

  it("finds the ground with an upward normal", () => {
    const hit = collider.groundBelow(new Vector3(1, 7, 1));

    expect(hit?.distance).toBeCloseTo(7);
    expect(hit?.normal.y).toBeCloseTo(1);
  });

  it("returns the nearest of several parts", () => {
    const hit = collider.raycast(new Vector3(0, 3, 0), new Vector3(1, 0, 0), 50);

    expect(hit?.point.x).toBeCloseTo(4.995);
    expect(hit?.normal.x).toBeCloseTo(-1);
  });

  it("never lets a fast sphere through a thin wall", () => {
    for (const speed of [5, 30, 120]) {
      const center = new Vector3(0, 3, 0);
      collider.moveSphere(center, new Vector3(speed, 0, 0), 0.12);

      expect(center.x).toBeLessThan(5);
    }
  });

  it("slides along a wall instead of sticking to it", () => {
    const center = new Vector3(4.5, 3, 0);
    const touched = collider.moveSphere(center, new Vector3(2, 0, 6), 0.12);

    expect(touched.length).toBeGreaterThan(0);
    expect(center.z).toBeCloseTo(6, 1);
  });
});
