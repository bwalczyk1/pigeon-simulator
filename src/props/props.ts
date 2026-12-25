import {
  type BufferGeometry,
  Color,
  Euler,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  type Material,
  Matrix4,
  Quaternion,
  Shape,
  Vector3,
} from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { paint } from "../engine/paint.ts";
import type { Collider } from "../world/collider.ts";
import type { Place, PropLayout } from "../world/prop-layout.ts";
import { SUN_DIRECTION } from "../world/sun.ts";
import { createOutlineMaterial, createToonMaterial } from "../world/toon.ts";
import { createCanopy, createPole, createTable, UMBRELLA_HEIGHT } from "./cafe.ts";
import { createFountain } from "./fountain.ts";
import { createMonument } from "./monument.ts";
import { join, limb, randomFrom } from "./parts.ts";
import type { PropModel } from "./prop-model.ts";
import { createFlowerRack, createFlowerTent, createPretzelCart } from "./stalls.ts";
import { BOLLARD_CHAIN_HEIGHT, createBench, createBin, createBollard, createLamp, createTub, TUB_HEIGHT } from "./street.ts";
import { createTree, TREE_HEIGHT, TREE_RADIUS } from "./tree.ts";

/** Colour of our models in the shade of buildings, matching the shaded walls in the photographs. */
const SHADE = new Color(0.34, 0.4, 0.54);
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

interface Placed {
  model: PropModel;
  instances: Instance[];
  matrices: Matrix4[];
  mesh: InstancedMesh;
}

/** Edges need normals shared by all faces meeting there, or the contour would break open. */
function createOutlineGeometry(geometry: BufferGeometry): BufferGeometry {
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

  /** Lets the pigeon stand on the models and bump into them. */
  addTo(collider: Collider): void {
    const parts = this.placed.flatMap(({ model, matrices }) =>
      matrices.map((matrix) => {
        const part = model.collision.clone().applyMatrix4(matrix);
        part.deleteAttribute("color");
        part.deleteAttribute("normal");

        return part;
      }),
    );

    collider.addGeometry(mergeVertices(join(parts)), new Vector3(), true);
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

  private add(model: PropModel, instances: Instance[]): void {
    if (instances.length === 0) {
      return;
    }

    const matrices = instances.map(({ at, yaw = 0, scale = [1, 1, 1], lift = 0 }) =>
      new Matrix4().compose(
        new Vector3(at.x, at.y + lift, at.z),
        new Quaternion().setFromEuler(new Euler(0, yaw, 0)),
        new Vector3(...scale),
      ),
    );

    const geometry = mergeVertices(model.geometry, 1e-4);

    const [mesh, contour] = ([
      [geometry, this.toon],
      [createOutlineGeometry(model.silhouette ?? geometry), this.outline],
    ] as [BufferGeometry, Material][]).map(([shape, material]) => {
      const instanced = new InstancedMesh(shape, material, instances.length);

      for (const [i, matrix] of matrices.entries()) {
        instanced.setMatrixAt(i, matrix);
      }

      return instanced;
    });

    for (const [i, { tint = "#ffffff" }] of instances.entries()) {
      mesh.setColorAt(i, new Color(tint));
    }

    this.group.add(mesh, contour);
    this.placed.push({ model, instances, matrices, mesh });
  }
}

/** Tells whether the sun reaches a point over the buildings of the map. */
export function sunlightTest(collider: Collider): (point: Vector3) => boolean {
  return (point) => collider.isClear(point, SUN_DIRECTION, SUNLIGHT_RANGE);
}
