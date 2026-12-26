import { BoxGeometry, PlaneGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { IDLE_CONTROLS, PigeonBody, type PigeonControls } from "../src/pigeon/pigeon-body.ts";
import { TUNING } from "../src/pigeon/tuning.ts";
import { Collider } from "../src/world/collider.ts";

const DT = 1 / 60;
const AREA = { minX: -400, maxX: 400, minZ: -400, maxZ: 400 };

/** Flat ground with a 20 m high building whose front wall is at z = -50. */
function createCity(): Collider {
  const collider = new Collider();
  collider.addGeometry(new PlaneGeometry(1000, 1000).rotateX(-Math.PI / 2));
  collider.addGeometry(new BoxGeometry(60, 20, 20), new Vector3(0, 10, -60));

  return collider;
}

const city = createCity();

function airborne(height: number, speed: number, collider = city): PigeonBody {
  const body = new PigeonBody(collider, AREA);
  body.place(new Vector3(0, height, 100), 0);
  body.velocity.set(0, 0, -speed);

  return body;
}

function run(body: PigeonBody, seconds: number, controls: Partial<PigeonControls>, each?: () => void): void {
  for (let i = 0; i < seconds / DT; i++) {
    body.step({ ...IDLE_CONTROLS, ...controls }, DT);
    each?.();
  }
}

const energy = (body: PigeonBody) => body.speed ** 2 / 2 + TUNING.gravity * body.position.y;

describe("gliding", () => {
  it("covers distance while slowly losing height", () => {
    const body = airborne(60, 11);
    run(body, 5, { aimPitch: -0.12 });

    expect(body.position.y).toBeLessThan(58);
    expect(body.position.y).toBeGreaterThan(45);
    expect(100 - body.position.z).toBeGreaterThan(40);
  });

  it("never gains energy without flapping", () => {
    for (const aimPitch of [-1, -0.3, 0, 0.4, 1]) {
      const body = airborne(120, 14);
      let previous = energy(body);

      run(body, 4, { aimPitch }, () => {
        expect(energy(body)).toBeLessThanOrEqual(previous + 0.01);
        previous = energy(body);
      });
    }
  });

  it("trades height for speed in a dive", () => {
    const body = airborne(120, 10);
    run(body, 2, { aimPitch: -1.2, dive: true });

    expect(body.speed).toBeGreaterThan(20);
    expect(body.speed).toBeLessThan(TUNING.flight.maxSpeed + 4);
  });
});

describe("flapping", () => {
  it("settles at a cruising speed in level flight", () => {
    const body = airborne(60, 6);
    run(body, 6, { flap: true });

    expect(body.speed).toBeGreaterThan(12);
    expect(body.speed).toBeLessThan(TUNING.flight.flapTopSpeed);
    expect(Math.abs(body.position.y - 60)).toBeLessThan(4);
  });

  it("climbs fast enough to reach a church tower", () => {
    const body = airborne(5, 8);
    run(body, 10, { flap: true, aimPitch: 0.8 });

    expect(body.position.y).toBeGreaterThan(40);
  });

  it("turns towards the view direction", () => {
    const body = airborne(60, 12);
    run(body, 2, { flap: true, aimYaw: Math.PI / 2 });

    expect(body.yaw).toBeCloseTo(Math.PI / 2, 1);
    expect(body.velocity.x).toBeLessThan(-8);
  });
});

describe("collisions", () => {
  it("does not pass through a wall at any speed", () => {
    for (const speed of [8, 20, 32]) {
      const body = airborne(10, speed);
      body.position.z = -35;
      run(body, 2, { flap: true }, () => expect(body.position.z > -50 || body.position.y > 20).toBe(true));
    }
  });

  it("is knocked back by a hard hit", () => {
    const body = airborne(10, 20);
    body.position.z = -48;
    run(body, 0.3, {});

    expect(body.position.z).toBeGreaterThan(-50);
    expect(body.stunned).toBe(true);
  });

  it("stays inside the map", () => {
    const body = airborne(60, 14);
    run(body, 60, { flap: true, dive: false }, () => expect(body.position.z).toBeGreaterThanOrEqual(-400));
  });
});

describe("landing and walking", () => {
  it("lands softly when braking and stands on its feet", () => {
    const body = airborne(6, 9);
    run(body, 8, { brake: true });

    expect(body.mode).toBe("grounded");
    expect(body.position.y).toBeCloseTo(TUNING.radius, 1);
  });

  it("lands as soon as it touches the ground, also at full speed and with beating wings", () => {
    for (const [speed, aimPitch] of [[9, -0.2], [17, -0.15], [17, -0.6], [30, -1.3]]) {
      const body = airborne(6, speed);
      const events: string[] = [];

      run(body, 4, { flap: true, dive: speed > 20, aimPitch }, () => {
        events.push(...body.events.map(({ type }) => type));
        expect(events.includes("landed")).toBe(body.mode === "grounded");
      });

      expect(events.filter((type) => type === "landed")).toHaveLength(1);
      expect(body.position.y).toBeCloseTo(TUNING.radius, 1);
    }
  });

  it("does not land on an edge that it only brushes", () => {
    const body = airborne(20.05, 0);
    // Just outside of the front wall, sinking past the edge of the roof.
    body.position.z = -50 + TUNING.radius * 0.5;
    body.velocity.set(0, -1, 0.5);
    run(body, 0.5, {}, () => expect(body.mode).toBe("flying"));

    expect(body.position.y).toBeLessThan(20);
  });

  it("can stop from cruising speed within the width of a large roof", () => {
    const body = airborne(60, 20);
    let stoppingDistance = Infinity;

    run(body, 4, { brake: true }, () => {
      if (body.speed < 4) {
        stoppingDistance = Math.min(stoppingDistance, 100 - body.position.z);
      }
    });

    expect(stoppingDistance).toBeLessThan(15);
  });

  it("lands on a roof", () => {
    const body = airborne(23, 5);
    body.position.z = -55;
    run(body, 6, { brake: true });

    expect(body.mode).toBe("grounded");
    expect(body.position.y).toBeCloseTo(20 + TUNING.radius, 1);
  });

  it("walks where the player points and takes off again", () => {
    const body = airborne(1, 2);
    run(body, 3, { brake: true });
    const start = body.position.clone();
    run(body, 2, { walkForward: 1 });

    expect(start.z - body.position.z).toBeGreaterThan(1.2);
    expect(body.mode).toBe("grounded");

    body.step({ ...IDLE_CONTROLS, takeoff: true }, DT);
    expect(body.events).toEqual([{ type: "tookOff" }]);
    run(body, 1, { flap: true, aimPitch: 0.4 });

    expect(body.mode).toBe("flying");
    expect(body.position.y).toBeGreaterThan(2);
  });

  it("starts flying when it walks off a roof", () => {
    const body = airborne(21, 1);
    body.position.z = -51.5;
    run(body, 2, { brake: true });
    expect(body.mode).toBe("grounded");
    run(body, 3, { walkForward: -1, run: true });

    expect(body.position.z).toBeGreaterThan(-50);
    expect(body.position.y).toBeLessThan(19.5);
  });

  it("turns towards something on the spot", () => {
    const body = airborne(1, 1);
    run(body, 3, { brake: true });
    const { x, z } = body.position;

    for (let i = 0; i < 60; i++) {
      body.turnTowards({ x: x + 0.3, z }, DT);
    }

    // East is a quarter turn to the right of north.
    expect(body.yaw).toBeCloseTo(-Math.PI / 2, 1);
    expect(body.position.x).toBe(x);
  });
});
