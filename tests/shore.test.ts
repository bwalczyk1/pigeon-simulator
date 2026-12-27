import { PerspectiveCamera, PlaneGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { sopotMolo } from "../maps/sopot-molo/map.config.ts";
import { PigeonCamera } from "../src/engine/pigeon-camera.ts";
import { Ground } from "../src/life/ground.ts";
import { KRAKOW } from "../src/maps/krakow.ts";
import { addressOf, choosePlan } from "../src/maps/plans.ts";
import { SOPOT } from "../src/maps/sopot.ts";
import { IDLE_CONTROLS, PigeonBody } from "../src/pigeon/pigeon-body.ts";
import { GULL } from "../src/pigeon/species.ts";
import { isWithin, WoodenPier } from "../src/props/pier.ts";
import { randomFrom } from "../src/props/parts.ts";
import { Breeze } from "../src/world/breeze.ts";
import { Collider } from "../src/world/collider.ts";
import { Shore, SWELL } from "../src/world/shore.ts";
import { Water } from "../src/world/water.ts";

const STEP = 1 / 60;
const LEVEL = 0.05;

/** Coast from the south to the north with the sea in the east, bent once. */
const shore = new Shore({ level: LEVEL, coast: [[0, 900], [0, 0], [-300, -900]], piers: [] });
const [longPier] = sopotMolo.sea!.piers;

describe("Shore", () => {
  it("knows how far away the water is", () => {
    expect(shore.offshoreAt(30, 400)).toBeCloseTo(30, 5);
    expect(shore.offshoreAt(-30, 400)).toBeCloseTo(-30, 5);
    // Around the bend, where the nearest place is a corner of the line.
    expect(shore.offshoreAt(20, -1)).toBeGreaterThan(0);
    expect(shore.offshoreAt(-20, 3)).toBeLessThan(0);
  });

  it("has waves that roll towards the beach and vanish out at sea", () => {
    const crestAt = (time: number) => {
      let best = { distance: 0, height: 0 };

      for (let distance = 14; distance < 14 + SWELL.length; distance += 0.1) {
        const height = shore.surfaceAt(distance, 400, time);
        best = height > best.height ? { distance, height } : best;
      }

      return best;
    };

    const [before, after] = [crestAt(3), crestAt(3.5)];
    const moved = (before.distance - after.distance + SWELL.length) % SWELL.length;

    expect(before.height).toBeGreaterThan(LEVEL + 0.1);
    expect(moved).toBeCloseTo(SWELL.speed * 0.5, 0);
    expect(shore.surfaceAt(200, 400, 3)).toBeCloseTo(LEVEL, 5);
    expect(shore.surfaceAt(0, 400, 3)).toBeCloseTo(LEVEL, 5);
  });

  it("has waves that never reach the sand", () => {
    for (let distance = -30; distance <= SWELL.from; distance += 0.5) {
      for (let time = 0; time < 20; time += 0.5) {
        expect(shore.surfaceAt(distance, 400, time)).toBe(LEVEL);
      }
    }
  });

  it("lifts birds above the beach only", () => {
    expect(shore.updraftAt({ x: -12, y: 15, z: 400 })).toBeGreaterThan(2);
    expect(shore.updraftAt({ x: 120, y: 15, z: 400 })).toBe(0);
    expect(shore.updraftAt({ x: -150, y: 15, z: 400 })).toBe(0);
    expect(shore.updraftAt({ x: -12, y: 80, z: 400 })).toBe(0);
    expect(shore.updraftAt({ x: -12, y: 0.5, z: 400 })).toBe(0);
  });
});

describe("the breeze", () => {
  it("is only seen where it carries birds, and drifts inland", () => {
    const breeze = new Breeze(shore, randomFrom(5));
    const drawAt = (x: number) => {
      for (let i = 0; i < 240; i++) {
        breeze.update(new Vector3(x, 15, 400), STEP);
      }

      return breeze.mesh.count;
    };

    expect(drawAt(-14)).toBeGreaterThan(20);
    expect(drawAt(200)).toBe(0);
  });
});

describe("a gull in the sea", () => {
  function createSea(): { collider: Collider; body: PigeonBody } {
    const collider = new Collider();
    new Water(shore).addTo(collider);
    // Sand that rises out of the water towards the west.
    const beach = new PlaneGeometry(200, 800, 40, 1).rotateX(-Math.PI / 2);
    const { position } = beach.attributes;

    for (let i = 0; i < position.count; i++) {
      position.setY(i, LEVEL - position.getX(i) * 0.07);
    }

    collider.addGeometry(beach.translate(0, 0, 400), undefined, "ground");
    const body = new PigeonBody(collider, { minX: -600, maxX: 600, minZ: -600, maxZ: 800 }, GULL.tuning);
    body.waves = (x, z) => shore.surfaceAt(x, z, 0);

    return { collider, body };
  }

  const steps = (body: PigeonBody, seconds: number, controls = {}) => {
    for (let i = 0; i < seconds / STEP; i++) {
      body.step({ ...IDLE_CONTROLS, ...controls }, STEP);
    }
  };

  it("sits on the water, paddles slowly to the beach and walks ashore", () => {
    const { body } = createSea();
    body.place(new Vector3(9, 2, 400), 0);
    steps(body, 3, { brake: true });
    expect(body.mode).toBe("swimming");
    expect(body.position.y).toBeGreaterThan(LEVEL);
    expect(body.position.y).toBeLessThan(LEVEL + body.radius + SWELL.height);

    const from = body.position.x;
    steps(body, 4, { aimYaw: Math.PI / 2, walkForward: 1, run: true });
    expect(body.mode).toBe("swimming");
    expect(from - body.position.x).toBeGreaterThan(1.5);
    expect(from - body.position.x).toBeLessThan(4);

    steps(body, 14, { aimYaw: Math.PI / 2, walkForward: 1 });
    expect(body.mode).toBe("grounded");
    expect(body.position.x).toBeLessThan(0.5);

    // And back into the water.
    steps(body, 9, { aimYaw: -Math.PI / 2, walkForward: 1, run: true });
    expect(body.mode).toBe("swimming");
  });

  it("takes off from the water", () => {
    const { body } = createSea();
    body.place(new Vector3(200, 1, 400), 0);
    steps(body, 3, { brake: true });
    expect(body.mode).toBe("swimming");
    body.step({ ...IDLE_CONTROLS, takeoff: true }, STEP);
    steps(body, 2, { flap: true, aimPitch: 0.3 });
    expect(body.mode).toBe("flying");
    expect(body.position.y).toBeGreaterThan(2);
  });

  it("is caught by a crest that is higher than it flies", () => {
    const { body } = createSea();
    const crest = Array.from({ length: 200 }, (_, i) => 12 + i * 0.1).reduce((best, x) => (shore.surfaceAt(x, 400, 0) > shore.surfaceAt(best, 400, 0) ? x : best));
    const surface = shore.surfaceAt(crest, 400, 0);
    expect(surface).toBeGreaterThan(LEVEL + 0.35);
    // Along the crest, below its upper end but above the flat water that the collider knows.
    body.place(new Vector3(crest, LEVEL + body.radius + 0.1, 400), 0);
    body.velocity.set(0, 0, -8);
    steps(body, 1);
    expect(body.mode).toBe("swimming");
    expect(body.position.y).toBeGreaterThan(shore.surfaceAt(body.position.x, body.position.z, 0));
  });

  it("is never filmed from below the water", () => {
    const { collider } = createSea();
    const camera = new PerspectiveCamera();
    const view = new PigeonCamera(camera, collider);
    view.waves = (x, z) => shore.surfaceAt(x, z, 0);

    for (let x = 6; x < 40; x += 0.5) {
      for (view.yaw = 0; view.yaw < 6; view.yaw += 1) {
        view.pitch = 0.4;
        const target = { position: new Vector3(x, shore.surfaceAt(x, 400, 0) + 0.1, 400), roll: 0, speed: 0, grounded: true };
        view.snap(target);
        view.update(target, STEP);
        const { position } = camera;
        expect(position.y).toBeGreaterThan(shore.surfaceAt(position.x, position.z, 0) + 0.1);
      }
    }
  });

  it("is not followed into the water by anybody", () => {
    const ground = new Ground(createSea().collider);

    expect(ground.openAir(-20, 400)).not.toBeNull();
    expect(ground.openAir(6, 400)).toBeNull();
    expect(ground.openAir(200, 400)).toBeNull();
  });
});

describe("the pier", () => {
  const bay = new Shore({ level: LEVEL, coast: [[131, 176], [116, 64], [90, 7], [48, -35], [-3, -80], [-87, -196]], piers: [longPier] });
  const pier = new WoodenPier(longPier, bay);
  const collider = new Collider();
  pier.addTo(collider);
  new Water(bay).addTo(collider);
  const ground = new Ground(collider);

  it("carries people from the gate to its end", () => {
    const start = ground.openAir(-20, 15)!;
    expect(start.y).toBeCloseTo(longPier.deck, 2);
    const onwards = ground.way(start, 0, 2)?.at(-1);
    expect(onwards && ground.way(onwards, 60, -35)).not.toBeNull();
    expect(ground.openAir(270, -157)?.y).toBeCloseTo(longPier.deck, 2);
  });

  it("leaves room for a surfing gull below it, even on the highest wave", () => {
    const { from: [ax, az], to: [bx, bz] } = pier.lane;

    for (let share = 0.2; share < 0.95; share += 0.01) {
      const crest = new Vector3(ax + (bx - ax) * share, LEVEL + SWELL.height, az + (bz - az) * share);
      const above = collider.raycast(crest, new Vector3(0, 1, 0), 5);
      expect(above?.distance ?? 5).toBeGreaterThan(1.2);
    }
  });

  it("does not let anybody fall off", () => {
    const start = ground.openAir(60, -36)!;

    expect(ground.way(start, 60 + 10 * 0.52, -36 + 10 * 0.85)).toBeNull();
    expect(ground.way(start, 60 - 10 * 0.52, -36 - 10 * 0.85)).toBeNull();
  });

  it("can be flown below, between the piles", () => {
    const { from: [ax, az], to: [bx, bz] } = pier.lane;
    const body = new Vector3(ax, 1.3, az);

    expect(Math.hypot(bx - ax, bz - az)).toBeGreaterThan(220);
    expect(collider.moveSphere(body, new Vector3(bx - ax, 0, bz - az), GULL.tuning.radius)).toEqual([]);
    expect(pier.piles.length).toBeGreaterThan(80);
    expect(pier.piles.every((pile) => isWithin(pile, longPier.outline))).toBe(true);
  });
});

describe("plans", () => {
  it("are chosen by the address, then by what was played last", () => {
    expect(choosePlan("?map=sopot-molo", "krakow-rynek")).toBe(SOPOT);
    expect(choosePlan("", "sopot-molo")).toBe(SOPOT);
    expect(choosePlan("?map=atlantis", "")).toBe(KRAKOW);
    expect(addressOf(SOPOT, { origin: "https://example.org", pathname: "/game/" })).toBe("https://example.org/game/?map=sopot-molo");
  });
});
