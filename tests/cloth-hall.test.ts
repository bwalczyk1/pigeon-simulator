import { BoxGeometry, PlaneGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { Ground } from "../src/life/ground.ts";
import { CLOTH_HALL_FOOD, CLOTH_HALL_OPENINGS, ClothHall } from "../src/props/cloth-hall.ts";
import { Collider } from "../src/world/collider.ts";
import { Openings } from "../src/world/opening.ts";

const EAST = new Vector3(1, 0, 0);

describe("Openings", () => {
  /** A way from west to east through a wall at x = 0, 4 m wide and 5 m high. */
  const openings = new Openings([{ from: { x: -5, z: 0 }, to: { x: 5, z: 0 }, halfWidth: 2, spring: 3, rise: 2 }]);

  const wallWith = (cut: Openings | null, kind: "city" | "prop" = "city") => {
    const collider = new Collider(cut);
    collider.addGeometry(new BoxGeometry(1, 20, 60), new Vector3(0, 10, 0), kind);

    return collider;
  };

  it("have a round top", () => {
    expect(openings.contains(0, 4.9, 0)).toBe(true);
    expect(openings.contains(0, 5.1, 0)).toBe(false);
    expect(openings.contains(0, 2.9, 1.9)).toBe(true);
    expect(openings.contains(0, 4.5, 1.9)).toBe(false);
    expect(openings.contains(6, 1, 0)).toBe(false);
  });

  it("let rays and pigeons through a scanned wall, but only there", () => {
    const wall = wallWith(openings);
    const cast = (y: number, z: number) => wall.raycast(new Vector3(-4, y, z), EAST, 20)?.distance ?? null;

    expect(cast(2, 0)).toBeNull();
    expect(cast(2, 3)).toBeCloseTo(3.5);
    expect(cast(8, 0)).toBeCloseTo(3.5);
    expect(wallWith(null).raycast(new Vector3(-4, 2, 0), EAST, 20)).not.toBeNull();

    const pigeon = new Vector3(-4, 2, 0);
    wall.moveSphere(pigeon, new Vector3(8, 0, 0), 0.12);
    expect(pigeon.x).toBeCloseTo(4);

    pigeon.set(-4, 2, 3);
    wall.moveSphere(pigeon, new Vector3(8, 0, 0), 0.12);
    expect(pigeon.x).toBeLessThan(-0.6);
  });

  it("do not remove our own models", () => {
    expect(wallWith(openings, "prop").raycast(new Vector3(-4, 2, 0), EAST, 20)).not.toBeNull();
  });

  it("find what lies behind an opening", () => {
    const collider = wallWith(openings);
    collider.addGeometry(new BoxGeometry(1, 20, 60), new Vector3(12, 10, 0));

    expect(collider.raycast(new Vector3(-4, 2, 0), EAST, 30)?.distance).toBeCloseTo(15.5);
    expect(collider.isClear(new Vector3(-4, 2, 0), EAST, 15)).toBe(true);
    expect(collider.isClear(new Vector3(-4, 2, 0), EAST, 16)).toBe(false);
  });
});

describe("ClothHall", () => {
  // The scan as one solid block, with the paving around it.
  const collider = new Collider(new Openings(CLOTH_HALL_OPENINGS));
  const yaw = -0.495;
  const middle = new Vector3(-3.2, 0, -13.6);
  collider.addGeometry(new BoxGeometry(35, 18, 108).translate(0, 9, 0).rotateY(yaw), middle);
  collider.addGeometry(new PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new Vector3(0, 1.45, 0), "ground");
  new ClothHall().addTo(collider);

  /** Point of the building: metres across, up and along. */
  const place = (x: number, y: number, z: number) => new Vector3(x, 0, z).applyAxisAngle(new Vector3(0, 1, 0), yaw).add(middle).setY(y);

  it.each([
    ["along, by the western arches", [-2, 4.5, -62], [-2.65, 4.5, 62]],
    ["along, by the eastern arches", [3.1, 4.5, -62], [2.3, 4.5, 62]],
    ["across", [-24, 4, -1.1], [24, 4, 1.05]],
  ] as [string, [number, number, number], [number, number, number]][])("can be crossed %s", (_, from, to) => {
    const [start, end] = [place(...from), place(...to)];
    const way = end.clone().sub(start);

    expect(collider.raycast(start, way.clone().normalize(), way.length())).toBeNull();
    const pigeon = start.clone();
    collider.moveSphere(pigeon, way, 0.12);
    expect(pigeon.distanceTo(end)).toBeLessThan(0.01);
  });

  it("is closed everywhere else", () => {
    for (const [x, y, z] of [[0, 4, -25], [0, 4, 20], [0, 5, 10]]) {
      const inside = place(x, y, z);

      for (const direction of [place(1, 0, 0), place(-1, 0, 0)]) {
        const way = direction.sub(place(0, 0, 0)).normalize();
        expect(collider.raycast(inside, way, 40)?.distance).toBeLessThan(6);
      }

      expect(collider.raycast(inside, new Vector3(0, 1, 0), 40)?.distance).toBeLessThan(8);
      expect(collider.raycast(inside, new Vector3(0, -1, 0), 40)?.kind).toBe("ground");
    }
  });

  it("has room for people and food, in the shade", () => {
    const ground = new Ground(collider);

    for (const { x, y, z } of CLOTH_HALL_FOOD) {
      const spot = ground.openAir(x, z);
      expect(spot?.y).toBeCloseTo(y, 1);
      expect(spot?.sunny).toBe(false);
    }

    const spot = ground.openAir(CLOTH_HALL_FOOD[0].x, CLOTH_HALL_FOOD[0].z)!;
    expect(ground.way(spot, CLOTH_HALL_FOOD[1].x, CLOTH_HALL_FOOD[1].z)).not.toBeNull();
    // Out to the square through the arch in the west.
    const crossing = place(0, 0, -0.05);
    const outside = place(-22, 0, -1.03);
    expect(ground.way(ground.openAir(crossing.x, crossing.z)!, outside.x, outside.z)).not.toBeNull();
  });
});
