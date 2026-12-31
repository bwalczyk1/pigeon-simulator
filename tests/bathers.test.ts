import { PlaneGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { sopotMolo } from "../maps/sopot-molo/map.config.ts";
import { BATHER_KINDS, createBather } from "../src/life/bather-model.ts";
import { Sunbathers } from "../src/life/sunbathers.ts";
import { Bay, Swimmers } from "../src/life/swimmers.ts";
import { Beach } from "../src/props/beach.ts";
import { randomFrom } from "../src/props/parts.ts";
import { WoodenPier } from "../src/props/pier.ts";
import { Collider } from "../src/world/collider.ts";
import { Shore } from "../src/world/shore.ts";
import { Water } from "../src/world/water.ts";

const STEP = 1 / 30;
const LEVEL = 0.05;
const [longPier] = sopotMolo.sea!.piers;
const shore = new Shore({ level: LEVEL, coast: [[303, 558], [160, 297], [131, 176], [116, 64], [90, 7], [48, -35], [-3, -80], [-87, -196], [-196, -362]], piers: [longPier] });
const pier = new WoodenPier(longPier, shore);
/** On the beach south of the pier. */
const PLAYER = { x: 105, z: 60 };

function createSea(seed = 3) {
  const collider = new Collider();
  pier.addTo(collider);
  new Water(shore).addTo(collider);
  const clock = { time: 0 };
  const waves = (x: number, z: number) => shore.surfaceAt(x, z, clock.time);
  const swimmers = new Swimmers(new Bay(collider, shore, waves), 30, randomFrom(seed));

  const run = (seconds: number, { player = PLAYER, danger = null as typeof PLAYER | null, wanted = 24, each = () => {} } = {}) => {
    const alarmed = [];

    for (let time = 0; time < seconds; time += STEP) {
      clock.time += STEP;
      alarmed.push(...swimmers.step(player, wanted, danger, STEP));
      each();
    }

    return alarmed;
  };

  return { swimmers, waves, run };
}

describe("bathers", () => {
  it("have models without holes in their data", () => {
    for (const kind of BATHER_KINDS) {
      const { position, part, color } = createBather(kind).attributes;
      expect(part.count).toBe(position.count);
      expect(color.count).toBe(position.count);
      expect([...position.array].every(Number.isFinite)).toBe(true);
    }
  });
});

describe("Swimmers", () => {
  it("stay in the water near the beach, away from the pier, with their heads above the waves", () => {
    const { swimmers, waves, run } = createSea();
    swimmers.fill(PLAYER, 24);
    expect(swimmers.people).toHaveLength(24);
    let checked = 0;
    let drowned = 0;
    let belowPier = 0;
    let [nearest, farthest, lowest] = [Infinity, 0, Infinity];

    run(60, {
      each: () => {
        // Compares everybody in every step by hand, because so many expectations would take seconds.
        for (const person of swimmers.people) {
          const offshore = shore.offshoreAt(person.x, person.z);
          nearest = Math.min(nearest, offshore);
          farthest = Math.max(farthest, offshore);
          lowest = Math.min(lowest, person.y - (LEVEL - offshore * 0.07));
          belowPier += Number(pier.below(person.x, person.z) !== null);
          checked++;
          drowned += Number(person.y + person.height * (person.lean > 0.6 ? 0.72 : 1) < waves(person.x, person.z));
        }
      },
    });

    expect(nearest).toBeGreaterThan(2);
    expect(farthest).toBeLessThan(32);
    expect(belowPier).toBe(0);
    // The feet of nobody are in the sand.
    expect(lowest).toBeGreaterThan(-0.8);
    expect(checked).toBeGreaterThan(60 * 30 * 20);
    // Except for the moment in which they turn up.
    expect(drowned / checked).toBeLessThan(0.02);
  });

  it("move, and some of them lie in the water while others wade or float in a ring", () => {
    const { swimmers, run } = createSea();
    swimmers.fill(PLAYER, 24);
    const before = swimmers.people.map(({ x, z }) => ({ x, z }));
    const leans: number[] = [];
    run(20, { each: () => leans.push(Math.max(...swimmers.people.map(({ lean }) => lean))) });
    expect(swimmers.people.filter(({ x, z }, i) => Math.hypot(x - before[i].x, z - before[i].z) > 1.5).length).toBeGreaterThan(8);
    expect(Math.max(...leans)).toBeGreaterThan(1.1);
    expect(swimmers.people.filter(({ kind }) => kind === "child").every(({ lean }) => lean < 0.1)).toBe(true);
  });

  it("never turn up right in front of the player, and are not there far away from the sea", () => {
    const { swimmers, run } = createSea();
    const known = new Set(swimmers.people);

    run(30, {
      each: () => {
        for (const person of swimmers.people.filter((other) => !known.has(other))) {
          known.add(person);
          expect(Math.hypot(person.x - PLAYER.x, person.z - PLAYER.z)).toBeGreaterThan(50);
        }
      },
    });

    expect(swimmers.people.length).toBeGreaterThan(15);
    run(1, { player: { x: -300, z: 200 } });
    expect(swimmers.people).toHaveLength(0);
  });

  it("wash a dropping off below the water, unless they sit in a ring", () => {
    const { swimmers, run } = createSea();
    swimmers.fill(PLAYER, 24);
    const swimmer = swimmers.people.find(({ kind }) => kind === "man")!;
    const child = swimmers.people.find(({ kind }) => kind === "child")!;
    swimmer.hit();
    child.hit();
    run(1);
    expect(swimmer.panic).toBeGreaterThan(0.9);
    expect(swimmer.splat).toBeGreaterThan(0.9);
    run(1.2);
    expect(swimmer.isBelowWater).toBe(true);
    expect(swimmer.contains({ x: swimmer.x, y: swimmer.y + 1, z: swimmer.z })).toBe(false);
    expect(child.isBelowWater).toBe(false);
    run(3);
    expect(swimmer.isBelowWater).toBe(false);
    expect(swimmer.isDirty).toBe(false);
    expect(swimmer.splat).toBeLessThan(0.05);
    run(8);
    expect(child.isDirty).toBe(false);
  });

  it("can be hit all along the body", () => {
    const { swimmers, run } = createSea();
    swimmers.fill(PLAYER, 24);
    run(4);
    const swimmer = swimmers.people.find(({ lean }) => lean > 1.1)!;
    const at = (ahead: number) => ({ x: swimmer.x - Math.sin(swimmer.yaw) * ahead, y: swimmer.y + 1.2 * swimmer.size + 0.1, z: swimmer.z - Math.cos(swimmer.yaw) * ahead });
    expect(swimmer.contains(at(0.2))).toBe(true);
    expect(swimmer.contains(at(-0.9))).toBe(true);
    expect(swimmer.contains(at(1.2))).toBe(false);
    expect(swimmer.contains(at(-1.9))).toBe(false);
  });

  it("get out of the deep water when sharks come, and go back afterwards", () => {
    const { swimmers, run } = createSea();
    swimmers.fill(PLAYER, 24);
    const danger = { x: 135, z: 60 };
    const near = swimmers.people.filter(({ x, z }) => Math.hypot(x - danger.x, z - danger.z) < 55);
    expect(near.length).toBeGreaterThan(5);
    const alarmed = run(16, { danger });
    // Everybody notices them once.
    expect(new Set(alarmed).size).toBe(alarmed.length);
    expect(near.every((person) => alarmed.includes(person))).toBe(true);

    for (const { x, z } of near) {
      expect(shore.offshoreAt(x, z)).toBeGreaterThan(1.5);
      expect(shore.offshoreAt(x, z)).toBeLessThan(4);
    }

    run(60);
    expect(swimmers.people.some(({ isFleeing }) => isFleeing)).toBe(false);
    expect(near.some(({ x, z }) => shore.offshoreAt(x, z) > 7)).toBe(true);
  });
});

describe("Sunbathers", () => {
  const collider = new Collider();
  collider.addGeometry(new PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2), new Vector3(0, 0.4, 0), "ground");
  const beach = new Beach(shore, [], () => true);
  beach.addTo(collider);

  const createSunbathers = () => new Sunbathers(beach.towels, randomFrom(8));

  const run = (sunbathers: Sunbathers, seconds: number, each = () => {}) => {
    for (let time = 0; time < seconds; time += STEP) {
      sunbathers.step(STEP);
      each();
    }
  };

  it("have towels beside the parasols, not below them", () => {
    expect(beach.towels.length).toBeGreaterThan(30);

    for (const { x, y, z, yaw } of beach.towels) {
      expect(y).toBeCloseTo(0.445, 3);
      expect(beach.targetAt(x, z)).toBe("parasol");
      // Nothing solid from one end to the other.
      const [dx, dz] = [Math.sin(yaw) * 0.8, Math.cos(yaw) * 0.8];

      for (const end of [-1, 0, 1]) {
        expect(collider.raycast(new Vector3(x + dx * end, 1.4, z + dz * end), new Vector3(0, -1, 0), 2)?.kind).toBe("ground");
      }
    }
  });

  it("lie on most towels, turn over and sit up now and then", () => {
    const sunbathers = createSunbathers();
    const share = sunbathers.people.length / beach.towels.length;
    expect(share).toBeGreaterThan(0.55);
    expect(share).toBeLessThan(0.95);
    const seen = new Set<string>();
    run(sunbathers, 120, () => seen.add(sunbathers.people[0].position));
    expect(seen).toEqual(new Set(["back", "belly", "seat"]));
    const lying = sunbathers.people.filter(({ height }) => height < 0.5);
    expect(lying.length / sunbathers.people.length).toBeGreaterThan(0.6);
  });

  it("can be hit from head to toe, jump up and lie down again", () => {
    const sunbathers = createSunbathers();
    const person = sunbathers.people.find(({ position }) => position === "back")!;
    const { yaw, size } = person;
    const at = (towardsHead: number) => ({ x: person.x + Math.sin(yaw) * towardsHead * size, y: person.y + 0.3, z: person.z + Math.cos(yaw) * towardsHead * size });
    expect([-0.9, -0.4, 0, 0.5, 1].every((place) => person.contains(at(place)))).toBe(true);
    expect([-1.3, 1.5].some((place) => person.contains(at(place)))).toBe(false);

    person.hit();
    run(sunbathers, 1);
    expect(person.upright).toBeGreaterThan(0.95);
    expect(person.panic).toBeGreaterThan(0.95);
    expect(person.isDirty).toBe(true);
    expect(person.contains({ x: person.x, y: person.y + 0.9, z: person.z })).toBe(true);
    run(sunbathers, 9);
    expect(person.upright).toBeLessThan(0.05);
  });

  it("are not pushed around by those who walk past", () => {
    const [person] = createSunbathers().people;
    const { x, z } = person;
    person.nudge(1, 1);
    expect([person.x, person.z]).toEqual([x, z]);
  });
});
