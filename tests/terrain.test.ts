import { gunzipSync } from "node:zlib";
import { type BufferGeometry, Mesh, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { IDLE_CONTROLS, nearestIn, PigeonBody } from "../src/pigeon/pigeon-body.ts";
import { RAVEN } from "../src/pigeon/species.ts";
import { Breeze } from "../src/world/breeze.ts";
import { Collider } from "../src/world/collider.ts";
import { SlopeWind } from "../src/world/slope-wind.ts";
import { type PatchData, Terrain, unpackPatch } from "../src/world/terrain.ts";
import { Grid } from "../tools/map/grid.ts";
import { findNeighbourhood } from "../tools/map/neighbourhood.ts";
import { packTerrain, stretch } from "../tools/map/terrain.ts";

const TILE = { minX: -100, maxX: 100, minZ: -100, maxZ: 100 };

/** Points around the origin whose ground rises to the north. */
function patch(reach: number, step: number, slope = 0.3): PatchData {
  const columns = (reach * 2) / step + 1;
  const heights = Float32Array.from({ length: columns * columns }, (_, i) => -(Math.floor(i / columns) * step - reach) * slope);

  return { file: `${step}.bin`, minX: -reach, minZ: -reach, step, columns, rows: columns, heights, colors: new Uint8Array(heights.length * 3).fill(120) };
}

const terrain = new Terrain([patch(300, 20), patch(1600, 80)], [TILE], {
  houses: [[130, 0, 0, 0, 12, 8, 6], [700, -200, 0, 0, 12, 8, 6]],
  trees: [[130, 0, 30, 18]],
});

describe("the ground around the tiles", () => {
  it("survives being packed", () => {
    const heights = new Grid({ minX: 0, minZ: 0, step: 20, width: 3, height: 2 }, Float32Array.of(0, 312.4, -7.1, 1100, 55.55, 2));
    const colors = Uint8Array.from({ length: 18 }, (_, i) => i * 9);
    const unpacked = unpackPatch({ file: "", minX: 0, minZ: 0, step: 20, columns: 3, rows: 2 }, new Uint8Array(gunzipSync(packTerrain(heights, colors))));

    for (const [i, height] of heights.data.entries()) {
      expect(Math.abs(unpacked.heights[i] - height)).toBeLessThan(0.06);
    }

    expect([...unpacked.colors]).toEqual([...colors]);
  });

  it("is known everywhere, also below the tiles", () => {
    expect(terrain.heightAt(0, -50)).toBeCloseTo(15, 3);
    expect(terrain.heightAt(33, -211)).toBeCloseTo(63.3, 3);
    expect(terrain.heightAt(900, 1000)).toBeCloseTo(-300, 3);
    expect(terrain.slopeAt(10, 10).z).toBeCloseTo(-0.3, 3);
  });

  it("goes on below the tiles, and leaves out what finer ground covers except for its edge", () => {
    const [near, far] = terrain.group.children.filter((child): child is Mesh<BufferGeometry> => child instanceof Mesh);

    const isDrawn = ({ geometry }: Mesh<BufferGeometry>, x: number, z: number) => {
      const { index, attributes: { position } } = geometry;

      return Array.from({ length: index!.count / 3 }, (_, i) => [0, 1, 2].map((k) => index!.getX(i * 3 + k))).some((corners) => {
        const xs = corners.map((corner) => position.getX(corner));
        const zs = corners.map((corner) => position.getZ(corner));

        return Math.min(...xs) <= x && Math.max(...xs) >= x && Math.min(...zs) <= z && Math.max(...zs) >= z;
      });
    };

    expect(isDrawn(near, 0, 0)).toBe(true);
    expect(isDrawn(near, 150, 5)).toBe(true);
    expect(isDrawn(far, 50, 0)).toBe(false);
    expect(isDrawn(far, 500, 0)).toBe(true);
  });

  it("lies deeper where the tiles are", () => {
    const collider = new Collider();
    terrain.addTo(collider);

    expect(collider.groundBelow(new Vector3(0, 100, 0), 300)?.point.y).toBeCloseTo(-3, 1);
  });

  it("is solid close to the tiles, with its houses", () => {
    const collider = new Collider();
    terrain.addTo(collider);

    expect(collider.groundBelow(new Vector3(200, 100, 50), 300)?.point.y).toBeCloseTo(-15, 1);
    expect(collider.groundBelow(new Vector3(130, 100, 0), 300)?.kind).toBe("prop");
    expect(collider.groundBelow(new Vector3(130, 100, 0), 300)!.point.y).toBeGreaterThan(8);
  });

  it("gets even slopes between what is known", () => {
    const shape = new Grid({ minX: 0, minZ: 0, step: 1, width: 21, height: 5 });
    const isKnown = (i: number) => i % 21 === 0 || i % 21 === 20;
    const slope = stretch(shape.map((_, i) => (i % 21) * 10), isKnown);

    expect(Math.abs(slope.sample(10.5, 2.5) - 100)).toBeLessThan(2);
    expect(Math.abs(slope.sample(5.5, 2.5) - 50)).toBeLessThan(2);
  });
});

describe("the neighbourhood", () => {
  const ground = Grid.covering({ minX: -400, maxX: 400, minZ: -400, maxZ: 400 }, 20);
  const square = (x: number, z: number, length: number, width: number): [number, number][] => [[x, z], [x + length, z], [x + length, z + width], [x, z + width], [x, z]];

  const { houses, trees } = findNeighbourhood(
    [
      { id: 1, tags: { building: "house" }, points: square(200, 0, 14, 9) },
      { id: 2, tags: { building: "house" }, points: square(0, 0, 14, 9) },
      { id: 3, tags: { building: "shed" }, points: square(250, 0, 4, 3) },
      { id: 4, tags: { landuse: "forest" }, points: square(50, -380, 300, 300) },
    ],
    ground,
    [TILE],
  );

  it("has houses only where the scan has none", () => {
    expect(houses).toHaveLength(1);
    const [x, , z, yaw, length, width] = houses[0];
    expect([x, z, yaw, length, width]).toEqual([207, 4.5, 0, 14, 9]);
  });

  it("has trees in the woods and a few elsewhere, never on a tile or in a house", () => {
    const inForest = trees.filter(([x, , z]) => x > 50 && x < 350 && z > -380 && z < -80);

    expect(inForest.length).toBeGreaterThan(400);
    expect(trees.length - inForest.length).toBeLessThan(inForest.length);
    expect(trees.some(([x, , z]) => Math.abs(x) < 100 && Math.abs(z) < 100)).toBe(false);
    expect(trees.some(([x, , z]) => Math.hypot(x - 207, z - 4.5) < 8)).toBe(false);
  });
});

describe("the wind along a slope", () => {
  const wind = new SlopeWind(terrain, { x: 0, z: -9 });
  const above = (height: number, z = -50) => ({ x: 0, y: terrain.heightAt(0, z) + height, z });

  it("rises where it meets the mountain, close to the ground", () => {
    expect(wind.updraftAt(above(30))).toBeCloseTo(2.7, 1);
    expect(wind.updraftAt(above(1))).toBe(0);
    expect(wind.updraftAt(above(130))).toBe(0);
    expect(new SlopeWind(terrain, { x: 0, z: 9 }).updraftAt(above(30))).toBe(0);
  });

  it("can be seen", () => {
    const breeze = new Breeze(wind, () => 0.5);
    const viewpoint = new Vector3(0, terrain.heightAt(0, -50) + 20, -50);

    for (let i = 0; i < 240; i++) {
      breeze.update(viewpoint, 1 / 60);
    }

    expect(breeze.mesh.count).toBeGreaterThan(0);
  });

  it("carries the raven up without beating its wings", () => {
    const collider = new Collider();
    terrain.addTo(collider);
    const body = new PigeonBody(collider, { minX: -2000, maxX: 2000, minZ: -2000, maxZ: 2000 }, RAVEN.tuning);
    body.wind = (position) => wind.updraftAt(position);
    body.place(new Vector3(-200, 60 + 25, -200), Math.PI / 2);
    body.velocity.set(-11, 0, 0);

    for (let i = 0; i < 480; i++) {
      // Back and forth along the slope.
      body.step({ ...IDLE_CONTROLS, aimYaw: Math.floor(i / 240) % 2 === 0 ? -Math.PI / 2 : Math.PI / 2, aimPitch: -0.08 }, 1 / 60);
    }

    expect(body.position.y - terrain.heightAt(body.position.x, body.position.z)).toBeGreaterThan(30);
  });
});

describe("a map that is no rectangle", () => {
  const parts = [TILE, { minX: 100, maxX: 300, minZ: 100, maxZ: 300 }];

  it("finds the nearest part", () => {
    expect(nearestIn(parts, 50, 50)).toEqual({ x: 50, z: 50, distance: 0 });
    expect(nearestIn(parts, 200, 60)).toEqual({ x: 200, z: 100, distance: 40 });
  });

  it("lets a bird leave it, but not by far", () => {
    const body = new PigeonBody(new Collider(), { ...TILE, maxX: 300, maxZ: 300, parts }, RAVEN.tuning);
    body.place(new Vector3(-60, 200, 0), Math.PI / 2);
    body.velocity.set(-16, 0, 0);
    let farthest = 0;

    for (let i = 0; i < 1200; i++) {
      body.step({ ...IDLE_CONTROLS, aimYaw: Math.PI / 2, flap: true }, 1 / 60);
      farthest = Math.min(farthest, body.position.x);
    }

    expect(farthest).toBeLessThan(-105);
    expect(farthest).toBeGreaterThanOrEqual(-170.01);
  });
});

it("light on the terrain comes from its slopes and not from its triangles", () => {
  const shape = new Grid({ minX: -50, minZ: -50, step: 20, width: 6, height: 5 });
  const heights = shape.map((_, i) => (i % 6) * 20 * 0.5).data;
  const terrain = new Terrain([{ file: "", minX: -50, minZ: -50, step: 20, columns: 6, rows: 5, heights, colors: new Uint8Array(90) }], [], { houses: [], trees: [] } as never);
  const { normal } = (terrain.group.children[0] as Mesh<BufferGeometry>).geometry.attributes;
  const wanted = new Vector3(-0.5, 1, 0).normalize();

  for (let i = 0; i < normal.count; i++) {
    expect(new Vector3().fromBufferAttribute(normal, i).distanceTo(wanted)).toBeLessThan(0.02);
  }
});
