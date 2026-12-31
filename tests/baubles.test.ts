import { PlaneGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { type BaubleEvent, Baubles } from "../src/life/baubles.ts";
import { BAUBLES } from "../src/life/score.ts";
import { IDLE_CONTROLS, PigeonBody } from "../src/pigeon/pigeon-body.ts";
import { ChristmasMarket } from "../src/props/christmas-market.ts";
import { randomFrom } from "../src/props/parts.ts";
import { Collider } from "../src/world/collider.ts";
import type { PropLayout } from "../src/world/prop-layout.ts";

const DT = 1 / 60;
const GROUND = 1;
const LAYOUT = { lamps: [], benches: [], bins: [], bollards: [], planters: [] } as unknown as PropLayout;

function createTree(seed = 5) {
  const collider = new Collider();
  collider.addGeometry(new PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new Vector3(0, GROUND, 0), "ground");
  const market = new ChristmasMarket(LAYOUT, () => GROUND);
  market.addTo(collider);
  market.open = true;
  const { tree } = market;
  const baubles = new Baubles(collider, tree, randomFrom(seed));
  const body = new PigeonBody(collider, { minX: -190, maxX: 190, minZ: -190, maxZ: 190 });
  const events: BaubleEvent[] = [];
  const count = (state: string) => baubles.items.filter((item) => item.state === state).length;

  /** Flies towards the trunk from 6 m away. */
  const ram = (height: number, speed: number, angle = 0) => {
    const direction = new Vector3(Math.cos(angle), 0, Math.sin(angle));
    body.place(new Vector3(tree.x, tree.y + height, tree.z).addScaledVector(direction, -6), Math.atan2(-direction.x, -direction.z));
    body.velocity.copy(direction).multiplyScalar(speed);

    for (let time = 0; time < 1; time += DT) {
      body.step({ ...IDLE_CONTROLS, aimYaw: body.yaw }, DT);
      events.push(...baubles.step(body, DT));
    }
  };

  /** Without the pigeon. */
  const wait = (seconds: number) => {
    for (let time = 0; time < seconds; time += DT) {
      events.push(...baubles.step(null, DT));
    }
  };

  return { baubles, body, collider, tree, events, count, ram, wait };
}

describe("Baubles", () => {
  it("hang freely below the tips of all branches", () => {
    const { baubles, collider, tree } = createTree();
    expect(baubles.items.length).toBeGreaterThan(50);

    for (const { home } of baubles.items) {
      // The topmost ones may lean against a branch.
      expect(collider.sphereContact(home, 0.11)).toBeNull();
      const above = collider.raycast(home, new Vector3(0, 1, 0), 0.5);
      expect(above?.kind).toBe("prop");
      // Above the fence around the foot of the tree.
      expect(home.y).toBeGreaterThan(tree.y + 0.65);
    }
  });

  it("stay where they are when nobody hits the tree", () => {
    const { events, count, wait, baubles } = createTree();
    wait(5);
    expect(events).toHaveLength(0);
    expect(count("hanging")).toBe(baubles.items.length);
  });

  it("fall after an impact and break on the ground, not on the branches", () => {
    const { events, count, ram, wait, tree } = createTree();
    ram(7, 14);
    const falling = count("falling") + count("broken");
    expect(falling).toBeGreaterThanOrEqual(4);
    expect(falling).toBeLessThan(20);
    wait(5);
    expect(count("falling")).toBe(0);
    expect(events).toHaveLength(falling);

    for (const { type, position } of events) {
      expect(type).toBe("baubleBroke");
      expect(position.y).toBeLessThan(tree.y + 0.75);
      expect(Math.hypot(position.x - tree.x, position.z - tree.z)).toBeLessThan(9);
    }
  });

  it("fall in greater numbers the faster the pigeon is", () => {
    const [slow, fast] = [10, 26].map((speed) => {
      const { ram, wait, count } = createTree();
      ram(5, speed);
      wait(5);

      return count("broken");
    });

    expect(fast).toBeGreaterThan(slow);
  });

  it("do not mind a pigeon that comes gently", () => {
    const { baubles, body, tree, count } = createTree();
    body.place(new Vector3(tree.x + 0.2, tree.y + 16, tree.z), 0);
    body.velocity.set(0, 0, 0);

    for (let time = 0; time < 1.5; time += DT) {
      body.velocity.clampLength(0, 1.5);
      body.step(IDLE_CONTROLS, DT);
      baubles.step(body, DT);
    }

    expect(count("hanging")).toBe(baubles.items.length);
  });

  it("come off when the pigeon flies through one without touching the tree", () => {
    const { baubles, body, count, wait } = createTree();
    const { home } = baubles.items[0];
    body.place(home.clone().add(new Vector3(0, -0.1, 0.2)), 0);
    body.velocity.set(0, 0, -6);
    body.events = [];
    baubles.step(body, DT);
    expect(baubles.items[0].state).toBe("falling");
    wait(3);
    expect(count("broken")).toBe(1);
  });

  it("can all be brought down, which is told once, and are back in the next round", () => {
    const { baubles, events, count, ram, wait } = createTree();

    for (let i = 0; i < 80 && count("hanging") > 0; i++) {
      ram([1.6, 3.4, 5.5, 7.5, 9.5, 11.5, 13][i % 7], 18, i * 2.4);
    }

    wait(5);
    expect(count("broken")).toBe(baubles.items.length);
    expect(events.filter(({ type }) => type === "treeStripped")).toHaveLength(1);
    expect(events.at(-1)!.type).toBe("treeStripped");
    wait(1);
    expect(events).toHaveLength(baubles.items.length + 1);

    baubles.reset();
    expect(count("hanging")).toBe(baubles.items.length);
    expect(baubles.items.every(({ home, position }) => home.equals(position))).toBe(true);
  });

  it("are worth less all together than a round needs to open Sopot", () => {
    const { baubles } = createTree();
    expect(baubles.items.length * BAUBLES.each + BAUBLES.all).toBeLessThan(3000 / 2);
  });
});
