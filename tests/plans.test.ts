import { describe, expect, it } from "vitest";
import { KRAKOW } from "../src/maps/krakow.ts";
import type { MapPlan } from "../src/maps/map-plan.ts";
import { addressOf, choosePlan, goalOf, lockOf } from "../src/maps/plans.ts";
import { SOPOT } from "../src/maps/sopot.ts";
import { ZAKOPANE } from "../src/maps/zakopane.ts";
import { Records } from "../src/records.ts";
import type { Store } from "../src/storage.ts";

function createStore(): Store {
  const values = new Map<string, string>();

  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => void values.set(key, value) };
}

describe("the choice of the map", () => {
  const all = () => true;

  it("follows the address, then what was played last", () => {
    expect(choosePlan("?map=sopot-molo", "krakow-rynek", all)).toBe(SOPOT);
    expect(choosePlan("?map=krakow-rynek", "sopot-molo", all)).toBe(KRAKOW);
    expect(choosePlan("", "sopot-molo", all)).toBe(SOPOT);
    expect(choosePlan("?map=atlantis", "", all)).toBe(KRAKOW);
    expect(addressOf(SOPOT, { origin: "https://example.org", pathname: "/game/" })).toBe("https://example.org/game/?map=sopot-molo");
  });

  it("does not lead to a closed map, not even by its address", () => {
    const isOpen = (plan: MapPlan) => plan !== SOPOT;

    expect(choosePlan("?map=sopot-molo", "sopot-molo", isOpen)).toBe(KRAKOW);
    expect(choosePlan("", "sopot-molo", isOpen)).toBe(KRAKOW);
  });
});

describe("Zakopane", () => {
  it("opens with enough points in Sopot, not in Kraków", () => {
    const store = createStore();
    new Records(store, KRAKOW.id).submit({ points: 9000, combo: 9 });
    expect(lockOf(ZAKOPANE, store)).toEqual({ best: 0, needed: 3000 });

    new Records(store, SOPOT.id).submit({ points: 3000, combo: 9 });
    expect(lockOf(ZAKOPANE, store)).toBeNull();
  });

  it("is no goal yet as long as Sopot is closed", () => {
    const store = createStore();
    const findLock = (plan: MapPlan) => lockOf(plan, store);
    expect(goalOf(KRAKOW, findLock)).toBeNull();
    expect(goalOf(SOPOT, findLock)).toEqual({ best: 0, needed: 3000, place: "w Krakowie" });
    expect(goalOf(ZAKOPANE, findLock)).toBeNull();

    new Records(store, KRAKOW.id).submit({ points: 3100, combo: 9 });
    expect(goalOf(SOPOT, findLock)).toBeNull();
    expect(goalOf(ZAKOPANE, findLock)).toEqual({ best: 0, needed: 3000, place: "w Sopocie" });
  });
});

describe("Sopot", () => {
  it("opens with enough points in one timed round in Kraków", () => {
    const store = createStore();
    expect(lockOf(KRAKOW, store)).toBeNull();
    expect(lockOf(SOPOT, store)).toEqual({ best: 0, needed: 3000 });

    new Records(store, KRAKOW.id).submit({ points: 2999, combo: 9 });
    expect(lockOf(SOPOT, store)).toEqual({ best: 2999, needed: 3000 });

    new Records(store, KRAKOW.id).submit({ points: 3000, combo: 1 });
    expect(lockOf(SOPOT, store)).toBeNull();

    // A bad round does not close it again.
    new Records(store, KRAKOW.id).submit({ points: 10, combo: 1 });
    expect(lockOf(SOPOT, store)).toBeNull();
  });

  it("is open to players whose record is older than the lock", () => {
    const store = createStore();
    store.setItem("pigeon-simulator.records", JSON.stringify({ points: 4200, combo: 5 }));

    expect(lockOf(SOPOT, store)).toBeNull();
  });

  it("is open where the browser saves nothing, because the record would get lost on the way", () => {
    expect(lockOf(SOPOT, null)).toBeNull();
  });
});
