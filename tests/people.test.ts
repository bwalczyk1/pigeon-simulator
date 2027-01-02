import { BoxGeometry, PlaneGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { Crowd } from "../src/life/crowd.ts";
import { Ground } from "../src/life/ground.ts";
import { KRAKOW } from "../src/maps/krakow.ts";
import { Person } from "../src/life/person.ts";
import { createPerson, PERSON_MODELS } from "../src/life/person-model.ts";
import { randomFrom } from "../src/props/parts.ts";
import { Collider } from "../src/world/collider.ts";

/** Paved square of 200 x 200 m with a house in the middle. */
function createWorld(): Collider {
  const collider = new Collider();
  collider.addGeometry(new PlaneGeometry(200, 200).rotateX(-Math.PI / 2), new Vector3(), "ground");
  collider.addGeometry(new BoxGeometry(20, 12, 20), new Vector3(0, 6, 0), "city");

  return collider;
}

describe("Ground", () => {
  const ground = new Ground(createWorld());

  it("finds paving under the open sky only", () => {
    expect(ground.openAir(30, 30)).toMatchObject({ x: 30, y: 0, z: 30, sunny: true });
    expect(ground.openAir(0, 0)).toBeNull();
    expect(ground.openAir(500, 0)).toBeNull();
  });

  it("knows the shade of buildings", () => {
    // The sun stands in the south, so the shade is north of the house.
    expect(ground.openAir(0, -14)?.sunny).toBe(false);
    expect(ground.openAir(0, 14)?.sunny).toBe(true);
  });

  it("finds ways around a house but not through it", () => {
    const from = ground.openAir(-20, 0)!;

    expect(ground.way(from, 20, 0)).toBeNull();
    expect(ground.way(from, -20, 30)?.at(-1)).toMatchObject({ x: -20, z: 30 });
  });
});

describe("Person", () => {
  const ground = new Ground(createWorld());

  it("strolls around without entering the house", () => {
    const person = new Person(randomFrom(5));
    person.place(ground.openAir(14, 0)!);
    let walked = 0;

    for (let i = 0; i < 60 * 90; i++) {
      const { x, z } = person;
      person.step(ground, 1 / 60);
      walked += Math.hypot(person.x - x, person.z - z);
      expect(Math.max(Math.abs(person.x), Math.abs(person.z))).toBeGreaterThan(10);
    }

    expect(walked).toBeGreaterThan(20);
  });

  it("is shocked by a hit, runs away and calms down", () => {
    const person = new Person(randomFrom(2));
    person.place(ground.openAir(40, 40)!);
    person.hit();
    const seconds = (count: number) => Array.from({ length: count * 60 }).forEach(() => person.step(ground, 1 / 60));

    seconds(1);
    expect(person.mood).toBe("shocked");
    expect(person.panic).toBeGreaterThan(0.9);
    expect(person.splat).toBeGreaterThan(0.9);

    const start = { x: person.x, z: person.z };
    seconds(4);
    expect(person.mood).toBe("fleeing");
    expect(Math.hypot(person.x - start.x, person.z - start.z)).toBeGreaterThan(3);

    seconds(60);
    expect(["walking", "standing"]).toContain(person.mood);
    expect(person.panic).toBeLessThan(0.1);
    expect(person.isDirty).toBe(false);
  });
});

describe("Crowd", () => {
  const ground = new Ground(createWorld());

  it("fills the surroundings and follows the player", () => {
    const crowd = new Crowd(ground, 60, KRAKOW.people, randomFrom(1));
    crowd.fill({ x: 40, z: 40 }, 40);
    expect(crowd.people).toHaveLength(40);

    for (let i = 0; i < 300; i++) {
      crowd.step({ x: -90, z: -90 }, 40, 1 / 60);
    }

    expect(crowd.people.every(({ x, z }) => Math.hypot(x + 90, z + 90) < 130)).toBe(true);
  });

  it("draws everybody once, also those who are met more often", () => {
    const once = new Crowd(ground, 60, ["tourist", "lady"], randomFrom(1));
    const often = new Crowd(ground, 60, ["tourist", "lady", "tourist", "tourist"], randomFrom(1));
    expect(often.group.children).toHaveLength(once.group.children.length);

    often.fill({ x: 30, z: 30 }, 60);
    const tourists = often.people.filter(({ kind }) => kind === "tourist").length;
    expect(tourists).toBeGreaterThan(often.people.length * 0.6);
  });

  it("is there at once when the player starts somewhere else", () => {
    const crowd = new Crowd(ground, 60, KRAKOW.people, randomFrom(1));
    crowd.fill({ x: -80, z: -80 }, 30);
    crowd.fill({ x: 90, z: 90 }, 30);

    expect(crowd.people).toHaveLength(30);
    expect(crowd.people.every(({ x, z }) => Math.hypot(x - 90, z - 90) < 130)).toBe(true);
  });

  it("shrinks when the picture has to get lighter", () => {
    const crowd = new Crowd(ground, 60, KRAKOW.people, randomFrom(1));
    crowd.fill({ x: 40, z: 40 }, 40);
    crowd.step({ x: 40, z: 40 }, 10, 1 / 60);

    expect(crowd.people).toHaveLength(10);
  });

  it("tells who stands at a point", () => {
    const crowd = new Crowd(ground, 60, KRAKOW.people, randomFrom(1));
    crowd.fill({ x: 40, z: 40 }, 40);
    const [person] = crowd.people;

    expect(crowd.at({ x: person.x, y: person.y + 1, z: person.z })).not.toBeNull();
    expect(crowd.at({ x: person.x, y: person.y + 5, z: person.z })).toBeNull();
  });

  it("loses a pretzel once and gets a new one when it starts again", () => {
    const crowd = new Crowd(ground, 60, KRAKOW.people, randomFrom(1));
    crowd.fill({ x: 40, z: 40 }, 40);
    const [snacker] = crowd.people.filter(({ kind }) => kind === "snacker");
    const [lady] = crowd.people.filter(({ kind }) => kind === "lady");

    expect(lady.letGo()).toBeNull();
    expect(snacker.letGo()).toBe("pretzel");
    expect(snacker.kind).toBe("robbed");
    expect(snacker.letGo()).toBeNull();
    expect(lady.kind).toBe("lady");

    crowd.fill({ x: 40, z: 40 }, 40);
    expect(snacker.kind).toBe("snacker");
  });
});

describe.each(PERSON_MODELS)("model of a %s", (kind) => {
  it("stands on the ground, looks to -z and knows its limbs", () => {
    const geometry = createPerson(kind);
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;

    expect(Math.abs(min.y)).toBeLessThan(0.03);
    expect(max.y).toBeGreaterThan(1.7);
    expect(max.y).toBeLessThan(1.95);
    expect(geometry.attributes.part.count).toBe(geometry.attributes.position.count);
  });
});
