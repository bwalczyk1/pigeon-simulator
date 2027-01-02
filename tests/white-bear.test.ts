import { BoxGeometry, PlaneGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { Droppings } from "../src/life/droppings.ts";
import { Ground } from "../src/life/ground.ts";
import { PhotoCorner, type PhotoEvent, PhotoStage } from "../src/life/photo-corner.ts";
import { Score } from "../src/life/score.ts";
import { WhiteBear } from "../src/life/white-bear.ts";
import { randomFrom } from "../src/props/parts.ts";
import { Collider } from "../src/world/collider.ts";

const DT = 1 / 60;
const FAR = { position: new Vector3(60, 20, 0) };

function createScene() {
  const collider = new Collider();
  collider.addGeometry(new PlaneGeometry(300, 300).rotateX(-Math.PI / 2), new Vector3(0, 3, 0), "ground");
  const corner = new PhotoCorner(new Ground(collider), { x: 0, z: 0, yaw: 0 }, randomFrom(5));
  const events: { at: number; event: PhotoEvent }[] = [];
  let time = 0;

  const run = (seconds: number, player: { position: Vector3 } = FAR) => {
    for (const end = time + seconds; time < end; time += DT) {
      events.push(...corner.step(player, DT).map((event) => ({ at: time, event })));
    }
  };

  const count = (type: PhotoEvent["type"]) => events.filter(({ event }) => event.type === type).length;

  return { collider, corner, run, events, count };
}

describe("WhiteBear", () => {
  const above = (bear: WhiteBear, height: number) => new Vector3(bear.x, bear.y + height, bear.z);

  it("takes his head off when he is hit, complains for a while and puts it on again", () => {
    const bear = new WhiteBear({ x: 0, z: 0, yaw: 0 });
    expect(bear.isDressed && bear.isTarget).toBe(true);
    bear.hit();
    bear.step(1);
    expect(bear.isDressed || bear.isTarget).toBe(false);

    for (let time = 0; time < 8; time += DT) {
      bear.step(DT);
    }

    expect(bear.isDressed).toBe(true);
    // Not twice in a row.
    expect(bear.isTarget).toBe(false);

    for (let time = 0; time < 60; time += DT) {
      bear.step(DT);
    }

    expect(bear.isTarget).toBe(true);
    expect(bear.splat).toBeLessThan(0.01);
  });

  it("tells flying into him from sitting down on his head", () => {
    const bear = new WhiteBear({ x: 0, z: 0, yaw: 0 });
    const radius = 0.19;
    expect(bear.isHitBy(above(bear, 1.2).add(new Vector3(0, 0, 0.72)), new Vector3(0, 0, -9), radius)).toBe(true);
    expect(bear.isHitBy(above(bear, 1.2).add(new Vector3(0, 0, 0.72)), new Vector3(0, 0, -1), radius)).toBe(false);
    expect(bear.isHitBy(above(bear, 1.2).add(new Vector3(0, 0, 2)), new Vector3(0, 0, -9), radius)).toBe(false);
    expect(bear.isHitBy(above(bear, 1.2).add(new Vector3(0, 0, 0.72)), new Vector3(0, 0, 9), radius)).toBe(false);
    expect(bear.isHitBy(above(bear, bear.height + 0.15), new Vector3(0, -5, 0), radius)).toBe(false);
  });
});

describe("PhotoCorner", () => {
  it("arranges everybody in front of him", () => {
    const { corner } = createScene();
    expect(corner.people).toHaveLength(6);
    expect(corner.bear.y).toBe(3);
    expect(corner.tripod.z).toBeLessThan(-4);

    // Nobody stands in anybody else, or in the picture besides the one who pays for it.
    for (const [i, a] of corner.people.entries()) {
      for (const b of corner.people.slice(i + 1)) {
        expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.6);
      }
    }

    expect(corner.people.filter(({ x, z }) => Math.abs(x) < 1.2 && z < -0.5 && z > -4)).toHaveLength(0);
  });

  it("takes pictures of one after the other", () => {
    const { corner, run, events, count } = createScene();
    const models = new Set<number>();

    for (let i = 0; i < 60; i++) {
      run(1);
      const posing = corner.people.findIndex((person, k) => k > 0 && person.hasArrived && Math.hypot(person.x + 1, person.z + 0.05) < 0.3);
      models.add(posing);
    }

    expect(count("smile")).toBeGreaterThan(4);
    expect(models.size).toBeGreaterThan(3);
    const calls = events.filter(({ event }) => event.type === "smile").map(({ at }) => at);
    expect(Math.min(...calls.slice(1).map((at, i) => at - calls[i]))).toBeGreaterThan(4);
  });

  it("does not take any while his head is off", () => {
    const { corner, run, count } = createScene();
    corner.bear.hit();
    run(6);
    expect(count("smile")).toBe(0);
    run(8);
    expect(count("smile")).toBeGreaterThan(0);
  });

  it("notices a bird in the picture, but not at every flash", () => {
    const { corner, run, count } = createScene();
    const onHead = { position: new Vector3(0, corner.bear.face + 0.5, 0) };
    run(20, { position: new Vector3(0, 9, 0) });
    expect(count("photobomb")).toBe(0);
    run(20, onHead);
    expect(count("photobomb")).toBe(1);
    run(30, onHead);
    expect(count("photobomb")).toBe(2);
    expect(count("bearNoticed")).toBe(1);
  });

  it("goes on when somebody has run away", () => {
    const { corner, run, count } = createScene();
    run(0.5);
    corner.people[1].hit();
    run(40);
    expect(count("smile")).toBeGreaterThan(1);
  });

  it("rests while nobody is there", () => {
    const { run, count } = createScene();
    run(30, { position: new Vector3(900, 0, 0) });
    expect(count("smile")).toBe(0);
  });

  it("stays away where there is no room", () => {
    const collider = new Collider();
    collider.addGeometry(new PlaneGeometry(300, 300).rotateX(-Math.PI / 2), new Vector3(), "ground");
    collider.addGeometry(new BoxGeometry(4, 4, 4), new Vector3(-3.5, 2, -3));
    const corner = new PhotoCorner(new Ground(collider), { x: 0, z: 0, yaw: 0 });
    expect(corner.people).toHaveLength(0);
    expect(corner.step(FAR, DT)).toEqual([]);
  });

  it("lets a bird sit on his head only while he wears it", () => {
    const { collider, corner } = createScene();
    const stage = new PhotoStage(corner, collider);
    const top = () => collider.groundBelow(new Vector3(0, 20, 0), 40)!.point.y - corner.bear.y;
    expect(top()).toBeCloseTo(2.42, 1);
    corner.bear.hit();
    corner.bear.step(1);
    stage.step();
    expect(top()).toBeLessThan(1.75);
  });
});

it("is hit by droppings that come down on the solid top of his head", () => {
  const { collider, corner } = createScene();
  new PhotoStage(corner, collider);
  const { bear } = corner;

  for (let height = 4; height < 12; height += 0.37) {
    const droppings = new Droppings<WhiteBear>(collider, (point) => (bear.contains(point, 0.16) ? bear : null));
    droppings.release(new Vector3(bear.x + 0.1, bear.y + height, bear.z), new Vector3());
    const impacts = Array.from({ length: 180 }, () => droppings.step(DT)).flat();
    expect(impacts.map(({ person }) => person)).toEqual([bear]);
  }
});

it("is worth as much as the trumpeter, and a picture a quarter of that", () => {
  const score = new Score();
  expect(score.hit("whiteBear", 0).points).toBe(1000);
  expect(score.photobomb()).toEqual({ points: 500, multiplier: 2 });
});
