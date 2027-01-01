import { type BufferGeometry, Group, Vector3 } from "three";
import { createCheese } from "../life/food-models.ts";
import type { FoodPlace } from "../life/meals.ts";
import type { Landmark } from "../maps/map-plan.ts";
import type { Collider } from "../world/collider.ts";
import type { Place } from "../world/prop-layout.ts";
import { ball, box, column, join, lump, randomFrom, turnedShape } from "./parts.ts";
import type { PropModel } from "./prop-model.ts";
import { type Instance, type PropReach, PropSet } from "./prop-set.ts";

/** Wooden booth; `yaw` turns its open side, which looks to +z. */
export interface StallPlace {
  x: number;
  /** Height of the ground, more or less. */
  y: number;
  z: number;
  yaw: number;
  goods: Goods;
}

/** Smoked cheese, or what one brings home from the mountains. */
type Goods = "cheese" | "souvenirs";

export const STALL = { width: 3, depth: 2, height: 2.25 };

const LOG = "#a8713f";
const LOG_DARK = "#8a5930";
const PLANK = "#c99457";
const SHINGLE = "#5f4a3c";
const LINEN = "#f6efe0";

/** Walls of logs with their ends sticking out at the corners, below a steep roof of shingles. */
function hut(): BufferGeometry[] {
  const { width, depth, height } = STALL;
  const front = depth / 2;
  const logs = Array.from({ length: 9 }, (_, i) => i * 0.25);
  const slope = Math.hypot(depth / 2 + 0.45, 1.35);
  const tilt = Math.atan2(1.35, depth / 2 + 0.45);

  const roof = [-1, 1].flatMap((side) =>
    [0, 1, 2, 3].map((row) =>
      box([width + 0.8 - row * 0.02, 0.07, slope / 4 + 0.08], row % 2 === 0 ? SHINGLE : "#6d5646")
        .translate(0, 0.02 * (row % 2), (slope / 4) * (row + 0.5))
        .rotateX(tilt)
        .translate(0, height + 1.35 - 0.05, 0)
        .rotateY(side > 0 ? 0 : Math.PI),
    ),
  );

  const gables = [-1, 1].flatMap((side) =>
    [0, 1, 2, 3].map((row) => box([0.09, 0.3, (depth + 0.1) * (1 - (row + 0.4) / 4.4)], row % 2 === 0 ? PLANK : LOG, [side * (width / 2 - 0.05), height + row * 0.3, 0])),
  );

  return [
    ...logs.flatMap((y, i) => {
      const color = i % 2 === 0 ? LOG : LOG_DARK;

      return [
        box([width + 0.3, 0.24, 0.13], color, [0, y, 0.065 - front]),
        ...[-1, 1].map((side) => box([0.13, 0.24, depth + 0.24], color, [side * (width / 2 - 0.065), y + (i % 2 === 0 ? 0.01 : 0), 0])),
        ...(i < 4 ? [box([width, 0.24, 0.12], color, [0, y, front - 0.06])] : []),
      ];
    }),
    box([width + 0.2, 0.08, 0.66], PLANK, [0, 1, front + 0.02]),
    box([width, 0.16, 0.14], LOG_DARK, [0, height - 0.1, front - 0.05]),
    ...[-0.72, 0.72].map((x) => box([0.55, 0.09, 0.09], PLANK).rotateZ(Math.sign(x) * 0.75).translate(x * 1.72, height - 0.3, front - 0.05)),
    ...roof,
    ...gables,
    box([width + 0.86, 0.1, 0.16], LOG_DARK, [0, height + 1.32, 0]),
  ];
}

/** Somebody has to sell it: a woman with a flowered scarf or a man with a hat. */
function seller(goods: Goods): BufferGeometry[] {
  const skin = ball(0.2, "#f2c49f", [0.55, 1.62, -0.3]);

  return goods === "cheese"
    ? [
        skin,
        turnedShape([[0.01, 1], [0.24, 1], [0.21, 1.4], [0.01, 1.46]], "#2b2530", 10).translate(0.55, 0, -0.3),
        ball(0.215, "#c8323f", [0.55, 1.68, -0.33], [1, 0.95, 1]),
        ...[[-0.1, 0.16, 0.08], [0.1, 0.17, 0.06], [0, 0.21, 0]].map(([x, y, z]) => ball(0.032, "#fbf3ea", [0.55 + x, 1.68 + y, -0.3 + z])),
      ]
    : [
        skin,
        turnedShape([[0.01, 1], [0.25, 1], [0.22, 1.4], [0.01, 1.46]], "#8a5632", 10).translate(0.55, 0, -0.3),
        column({ bottom: 0.33, height: 0.035, sides: 16 }, "#25232d", [0.55, 1.73, -0.3]),
        column({ bottom: 0.2, top: 0.15, height: 0.16, sides: 14 }, "#25232d", [0.55, 1.76, -0.3]),
      ];
}

/** Rows of golden spindles, a grill, and one cheese on the ridge that can be seen from afar. */
function cheeses(): BufferGeometry[] {
  const front = STALL.depth / 2;

  const rows = [0, 1, 2].flatMap((row) =>
    Array.from({ length: 9 - row }, (_, i) =>
      createCheese(0.3, 0.055).rotateX(0.35).translate((i - (8 - row) / 2) * 0.16 - 0.5, 1.09 + row * 0.1, front + 0.16 - row * 0.15),
    ),
  );

  return [
    ...rows,
    box([0.78, 0.12, 0.46], "#3a3b44", [0.98, 1.08, front + 0.02]),
    ...[-0.25, 0, 0.25].flatMap((x) => [-0.1, 0.1].map((z) => column({ bottom: 0.075, height: 0.035, sides: 12 }, "#eebb58", [0.98 + x, 1.2, front + 0.02 + z]))),
    createCheese(1.5, 0.3).rotateZ(-Math.PI / 2).translate(-0.75, STALL.height + 1.62, 0),
    ...[-0.45, 0.45].map((x) => box([0.1, 0.25, 0.1], LOG_DARK, [x, STALL.height + 1.3, 0])),
  ];
}

/** Sheepskins, felt slippers, shepherd's axes and toy sheep. */
function souvenirs(): BufferGeometry[] {
  const random = randomFrom(31);
  const front = STALL.depth / 2;
  const sides = [-1, 1].map((side) => lump(0.5, LINEN, [0, 0, 0], 1).scale(1.05, 1.45, 0.16).translate(side * 1.05, 1.68, -front + 0.28));

  const sheep = [-1.05, -0.62, -0.2].flatMap((x) => [
    lump(0.11, "#fbf8f0", [x, 1.2, front + 0.12], 1),
    ball(0.05, "#3b3540", [x - 0.11, 1.24, front + 0.15]),
    ...[-0.05, 0.05].map((at) => box([0.025, 0.07, 0.025], "#3b3540", [x + at, 1.07, front + 0.12])),
  ]);

  const slippers = Array.from({ length: 5 }, (_, i) => ball(0.075, ["#c8323f", "#8a5632", "#4f7a56"][i % 3], [0.25 + i * 0.25, 1.11, front + 0.1 + random() * 0.08], [0.75, 0.6, 1.5]));

  const axes = [-1.2, -0.95, -0.7].flatMap((x, i) => [
    box([0.035, 0.95, 0.035], PLANK).rotateZ(0.08 - i * 0.06).translate(x, 1.1, -front + 0.45),
    box([0.2, 0.09, 0.03], "#c9ced6", [x + 0.02, 2, -front + 0.45]),
  ]);

  return [...sides, ...sheep, ...slippers, ...axes, lump(0.34, "#fbf8f0", [0, STALL.height + 1.72, 0], 1), ball(0.15, "#3b3540", [-0.34, STALL.height + 1.86, 0])];
}

export function createHighlandStall(goods: Goods): PropModel {
  const { width, depth, height } = STALL;
  const front = depth / 2;
  const slope = Math.hypot(depth / 2 + 0.45, 1.35);
  const tilt = Math.atan2(1.35, depth / 2 + 0.45);

  return {
    geometry: join([...hut(), ...seller(goods), ...(goods === "cheese" ? cheeses() : souvenirs())]),

    collision: join([
      box([width, 1.08, depth + 0.3], LOG, [0, 0, 0.1]),
      box([width, height, 0.13], LOG, [0, 0, 0.065 - front]),
      ...[-1, 1].map((side) => box([0.13, height, depth], LOG, [side * (width / 2 - 0.065), 0, 0])),
      ...[-1, 1].map((side) =>
        box([width + 0.8, 0.08, slope], LOG)
          .translate(0, 0, slope / 2)
          .rotateX(tilt)
          .translate(0, height + 1.3, 0)
          .rotateY(side > 0 ? 0 : Math.PI),
      ),
      // Wide enough to sit on the cheese or the sheep.
      box([1.4, 0.62, 0.6], LOG, [0, height + 1.3, 0]),
    ]),
  };
}

class Stalls extends PropSet {
  constructor(sets: [PropModel, Instance[]][]) {
    super();

    for (const [model, instances] of sets.filter(([, list]) => list.length > 0)) {
      this.add(model, instances, "prop", "roofs");
    }
  }
}

/** All booths of the highlanders, which are placed as soon as the ground below them is known. */
export class HighlandStalls implements Landmark {
  readonly group = new Group();
  private readonly places: readonly StallPlace[];
  private stalls: Stalls | null = null;

  constructor(places: readonly StallPlace[]) {
    this.places = places;
  }

  addTo(collider: Collider): void {
    const instances = (goods: Goods) =>
      this.places
        .filter((place) => place.goods === goods)
        .flatMap(({ x, z, yaw }) => {
          const at = floorAt(collider, x, z);

          return at ? [{ at, yaw }] : [];
        });

    this.stalls = new Stalls([[createHighlandStall("cheese"), instances("cheese")], [createHighlandStall("souvenirs"), instances("souvenirs")]]);
    this.group.add(this.stalls.group);
    this.stalls.addTo(collider);
  }

  update(viewpoint: Vector3, reach: PropReach): void {
    this.stalls?.update(viewpoint, reach);
  }

  targetAt(x: number, z: number): "highlandStall" | null {
    return this.places.some((place) => Math.hypot(place.x - x, place.z - z) < STALL.width * 0.7) ? "highlandStall" : null;
  }
}

/** Where customers stand. */
export const inFrontOf = ({ x, y, z, yaw }: StallPlace): Place => ({ x: x + Math.sin(yaw) * 2.5, y, z: z + Math.cos(yaw) * 2.5 });

/** Cheese that falls down in front of the booths. */
export const stallFood = (places: readonly StallPlace[]): FoodPlace[] =>
  places.filter(({ goods }) => goods === "cheese").map((place) => ({ at: inFrontOf(place), nearest: 0.3, farthest: 1.7, kind: "oscypek" }));

function floorAt(collider: Collider, x: number, z: number): Place | null {
  const hit = collider.groundBelow(new Vector3(x, collider.sky, z), collider.sky + 150);

  return hit?.kind === "ground" ? { x, y: hit.point.y, z } : null;
}
