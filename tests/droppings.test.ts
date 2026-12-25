import { BoxGeometry, PlaneGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { Droppings } from "../src/life/droppings.ts";
import { COMBO_TIME, Score } from "../src/life/score.ts";
import { Collider } from "../src/world/collider.ts";

const STEP = 1 / 60;

/** Paved square of 300 x 300 m with a house in the middle. */
function createWorld(): Collider {
  const collider = new Collider();
  collider.addGeometry(new PlaneGeometry(300, 300).rotateX(-Math.PI / 2), new Vector3(), "ground");
  collider.addGeometry(new BoxGeometry(20, 12, 20), new Vector3(0, 6, 0), "city");

  return collider;
}

describe("Score", () => {
  it("rewards height and hits in a row", () => {
    const score = new Score();
    expect(score.hit("person", 10)).toEqual({ points: 120, multiplier: 1 });
    expect(score.hit("person", 0)).toEqual({ points: 200, multiplier: 2 });
    expect(score.points).toBe(320);
  });

  it("loses the combo after a while", () => {
    const score = new Score();
    score.hit("car", 0);
    score.hit("car", 0);
    score.step(COMBO_TIME - 1);
    expect(score.combo).toBe(2);
    score.step(1.1);
    expect(score.combo).toBe(0);
    expect(score.longestCombo).toBe(2);
  });

  it("gives nothing for the ground and keeps the combo", () => {
    const score = new Score();
    score.hit("person", 0);

    expect(score.hit("ground", 20).points).toBe(0);
    expect(score.combo).toBe(1);
    expect(score.hits).toBe(1);
  });

  it("limits the multiplier", () => {
    const score = new Score();
    const awards = Array.from({ length: 9 }, () => score.hit("person", 0));

    expect(awards.at(-1)!.multiplier).toBe(5);
  });
});

describe("Droppings", () => {
  const run = (droppings: Droppings<string>) => {
    for (let i = 0; i < 60 * 10; i++) {
      const [impact] = droppings.step(STEP);

      if (impact) {
        return impact;
      }
    }

    throw new Error("nothing was hit");
  };

  it("land where the ring shows it", () => {
    const droppings = new Droppings<string>(createWorld(), () => null);
    const position = new Vector3(50, 20, 50);
    const velocity = new Vector3(8, 1, -4);
    const predicted = droppings.predict(position, velocity)!;
    droppings.release(position, velocity);
    const impact = run(droppings);

    expect(impact.position.distanceTo(predicted.point)).toBeLessThan(0.7);
    expect(impact.surface?.kind).toBe("ground");
    expect(impact.height).toBeCloseTo(20, 0);
  });

  it("hit people before the ground, also at full speed", () => {
    const person = new Vector3(50, 0, 50);
    const at = (point: Vector3) => (Math.hypot(point.x - person.x, point.z - person.z) < 0.3 && point.y < 1.7 ? "somebody" : null);
    const droppings = new Droppings<string>(createWorld(), at);
    droppings.release(new Vector3(50, 60, 50), new Vector3(0, -30, 0));
    const impact = run(droppings);

    expect(impact.person).toBe("somebody");
    expect(impact.position.y).toBeGreaterThan(1.2);
  });

  it("stop at roofs", () => {
    const droppings = new Droppings<string>(createWorld(), () => null);
    droppings.release(new Vector3(0, 30, 0), new Vector3());
    const impact = run(droppings);

    expect(impact.surface?.kind).toBe("city");
    expect(impact.position.y).toBeCloseTo(12);
  });
});
