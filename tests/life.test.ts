import { Scene, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { Life } from "../src/life/life.ts";
import { KRAKOW } from "../src/maps/krakow.ts";
import type { MapPlan } from "../src/maps/map-plan.ts";
import { SOPOT } from "../src/maps/sopot.ts";
import { Collider } from "../src/world/collider.ts";
import type { World } from "../src/world/world.ts";

/** Everything alive on a map that has nothing else yet. */
function createLife(plan: MapPlan): { life: Life; collider: Collider } {
  const collider = new Collider();
  const furniture = { layout: new Promise<never>(() => {}) };

  return { life: new Life(new Scene(), { plan, collider, furniture } as unknown as World), collider };
}

/** Whether there is anything to stand on between 20 and 80 m above the ground. */
function hasPlatform(collider: Collider): boolean {
  for (let x = 100; x <= 120; x += 0.5) {
    for (let z = -25; z <= -5; z += 0.5) {
      if (collider.raycast(new Vector3(x, 80, z), new Vector3(0, -1, 0), 60)) {
        return true;
      }
    }
  }

  return false;
}

describe("the trumpeter of St. Mary's", () => {
  it("has his balcony in Kraków", () => {
    const { life, collider } = createLife(KRAKOW);

    expect(life.bugler).not.toBeNull();
    expect(hasPlatform(collider)).toBe(true);
  });

  it("leaves nothing behind in Sopot", () => {
    const { life, collider } = createLife(SOPOT);

    expect(life.bugler).toBeNull();
    expect(hasPlatform(collider)).toBe(false);
  });
});
