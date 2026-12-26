import {
  type BufferGeometry,
  Color,
  Euler,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Quaternion,
  Shape,
  type Sphere,
  Vector3,
} from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { paint } from "../engine/paint.ts";
import type { QualityLevel } from "../settings.ts";
import type { Collider, SurfaceKind } from "../world/collider.ts";
import type { Place, PropLayout } from "../world/prop-layout.ts";
import { SHADE } from "../world/shade.ts";
import { SUN_DIRECTION } from "../world/sun.ts";
import { createOutlineMaterial, createToonMaterial } from "../world/toon.ts";
import { createCanopy, createPole, createTable, UMBRELLA_HEIGHT } from "./cafe.ts";
import { CAR_LENGTH, createCar, createVan, VAN_LENGTH } from "./car.ts";
import { createFountain } from "./fountain.ts";
import { createMonument } from "./monument.ts";
import { join, limb, randomFrom } from "./parts.ts";
import type { PropModel } from "./prop-model.ts";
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

interface Instance {
  at: Place;
  yaw?: number;
  scale?: [x: number, y: number, z: number];
  /** Height above the ground of the model's origin. */
  lift?: number;
  tint?: string;
}

/** Instances are drawn in groups of this size in metres, so that those out of sight cost nothing. */
const SECTOR = 80;
/** Models are visible up to this many times their own size. */
const VISIBLE_SIZES = 65;
const VISIBLE_RANGE = { min: 130, max: 600 };

export type PropReach = Pick<QualityLevel, "propDistance" | "contourDistance">;

interface Placed {
  /** Some parts belong to a model that is solid already. */
  model: Omit<PropModel, "collision"> & { collision?: PropModel["collision"] };
  kind: SurfaceKind;
  instances: Instance[];
  matrices: Matrix4[];
  mesh: InstancedMesh;
  contour: InstancedMesh;
  bounds: Sphere;
  range: number;
}

/** Edges need normals shared by all faces meeting there, or the contour would break open. */
export function createOutlineGeometry(geometry: BufferGeometry): BufferGeometry {
  const bare = geometry.clone();
  bare.deleteAttribute("color");
  bare.deleteAttribute("normal");
  const outline = mergeVertices(bare, 1e-3);
  outline.computeVertexNormals();

  return outline;
}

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

/** Our own models on the square, in the same cartoon style as the pigeon. */
export class Props {
  readonly group = new Group();
  private readonly placed: Placed[] = [];
  private readonly toon = createToonMaterial();
  private readonly outline = createOutlineMaterial("#2b2f42", 0.0013);

  constructor(layout: PropLayout) {
    const random = randomFrom(3);
    const pick = (choices: string[]) => choices[Math.floor(random() * choices.length)];
    const { monument } = layout;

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
    }));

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
    this.add(createTable(), layout.cafeUmbrellas.map((at) => ({ at, yaw: random() * Math.PI * 2 })));
    this.add(createFlowerRack(), layout.flowerUmbrellas.map((at) => ({ at, yaw: at.yaw })));
    this.add(createFlowerTent(), layout.flowerTents.map((at) => ({ at, yaw: at.yaw })));
    this.add(createPretzelCart(), layout.pretzelCarts.map((at) => ({ at, yaw: at.yaw })));
    this.add(createFountain(layout.fountain.size), [{ at: layout.fountain, yaw: layout.fountain.yaw }]);
    this.add(createMonument(), [{ at: monument, yaw: monument.yaw }]);

    for (const { points, y, height } of layout.walls) {
      const origin = { x: points[0][0], y: y - 0.2, z: points[0][1] };
      this.add(createWall(points, origin, height + 0.2), [{ at: origin }]);
    }

    const posts = layout.bollards.filter(({ x, z }) => Math.hypot(x - monument.x, z - monument.z) < 10);
    this.add(createChain(posts, monument), [{ at: monument }]);
  }

  /** Everything that casts a shadow. */
  get meshes(): InstancedMesh[] {
    return this.placed.map(({ mesh }) => mesh);
  }

  /** Hides what is too far away to be recognised. */
  update(viewpoint: Vector3, { propDistance, contourDistance }: PropReach): void {
    for (const { mesh, contour, bounds, range } of this.placed) {
      const distance = bounds.distanceToPoint(viewpoint);
      mesh.visible = distance < range * propDistance;
      contour.visible = distance < contourDistance;
    }
  }

  /** Lets the pigeon stand on the models and bump into them. */
  addTo(collider: Collider): void {
    for (const [kind, placed] of Map.groupBy(this.placed, (item) => item.kind)) {
      const parts = placed.flatMap(({ model: { collision }, matrices }) => {
        if (!collision) {
          return [];
        }

        return matrices.map((matrix) => {
          const part = collision.clone().applyMatrix4(matrix);
          part.deleteAttribute("color");
          part.deleteAttribute("normal");

          return part;
        });
      });

      collider.addGeometry(mergeVertices(join(parts)), new Vector3(), kind);
    }
  }

  /** Darkens whatever stands in the shade of a building. Needs the collisions of the map. */
  shade(isSunlit: (point: Vector3) => boolean): void {
    for (const { instances, mesh, model } of this.placed) {
      model.geometry.computeBoundingBox();
      const top = model.geometry.boundingBox!.max.y;

      for (const [i, { at, scale, tint = "#ffffff" }] of instances.entries()) {
        const probe = new Vector3(at.x, at.y + Math.min(3, top * (scale?.[1] ?? 1) + 0.1), at.z);
        const color = new Color(tint);
        mesh.setColorAt(i, isSunlit(probe) ? color : color.multiply(SHADE));
      }

      mesh.instanceColor!.needsUpdate = true;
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

  private add(model: Placed["model"], instances: Instance[], kind: SurfaceKind = "prop"): void {
    const sectors = Map.groupBy(instances, ({ at }) => `${Math.floor(at.x / SECTOR)} ${Math.floor(at.z / SECTOR)}`);
    const geometry = mergeVertices(model.geometry, 1e-4);
    const outline = createOutlineGeometry(model.silhouette ?? geometry);
    geometry.computeBoundingSphere();
    const size = geometry.boundingSphere!.radius * 2;
    const range = MathUtils.clamp(size * VISIBLE_SIZES, VISIBLE_RANGE.min, VISIBLE_RANGE.max);

    for (const members of sectors.values()) {
      const matrices = members.map(({ at, yaw = 0, scale = [1, 1, 1], lift = 0 }) =>
        new Matrix4().compose(
          new Vector3(at.x, at.y + lift, at.z),
          new Quaternion().setFromEuler(new Euler(0, yaw, 0)),
          new Vector3(...scale),
        ),
      );

      const mesh = new InstancedMesh(geometry, this.toon, members.length);
      const contour = new InstancedMesh(outline, this.outline, members.length);

      for (const [i, matrix] of matrices.entries()) {
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, new Color(members[i].tint ?? "#ffffff"));
        contour.setMatrixAt(i, matrix);
      }

      mesh.computeBoundingSphere();
      this.group.add(mesh, contour);
      this.placed.push({ model, kind, instances: members, matrices, mesh, contour, bounds: mesh.boundingSphere!, range });
    }
  }
}

/** Tells whether the sun reaches a point over the buildings of the map. */
export function sunlightTest(collider: Collider): (point: Vector3) => boolean {
  return (point) => collider.isClear(point, SUN_DIRECTION, SUNLIGHT_RANGE);
}
