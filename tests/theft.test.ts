import { PlaneGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { Crowd } from "../src/life/crowd.ts";
import { FOOD_MODELS } from "../src/life/food-models.ts";
import { Grudge } from "../src/life/grudge.ts";
import { Ground } from "../src/life/ground.ts";
import { SNACKS } from "../src/life/person-model.ts";
import { COMBO_TIME, Score } from "../src/life/score.ts";
import { SOPOT } from "../src/maps/sopot.ts";
import { PigeonBody } from "../src/pigeon/pigeon-body.ts";
import { GULL } from "../src/pigeon/species.ts";
import { randomFrom } from "../src/props/parts.ts";
import { FOOD_ICONS, lossComplaints, THEFT_LABELS } from "../src/ui/texts.ts";
import { Collider } from "../src/world/collider.ts";

const STEP = 1 / 60;

function createBeach() {
  const collider = new Collider();
  collider.addGeometry(new PlaneGeometry(300, 300).rotateX(-Math.PI / 2), new Vector3(), "ground");
  const ground = new Ground(collider);
  const crowd = new Crowd(ground, 60, SOPOT.people, randomFrom(3));
  crowd.fill({ x: 0, z: 0 }, 40);
  const body = new PigeonBody(collider, { minX: -140, maxX: 140, minZ: -140, maxZ: 140 }, GULL.tuning);
  const [victim] = crowd.people.filter(({ snack, size }) => snack && size > 0.9);

  return { ground, crowd, body, victim };
}

/** Lets everybody go on until somebody chases the bird away, or the time is over. */
function wait({ ground, crowd, body }: ReturnType<typeof createBeach>, grudge: Grudge, seconds: number): number | null {
  for (let time = 0; time < seconds; time += STEP) {
    for (const person of crowd.people) {
      person.step(ground, STEP);
    }

    if (grudge.step(body, crowd.people, STEP)) {
      return time;
    }
  }

  return null;
}

describe("people in Sopot", () => {
  it("carry all kinds of food, which has a model, an icon and words of its own", () => {
    const { crowd } = createBeach();
    const kinds = new Set(crowd.people.flatMap(({ snack }) => snack ?? []));

    expect([...kinds].sort()).toEqual(["fries", "iceCream", "waffle"]);

    for (const kind of Object.values(SNACKS)) {
      expect(FOOD_MODELS[kind]().attributes.position.count).toBeGreaterThan(0);
      expect(FOOD_ICONS[kind]).not.toBe("");
      expect(THEFT_LABELS[kind].length).toBeGreaterThan(0);
      expect(lossComplaints(kind).length).toBeGreaterThan(3);
    }
  });

  it("run after a thief that stays on the ground and chase it away", () => {
    const beach = createBeach();
    const grudge = new Grudge(beach.ground);
    beach.body.place(new Vector3(beach.victim.x + 6, beach.body.radius, beach.victim.z), 0, "grounded");
    grudge.provoke(beach.victim);
    const time = wait(beach, grudge, 8);

    expect(time).toBeGreaterThan(1);
    expect(time).toBeLessThan(5);
    expect(beach.body.mode).toBe("flying");
    expect(beach.body.velocity.y).toBeGreaterThan(2);
    expect(grudge.items).toHaveLength(0);
  });

  it("do not reach a thief below the planks of a pier", () => {
    const beach = createBeach();
    const grudge = new Grudge(beach.ground);
    beach.body.place(new Vector3(beach.victim.x, -1.4, beach.victim.z), 0);
    grudge.provoke(beach.victim);

    expect(wait(beach, grudge, 3)).toBeNull();
  });

  it("give up when the thief is high above them", () => {
    const beach = createBeach();
    const grudge = new Grudge(beach.ground);
    beach.body.place(new Vector3(beach.victim.x, 15, beach.victim.z), 0);
    grudge.provoke(beach.victim);

    expect(wait(beach, grudge, 3)).toBeNull();
    expect(grudge.items).toHaveLength(0);
    expect(beach.victim.isChasing).toBe(false);
  });
});

describe("stolen food", () => {
  it("counts in a row with everything else", () => {
    const score = new Score();
    const first = score.steal("waffle");
    const hit = score.hit("person", 0);
    const second = score.steal("waffle");

    expect(hit.multiplier).toBe(2);
    expect(second).toEqual({ points: first.points * 3, multiplier: 3 });
    score.step(COMBO_TIME + 1);
    expect(score.steal("waffle")).toEqual(first);
  });
});
