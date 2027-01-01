import { BoxGeometry, PlaneGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { Course, type CourseEvent, Courses, createRings, passes, RING_RADIUS } from "../src/life/courses.ts";
import { KRAKOW } from "../src/maps/krakow.ts";
import { PLANS } from "../src/maps/plans.ts";
import { Collider } from "../src/world/collider.ts";

const DT = 1 / 60;

/** Flat park with a tall tree between the first two places. */
function createPark(): Collider {
  const collider = new Collider();
  collider.addGeometry(new PlaneGeometry(2000, 2000).rotateX(-Math.PI / 2), new Vector3(), "ground");
  collider.addGeometry(new BoxGeometry(6, 18, 6), new Vector3(10, 9, 0));

  return collider;
}

const SPOTS: [number, number][] = [[0, 0], [20, 0], [40, 5], [60, 0]];

describe("rings", () => {
  const collider = createPark();
  const rings = createRings(collider, SPOTS);

  it("hang above the trees with a free way from one to the next", () => {
    expect(rings[0].position.y).toBeGreaterThan(18 + RING_RADIUS);

    for (const [i, { position }] of rings.slice(1).entries()) {
      const from = rings[i].position;
      const way = position.clone().sub(from);

      for (const below of [0, RING_RADIUS * 0.8]) {
        expect(collider.raycast(from.clone().setY(from.y - below), way.clone().normalize(), way.length())).toBeNull();
      }
    }
  });

  it("count when somebody flies through them forwards", () => {
    const [ring] = rings;
    const at = (ahead: number, up: number) => ring.position.clone().addScaledVector(ring.direction, ahead).add(new Vector3(0, up, 0));

    expect(passes(ring, at(-0.1, 0), at(0.1, 0))).toBe(true);
    expect(passes(ring, at(-0.1, 2.2), at(0.1, 2.2))).toBe(true);
    expect(passes(ring, at(0.1, 0), at(-0.1, 0))).toBe(false);
    // Through the hoop itself or past it.
    expect(passes(ring, at(-0.1, 2.3), at(0.1, 2.3))).toBe(false);
    expect(passes(ring, at(-0.1, 3), at(0.1, 3))).toBe(false);
    expect(passes(ring, at(-0.3, 0), at(-0.1, 0))).toBe(false);
    // Being put somewhere else is no flight.
    expect(passes(ring, at(-20, 0), at(20, 0))).toBe(false);
  });
});

describe("Course", () => {
  const rings = createRings(createPark(), SPOTS);

  /** Flies along the rings with some metres per second and returns what happened. */
  const fly = (course: Course, speed: number, until = course.rings.length) => {
    const events: CourseEvent[] = [];
    const [first] = course.rings;
    const position = first.position.clone().addScaledVector(first.direction, -3);
    const ways = course.rings.slice(0, until).map(({ position: at, direction }) => at.clone().addScaledVector(direction, 0.5));

    for (const target of ways) {
      while (position.distanceTo(target) > 0.01) {
        const before = position.clone();
        const way = target.clone().sub(position);
        position.add(way.clampLength(0, speed * DT));
        const event = course.step(before, position, DT);

        if (event) {
          events.push(event);
        }

        if (event?.type === "failed") {
          return events;
        }
      }
    }

    return events;
  };

  it("shows one ring after the other and rewards the last one", () => {
    const course = new Course(rings);
    expect(course.next).toBe(rings[0]);
    fly(course, 12, 2);
    expect(course.next).toBe(rings[2]);
    expect(course.isRunning).toBe(true);
    course.reset();

    const events = fly(course, 12);
    expect(events.map(({ type }) => type)).toEqual(["ring", "ring", "ring", "finished"]);
    expect(events.at(-1)).toMatchObject({ type: "finished" });
    expect((events.at(-1) as { secondsLeft: number }).secondsLeft).toBeGreaterThan(2);
    // Not again at once.
    expect(course.next).toBeNull();
    expect(course.isRunning).toBe(false);
  });

  it("ends when the time is up and comes back a little later", () => {
    const course = new Course(rings);
    expect(fly(course, 3).at(-1)).toEqual({ type: "failed" });
    expect(course.next).toBeNull();

    for (let i = 0; i < 60 * 5; i++) {
      course.step(new Vector3(), new Vector3(), DT);
    }

    expect(course.next).toBe(rings[0]);
  });
});

describe("rings above the ground", () => {
  it("do not care about the trees around", () => {
    const spots: [number, number, number][] = [[-30, 0, 9], [0, 0, 9], [30, 0, 9]];
    const heights = createRings(createPark(), spots).map(({ position }) => position.y);

    for (const height of heights) {
      expect(height).toBeCloseTo(heights[0], 1);
    }
  });
});

describe("Courses", () => {
  it.each(PLANS.map((plan) => [plan.title, plan] as const))("keep every next ring in sight in %s", (_, { courses }) => {
    const { items } = new Courses(createPark(), courses);
    expect(items.length).toBeGreaterThanOrEqual(3);

    for (const { rings } of items) {
      for (const [i, { position }] of rings.slice(1).entries()) {
        const { position: from, direction } = rings[i];
        const way = position.clone().sub(from);

        expect(way.length()).toBeGreaterThan(15);
        expect(way.length()).toBeLessThan(40);
        expect(way.angleTo(direction)).toBeLessThan(0.75);
      }
    }
  });

  it("hide the others while one is flown", () => {
    const courses = new Courses(createPark(), KRAKOW.courses);
    const [{ position, direction }] = courses.items[1].rings;
    expect(courses.visible).toHaveLength(courses.items.length);
    courses.step(position.clone().addScaledVector(direction, -0.2), DT);
    const event = courses.step(position.clone().addScaledVector(direction, 0.2), DT);

    expect(event?.type).toBe("ring");
    expect(courses.visible).toEqual([{ ring: courses.items[1].rings[1], isStart: false }]);
  });
});
