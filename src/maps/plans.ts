import { KRAKOW } from "./krakow.ts";
import type { MapPlan } from "./map-plan.ts";
import { SOPOT } from "./sopot.ts";

export const PLANS: readonly MapPlan[] = [KRAKOW, SOPOT];

const planNamed = (id: string | null) => PLANS.find((plan) => plan.id === id);

/** The map named in the address of the page, or the one that was played last. */
export function choosePlan(search: string, last: string): MapPlan {
  return planNamed(new URLSearchParams(search).get("map")) ?? planNamed(last) ?? KRAKOW;
}

/** Address of the same page with another map. */
export function addressOf(plan: MapPlan, { origin, pathname }: Pick<Location, "origin" | "pathname">): string {
  return `${origin}${pathname}?map=${plan.id}`;
}
