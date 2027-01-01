import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { HATS, hatNumber } from "../src/life/hat-models.ts";
import { Race, type RaceEvent, STAGE } from "../src/life/race.ts";
import { createRacer, hatMotion } from "../src/life/race-models.ts";
import type { Rival, RivalId, Sea } from "../src/life/rival.ts";
import { KRAKOW } from "../src/maps/krakow.ts";
import { PLANS } from "../src/maps/plans.ts";
import { SOPOT } from "../src/maps/sopot.ts";
import { PigeonBody } from "../src/pigeon/pigeon-body.ts";
import { randomFrom } from "../src/props/parts.ts";
import { Collider } from "../src/world/collider.ts";

const DT = 1 / 60;
const GROUND = 1.36;
const PLAN = KRAKOW.race!;

const create = (plan = PLAN, sea: Sea | null = null) => new Race(plan, GROUND, { sea }, randomFrom(3));
const rivalOf = (race: Race, id: RivalId): Rival => race.rivals.find(({ character }) => character.id === id)!;
const typesOf = (events: RaceEvent[]) => events.filter(({ type }) => type !== "remark" && type !== "rivalAte").map(({ type }) => type);

/** Somebody who sits on the stage at first and then flies from ring to ring, in as many seconds as given. */
function createPlayer(race: Race) {
  const position = race.seat.position.clone().setY(race.stage.y + 0.12);
  const places = [position.clone(), ...race.rings.map((ring) => ring.position)];
  const ways = places.map((_, i) => places.slice(1, i + 1).reduce((sum, place, k) => sum + place.distanceTo(places[k]), 0));
  const length = ways.at(-1)!;
  const events: RaceEvent[] = [];

  const step = (seconds: number, mode: "grounded" | "flying", isBusy = false) => {
    for (let time = 0; time < seconds - 1e-6; time += DT) {
      events.push(...race.step({ position, mode }, isBusy, DT));
    }
  };

  const fly = (seconds: number) => {
    while (race.isRunning) {
      const way = Math.min(length, (race.time / seconds) * length);
      const next = Math.max(1, ways.findIndex((value) => value >= way));
      position.lerpVectors(places[next - 1], places[next], (way - ways[next - 1]) / (ways[next] - ways[next - 1]));

      if (way === length) {
        position.addScaledVector(race.rings.at(-1)!.direction, 0.1);
      }

      step(DT, "flying");
    }
  };

  /** From sitting down to the start. */
  const wait = () => step(4, "grounded");

  return { position, events, step, fly, wait };
}

describe("the rings of a race", () => {
  it.each(PLANS.map(({ title, race }) => [title, race!] as const))("are in sight one after the other and end above the stage in %s", (_, plan) => {
    const race = create(plan);
    expect(race.rivals).toHaveLength(5);

    for (const [i, { position, direction }] of race.rings.slice(1).entries()) {
      const way = position.clone().sub(race.rings[i].position);

      expect(way.length()).toBeGreaterThan(12);
      expect(way.length()).toBeLessThan(80);
      expect(way.angleTo(direction)).toBeLessThan(1.1);
    }

    const { position, radius } = race.rings.at(-1)!;
    expect(Math.hypot(position.x - race.stage.x, position.z - race.stage.z)).toBeLessThan(1);
    // Nobody who stands on the stage reaches it.
    expect(position.y - radius).toBeGreaterThan(race.stage.y + 2.5);
  });
});

describe("Race", () => {
  it("begins when somebody sits down between the others and stays there", () => {
    const race = create();
    const player = createPlayer(race);
    expect(race.isOnStage(player.position)).toBe(true);
    player.wait();

    expect(typesOf(player.events)).toEqual(["raceAnnounced", "raceCounted", "raceCounted", "raceCounted", "raceStarted"]);
    expect(player.events.flatMap((event) => (event.type === "raceCounted" ? [event.count] : []))).toEqual([3, 2, 1]);
    expect(race.rivals.every(({ isHome }) => !isHome)).toBe(true);
    expect(race.visible.map(({ isStart, isFinish }) => [isStart, isFinish])).toEqual([[true, false], [false, false]]);
  });

  it("does not begin beside the stage, during something else or with a false start", () => {
    const race = create();
    const player = createPlayer(race);
    player.step(5, "grounded", true);
    player.step(5, "flying");
    player.position.x += STAGE.radius + 1;
    player.step(5, "grounded");
    expect(player.events).toEqual([]);

    player.position.x -= STAGE.radius + 1;
    player.step(2, "grounded");
    player.step(0.1, "flying");
    expect(typesOf(player.events).at(-1)).toBe("falseStart");
    expect(race.rivals.every(({ isHome }) => isHome)).toBe(true);

    player.step(6, "grounded");
    expect(race.isRunning).toBe(true);
  });

  it("rewards speed with a better place, and can be flown again", () => {
    const placeAfter = (seconds: number) => {
      const race = create();
      const player = createPlayer(race);
      player.wait();
      player.fly(seconds);
      const last = player.events.findLast(({ type }) => type === "raceFinished");

      return { race, player, place: last?.type === "raceFinished" ? last.place : NaN, time: last?.type === "raceFinished" ? last.time : NaN };
    };

    const [fast, medium, slow] = [114, 129, 155].map(placeAfter);
    expect(fast.place).toBe(1);
    expect(fast.time).toBeCloseTo(114, 0);
    expect(medium.place).toBeGreaterThan(1);
    expect(medium.place).toBeLessThan(6);
    expect(slow.place).toBe(6);
    expect(fast.player.events.filter(({ type }) => type === "raceRing")).toHaveLength(PLAN.rings.length - 1);

    // Everybody comes home before the next race.
    expect(fast.race.state).toBe("closed");
    fast.player.step(60, "flying");
    expect(fast.race.state).toBe("open");
    expect(fast.race.rivals.every(({ isHome }) => isHome)).toBe(true);
    fast.player.position.copy(fast.race.seat.position).y += 0.12;
    fast.player.wait();
    expect(fast.race.isRunning).toBe(true);
    expect(fast.race.place).toBeGreaterThan(1);
  });

  it("lets somebody who missed a ring come back through it", () => {
    const race = create();
    const player = createPlayer(race);
    player.wait();
    const [{ position, direction }] = race.rings;

    for (const ahead of [-0.5, 0.5]) {
      player.position.copy(position).addScaledVector(direction, ahead).y += 4;
      player.step(DT, "flying");
    }

    expect(race.passed).toBe(0);

    for (const ahead of [0.5, -0.5]) {
      player.position.copy(position).addScaledVector(direction, ahead);
      player.step(DT, "flying");
    }

    expect(race.passed).toBe(1);
  });

  it("goes on without somebody who flies away or never arrives", () => {
    const race = create();
    const player = createPlayer(race);
    player.wait();
    player.position.set(-200, 20, 300);
    player.step(0.1, "flying");
    expect(typesOf(player.events).at(-1)).toBe("raceLost");

    race.reset();
    const other = createPlayer(race);
    other.wait();
    other.step(240, "grounded");
    expect(typesOf(other.events)).toContain("raceLost");
  });
});

describe("rivals", () => {
  /** Lets everybody fly alone. */
  const run = (race: Race, seconds: number, each: (time: number) => void = () => {}) => {
    for (let time = 0; time < seconds; time += DT) {
      for (const rival of race.rivals) {
        rival.step(null, DT);
      }

      each(time);
    }
  };

  const started = (plan = PLAN, sea: Sea | null = null) => {
    const race = create(plan, sea);

    for (const rival of race.rivals) {
      rival.start();
    }

    return race;
  };

  it("race with a character of their own", () => {
    const race = started();
    const lasuch = rivalOf(race, "lasuch");
    const marks = new Map<number, Record<string, number>>();
    let meals = 0;
    let wasEating = false;

    run(race, 111, (time) => {
      meals += Number(lasuch.isEating && !wasEating);
      wasEating = lasuch.isEating;
      marks.set(Math.floor(time), Object.fromEntries(race.rivals.map(({ character, mark }) => [character.id, mark])));
    });

    const [start, middle, late, end] = [0, 30, 95, 110].map((time) => marks.get(time)!);
    expect(Math.max(...Object.values(middle))).toBe(middle.turbo);
    expect(middle.turbo - start.turbo).toBeGreaterThan(middle.krysia - start.krysia + 40);
    expect(end.krysia - late.krysia).toBeGreaterThan(end.turbo - late.turbo + 15);
    expect(meals).toBeGreaterThanOrEqual(1);
    expect(rivalOf(race, "cwaniak").track.length).toBeLessThan(lasuch.track.length - 120);
  });

  it.each(PLANS.map(({ title, race }) => [title, race!] as const))("all arrive and sit down on their own places again, apart from each other, in %s", (_, plan) => {
    const race = started(plan);
    let nearest = Infinity;

    run(race, 170, (time) => {
      if (time > 3 && time < 11) {
        for (const [i, a] of race.rivals.entries()) {
          nearest = Math.min(nearest, ...race.rivals.slice(i + 1).map((b) => a.position.distanceTo(b.position)));
        }
      }
    });

    expect(nearest).toBeGreaterThan(0.25);

    for (const rival of race.rivals) {
      expect(rival.isHome).toBe(true);
      expect(rival.hasFinished).toBe(true);
      expect(race.isOnStage(rival.position)).toBe(true);
    }

    const [first, second] = race.rivals;
    expect(first.position.distanceTo(second.position)).toBeGreaterThan(0.4);
  });

  it("fall back for a while when a dropping hits them", () => {
    const [clean, dirty] = [started(), started()];
    run(clean, 20);
    run(dirty, 20);
    const [a, b] = [rivalOf(clean, "zenek"), rivalOf(dirty, "zenek")];
    expect(b.contains(b.position.clone().add(new Vector3(0.3, 0.2, 0)))).toBe(true);
    expect(b.contains(b.position.clone().add(new Vector3(0.9, 0, 0)))).toBe(false);
    b.hit();
    run(clean, 5);
    run(dirty, 5);

    expect(b.isDirty).toBe(true);
    expect(a.mark - b.mark).toBeGreaterThan(8);
    expect(a.mark - b.mark).toBeLessThan(40);
    expect(b.speed).toBeGreaterThan(a.speed * 0.8);
  });

  it("keep above the waves, except for the one that skims over them", () => {
    let time = 0;
    // Everything beyond the pier is water, with crests that come and go.
    const sea: Sea = { level: 0, offshoreAt: (x) => x - 60, surfaceAt: (x) => (x > 60 ? 0.5 + 0.8 * Math.sin(x * 0.2 + time) : 0) };
    const race = started(SOPOT.race!, sea);
    const lowest = new Map<string, number>();
    const dunked = new Set<string>();

    for (; time < 60; time += DT) {
      for (const rival of race.rivals) {
        const event = rival.step(null, DT);
        const { x, y, z } = rival.position;

        if (event === "dunked") {
          dunked.add(rival.character.id);
        }

        if (x > 75) {
          expect(y).toBeGreaterThan(sea.surfaceAt(x, z) + 0.05);
          lowest.set(rival.character.id, Math.min(lowest.get(rival.character.id) ?? Infinity, y));
        }
      }
    }

    expect([...dunked]).toEqual(["surfer"]);
    expect(lowest.get("surfer")!).toBeLessThan(lowest.get("bosman")!);
  });

  it("lose their way or time on detours of their own", () => {
    const race = started(SOPOT.race!);
    const lengths = Object.fromEntries(race.rivals.map(({ character, track }) => [character.id, track.length]));
    expect(lengths.turystka).toBeGreaterThan(lengths.kapitan + 150);
    expect(rivalOf(race, "frytka").track.stops).toHaveLength(2);
    expect(rivalOf(race, "bosman").isWary).toBe(true);
    expect(rivalOf(race, "surfer").isWary).toBe(false);
  });

  it("make room for the player", () => {
    const race = started();
    const rival = rivalOf(race, "turbo");
    run(race, 5);

    for (let time = 0; time < 1.5; time += DT) {
      // Right in the place where the bird would be.
      const position = rival.position.clone().add(new Vector3(0.05, 0, 0.05));
      rival.step({ position, mark: rival.mark }, DT);
    }

    const alone = started();
    run(alone, 6.5);
    expect(rival.position.distanceTo(rivalOf(alone, "turbo").position)).toBeGreaterThan(0.25);
  });
});

describe("the player", () => {
  it.each([["Kraków", KRAKOW], ["Sopot", SOPOT]] as const)("can fly the whole race of %s on one meal", (_, { race: plan, species, area }) => {
    // Only the physics count here; walls are checked in the browser.
    const race = create(plan);
    const body = new PigeonBody(new Collider(), area ?? { minX: -320, maxX: 480, minZ: -390, maxZ: 410 }, species.tuning);
    body.place(race.seat.position.clone().setY(race.stage.y + 1), plan!.stage.yaw);
    body.velocity.set(-Math.sin(body.yaw) * 3, 3, -Math.cos(body.yaw) * 3);
    let time = 0;

    for (const { position, radius } of race.rings) {
      let nearest = Infinity;

      while (body.position.distanceTo(position) > 1 && nearest > body.position.distanceTo(position) - 3 && time < 200) {
        nearest = Math.min(nearest, body.position.distanceTo(position));
        const way = position.clone().sub(body.position);
        const controls = { aimYaw: Math.atan2(-way.x, -way.z), aimPitch: Math.atan2(way.y, Math.hypot(way.x, way.z)) + 0.04 };
        body.step({ ...controls, flap: true, dive: false, brake: false, walkSide: 0, walkForward: 0, run: false, takeoff: false }, DT);
        time += DT;
      }

      expect(nearest).toBeLessThan(radius);
    }

    // A full stomach lasts for 130 seconds.
    expect(time).toBeGreaterThan(90);
    expect(time).toBeLessThan(118);
  });
});

describe("what they wear", () => {
  it("is a scarf for every pigeon and another hat for every gull", () => {
    expect(KRAKOW.race!.rivals.every(({ hat }) => hat === undefined)).toBe(true);
    const hats = SOPOT.race!.rivals.map(({ hat }) => hatNumber(hat));
    expect(new Set(hats)).toEqual(new Set([1, 2, 3, 4, 5]));

    for (const create of Object.values(HATS)) {
      const hat = create();
      hat.computeBoundingBox();
      const { min, max } = hat.boundingBox!;
      // On the head, and not over the beak.
      expect(max.y).toBeGreaterThan(0.05);
      expect(max.y).toBeLessThan(0.17);
      expect(Math.max(-min.x, max.x, max.z)).toBeLessThan(0.17);
      expect([...hat.attributes.position.array].every(Number.isFinite)).toBe(true);
    }
  });

  it("belongs to the model of the bird, which stays the same for all of one kind", () => {
    const partsOf = (hasHat: boolean) => new Set(createRacer(hasHat ? SOPOT.species.look : KRAKOW.species.look, hasHat).attributes.part.array);
    expect(partsOf(false)).toContain(7);
    expect(partsOf(true)).not.toContain(7);
    expect([...partsOf(true)].filter((part) => part > 10)).toHaveLength(5);
    // Whole strides do not move the legs.
    expect(Math.sin(hatMotion(3))).toBeCloseTo(0, 10);
  });
});
