import { PlaneGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { FOOD_MODELS } from "../src/life/food-models.ts";
import { createPerson } from "../src/life/person-model.ts";
import { ZAKOPANE } from "../src/maps/zakopane.ts";
import { HighlandStalls, inFrontOf, STALL, stallFood, type StallPlace } from "../src/props/highland-stalls.ts";
import { Collider } from "../src/world/collider.ts";
import type { MapManifest } from "../src/world/tile-format.ts";

const [landmark] = ZAKOPANE.createLandmarks({} as MapManifest, null);
const STALLS = ZAKOPANE.meetingPoints;

describe("the booths of Zakopane", () => {
  it("stand apart from each other, with somebody in front of them", () => {
    expect(STALLS.length).toBeGreaterThan(25);

    for (const [i, { x, z }] of STALLS.entries()) {
      expect(STALLS.slice(0, i).every((other) => Math.hypot(other.x - x, other.z - z) > STALL.width)).toBe(true);
    }
  });

  it("offer smoked cheese on the street, at the market and at the top", () => {
    const cheese = ZAKOPANE.food.filter(({ kind }) => kind === "oscypek").map(({ at }) => at);

    expect(cheese.filter(({ y }) => y > 20 && y < 60).length).toBeGreaterThan(7);
    expect(cheese.filter(({ y }) => y <= 20).length).toBeGreaterThan(3);
    expect(cheese.filter(({ y }) => y > 300).length).toBeGreaterThan(2);
  });

  it("are solid, can be hit, and have room for a raven on the roof", () => {
    const collider = new Collider();
    collider.addGeometry(new PlaneGeometry(100, 100).rotateX(-Math.PI / 2), new Vector3(), "ground");
    const place: StallPlace = { x: 5, y: 0, z: -4, yaw: 1, goods: "cheese" };
    const stalls = new HighlandStalls([place, { ...place, x: 20, goods: "souvenirs" }]);
    stalls.addTo(collider);

    for (const x of [5, 20]) {
      const hit = collider.groundBelow(new Vector3(x, 30, -4), 60)!;
      expect(hit.kind).toBe("prop");
      expect(hit.point.y).toBeGreaterThan(STALL.height + 1);
      expect(stalls.targetAt(x, -4)).toBe("highlandStall");
    }

    const { x, z } = inFrontOf(place);
    expect(collider.groundBelow(new Vector3(x, 30, z), 60)!.kind).toBe("ground");
    expect(stalls.targetAt(x + 3, z)).toBeNull();
    expect(stallFood([place, { ...place, goods: "souvenirs" }])).toHaveLength(1);
  });

  it("are no place to park", () => {
    const { x, z } = ZAKOPANE.food[0].at;

    expect(ZAKOPANE.isRealCar({ x, z })).toBe(false);
    expect(ZAKOPANE.isRealCar({ x: x + 30, z: z + 30 })).toBe(true);
    expect(landmark.group).toBeDefined();
  });
});

describe("the people of Zakopane", () => {
  it("carry smoked cheese, and some of them come from the mountains", () => {
    expect(ZAKOPANE.people).toEqual(expect.arrayContaining(["cheeseEater", "highlander", "highlandWoman"]));

    for (const kind of ZAKOPANE.people) {
      const geometry = createPerson(kind);
      geometry.computeBoundingBox();
      expect(geometry.boundingBox!.max.y).toBeLessThan(2);
      expect(geometry.attributes.part.count).toBe(geometry.attributes.position.count);
    }
  });

  it("drop cheese that is as large as other food", () => {
    const [cheese, pretzel] = (["oscypek", "pretzel"] as const).map((kind) => {
      const geometry = FOOD_MODELS[kind]();
      geometry.computeBoundingBox();

      return geometry.boundingBox!.getSize(new Vector3());
    });

    expect(cheese.x / pretzel.x).toBeGreaterThan(0.7);
    expect(cheese.x / pretzel.x).toBeLessThan(1.5);
  });
});
