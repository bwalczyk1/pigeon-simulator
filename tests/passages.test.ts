import { BoxGeometry, PlaneGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { Ground } from "../src/life/ground.ts";
import { PASSAGE_OPENINGS, Passages, passageWays } from "../src/props/passages.ts";
import { createRepairs, isRealCar } from "../src/props/szczepanski-square.ts";
import { Collider } from "../src/world/collider.ts";
import { Openings } from "../src/world/opening.ts";

const WAYS = passageWays();
const NAMES = ["St. Florian's Gate", "the bridge over Pijarska street"];

describe("Passages", () => {
  // Every building as one solid block that is as thick as the scan is there, with the street around it.
  const openings = new Openings(PASSAGE_OPENINGS);
  const collider = new Collider(openings);
  collider.addGeometry(new PlaneGeometry(900, 900).rotateX(-Math.PI / 2), new Vector3(0, 4.36, 0), "ground");

  for (const { from, to } of WAYS) {
    const [dx, dz] = [to.x - from.x, to.z - from.z];
    const thickness = Math.hypot(dx, dz) - 6.4;
    const block = new BoxGeometry(thickness, 30, 30).rotateY(-Math.atan2(dz, dx));
    collider.addGeometry(block, new Vector3((from.x + to.x) / 2, 15, (from.z + to.z) / 2));
  }

  new Passages(0).addTo(collider);

  it.each(WAYS.map((way, i) => [NAMES[i], way] as const))("can be flown through: %s", (_, { from, to }) => {
    const start = new Vector3().copy(from as Vector3);
    const end = new Vector3().copy(to as Vector3);
    const way = end.clone().sub(start);

    expect(collider.raycast(start, way.clone().normalize(), way.length())).toBeNull();
    const pigeon = start.clone();
    collider.moveSphere(pigeon, way, 0.12);
    expect(pigeon.distanceTo(end)).toBeLessThan(0.01);
  });

  it.each(WAYS.map((way, i) => [NAMES[i], way] as const))("have walls and a vault: %s", (_, { from, to }) => {
    const middle = new Vector3((from.x + to.x) / 2, 6, (from.z + to.z) / 2);
    const along = new Vector3(to.x - from.x, 0, to.z - from.z).normalize();
    const across = new Vector3(-along.z, 0, along.x);

    for (const direction of [across, across.clone().negate(), new Vector3(0, 1, 0)]) {
      const hit = collider.raycast(middle, direction, 20);
      expect(hit?.kind).toBe("prop");
      expect(hit!.distance).toBeLessThan(4.2);
    }
  });

  it.each(WAYS.map((way, i) => [NAMES[i], way] as const))("let people walk through: %s", (_, { from, to }) => {
    const ground = new Ground(collider);
    const start = ground.openAir(from.x, from.z)!;

    expect(start).not.toBeNull();
    expect(ground.way(start, to.x, to.z)).not.toBeNull();
  });
});

describe("Openings", () => {
  const way = { from: { x: 0, z: 0 }, to: { x: 10, z: 0 }, halfWidth: 2, spring: 3, rise: 0 };

  it("can have slanted ends", () => {
    const openings = new Openings([{ ...way, skew: 0.5 }]);

    expect(openings.contains(-0.5, 1, 1.9)).toBe(true);
    expect(openings.contains(0.5, 1, -1.9)).toBe(false);
    expect(openings.contains(9.5, 1, 1.9)).toBe(false);
    expect(openings.contains(10.5, 1, -1.9)).toBe(true);
    expect(openings.contains(5, 3.1, 0)).toBe(false);
  });

  it("are handed only to the tiles they lie in", () => {
    const openings = new Openings([way, { ...way, from: { x: 300, z: 0 }, to: { x: 310, z: 0 } }]);

    expect(openings.within(150, 0, 50)).toBeNull();
    const near = openings.within(0, 0, 50)!;
    expect(near.contains(5, 1, 0)).toBe(true);
    expect(near.contains(305, 1, 0)).toBe(false);
    // Every tile gets the same number of values, because they share one program.
    expect(near.uniforms().openingLines.value).toHaveLength(openings.uniforms().openingLines.value.length);
  });

  it("do not overcrowd a tile", () => {
    expect(() => new Openings(Array.from({ length: 7 }, () => way)).uniforms()).toThrow(/room/);
  });
});

describe("Szczepański Square", () => {
  it("has a fountain and a hedge where the pipeline saw cars", () => {
    expect(isRealCar({ x: -152.33, z: -259.85 })).toBe(false);
    expect(isRealCar({ x: -149.23, z: -267.38 })).toBe(false);
    expect(isRealCar({ x: -102.1, z: -280.8 })).toBe(true);
    expect(createRepairs()).toHaveLength(2);
  });
});
