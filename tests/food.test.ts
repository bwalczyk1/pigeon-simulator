import { BoxGeometry, PlaneGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { Ground } from "../src/life/ground.ts";
import { Meals, mealSources } from "../src/life/meals.ts";
import { MOST_DROPPINGS, Stamina } from "../src/life/stamina.ts";
import { KRAKOW } from "../src/maps/krakow.ts";
import { randomFrom } from "../src/props/parts.ts";
import { Collider } from "../src/world/collider.ts";
import type { PropLayout } from "../src/world/prop-layout.ts";

const STEP = 1 / 60;

/** Paved square of 300 x 300 m with a house in the middle. */
function createWorld(): Collider {
  const collider = new Collider();
  collider.addGeometry(new PlaneGeometry(300, 300).rotateX(-Math.PI / 2), new Vector3(), "ground");
  collider.addGeometry(new BoxGeometry(20, 12, 20), new Vector3(0, 6, 0), "city");

  return collider;
}

const LAYOUT = {
  pretzelCarts: [{ x: 40, y: 0, z: 40, yaw: 0 }],
  cafeUmbrellas: [],
  monument: { x: 60, y: 0, z: 0, yaw: 0 },
  fountain: { x: -60, y: 0, z: 0, yaw: 0, size: 6 },
} as unknown as PropLayout;

describe("Stamina", () => {
  it("runs out while flapping, but never grounds the pigeon", () => {
    const stamina = new Stamina();

    for (let i = 0; i < 60 * 200; i++) {
      stamina.step({ flapping: true, resting: false }, STEP);
    }

    expect(stamina.energy).toBe(0);
    expect(stamina.isHungry).toBe(true);
    expect(stamina.strength).toBeCloseTo(0.6);
  });

  it("comes back with food and a little with rest", () => {
    const stamina = new Stamina();
    stamina.energy = 0;

    for (let i = 0; i < 60 * 60; i++) {
      stamina.step({ flapping: false, resting: true }, STEP);
    }

    expect(stamina.energy).toBeCloseTo(0.35);
    stamina.eat();
    expect(stamina.energy).toBeGreaterThan(0.4);
  });

  it("turns food into droppings up to a limit", () => {
    const stamina = new Stamina();
    const before = stamina.droppings;
    stamina.eat();
    expect(stamina.droppings).toBe(before + 1);

    for (let i = 0; i < 30; i++) {
      stamina.eat();
    }

    expect(stamina.droppings).toBe(MOST_DROPPINGS);

    while (stamina.drop()) {
      expect(stamina.droppings).toBeGreaterThanOrEqual(0);
    }

    expect(stamina.drop()).toBe(false);
  });
});

describe("Meals", () => {
  const ground = new Ground(createWorld());

  it("appear next to their places and come back after being eaten", () => {
    const meals = new Meals(ground, mealSources(LAYOUT, [], randomFrom(1)), randomFrom(2));

    for (let i = 0; i < 60 * 6; i++) {
      meals.step(STEP);
    }

    const [meal] = meals.items.filter(({ kind }) => kind === "pretzel");
    expect(Math.abs(meal.y)).toBeLessThan(0.01);
    const count = meals.items.length;

    while (meals.items.includes(meal)) {
      meals.bite(meal);
    }

    expect(meals.items).toHaveLength(count - 1);

    for (let i = 0; i < 60 * 40; i++) {
      meals.step(STEP);
    }

    expect(meals.items).toHaveLength(count);
  });

  it("are found within reach of the beak only", () => {
    const meals = new Meals(ground, [], randomFrom(2));
    const meal = meals.drop(30, 0, 30);

    expect(meals.within(30.3, 0, 30, 0.42)).toBe(meal);
    expect(meals.within(31, 0, 30, 0.42)).toBeNull();
    expect(meals.within(30, 5, 30, 0.42)).toBeNull();
  });

  it("disappear when somebody dropped them and nobody wants them", () => {
    const meals = new Meals(ground, [], randomFrom(2));
    meals.drop(30, 0, 30);

    for (let i = 0; i < 100; i++) {
      meals.step(1);
    }

    expect(meals.items).toHaveLength(0);
  });

  it("are as good as any other when somebody lets go of a pretzel", () => {
    const meals = new Meals(ground, [], randomFrom(2));
    const meal = meals.drop(30, 0, 30, "pretzel", 1.1)!;
    expect(meal).toMatchObject({ kind: "pretzel", bites: 4, fall: 1.1 });
    expect(meal.y).toBeCloseTo(0);
    expect(meals.within(30.2, 0, 30, 0.42)).toBe(meal);
  });

  it("include cheeseburgers in front of fast food restaurants instead of crumbs", () => {
    const { food, litterAt } = KRAKOW;
    expect(litterAt(0, 0)).toBe("crumbs");
    expect(litterAt(-110, -70)).toBe("burger");
    const burgers = mealSources(LAYOUT, food).filter(({ kind }) => kind === "burger");
    expect(burgers).toHaveLength(9);
    expect(burgers.every(({ x, z }) => litterAt(x, z) === "burger")).toBe(true);
  });

  it("make room for a pretzel when crumbs lie everywhere", () => {
    const meals = new Meals(ground, [], randomFrom(2));

    for (let i = 0; i < 200; i++) {
      meals.drop(30 + (i % 20), 0, 30 + Math.floor(i / 20));
      meals.step(0.01);
    }

    const count = meals.items.length;
    const [oldest] = meals.items;
    const pretzel = meals.drop(60, 0, 60, "pretzel", 1);

    expect(pretzel).not.toBeNull();
    expect(meals.items).toHaveLength(count);
    expect(meals.items).not.toContain(oldest);
  });
});
