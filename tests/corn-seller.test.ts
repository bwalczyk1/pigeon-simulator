import { PlaneGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { CornSeller, findStrolls, type SellerEvent, STOCK } from "../src/life/corn-seller.ts";
import { Crowd } from "../src/life/crowd.ts";
import { Ground } from "../src/life/ground.ts";
import { Score } from "../src/life/score.ts";
import { SOPOT } from "../src/maps/sopot.ts";
import { box, randomFrom } from "../src/props/parts.ts";
import { SELLER_CALLS, SOLD_OUT_CALLS } from "../src/ui/texts.ts";
import { Collider } from "../src/world/collider.ts";
import { Shore } from "../src/world/shore.ts";

const STEP = 1 / 30;
/** Sea in the east. */
const shore = new Shore({ level: 0.05, coast: [[0, 260], [0, 0], [-60, -260]], piers: [] });

function createBeach(obstacles: [x: number, z: number, width: number][] = []) {
  const collider = new Collider();
  collider.addGeometry(new PlaneGeometry(600, 700).rotateX(-Math.PI / 2).translate(-300, 0.4, 0), new Vector3(), "ground");

  for (const [x, z, width] of obstacles) {
    collider.addGeometry(box([width, 3, 1], "#ffffff", [x, 0.4, z]), undefined, "prop");
  }

  const ground = new Ground(collider);
  const seller = new CornSeller(findStrolls(shore, ground), randomFrom(4));
  const events: SellerEvent[] = [];

  /** Lets time pass until something is the case, and returns the seconds. */
  const wait = (player: { x: number; z: number }, seconds: number, until: () => boolean = () => false) => {
    for (let time = 0; time < seconds; time += STEP) {
      if (until()) {
        return time;
      }

      events.push(...seller.visit(ground, player, STEP));
    }

    return seconds;
  };

  return { ground, seller, events, wait };
}

describe("the way of the seller", () => {
  it("follows the water on dry sand", () => {
    const [stroll, ...others] = findStrolls(shore, createBeach().ground);
    expect(others).toHaveLength(0);
    expect(stroll.length).toBeGreaterThan(90);

    for (const { x, z } of stroll) {
      expect(-shore.offshoreAt(x, z)).toBeGreaterThan(4);
      expect(-shore.offshoreAt(x, z)).toBeLessThan(9);
    }
  });

  it("ends where something as wide as a pier crosses the beach", () => {
    const strolls = findStrolls(shore, createBeach([[-10, 100, 60]]).ground);
    expect(strolls).toHaveLength(2);
  });
});

describe("the seller of corn", () => {
  const player = { x: -6, z: 60 };

  it("appears out of sight, comes to the player and shouts", () => {
    const { seller, events, wait } = createBeach();
    expect(wait(player, 60, () => seller.isOut)).toBeGreaterThan(20);
    expect(events).toEqual([{ type: "sellerCame" }]);
    const distance = () => Math.hypot(seller.x - player.x, seller.z - player.z);
    expect(distance()).toBeGreaterThan(60);
    expect(wait(player, 120, () => distance() < 6)).toBeLessThan(120);
    wait(player, 20);
    const calls = events.filter(({ type }) => type === "sellerCalled");
    expect(calls.length).toBeGreaterThan(3);
    expect(calls.length).toBeLessThan(16);
  });

  it("stays away while the player is not at the beach", () => {
    const { seller, events, wait } = createBeach();
    wait({ x: -400, z: 0 }, 120);
    expect(seller.isOut).toBe(false);
    expect(events).toHaveLength(0);
  });

  it("goes home at the end of the beach, unseen, and comes again", () => {
    const { seller, events, wait } = createBeach();
    wait(player, 60, () => seller.isOut);
    const walked = wait(player, 600, () => !seller.isOut);
    expect(walked).toBeGreaterThan(60);
    expect(walked).toBeLessThan(600);
    expect(Math.hypot(seller.x - player.x, seller.z - player.z)).toBeGreaterThan(55);
    wait(player, 160, () => seller.isOut);
    expect(events.filter(({ type }) => type === "sellerCame")).toHaveLength(2);
  });

  it("finds a way around a parasol", () => {
    // Put up on his way after he had planned it.
    const { seller, wait } = createBeach();
    wait(player, 60, () => seller.isOut);
    const side = Math.sign(player.z - seller.z);
    const crowded = createBeach([[-6.5, seller.z + side * 20, 3]]).ground;

    for (let time = 0; time < 200 && (player.z - seller.z) * side > -10; time += STEP) {
      seller.visit(crowded, player, STEP);
    }

    expect((player.z - seller.z) * side).toBeLessThan(0);
  });

  it("takes the next cob out of the tray until all are gone", () => {
    const { seller, events, wait } = createBeach();
    wait(player, 60, () => seller.isOut);

    for (let left = STOCK; left > 0; left--) {
      expect(seller.stock).toBe(left);
      expect(seller.letGo()).toBe("corn");
      expect(seller.letGo()).toBeNull();
      wait(player, 9);
    }

    expect(seller.snack).toBeNull();
    expect(seller.isSoldOut).toBe(true);
    events.length = 0;
    wait(player, 60, () => events.length > 0);
    expect(events[0]).toMatchObject({ type: "sellerCalled", isSoldOut: true });
    seller.reset();
    expect(seller.isOut).toBe(false);
  });

  it("belongs to the crowd in everything that can happen to him", () => {
    const { ground, seller, wait } = createBeach();
    wait(player, 60, () => seller.isOut);
    const crowd = new Crowd(ground, 10, SOPOT.people, randomFrom(2));
    const chest = { x: seller.x, y: seller.y + 1.2, z: seller.z };
    expect(crowd.at(chest)).toBeNull();
    crowd.guests = [seller];
    expect(crowd.at(chest)).toBe(seller);
    expect(crowd.everybody).toContain(seller);
    expect(crowd.people).not.toContain(seller);
  });

  it("is worth more than a snack, and only shouts in writing", () => {
    expect(new Score().steal("corn").points).toBeGreaterThan(new Score().steal("waffle").points);
    expect(SELLER_CALLS.filter((call) => /kukurydz/i.test(call)).length).toBe(SELLER_CALLS.length);
    expect(SOLD_OUT_CALLS.length).toBeGreaterThan(1);
  });
});
