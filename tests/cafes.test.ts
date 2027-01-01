import { BoxGeometry, InstancedMesh, PlaneGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { Cafes, type Diner, groupTables, type Waiter } from "../src/life/cafes.ts";
import { Grudge } from "../src/life/grudge.ts";
import { Ground } from "../src/life/ground.ts";
import { HIP } from "../src/life/person-model.ts";
import { Score } from "../src/life/score.ts";
import { createDiner, createWaiter } from "../src/life/town-models.ts";
import { PigeonBody } from "../src/pigeon/pigeon-body.ts";
import { GULL } from "../src/pigeon/species.ts";
import { createPole, createTable, SEAT_HEIGHT, seatsAt } from "../src/props/cafe.ts";
import { randomFrom } from "../src/props/parts.ts";
import { PropSet } from "../src/props/prop-set.ts";
import { Collider } from "../src/world/collider.ts";
import type { Turned } from "../src/world/prop-layout.ts";

const STEP = 1 / 30;
const GROUND = 2;

class Tables extends PropSet {
  constructor(tables: readonly Turned[]) {
    super();
    this.add(createTable(), tables.map((at) => ({ at, yaw: at.yaw })));
    this.add(createPole(), tables.map((at) => ({ at })));
  }
}

/** Rows of tables on a large square. */
const rows = (count: number, spacing = 4.5): Turned[] =>
  Array.from({ length: count ** 2 }, (_, i) => ({ x: (i % count) * spacing, y: GROUND, z: Math.floor(i / count) * spacing, yaw: i * 1.3 }));

function createGarden(tables: readonly Turned[], walls: BoxGeometry[] = []) {
  const collider = new Collider();
  collider.addGeometry(new PlaneGeometry(300, 300).rotateX(-Math.PI / 2), new Vector3(0, GROUND, 0), "ground");
  new Tables(tables).addTo(collider);

  for (const wall of walls) {
    collider.addGeometry(wall, new Vector3(0, GROUND, 0), "city");
  }

  const ground = new Ground(collider);
  const cafes = new Cafes(tables, ground, randomFrom(8));

  const run = (seconds: number, isDone: () => boolean = () => false, player = { x: 0, z: 0 }) => {
    for (let time = 0; time < seconds; time += STEP) {
      if (isDone()) {
        return time;
      }

      cafes.step(player, STEP);
    }

    return seconds;
  };

  return { collider, ground, cafes, run };
}

describe("chairs of a table", () => {
  it("are where the model has them", () => {
    const table = { x: 12, y: GROUND, z: -7, yaw: 0.8 };
    const { collider } = createGarden([table]);

    for (const { x, z, yaw } of seatsAt(table)) {
      const hit = collider.raycast(new Vector3(x, GROUND + 2, z), new Vector3(0, -1, 0), 3)!;
      expect(hit.point.y).toBeCloseTo(GROUND + SEAT_HEIGHT);
      // The table is in front of whoever sits there.
      const top = collider.raycast(new Vector3(x - Math.sin(yaw) * 0.7, GROUND + 2, z - Math.cos(yaw) * 0.7), new Vector3(0, -1, 0), 3)!;
      expect(top.point.y).toBeGreaterThan(GROUND + 0.7);
    }
  });
});

describe("tables", () => {
  it("belong together when they stand close to each other", () => {
    const groups = groupTables([...rows(3), { x: 60, z: 60 }, { x: 64, z: 60 }]);

    expect(groups.map(({ length }) => length).sort()).toEqual([2, 9]);
  });
});

describe("guests of a café", () => {
  it("sit on almost every second chair, and most of them eat something", () => {
    const { cafes: { diners } } = createGarden(rows(8));
    const share = diners.length / (64 * 3);
    expect(share).toBeGreaterThan(0.36);
    expect(share).toBeLessThan(0.56);
    const eating = diners.filter(({ snack }) => snack).length / diners.length;
    expect(eating).toBeGreaterThan(0.55);
    expect(eating).toBeLessThan(0.9);

    for (const { y, size } of diners) {
      expect(y + HIP * size).toBeCloseTo(GROUND + SEAT_HEIGHT, 0);
    }
  });

  it("leave chairs alone that stand in a wall or cannot be left", () => {
    const wall = (width: number, depth: number, x: number, z: number) => new BoxGeometry(width, 6, depth).translate(x, 3, z);
    const closed = createGarden(rows(2), [wall(0.3, 9, -2, 2), wall(0.3, 9, 7.5, 2), wall(10, 0.3, 2.7, -2), wall(10, 0.3, 2.7, 7)]);
    expect(closed.cafes.diners.length).toBeGreaterThan(0);

    // Nowhere more than two metres away from a wall.
    const narrow = createGarden([{ x: 0, y: GROUND, z: 0, yaw: 0 }], [wall(0.3, 4, -1.5, 0), wall(0.3, 4, 2.4, 0), wall(4, 0.3, 0.5, -1.7), wall(4, 0.3, 0.5, 1.7)]);
    expect(narrow.cafes.diners).toHaveLength(0);
    expect(narrow.cafes.waiters).toHaveLength(0);
  });

  const sitting = (diner: Diner) => {
    const { x, y, z } = diner;

    return () => diner.isSettled && Math.hypot(diner.x - x, diner.y - y, diner.z - z) < 0.05;
  };

  it("jump up when something falls on them, run away and come back", () => {
    const { cafes, run } = createGarden(rows(4));
    const [diner] = cafes.diners;
    const isBack = sitting(diner);
    const { x, z } = diner;
    run(1);
    expect(isBack()).toBe(true);
    diner.hit();
    run(1);
    expect(diner.settled).toBeLessThan(0.05);
    expect(diner.y).toBeCloseTo(GROUND, 1);
    run(5);
    expect(Math.hypot(diner.x - x, diner.z - z)).toBeGreaterThan(3);
    expect(run(90, isBack)).toBeLessThan(90);
  });

  it("run after the thief of their food and sit down again with something new", () => {
    const { collider, ground, cafes, run } = createGarden(rows(3));
    const grudge = new Grudge(ground);
    const body = new PigeonBody(collider, { minX: -140, maxX: 140, minZ: -140, maxZ: 140 }, GULL.tuning);
    const diner = cafes.diners.find(({ snack }) => snack)!;
    const isBack = sitting(diner);
    const { x, z } = diner;
    body.place(new Vector3(x + 9, GROUND + 0.2, z + 14), 0, "grounded");
    expect(diner.letGo()).not.toBeNull();
    expect(diner.letGo()).toBeNull();
    grudge.provoke(diner);
    let farthest = 0;

    for (let time = 0; time < 12 && grudge.items.length > 0; time += STEP) {
      cafes.step(body.position, STEP);
      grudge.step(body, cafes.diners, STEP);
      farthest = Math.max(farthest, Math.hypot(diner.x - x, diner.z - z));
    }

    expect(farthest).toBeGreaterThan(4);
    expect(grudge.items).toHaveLength(0);
    run(90, isBack);
    expect(isBack()).toBe(true);
    expect(run(60, () => diner.snack !== null)).toBeLessThan(60);
  });

  it("are all back in their places when the game starts again", () => {
    const { cafes, run } = createGarden(rows(3));

    for (const diner of cafes.diners) {
      diner.hit();
    }

    run(4);
    cafes.reset();
    expect(cafes.diners.every(({ isSettled, isDirty, isCalm }) => isSettled && !isDirty && isCalm)).toBe(true);
  });

  it("are drawn up to a distance that depends on the device", () => {
    const { cafes } = createGarden(rows(3));

    const drawn = (distance: number, propDistance: number) => {
      cafes.update(new Vector3(distance, GROUND + 5, 0), { propDistance, contourDistance: 60 });
      let count = 0;
      cafes.group.traverse((item) => (count += item instanceof InstancedMesh ? item.count : 0));

      return count;
    };

    expect(drawn(20, 1)).toBeGreaterThan(drawn(90, 1));
    expect(drawn(90, 1)).toBeGreaterThan(0);
    expect(drawn(90, 0.5)).toBe(0);
    expect(drawn(200, 1)).toBe(0);
  });

  it("rest while nobody is there to see them", () => {
    const { cafes, run } = createGarden(rows(3));
    const [diner] = cafes.diners;
    diner.letGo();
    run(5, undefined, { x: 400, z: 0 });
    expect(diner.snack).toBeNull();
    const { stride } = diner;
    run(1, undefined, { x: 400, z: 0 });
    expect(diner.stride).toBe(stride);
  });
});

describe("waiters", () => {
  const isBesideTable = ({ x, z }: Waiter, tables: Turned[]) => tables.some((table) => Math.hypot(table.x - x, table.z - z) < 3.2);

  it("carry ice cream from table to table without walking through them", () => {
    const tables = rows(4);
    const { cafes, run } = createGarden(tables);
    expect(cafes.waiters).toHaveLength(3);
    const [waiter] = cafes.waiters;
    const visited = new Set<number>();
    let walked = 0;

    for (let i = 0; i < 240; i++) {
      const { x, z } = waiter;
      run(0.5);
      walked += Math.hypot(waiter.x - x, waiter.z - z);
      const nearest = tables.findIndex((table) => Math.hypot(table.x - waiter.x, table.z - waiter.z) < 2);
      visited.add(nearest);
      expect(tables.every((table) => Math.hypot(table.x - waiter.x, table.z - waiter.z) > 0.25)).toBe(true);
    }

    expect(walked).toBeGreaterThan(25);
    expect(visited.size).toBeGreaterThan(4);
    expect(isBesideTable(waiter, tables)).toBe(true);
  });

  it("fetch something new when the tray is empty, and serve those who wait", () => {
    const { cafes, run } = createGarden(rows(3));
    const [waiter] = cafes.waiters;
    expect(waiter.letGo()).toBe("iceCream");
    expect(waiter.snack).toBeNull();
    const time = run(40, () => waiter.snack !== null);
    expect(time).toBeGreaterThan(8);
    expect(time).toBeLessThan(40);
    const guest = cafes.diners.find(({ snack }) => snack)!;
    guest.letGo();
    waiter.place({ ...guest.standing });
    run(1);
    expect(guest.snack).not.toBeNull();
  });
});

describe("models of a café", () => {
  it.each(["man", "woman"] as const)("of a %s stand on the ground with and without a meal", (look) => {
    const sizes = ([null, "iceCream", "waffle", "fries"] as const).map((meal) => {
      const geometry = createDiner(look, meal);
      geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox!;
      expect(Math.abs(min.y)).toBeLessThan(0.03);
      expect(max.y).toBeLessThan(1.95);

      return geometry.attributes.position.count;
    });

    expect(new Set(sizes).size).toBe(4);
  });

  it("of a waiter shows whether the tray is full", () => {
    expect(createWaiter(true).attributes.position.count).toBeGreaterThan(createWaiter(false).attributes.position.count);
  });

  it("are worth points like anybody else", () => {
    expect(new Score().hit("diner", 0).points).toBe(100);
    expect(new Score().hit("waiter", 0).points).toBeGreaterThan(100);
  });
});
