import { type BufferGeometry, Color, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Quaternion, Vector3 } from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import type { Place, PropLayout } from "../world/prop-layout.ts";
import { daylight } from "../world/shade.ts";
import { createOutlineMaterial, createToonMaterial } from "../world/toon.ts";
import { Decals } from "./decals.ts";
import { createBurger, createCrumbs, createPretzel } from "./food-models.ts";
import type { Ground, Spot } from "./ground.ts";

/** Food this close to the middle of the pigeon gets eaten: the yellow ring and the length of the beak. */
export const REACH = 0.48;

export type MealKind = "crumbs" | "pretzel" | "burger";

const BITES: Record<MealKind, number> = { crumbs: 2, pretzel: 4, burger: 3 };
const MOST_MEALS = 110;
/** Crumbs that nobody eats get swept away. */
const LIFETIME = 90;
/** Seconds until a place offers something again. */
const REFILL = [14, 32] as const;
/** Metres of flight that a proper meal is worth when it is compared with crumbs nearby. */
const DETOUR = 15;
const GLOW = new Color("#ffd34d");
const GLOW_RANGE = 45;
const BLINKS_BEFORE_SWEPT = 6;

export interface Meal extends Spot {
  kind: MealKind;
  bites: number;
  age: number;
  /** Metres it falls before it lies on the ground. */
  fall: number;
  turn: number;
  /** Place that brings something new once this is eaten; dropped food has none. */
  source: Source | null;
}

/** A place where food keeps appearing. */
interface Source {
  x: number;
  y: number;
  z: number;
  nearest: number;
  farthest: number;
  kind: MealKind;
  /** Seconds until the next meal; not counting while there is one. */
  wait: number;
  meal: Meal | null;
}

/** Food lying around: at pretzel carts, under café tables and wherever somebody drops something. */
export class Meals {
  readonly group = new Group();
  readonly items: Meal[] = [];
  private readonly sources: Source[];
  private visiting: Source[] = [];
  private readonly ground: Ground;
  private readonly random: () => number;
  private readonly glow = new Decals("ring", MOST_MEALS);
  private readonly meshes = {} as Record<MealKind, InstancedMesh>;
  private readonly contours = {} as Record<MealKind, InstancedMesh>;
  private time = 0;

  constructor(ground: Ground, sources: Source[], random: () => number = Math.random) {
    this.ground = ground;
    this.sources = sources;
    this.random = random;
    this.group.add(this.glow.mesh);
    const toon = createToonMaterial();
    const outline = createOutlineMaterial();

    const models: Record<MealKind, BufferGeometry> = { crumbs: createCrumbs(), pretzel: createPretzel(), burger: createBurger() };

    for (const [kind, model] of Object.entries(models) as [MealKind, BufferGeometry][]) {
      const geometry = mergeVertices(model, 1e-4);
      const mesh = new InstancedMesh(geometry, toon, MOST_MEALS);
      const contour = new InstancedMesh(geometry, outline, MOST_MEALS);
      contour.instanceMatrix = mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.setColorAt(0, new Color());

      for (const item of [mesh, contour]) {
        item.frustumCulled = false;
        item.renderOrder = 2;
        this.group.add(item);
      }

      this.meshes[kind] = mesh;
      this.contours[kind] = contour;
    }
  }

  /** Offers food at some more places, in exchange for the ones that were given before. */
  set guests(places: readonly Place[]) {
    for (const guest of this.visiting) {
      if (guest.meal) {
        this.remove(guest.meal);
      }
    }

    this.visiting = places.map((at, i) => createSource(at, 0.2, 1.4, i % 2 === 0 ? "pretzel" : "crumbs", this.random));
  }

  /** Something falls from somebody's hand, `fall` metres above the ground at y. */
  drop(x: number, y: number, z: number, kind: MealKind = "crumbs", fall = 0): Meal | null {
    const spot = this.ground.below(x, y + 0.6, z, 1.5);

    if (!spot) {
      return null;
    }

    if (this.items.length >= MOST_MEALS) {
      this.sweep();
    }

    return this.items.length < MOST_MEALS ? this.add(spot, kind, null, fall) : null;
  }

  /** The nearest food within reach of a point on the ground. */
  within(x: number, y: number, z: number, reach: number): Meal | null {
    let best: Meal | null = null;
    let nearest = reach;

    for (const meal of this.items) {
      const distance = Math.hypot(meal.x - x, meal.z - z);

      if (distance < nearest && Math.abs(meal.y - y) < 1) {
        nearest = distance;
        best = meal;
      }
    }

    return best;
  }

  /** Food to fly to; a proper meal is worth a detour. */
  nearest(x: number, z: number): Meal | null {
    const distance = (meal: Meal) => Math.hypot(meal.x - x, meal.z - z) - (meal.kind === "crumbs" ? 0 : DETOUR);

    return this.items.reduce<Meal | null>((best, meal) => (best && distance(best) <= distance(meal) ? best : meal), null);
  }

  bite(meal: Meal): void {
    meal.bites--;

    if (meal.bites <= 0) {
      this.remove(meal);
    }
  }

  step(dt: number): void {
    this.time += dt;

    for (const source of [...this.sources, ...this.visiting]) {
      if (!source.meal) {
        source.wait -= dt;

        if (source.wait <= 0) {
          this.serve(source);
        }
      }
    }

    for (const meal of [...this.items]) {
      meal.age += dt;

      if (!meal.source && meal.age > LIFETIME) {
        this.remove(meal);
      }
    }
  }

  render(viewpoint: Vector3): void {
    const counts: Record<MealKind, number> = { crumbs: 0, pretzel: 0, burger: 0 };
    const matrix = new Matrix4();
    const position = new Vector3();
    const turn = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const light = new Color();
    let glowing = 0;

    for (const meal of this.items) {
      const { kind, bites, age, x, y, z } = meal;
      const blinking = !meal.source && age > LIFETIME - BLINKS_BEFORE_SWEPT && Math.sin(age * 12) < 0;
      const index = counts[kind];

      if (blinking) {
        continue;
      }

      // What falls from a hand has been there before.
      const appearing = meal.fall > 0 ? 1 : Math.min(1, age * 4);
      const size = (0.55 + (0.45 * bites) / BITES[kind]) * appearing;
      const height = Math.max(0, meal.fall - 4.9 * age ** 2);
      position.set(x, y + height, z);
      matrix.compose(position, turn.setFromAxisAngle(up, meal.turn), new Vector3(size, size, size));
      this.meshes[kind].setMatrixAt(index, matrix);
      this.meshes[kind].setColorAt(index, daylight(Number(meal.sunny), light));
      counts[kind]++;

      if (viewpoint.distanceTo(position) < GLOW_RANGE) {
        const radius = 0.34 + Math.sin(this.time * 3.2 + x) * 0.03;
        this.glow.set(glowing++, { position: position.setY(y), radius: radius * appearing, color: GLOW });
      }
    }

    this.glow.count = glowing;

    for (const kind of Object.keys(counts) as MealKind[]) {
      const mesh = this.meshes[kind];
      mesh.count = counts[kind];
      this.contours[kind].count = counts[kind];
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    }
  }

  private serve(source: Source): void {
    const angle = this.random() * Math.PI * 2;
    const distance = source.nearest + this.random() * (source.farthest - source.nearest);
    const x = source.x + Math.cos(angle) * distance;
    const z = source.z + Math.sin(angle) * distance;
    const spot = this.items.length < MOST_MEALS ? this.ground.below(x, source.y + 0.7, z, 1.6) : null;

    if (spot) {
      source.meal = this.add(spot, source.kind, source);
    }

    // Also after a failed attempt, which tries another direction soon.
    source.wait = spot ? REFILL[0] + this.random() * (REFILL[1] - REFILL[0]) : 0.5;
  }

  /** Makes room by removing what has been lying around for the longest time, crumbs first. */
  private sweep(): void {
    const dropped = this.items.filter(({ source }) => !source);
    const crumbs = dropped.filter(({ kind }) => kind === "crumbs");
    const [oldest] = (crumbs.length > 0 ? crumbs : dropped).sort((a, b) => b.age - a.age);

    if (oldest) {
      this.remove(oldest);
    }
  }

  private add(spot: Spot, kind: MealKind, source: Source | null, fall = 0): Meal {
    const meal: Meal = { ...spot, kind, bites: BITES[kind], age: 0, fall, turn: this.random() * Math.PI * 2, source };
    this.items.push(meal);

    return meal;
  }

  private remove(meal: Meal): void {
    const index = this.items.indexOf(meal);

    if (index >= 0) {
      this.items.splice(index, 1);
    }

    if (meal.source) {
      meal.source.meal = null;
    }
  }
}

function createSource({ x, y, z }: Place, nearest: number, farthest: number, kind: MealKind, random: () => number): Source {
  return { x, y, z, nearest, farthest, kind, wait: random() * 4, meal: null };
}

/** Pavement in front of the McDonald's restaurants (Szewska 2, Floriańska 55, Grodzka 26), from OpenStreetMap. */
const RESTAURANTS: Place[] = [
  { x: -105, y: 0.77, z: -62.3 },
  { x: 284.2, y: 4.73, z: -340.6 },
  { x: 35, y: 0.4, z: 288.3 },
];
const NEARBY = 30;

/** What people drop at a place: crumbs of pretzels, or something else where that is sold. */
export function litterAt(x: number, z: number): MealKind {
  return RESTAURANTS.some((place) => Math.hypot(place.x - x, place.z - z) < NEARBY) ? "burger" : "crumbs";
}

/**
 * Places with food on the map: pretzel carts, some café tables, the steps of the
 * monument, fast food restaurants and the given ones.
 */
export function mealSources(layout: PropLayout, others: readonly Place[] = [], random: () => number = Math.random): Source[] {
  const source = (at: Place, nearest: number, farthest: number, kind: MealKind) => createSource(at, nearest, farthest, kind, random);

  return [
    ...layout.pretzelCarts.flatMap((cart) => [
      source(cart, 1.3, 2.6, "pretzel"),
      source(cart, 1.5, 4, "crumbs"),
      source(cart, 1.5, 4, "crumbs"),
    ]),
    ...layout.cafeUmbrellas.filter((_, index) => index % 9 === 0).map((table) => source(table, 0.9, 2.2, "crumbs")),
    ...[0, 1, 2, 3].map(() => source(layout.monument, 11, 17, "crumbs")),
    ...RESTAURANTS.flatMap((place) => [1, 2, 3].map(() => source(place, 0.3, 3.6, "burger"))),
    ...others.map((at, index) => source(at, 0.2, 2.4, index % 2 === 0 ? "pretzel" : "crumbs")),
    source(layout.fountain, layout.fountain.size * 0.75, layout.fountain.size + 2, "pretzel"),
  ];
}
