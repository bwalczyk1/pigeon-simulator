import { Color, ExtrudeGeometry, Shape, type Vector3 } from "three";
import { paint } from "../engine/paint.ts";
import type { Collider } from "../world/collider.ts";
import type { Place, PropLayout, Turned } from "../world/prop-layout.ts";
import { SUN_DIRECTION } from "../world/sun.ts";
import { createCanopy, createPole, createTable, UMBRELLA_HEIGHT } from "./cafe.ts";
import { CAR_LENGTH, createCar, createVan, VAN_LENGTH } from "./car.ts";
import { createFountain } from "./fountain.ts";
import { createMonument } from "./monument.ts";
import { join, limb, randomFrom } from "./parts.ts";
import type { PropModel } from "./prop-model.ts";
import { type Instance, PropSet } from "./prop-set.ts";
import { createFlowerRack, createFlowerTent, createPretzelCart } from "./stalls.ts";
import { BOLLARD_CHAIN_HEIGHT, createBench, createBin, createBollard, createLamp, createStreetLamp, createTub, TUB_HEIGHT } from "./street.ts";
import { createTree, TREE_HEIGHT, TREE_RADIUS } from "./tree.ts";

const SUNLIGHT_RANGE = 150;
const BENCH_WIDTH = 0.52;
const LONG_BENCH_WIDTH = 1.15;

const CANOPY_TINTS = ["#fbf3e2", "#fbf3e2", "#fffaf0", "#f3dfc0"];
const FLOWER_TINT = "#ffd94a";
/** Early October: mostly green, some already turning. */
const LEAF_TINTS = ["#ffffff", "#e9ffd8", "#ffffff", "#ffe9a8", "#dff5e0", "#ffd08a"];

function createWall(points: [number, number][], origin: Place, height: number): PropModel {
  const shape = new Shape();

  for (const [i, [x, z]] of points.entries()) {
    shape[i === 0 ? "moveTo" : "lineTo"](x - origin.x, origin.z - z);
  }

  const wall = new ExtrudeGeometry(shape, { depth: height, bevelEnabled: false }).rotateX(-Math.PI / 2);
  const geometry = join([paint(wall, new Color("#d8cbb4"))]);

  return { geometry, collision: geometry };
}

/** Chain hanging between the stone posts around the monument. */
function createChain(posts: Place[], origin: Place): PropModel {
  const sorted = [...posts].sort(
    (a, b) => Math.atan2(a.z - origin.z, a.x - origin.x) - Math.atan2(b.z - origin.z, b.x - origin.x),
  );

  const links = sorted.flatMap((from, i) => {
    const to = sorted[(i + 1) % sorted.length];
    const segments = 8;

    const at = (share: number): [number, number, number] => [
      from.x + (to.x - from.x) * share - origin.x,
      from.y + (to.y - from.y) * share - origin.y + BOLLARD_CHAIN_HEIGHT - 0.3 * 4 * share * (1 - share),
      from.z + (to.z - from.z) * share - origin.z,
    ];

    return Array.from({ length: segments }, (_, k) => limb(at(k / segments), at((k + 1) / segments), 0.028, "#4b4f57"));
  });

  const geometry = join(links);

  return { geometry, collision: geometry };
}

/** Our own models on the square, in the same cartoon style as the pigeon. `others` belong to one map only. */
export class Props extends PropSet {
  /** Tables below the umbrellas of the cafés. */
  readonly tables: readonly Turned[];

  constructor(layout: PropLayout, others: readonly { model: PropModel; at: Place; yaw: number }[] = []) {
    super();
    const random = randomFrom(3);
    const pick = (choices: string[]) => choices[Math.floor(random() * choices.length)];
    const { monument, fountain } = layout;

    this.add(createLamp(), layout.lamps.map((at) => ({ at })));
    this.add(createStreetLamp(), layout.streetLamps.map((at) => ({ at })));
    this.addCars(layout.cars);
    this.add(createBin(), layout.bins.map((at) => ({ at })));
    this.add(createBollard(), layout.bollards.map((at) => ({ at })));

    this.add(
      createBench(),
      layout.benches.map((at) => ({
        at,
        yaw: at.yaw,
        scale: [at.length, 1, at.length > 3 ? LONG_BENCH_WIDTH : BENCH_WIDTH],
      })),
    );

    this.add(createTub(), layout.planters.map((at) => ({ at, yaw: at.yaw })));

    this.add(createTree(), [
      ...layout.trees.map((tree) => ({ tree, lift: 0 })),
      ...layout.planters.map((tree) => ({ tree, lift: TUB_HEIGHT - 0.05 })),
    ].map(({ tree, lift }): Instance => {
      const height = Math.max(1.4, tree.height - lift) / TREE_HEIGHT;
      const width = tree.radius / TREE_RADIUS;

      return { at: tree, yaw: random() * Math.PI * 2, scale: [width, height, width], lift, tint: pick(LEAF_TINTS) };
    }), "prop", "trees");

    const umbrellas = [
      ...layout.cafeUmbrellas.map((at) => ({ at, tint: pick(CANOPY_TINTS) })),
      ...layout.flowerUmbrellas.map((at) => ({ at, tint: FLOWER_TINT })),
    ];

    this.add(createCanopy(), umbrellas.map(({ at, tint }) => ({
      at,
      yaw: at.yaw,
      scale: [at.radius, at.height / UMBRELLA_HEIGHT, at.radius],
      tint,
    })));

    this.add(createPole(), umbrellas.map(({ at }) => ({ at, scale: [1, at.height / UMBRELLA_HEIGHT, 1] })));
    this.tables = layout.cafeUmbrellas.map(({ x, y, z }) => ({ x, y, z, yaw: random() * Math.PI * 2 }));
    this.add(createTable(), this.tables.map((at) => ({ at, yaw: at.yaw })));
    this.add(createFlowerRack(), layout.flowerUmbrellas.map((at) => ({ at, yaw: at.yaw })));
    this.add(createFlowerTent(), layout.flowerTents.map((at) => ({ at, yaw: at.yaw })));
    this.add(createPretzelCart(), layout.pretzelCarts.map((at) => ({ at, yaw: at.yaw })));

    if (fountain) {
      this.add(createFountain(fountain.size), [{ at: fountain, yaw: fountain.yaw }]);
    }

    if (monument) {
      const posts = layout.bollards.filter(({ x, z }) => Math.hypot(x - monument.x, z - monument.z) < 10);
      this.add(createMonument(), [{ at: monument, yaw: monument.yaw }]);
      this.add(createChain(posts, monument), [{ at: monument }]);
    }

    for (const { model, at, yaw } of others) {
      this.add(model, [{ at, yaw }]);
    }

    for (const { points, y, height } of layout.walls) {
      const origin = { x: points[0][0], y: y - 0.2, z: points[0][1] };
      this.add(createWall(points, origin, height + 0.2), [{ at: origin }]);
    }
  }

  private addCars(cars: PropLayout["cars"]): void {
    for (const [kind, { body, details }, length] of [
      ["car", createCar(), CAR_LENGTH],
      ["van", createVan(), VAN_LENGTH],
    ] as const) {
      const instances = cars
        .filter((car) => car.kind === kind)
        .map((car): Instance => ({ at: car, yaw: car.yaw, scale: [car.length / length, 1, 1], tint: car.color }));

      this.add(body, instances, "car");
      // The windows and wheels keep their colour, and the body already stops the pigeon.
      this.add({ geometry: details }, instances.map(({ tint: _, ...instance }) => instance), "car");
    }
  }
}

/** Tells whether the sun reaches a point over the buildings of the map. */
export function sunlightTest(collider: Collider): (point: Vector3) => boolean {
  return (point) => collider.isClear(point, SUN_DIRECTION, SUNLIGHT_RANGE);
}
