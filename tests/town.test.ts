import { PlaneGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { Ground } from "../src/life/ground.ts";
import { Town, type TownEvent } from "../src/life/town.ts";
import { KRAKOW } from "../src/maps/krakow.ts";
import { SOPOT } from "../src/maps/sopot.ts";
import { kioskFood } from "../src/props/beach.ts";
import { randomFrom } from "../src/props/parts.ts";
import { TownProps } from "../src/props/town.ts";
import { APPLAUSE, BOOS, DINER_COMPLAINTS, hitLabels, MUSICIAN_COMPLAINTS, SINGER_COMPLAINTS, STATUE_COMPLAINTS, WAITER_COMPLAINTS } from "../src/ui/texts.ts";
import { Collider } from "../src/world/collider.ts";

/** Everything further west than this is the town, and everything else the beach and the pier. */
const TOWN = -90;

describe("booths of the town", () => {
  const food = SOPOT.food.filter(({ at }) => at.x < TOWN);

  it("stand from Monciak to the square in front of the pier, and people gather there", () => {
    expect(food.length).toBeGreaterThanOrEqual(5);
    expect(new Set(food.map(({ kind }) => kind)).size).toBe(3);

    for (const { at } of food) {
      expect(SOPOT.meetingPoints.some(({ x, z }) => Math.hypot(x - at.x, z - at.z) < 3)).toBe(true);
    }

    expect(SOPOT.meetingPoints.filter(({ x }) => x < TOWN).length).toBeGreaterThan(15);
    expect(KRAKOW.meetingPoints).toHaveLength(0);
  });

  it("have their food on the ground that they stand on, in front of the open side", () => {
    const [{ at }] = kioskFood([{ x: -300, y: 4.5, z: 20, yaw: Math.PI / 2, treat: "fries" }]);

    expect(at.y).toBe(4.5);
    expect(at.x).toBeGreaterThan(-298);
    expect(at.z).toBeCloseTo(20);
    expect(new Set(food.map(({ at: { y } }) => y)).size).toBeGreaterThan(3);
  });
});

describe("the course through the town", () => {
  it("leads from Krzywy Domek to the lighthouse", () => {
    const course = SOPOT.courses.find(([[x]]) => x < -300)!;
    const [from, to] = [course[0], course.at(-1)!];

    expect(Math.hypot(from[0] + 344, from[1] - 242)).toBeLessThan(32);
    expect(Math.hypot(to[0] + 95, to[1] - 123)).toBeLessThan(20);
  });
});

describe("the people of the town", () => {
  const STEP = 1 / 30;
  const plan = SOPOT.town!;
  const near = { x: plan.stage.x + 10, z: plan.stage.z + 5 };

  function createTown() {
    const collider = new Collider();
    collider.addGeometry(new PlaneGeometry(900, 900).rotateX(-Math.PI / 2), new Vector3(-200, 3, 150), "ground");
    new TownProps(plan).addTo(collider);
    const tables = Array.from({ length: 12 }, (_, i) => ({ x: plan.stage.x + 16 + (i % 4) * 5, y: 3, z: plan.stage.z + Math.floor(i / 4) * 5, yaw: i }));
    const town = new Town(plan, tables, new Ground(collider), randomFrom(6));
    const events: TownEvent[] = [];

    const run = (seconds: number, isPlaying = true, isDone = () => false) => {
      for (let time = 0; time < seconds && !isDone(); time += STEP) {
        events.push(...town.step(near, isPlaying, STEP));
      }
    };

    return { town, events, run };
  }

  it("live in Sopot only", () => {
    expect(KRAKOW.town).toBeUndefined();
    expect(KRAKOW.createLandmarks({} as never, null).some((landmark) => landmark instanceof TownProps)).toBe(false);
  });

  it("are all there, and the artists join them for the concert", () => {
    const { town, events, run } = createTown();
    const { cafes, audiences, concert } = town;
    const { length } = town.people;
    expect(length).toBe(cafes.diners.length + cafes.waiters.length + 2 + Object.values(audiences).flat().length);
    expect(audiences.stage.length).toBeGreaterThan(12);
    expect(audiences.statue.length).toBeGreaterThan(2);
    expect(audiences.musician.length).toBeGreaterThan(2);
    run(80, true, () => concert.act === "playing");
    run(5);
    expect(town.people).toHaveLength(length + 3);
    expect(events.filter(({ type }) => type === "concertStarted")).toHaveLength(1);
    expect(audiences.stage.filter(({ sway }) => sway > 0.9).length).toBe(audiences.stage.length);
    concert.singer.hit();
    run(3);
    expect(events.at(-1)!.type === "booed" || events.some(({ type }) => type === "booed")).toBe(true);
    town.reset();
    expect(town.people).toHaveLength(length);
  });

  it("do not give concerts behind the menu", () => {
    const { town, run } = createTown();
    run(120, false);
    expect(town.concert.act).toBe("away");
  });

  it("play the accordion far away from the stage only for those who are there", () => {
    const { events, run } = createTown();
    run(5);
    expect(events.filter((event) => event.type === "tone" && event.instrument === "accordion")).toHaveLength(0);
  });

  it("all have something to say", () => {
    for (const choices of [DINER_COMPLAINTS, WAITER_COMPLAINTS, SINGER_COMPLAINTS, MUSICIAN_COMPLAINTS, STATUE_COMPLAINTS, APPLAUSE, BOOS]) {
      expect(choices.length).toBeGreaterThan(2);
      expect(Math.max(...choices.map(({ length }) => length))).toBeLessThan(36);
    }

    for (const target of ["singer", "musician", "statue", "diner", "waiter"] as const) {
      expect(hitLabels(target, SOPOT.words).length).toBeGreaterThan(1);
    }
  });
});
