import { BoxGeometry, PlaneGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { Carriages } from "../src/life/carriages.ts";
import { Droppings } from "../src/life/droppings.ts";
import { Ground } from "../src/life/ground.ts";
import { Person } from "../src/life/person.ts";
import { IDLE_CONTROLS, PigeonBody } from "../src/pigeon/pigeon-body.ts";
import { TUNING } from "../src/pigeon/tuning.ts";
import { Collider } from "../src/world/collider.ts";

const DT = 1 / 60;
const DOWN = new Vector3(0, -1, 0);

function createSquare(): Collider {
  const collider = new Collider();
  collider.addGeometry(new PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new Vector3(), "ground");

  return collider;
}

describe("MovingPart", () => {
  const collider = createSquare();
  const part = collider.addMoving(new BoxGeometry(1, 2, 6).translate(0, 1, 0), "carriage");

  it("is hit where it is now, however it is turned", () => {
    part.place(10, 0, 0, 0);
    expect(collider.raycast(new Vector3(10, 5, 2.5), DOWN, 10)).toMatchObject({ kind: "carriage", carrier: part });
    expect(collider.raycast(new Vector3(12.5, 5, 0), DOWN, 10)?.kind).toBe("ground");

    part.place(10, 0, 0, Math.PI / 2);
    expect(collider.raycast(new Vector3(12.5, 5, 0), DOWN, 10)?.point.y).toBeCloseTo(2);
    expect(collider.raycast(new Vector3(10, 5, 2.5), DOWN, 10)?.kind).toBe("ground");

    const side = collider.raycast(new Vector3(0, 1, 0), new Vector3(1, 0, 0), 20)!;
    expect(side.point.x).toBeCloseTo(7);
    expect(side.normal.x).toBeCloseTo(-1);

    const contact = collider.sphereContact(new Vector3(10, 1, 0.55), 0.12)!;
    expect(contact.normal.z).toBeCloseTo(1);
  });

  it("does not count as shade", () => {
    part.place(10, 0, 0, 0);
    expect(collider.isClear(new Vector3(10, 5, 0), DOWN, 4)).toBe(true);
  });

  it("takes a pigeon along that stands on it, also around a corner", () => {
    part.place(0, 0, 0, 0);
    const body = new PigeonBody(collider, { minX: -190, maxX: 190, minZ: -190, maxZ: 190 });
    body.place(new Vector3(0, 2.3, 2), 0);
    let yaw = 0;

    const step = () => {
      yaw += 0.01;
      part.place(-Math.sin(yaw) * 20, 0, 20 - Math.cos(yaw) * 20, yaw);
      body.step({ ...IDLE_CONTROLS, brake: body.mode === "flying" }, DT);
    };

    // Comes down on the part while that still stands.
    for (let i = 0; i < 60; i++) {
      body.step({ ...IDLE_CONTROLS, brake: true }, DT);
    }

    expect(body.mode).toBe("grounded");

    for (let i = 0; i < 200; i++) {
      step();
    }

    expect(body.mode).toBe("grounded");
    expect(body.position.y).toBeCloseTo(2 + TUNING.radius, 1);
    // Still 2 m behind the middle.
    expect(Math.hypot(body.position.x - part.pose.x, body.position.z - part.pose.z)).toBeCloseTo(2, 0);
    expect(body.yaw).toBeCloseTo(yaw, 0);

    body.step({ ...IDLE_CONTROLS, takeoff: true }, DT);
    expect(body.mode).toBe("flying");
  });
});

describe("Carriages", () => {
  const create = () => {
    const collider = createSquare();
    const ground = new Ground(collider);

    return { collider, ground, carriages: new Carriages(collider, ground) };
  };

  it("drive around the square one after the other, with the horses in front", () => {
    const { carriages } = create();
    const [first] = carriages.items;
    const start = { ...first.body };

    for (let i = 0; i < 60 * 20; i++) {
      carriages.step([], DT);
    }

    const moved = Math.hypot(first.body.x - start.x, first.body.z - start.z);
    expect(moved).toBeGreaterThan(30);
    expect(moved).toBeLessThan(50);

    for (const [i, { body, horses, way }] of carriages.items.entries()) {
      expect(Math.hypot(horses.x - body.x, horses.z - body.z)).toBeCloseTo(3.4, 0);
      const ahead = -(horses.x - body.x) * Math.sin(body.yaw) - (horses.z - body.z) * Math.cos(body.yaw);
      expect(ahead).toBeGreaterThan(3);
      const next = carriages.items[(i + 1) % carriages.items.length].way;
      expect((next - way + carriages.length) % carriages.length).toBeGreaterThan(100);
    }
  });

  it("let people step aside instead of running them over", () => {
    const { carriages, ground } = create();
    const [{ horses }] = carriages.items;
    const ahead = 6;
    const person = new Person(() => 0.5);
    person.place(ground.openAir(horses.x - Math.sin(horses.yaw) * ahead, horses.z - Math.cos(horses.yaw) * ahead)!);
    let nearest = Infinity;

    for (let i = 0; i < 60 * 8; i++) {
      person.step(ground, DT);
      carriages.step([person], DT);
      nearest = Math.min(nearest, Math.hypot(person.x - horses.x, person.z - horses.z));
    }

    expect(nearest).toBeGreaterThan(1.1);
    expect(carriages.items[0].speed).toBeGreaterThan(1.5);
  });

  it("can be hit by droppings, which leave no stain in the air behind them", () => {
    const { carriages, collider } = create();
    const { x, z } = carriages.items[0].horses;
    const droppings = new Droppings<string>(collider, () => null);
    droppings.release(new Vector3(x + Math.cos(carriages.items[0].horses.yaw) * 0.42, 6, z - Math.sin(carriages.items[0].horses.yaw) * 0.42), new Vector3());
    let hit = null;

    for (let i = 0; i < 120 && !hit; i++) {
      [hit] = droppings.step(DT);
    }

    expect(hit?.surface?.kind).toBe("carriage");
  });
});
