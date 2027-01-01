import { Records } from "../records.ts";
import type { Store } from "../storage.ts";
import { KRAKOW } from "./krakow.ts";
import type { MapPlan } from "./map-plan.ts";
import { SOPOT } from "./sopot.ts";
import { ZAKOPANE } from "./zakopane.ts";

export const PLANS: readonly MapPlan[] = [KRAKOW, SOPOT, ZAKOPANE];

/** What keeps a map closed: the best round so far, and the one that is needed. */
export interface Lock {
  best: number;
  needed: number;
}

export const planNamed = (id: string | null): MapPlan | undefined => PLANS.find((plan) => plan.id === id);

/**
 * What has to be done first for a closed map, or null when that cannot be done yet because the map where it would happen
 * is closed as well.
 */
export function goalOf(plan: MapPlan, findLock: (plan: MapPlan) => Lock | null): (Lock & { place: string }) | null {
  const lock = findLock(plan);
  const before = planNamed(plan.unlock?.map ?? null);

  return lock && before && !findLock(before) ? { ...lock, place: before.words.place } : null;
}

/** Null when the map is open. */
export function lockOf({ unlock }: MapPlan, store: Store | null): Lock | null {
  // Where nothing can be saved, the record would be gone on the way to the other map, and nobody would ever get there.
  if (!unlock || !store) {
    return null;
  }

  const { points } = new Records(store, unlock.map);

  return points < unlock.points ? { best: points, needed: unlock.points } : null;
}

/** The map named in the address of the page, or the one that was played last, unless they are still closed. */
export function choosePlan(search: string, last: string, isOpen: (plan: MapPlan) => boolean): MapPlan {
  const wanted = [new URLSearchParams(search).get("map"), last].map(planNamed);

  return wanted.find((plan) => plan && isOpen(plan)) ?? KRAKOW;
}

/** Address of the same page with another map. */
export function addressOf(plan: MapPlan, { origin, pathname }: Pick<Location, "origin" | "pathname">): string {
  return `${origin}${pathname}?map=${plan.id}`;
}
