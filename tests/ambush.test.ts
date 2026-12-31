import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { Ambush, type AmbushEvent, type Prey } from "../src/life/ambush.ts";
import { randomFrom } from "../src/props/parts.ts";
import { Collider } from "../src/world/collider.ts";
import { Shore } from "../src/world/shore.ts";
import { Water } from "../src/world/water.ts";

const DT = 1 / 60;
const LEVEL = 0.05;
/** The sea is east of a straight coast. */
const shore = new Shore({ level: LEVEL, coast: [[0, 400], [0, -400]], piers: [] });
const PLACE = [150, 0] as const;

function createSea(random = randomFrom(5)) {
  const collider = new Collider();
  new Water(shore).addTo(collider);
  const ambush = new Ambush<Prey>(collider, shore, () => LEVEL, [PLACE], random);
  const events: AmbushEvent<Prey>[] = [];

  /** Somebody flies past from the south to the north, in a lane beside the place. */
  const flyPast = ({ height = 3, aside = 0, isPlayer = true, isWary = false, each = (_: Prey) => {} } = {}) => {
    const bird: Prey = { position: new Vector3(PLACE[0] + aside, height, 60), velocity: new Vector3(0, 0, -14), isPlayer, isWary };

    for (let time = 0; time < 9; time += DT) {
      each(bird);
      bird.position.addScaledVector(bird.velocity, DT);
      events.push(...ambush.step([bird], true, DT));
    }

    return events.splice(0).map(({ type }) => type);
  };

  return { ambush, flyPast };
}

describe("Ambush", () => {
  it("shows its fins early and gets somebody who flies low and straight on", () => {
    const { flyPast } = createSea();

    expect(flyPast()).toEqual(["seen", "splashed", "bit", "splashed"]);
  });

  it("lets everybody pass who flies high or far away enough", () => {
    expect(createSea().flyPast({ height: 5.5 })).toEqual(["seen"]);
    expect(createSea().flyPast({ aside: 14 })).toEqual(["seen"]);
  });

  it("snaps at nothing when the player goes up at the last moment", () => {
    const { ambush, flyPast } = createSea();

    const types = flyPast({
      each: (bird) => {
        if (ambush.hunters[0].shark.climb !== null) {
          bird.velocity.y = 4;
        }
      },
    });

    expect(types).toEqual(["seen", "splashed", "missed", "splashed"]);
  });

  it("tries to get some of the others, but never the wary one", () => {
    const { flyPast } = createSea();
    const bites = Array.from({ length: 24 }, () => flyPast({ isPlayer: false }).filter((type) => type === "bit").length);
    const caught = bites.reduce((sum, count) => sum + count, 0);
    expect(caught).toBeGreaterThan(5);
    expect(caught).toBeLessThan(21);
    expect(Array.from({ length: 8 }, () => flyPast({ isPlayer: false, isWary: true })).flat()).toEqual([]);
  });

  it("is only there during a race", () => {
    const { ambush } = createSea();
    const bird: Prey = { position: new Vector3(PLACE[0], 2, 5), velocity: new Vector3(0, 0, -14), isPlayer: true };

    for (let i = 0; i < 60; i++) {
      expect(ambush.step([bird], false, DT)).toEqual([]);
    }

    ambush.render(1);
    expect(ambush.group.visible).toBe(false);
  });
});
