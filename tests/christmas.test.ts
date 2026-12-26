import { PlaneGeometry, Vector3 } from "three";
import { afterEach, describe, expect, it } from "vitest";
import { createRoute } from "../src/life/carriages.ts";
import { Ground } from "../src/life/ground.ts";
import { Meals } from "../src/life/meals.ts";
import { ChristmasMarket } from "../src/props/christmas-market.ts";
import { STALL } from "../src/props/market-models.ts";
import { randomFrom } from "../src/props/parts.ts";
import { Settings } from "../src/settings.ts";
import { Collider } from "../src/world/collider.ts";
import type { PropLayout } from "../src/world/prop-layout.ts";
import { SEASON } from "../src/world/season.ts";
import { daylight, SHADE } from "../src/world/shade.ts";

const DOWN = new Vector3(0, -1, 0);
const lamp = { x: -41, y: 1, z: -50 };
const LAYOUT = { lamps: [lamp], benches: [], bins: [], bollards: [], planters: [] } as unknown as PropLayout;

function createSquare() {
  const collider = new Collider();
  collider.addGeometry(new PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new Vector3(0, 1, 0), "ground");
  const market = new ChristmasMarket(LAYOUT, () => 1);
  market.addTo(collider);
  market.open = true;

  return { collider, market };
}

describe("ChristmasMarket", () => {
  const { collider, market } = createSquare();
  const { stalls, tree } = market;

  it("has about as many stalls as the real one, between the Cloth Hall and the Town Hall Tower", () => {
    expect(stalls.length).toBeGreaterThan(90);
    expect(stalls.length).toBeLessThan(120);

    for (const [i, a] of stalls.entries()) {
      // West of the Cloth Hall.
      expect((a.x + 3.2) * Math.cos(0.495) + (a.z + 13.6) * Math.sin(0.495)).toBeLessThan(-25);

      for (const b of stalls.slice(i + 1)) {
        expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(STALL.depth);
      }
    }
  });

  it("leaves room for lamps and for the carriages", () => {
    const route = createRoute();

    for (const { x, z } of stalls) {
      expect(Math.hypot(x - lamp.x, z - lamp.z)).toBeGreaterThan(2.5);
    }

    for (let i = 0; i < 600; i++) {
      const at = route.getPointAt(i / 600);

      for (const side of [-1.2, 0, 1.2]) {
        const { x, z } = route.getTangentAt(i / 600);
        expect(collider.raycast(new Vector3(at.x - z * side, 40, at.z + x * side), DOWN, 60)?.kind).toBe("ground");
      }
    }
  });

  it("is solid in winter only", () => {
    const above = new Vector3(stalls[0].x, 30, stalls[0].z);
    expect(collider.raycast(above, DOWN, 60)?.point.y).toBeGreaterThan(3);
    expect(market.at(stalls[0].x, stalls[0].z)).toBe("stall");
    expect(market.at(tree.x, tree.z)).toBe("christmasTree");

    market.open = false;
    expect(collider.raycast(above, DOWN, 60)?.kind).toBe("ground");
    expect(collider.raycast(new Vector3(tree.x, 30, tree.z), DOWN, 60)?.kind).toBe("ground");
    expect(market.at(stalls[0].x, stalls[0].z)).toBeNull();
    market.open = true;
  });

  it("turns its carousel with everything on it", () => {
    const [first, second] = [0, 1].map(() => {
      market.step(1);

      return market.group.children.map(({ rotation }) => rotation.y).find((yaw) => yaw > 0)!;
    });

    expect(second).toBeGreaterThan(first);
  });

  it("offers food in front of the counters as long as it is open", () => {
    const meals = new Meals(new Ground(collider), [], randomFrom(3));
    meals.guests = market.food;

    for (let i = 0; i < 60 * 8; i++) {
      meals.step(1 / 60);
    }

    expect(meals.items.length).toBeGreaterThan(5);
    meals.guests = [];
    expect(meals.items).toHaveLength(0);
  });
});

describe("the winter evening", () => {
  afterEach(() => {
    SEASON.winter.value = 0;
  });

  it("is what players see until they choose something else", () => {
    const settings = new Settings(null, false);
    expect(settings.get("christmas")).toBe(true);
    settings.set("christmas", false);
    expect(settings.get("christmas")).toBe(false);
  });

  it("knows no shade of buildings", () => {
    expect(daylight(0).getHex()).toBe(SHADE.getHex());
    expect(daylight(1).getHexString()).toBe("ffffff");
    SEASON.winter.value = 1;
    expect(daylight(0).getHexString()).toBe("ffffff");
  });
});
