import { Box3, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { IDLE_CONTROLS, PigeonBody } from "../src/pigeon/pigeon-body.ts";
import { createCanopy, createPole, createTable } from "../src/props/cafe.ts";
import { createCar, createVan } from "../src/props/car.ts";
import { createFountain } from "../src/props/fountain.ts";
import { createMonument } from "../src/props/monument.ts";
import type { PropModel } from "../src/props/prop-model.ts";
import { Props } from "../src/props/props.ts";
import { createFlowerRack, createFlowerTent, createPretzelCart } from "../src/props/stalls.ts";
import { createBench, createBin, createBollard, createLamp, createStreetLamp, createTub } from "../src/props/street.ts";
import { createTree } from "../src/props/tree.ts";
import { Collider } from "../src/world/collider.ts";
import type { PropLayout } from "../src/world/prop-layout.ts";

const MODELS: Record<string, () => PropModel> = {
  lamp: createLamp,
  streetLamp: createStreetLamp,
  bench: createBench,
  car: () => createCar().body,
  van: () => createVan().body,
  bin: createBin,
  bollard: createBollard,
  tub: createTub,
  tree: createTree,
  canopy: createCanopy,
  pole: createPole,
  table: createTable,
  rack: createFlowerRack,
  tent: createFlowerTent,
  cart: createPretzelCart,
  fountain: () => createFountain(13),
  monument: createMonument,
};

const boxOf = (geometry: PropModel["geometry"]) => new Box3().setFromBufferAttribute(geometry.attributes.position as never);

describe.each(Object.entries(MODELS))("%s", (name, create) => {
  const { geometry, collision } = create();

  it("has colours and normals for the toon material", () => {
    const { position, normal, color } = geometry.attributes;

    expect(normal.count).toBe(position.count);
    expect(color.count).toBe(position.count);
    expect([...position.array].every(Number.isFinite)).toBe(true);
  });

  it("collides where it is drawn", () => {
    const drawn = boxOf(geometry);
    const solid = boxOf(collision);

    // The lowest part only matters for models standing on the ground; the body of a car rests on its wheels.
    if (!["canopy", "car", "van"].includes(name)) {
      expect(Math.abs(drawn.min.y)).toBeLessThan(0.05);
    }

    expect(Math.abs(drawn.max.y - solid.max.y)).toBeLessThan(name === "tree" || name === "cart" ? 0.7 : 0.32);
    expect(Math.abs(drawn.max.x - solid.max.x)).toBeLessThan(0.45);
    expect(collision.attributes.position.count).toBeLessThan(geometry.attributes.position.count + 1);
  });
});

describe("Props", () => {
  const at = { x: 0, y: 1.5, z: 0 };

  const layout: PropLayout = {
    lamps: [{ x: 20, y: 1.5, z: 0 }],
    benches: [{ x: 10, y: 1.5, z: 0, yaw: 0.5, length: 1.9 }],
    trees: [{ x: -20, y: 1.5, z: 0, height: 8, radius: 2.8 }],
    planters: [],
    cafeUmbrellas: [{ x: 0, y: 1.5, z: 20, yaw: 0, height: 2.8, radius: 1.5 }],
    flowerUmbrellas: [],
    flowerTents: [],
    pretzelCarts: [],
    cars: [{ x: 60, y: 1.5, z: 0, yaw: 0.4, kind: "car", length: 4.2, color: "#d9443a" }],
    streetLamps: [],
    bins: [],
    bollards: [0, 1, 2, 3].map((i) => ({ x: Math.cos(i * 1.57) * 7, y: 1.5, z: Math.sin(i * 1.57) * 7 })),
    walls: [{ points: [[30, 30], [35, 30], [35, 31], [30, 31], [30, 30]], y: 1.5, height: 0.5 }],
    monument: { ...at, yaw: 1.8 },
    fountain: { x: 40, y: 1.5, z: 0, yaw: 0, size: 13 },
  };

  const collider = new Collider();
  const props = new Props(layout);
  props.addTo(collider);

  const landingHeight = (x: number, z: number) => {
    const body = new PigeonBody(collider, { minX: -100, maxX: 100, minZ: -100, maxZ: 100 });
    const top = collider.groundBelow(new Vector3(x, 30, z))!;
    body.place(new Vector3(x, top.point.y + 1, z), 0);

    for (let i = 0; i < 240 && body.mode === "flying"; i++) {
      body.step({ ...IDLE_CONTROLS, brake: true }, 1 / 60);
    }

    return body.mode === "grounded" ? body.position.y - 0.12 - 1.5 : null;
  };

  it("lets the pigeon land on Mickiewicz's head", () => {
    expect(landingHeight(0, 0)).toBeCloseTo(10.7, 1);
  });

  it("lets the pigeon land on lamps, umbrellas, trees and benches", () => {
    expect(landingHeight(20, 0)).toBeCloseTo(4.57, 1);
    expect(landingHeight(0, 20)).toBeGreaterThan(2.6);
    expect(landingHeight(-20, 0)).toBeGreaterThan(7);
    expect(landingHeight(10, 0)).toBeCloseTo(0.47, 1);
    expect(landingHeight(60, 0)).toBeCloseTo(1.45, 1);
  });

  it("does not take its own models for buildings that block the sun", () => {
    const below = new Vector3(0, 2, 20);

    expect(collider.isClear(below, new Vector3(0, 1, 0), 50)).toBe(true);
    expect(collider.raycast(below, new Vector3(0, 1, 0), 50)).not.toBeNull();
  });

  it("darkens models in the shade", () => {
    const [lamp] = props.meshes;
    const sunny = [...lamp.instanceColor!.array.slice(0, 3)];
    props.shade(() => false);

    expect(lamp.instanceColor!.array[0]).toBeLessThan(sunny[0] * 0.5);
  });
});
