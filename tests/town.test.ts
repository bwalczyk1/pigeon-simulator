import { describe, expect, it } from "vitest";
import { KRAKOW } from "../src/maps/krakow.ts";
import { SOPOT } from "../src/maps/sopot.ts";
import { kioskFood } from "../src/props/beach.ts";

/** Everything further west than this is the town, and everything else the beach and the pier. */
const TOWN = -90;

describe("booths of the town", () => {
  const food = SOPOT.food.filter(({ at }) => at.x < TOWN);

  it("stand from Monciak to the square in front of the pier, and people gather there", () => {
    expect(food.length).toBeGreaterThanOrEqual(5);
    expect(new Set(food.map(({ kind }) => kind)).size).toBe(3);

    for (const { at } of food) {
      expect(SOPOT.meetingPoints.some(({ x, z }) => Math.hypot(x - at.x, z - at.z) < 3)).toBe(true);
    }

    expect(SOPOT.meetingPoints.filter(({ x }) => x < TOWN).length).toBeGreaterThan(15);
    expect(KRAKOW.meetingPoints).toHaveLength(0);
  });

  it("have their food on the ground that they stand on, in front of the open side", () => {
    const [{ at }] = kioskFood([{ x: -300, y: 4.5, z: 20, yaw: Math.PI / 2, treat: "fries" }]);

    expect(at.y).toBe(4.5);
    expect(at.x).toBeGreaterThan(-298);
    expect(at.z).toBeCloseTo(20);
    expect(new Set(food.map(({ at: { y } }) => y)).size).toBeGreaterThan(3);
  });
});

describe("the course through the town", () => {
  it("leads from Krzywy Domek to the lighthouse", () => {
    const course = SOPOT.courses.find(([[x]]) => x < -300)!;
    const [from, to] = [course[0], course.at(-1)!];

    expect(Math.hypot(from[0] + 344, from[1] - 242)).toBeLessThan(32);
    expect(Math.hypot(to[0] + 95, to[1] - 123)).toBeLessThan(20);
  });
});
