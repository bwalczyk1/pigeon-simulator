import { PlaneGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { Funicular, type FunicularPlan } from "../src/life/funicular.ts";
import { CAR, createTrack } from "../src/life/funicular-model.ts";
import { IDLE_CONTROLS, PigeonBody } from "../src/pigeon/pigeon-body.ts";
import { RAVEN } from "../src/pigeon/species.ts";
import { Collider, MovingPart } from "../src/world/collider.ts";

const STEP = 1 / 60;
const PLAN: FunicularPlan = { track: [[0, 0], [-60, -40], [-120, -90], [-200, -130]], loop: [95, 145] };
/** A steady slope, with a car that the scan has shown in the middle of the track. */
const heightAt = (x: number) => -x * 0.25 + (x < -80 && x > -90 ? 3 : 0);

const run = (funicular: Funicular, seconds: number, each?: () => void) => {
  for (let i = 0; i < seconds / STEP; i++) {
    funicular.step(STEP);
    each?.();
  }
};

describe("a part that tilts", () => {
  it("turns directions in and out again", () => {
    const part = new MovingPart(5);
    part.place(0, 0, 0, 0.7, 0.3);
    const direction = new Vector3(0.2, -0.5, 0.8);

    expect(part.turnOut(part.turnIn(direction.clone())).distanceTo(direction)).toBeLessThan(1e-9);

    const front = part.turnOut(new Vector3(0, 0, -1));
    expect(front.y).toBeCloseTo(Math.sin(0.3), 6);
    expect(Math.atan2(-front.x, -front.z)).toBeCloseTo(0.7, 6);
  });
});

describe("the funicular", () => {
  it("lies on the slope, whatever stood on the track", () => {
    const funicular = new Funicular(new Collider(), PLAN, heightAt);

    run(funicular, 60, () => {
      for (const { position, pitch } of funicular.cars) {
        expect(Math.abs(position.y + position.x * 0.25)).toBeLessThan(0.8);
        expect(pitch).toBeGreaterThan(0.1);
        expect(pitch).toBeLessThan(0.35);
      }
    });
  });

  it("has a track that looks up", () => {
    const track = createTrack([new Vector3(0, 0, 0), new Vector3(-2, 0.5, -1), new Vector3(-4, 1, -2)]);
    const { normal, position } = track.attributes;
    const tops = Array.from({ length: normal.count }, (_, i) => normal.getY(i)).filter((y) => Math.abs(y) > 0.7);

    expect(tops.length).toBeGreaterThan(20);
    expect(Math.min(...tops)).toBeGreaterThan(0);
    expect(position.count).toBe(track.attributes.color.count);
  });

  it("moves both cars at once, which pass each other without touching", () => {
    const funicular = new Funicular(new Collider(), PLAN, heightAt);
    const [first, second] = funicular.cars;
    const start = first.position.clone();
    const top = second.position.clone();
    let nearest = Infinity;
    let fastest = 0;

    run(funicular, 9 + funicular.length / 9 + 14, () => {
      nearest = Math.min(nearest, first.position.distanceTo(second.position));
      fastest = Math.max(fastest, funicular.speed);
    });

    expect(nearest).toBeGreaterThan(CAR.width + 0.2);
    expect(nearest).toBeLessThan(CAR.length);
    expect(fastest).toBeLessThan(9.01);
    expect(first.position.distanceTo(top)).toBeLessThan(4);
    expect(second.position.distanceTo(start)).toBeLessThan(4);
  });

  it("carries a raven on its roof all the way up", () => {
    const collider = new Collider();
    collider.addGeometry(new PlaneGeometry(900, 900).rotateX(-Math.PI / 2).translate(0, -40, 0), new Vector3(), "ground");
    const funicular = new Funicular(collider, PLAN, heightAt);
    const [car] = funicular.cars;
    const body = new PigeonBody(collider, { minX: -900, maxX: 900, minZ: -900, maxZ: 900 }, RAVEN.tuning);
    body.place(car.position.clone().add(new Vector3(0, CAR.roof + 1, 0)), 0);

    for (let i = 0; i < 3 / STEP && body.mode === "flying"; i++) {
      body.step({ ...IDLE_CONTROLS, brake: true }, STEP);
    }

    expect(body.mode).toBe("grounded");
    const before = body.position.y;

    run(funicular, 9 + funicular.length / 9 + 14, () => body.step(IDLE_CONTROLS, STEP));

    expect(body.mode).toBe("grounded");
    expect(body.position.y - before).toBeGreaterThan(40);
    expect(body.position.distanceTo(car.position)).toBeLessThan(CAR.roof + 3);
  });
});
