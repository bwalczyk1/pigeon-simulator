import { BoxGeometry, PlaneGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { createBird } from "../src/life/bird-model.ts";
import { PIGEON } from "../src/pigeon/species.ts";
import { Flock } from "../src/life/flock.ts";
import { Ground } from "../src/life/ground.ts";
import { Meals } from "../src/life/meals.ts";
import { randomFrom } from "../src/props/parts.ts";
import { Collider } from "../src/world/collider.ts";

const STEP = 1 / 60;

/** Paved square of 300 x 300 m with a house in the middle. */
function createWorld(): Collider {
  const collider = new Collider();
  collider.addGeometry(new PlaneGeometry(300, 300).rotateX(-Math.PI / 2), new Vector3(), "ground");
  collider.addGeometry(new BoxGeometry(20, 12, 20), new Vector3(0, 6, 0), "city");

  return collider;
}

describe("Flock", () => {
  const ground = new Ground(createWorld());

  const settled = (random = randomFrom(3)) => {
    const flock = new Flock(ground, 24, PIGEON, random);

    for (let i = 0; i < 60 * 4; i++) {
      flock.step({ x: 50, z: 50 }, 16, null, [], [], STEP);
    }

    return flock;
  };

  it("pecks around in groups on the ground", () => {
    const flock = settled();

    expect(flock.birds).toHaveLength(16);
    expect(flock.birds.every(({ position }) => Math.abs(position.y - 0.12) < 0.02)).toBe(true);
    expect(flock.birds.every(({ x, z }) => Math.max(Math.abs(x), Math.abs(z)) > 10)).toBe(true);
  });

  it("takes off together when something rushes in, and lands elsewhere", () => {
    const flock = settled();
    const [company] = flock.companies;
    const before = { ...company.home };
    const threat = { position: company.birds[0].position.clone(), radius: 2 };
    let left = 0;

    for (let i = 0; i < 60; i++) {
      left += flock.step({ x: 50, z: 50 }, 16, null, i === 0 ? [threat] : [], [], STEP).length;
    }

    expect(left).toBe(8);
    expect(company.birds.every(({ position }) => position.y > 0.8)).toBe(true);

    for (let i = 0; i < 60 * 12; i++) {
      flock.step({ x: 50, z: 50 }, 16, null, [], [], STEP);
    }

    expect(company.birds.some(({ isFlying }) => isFlying)).toBe(false);
    expect(Math.hypot(company.home.x - before.x, company.home.z - before.z)).toBeGreaterThan(11);
  });

  it("eats what lies near", () => {
    const flock = settled();
    const meals = new Meals(ground, [], randomFrom(2));
    const { home } = flock.companies[0];
    meals.drop(home.x + 1, home.y, home.z);

    for (let i = 0; i < 60 * 40; i++) {
      flock.step({ x: 50, z: 50 }, 16, meals, [], [], STEP);
    }

    expect(meals.items).toHaveLength(0);
  });

  it("follows the player", () => {
    const flock = settled();

    for (let i = 0; i < 200; i++) {
      flock.step({ x: -80, z: -80 }, 16, null, [], [], STEP);
    }

    expect(flock.birds.every(({ x, z }) => Math.hypot(x + 80, z + 80) < 115)).toBe(true);
  });

  it("never vanishes in front of the player, even when its new home is far away", () => {
    const flock = settled();
    const [{ birds }] = flock.companies;
    const center = { x: birds[0].x, z: birds[0].z };
    flock.companies[0].home = { ...flock.companies[0].home, x: center.x + 200 };
    const before = birds.map(({ x, z }) => ({ x, z }));

    for (let i = 0; i < 60; i++) {
      flock.step(center, 16, null, [], [], STEP);
    }

    expect(birds.every(({ x, z }, i) => Math.hypot(x - before[i].x, z - before[i].z) < 5)).toBe(true);
  });
});

describe("bird model", () => {
  it("has the size of the player's pigeon", () => {
    const geometry = createBird(PIGEON.look);
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;

    expect(min.y).toBeCloseTo(-0.12, 1);
    expect(max.x - min.x).toBeGreaterThan(0.6);
    expect(geometry.attributes.position.count / 3).toBeLessThan(2500);
  });
});
