import { Color, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Quaternion, Vector3 } from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { join, lump, randomFrom, ring } from "../props/parts.ts";
import type { Place, PropLayout } from "../world/prop-layout.ts";
import { SHADE } from "../world/shade.ts";
import { createOutlineMaterial, createToonMaterial } from "../world/toon.ts";
import { Decals } from "./decals.ts";
import type { Ground, Spot } from "./ground.ts";

/** Food this close to the middle of the pigeon gets eaten: the yellow ring and the length of the beak. */
export const REACH = 0.48;

export type MealKind = "crumbs" | "pretzel";

const BITES: Record<MealKind, number> = { crumbs: 2, pretzel: 4 };
const MOST_MEALS = 90;
/** Crumbs that nobody eats get swept away. */
const LIFETIME = 90;
/** Seconds until a place offers something again. */
const REFILL = [14, 32] as const;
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

    for (const [kind, model] of Object.entries({ crumbs: createCrumbs(), pretzel: createPretzel() }) as [MealKind, ReturnType<typeof join>][]) {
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

  /** Something falls from somebody's hand, `fall` metres above the ground at y. */
  drop(x: number, y: number, z: number, kind: MealKind = "crumbs", fall = 0): Meal | null {
    const spot = this.items.length < MOST_MEALS ? this.ground.below(x, y + 0.6, z, 1.5) : null;

    return spot && this.add(spot, kind, null, fall);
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

  /** Food to fly to; a whole pretzel is worth a detour. */
  nearest(x: number, z: number): Meal | null {
    const distance = (meal: Meal) => Math.hypot(meal.x - x, meal.z - z) - (meal.kind === "pretzel" ? 15 : 0);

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

    for (const source of this.sources) {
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
    const counts: Record<MealKind, number> = { crumbs: 0, pretzel: 0 };
    const matrix = new Matrix4();
    const position = new Vector3();
    const turn = new Quaternion();
    const up = new Vector3(0, 1, 0);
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
      this.meshes[kind].setColorAt(index, meal.sunny ? WHITE : SHADE);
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

const WHITE = new Color("#ffffff");

/** Places with food on the map: pretzel carts, some café tables, the steps of the monument and the given ones. */
export function mealSources(layout: PropLayout, others: readonly Place[] = [], random: () => number = Math.random): Source[] {
  const source = (at: { x: number; y: number; z: number }, nearest: number, farthest: number, kind: MealKind): Source => ({
    x: at.x,
    y: at.y,
    z: at.z,
    nearest,
    farthest,
    kind,
    wait: random() * 4,
    meal: null,
  });

  return [
    ...layout.pretzelCarts.flatMap((cart) => [
      source(cart, 1.3, 2.6, "pretzel"),
      source(cart, 1.5, 4, "crumbs"),
      source(cart, 1.5, 4, "crumbs"),
    ]),
    ...layout.cafeUmbrellas.filter((_, index) => index % 9 === 0).map((table) => source(table, 0.9, 2.2, "crumbs")),
    ...[0, 1, 2, 3].map(() => source(layout.monument, 11, 17, "crumbs")),
    ...others.map((at, index) => source(at, 0.2, 2.4, index % 2 === 0 ? "pretzel" : "crumbs")),
    source(layout.fountain, layout.fountain.size * 0.75, layout.fountain.size + 2, "pretzel"),
  ];
}

/** Larger than life, or nobody would see them. */
function createCrumbs(): ReturnType<typeof join> {
  const random = randomFrom(11);
  const tints = ["#e8b765", "#d99a48", "#f4d391"];

  return join(
    Array.from({ length: 9 }, (_, i) => {
      const angle = random() * Math.PI * 2;
      const distance = Math.sqrt(random()) * 0.13;
      const size = 0.018 + random() * 0.016;

      return lump(size, tints[i % 3], [Math.cos(angle) * distance, size * 0.7, Math.sin(angle) * distance]);
    }),
  );
}

function createPretzel(): ReturnType<typeof join> {
  const random = randomFrom(4);

  const seeds = Array.from({ length: 14 }, (_, i) => {
    const angle = (i / 14) * Math.PI * 2 + random() * 0.2;

    return lump(0.008, "#fff2cf", [Math.cos(angle) * 0.095, 0.066, Math.sin(angle) * 0.095]);
  });

  return join([ring(0.095, 0.036, "#cf8436", 16).rotateX(Math.PI / 2).translate(0, 0.034, 0), ...seeds]);
}
