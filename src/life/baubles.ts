import { Color, DynamicDrawUsage, Euler, Group, InstancedMesh, MathUtils, Matrix4, Quaternion, Sphere, TetrahedronGeometry, Vector3 } from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { paint } from "../engine/paint.ts";
import type { PigeonBody } from "../pigeon/pigeon-body.ts";
import { TUNING } from "../pigeon/tuning.ts";
import { TREE_EDGES } from "../props/market-models.ts";
import { ball, column, facet, join } from "../props/parts.ts";
import { createOutlineGeometry } from "../props/prop-set.ts";
import type { Collider } from "../world/collider.ts";
import type { Place } from "../world/prop-layout.ts";
import { createOutlineMaterial, createToonMaterial } from "../world/toon.ts";

const COLORS = ["#d3323c", "#f0b93a", "#3f74c8", "#e4e9f2", "#a24fb4"].map((color) => new Color(color));
const RADIUS = 0.17;
/** Metres from one to the next along the tips of the branches. */
const SPACING = 1.9;
/** They hang a little inside of the tips, which are not a perfect circle. */
const INSIDE = 0.94;
const STRING = { shortest: 0.05, longest: 0.16 };

/** A pigeon at this speed takes along whatever it touches. */
const TOUCH = { speed: 2, distance: 0.1 };
/** How many fall when the pigeon hits the branches, from a light to a very hard impact, and from how far around. */
const SHAKE = { least: 4, most: 14, lightest: TUNING.landing.maxImpact, hardest: 20, reach: 4 };
/** Seconds until the shaking reaches those that are a metre further away, and by how much each of them differs. */
const DELAY = { perMetre: 0.05, random: 0.3 };

/** Metres above the ground around the tree where its branches begin, and how far they reach. */
const BRANCHES = { bottom: 0.75, radius: TREE_EDGES[0].radius + RADIUS };
/** Share of the speed that is left after bouncing off a branch. */
const BOUNCE = 0.35;
/** Whatever got caught somewhere breaks there. */
const LONGEST_FALL = 8;

const SHARDS = 10;
const MOST_SHARDS = 160;
const SHARD_TIME = 1.7;
/** Seconds at the end in which a shard melts away. */
const SHARD_FADE = 0.5;

const VISIBLE_RANGE = 260;
/** Out of sight for those that are broken. */
const NOWHERE = new Vector3(0, -1000, 0);
const ONE = new Vector3(1, 1, 1);

interface Bauble {
  home: Vector3;
  state: "hanging" | "falling" | "broken";
  /** Seconds until it comes off. */
  wait: number;
  position: Vector3;
  previous: Vector3;
  velocity: Vector3;
  turn: Euler;
  age: number;
}

interface Shard {
  position: Vector3;
  velocity: Vector3;
  turn: Euler;
  spin: number;
  floor: number;
  age: number;
  color: Color;
}

/** One hit the ground, or there is none left. */
export type BaubleEvent = { type: "baubleBroke" | "treeStripped"; position: Vector3 };

/** Glass baubles on the Christmas tree. They fall when a pigeon flies into it, and break on the ground. */
export class Baubles {
  readonly group = new Group();
  readonly items: Bauble[];
  private readonly shards: Shard[] = [];
  private readonly tree: Vector3;
  private readonly collider: Collider;
  private readonly random: () => number;
  private readonly mesh: InstancedMesh;
  private readonly contour: InstancedMesh;
  private readonly glass: InstancedMesh;

  constructor(collider: Collider, { x, y, z }: Place, random: () => number = Math.random) {
    this.collider = collider;
    this.random = random;
    this.tree = new Vector3(x, y, z);

    this.items = hangingPlaces(random).map((place) => {
      const home = place.add(this.tree);

      return { home, state: "hanging", wait: 0, position: home.clone(), previous: home.clone(), velocity: new Vector3(), turn: new Euler(0, random() * 6, 0), age: 0 };
    });

    const model = createBauble();
    this.mesh = new InstancedMesh(model, createToonMaterial("none", 0.3), this.items.length);
    this.contour = new InstancedMesh(createOutlineGeometry(model), createOutlineMaterial(), this.items.length);
    this.glass = new InstancedMesh(createShard(), createToonMaterial("none", 0.3), MOST_SHARDS);
    this.contour.instanceMatrix = this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.glass.instanceMatrix.setUsage(DynamicDrawUsage);
    this.glass.count = 0;

    for (const i of this.items.keys()) {
      this.mesh.setColorAt(i, colorOf(i));
    }

    for (const mesh of [this.mesh, this.contour, this.glass]) {
      mesh.boundingSphere = new Sphere(this.tree.clone().setY(y + 7), 16);
      this.group.add(mesh);
    }
  }

  /** Hangs all of them up again. */
  reset(): void {
    this.shards.length = 0;

    for (const item of this.items) {
      Object.assign(item, { state: "hanging", wait: 0, age: 0 });
      item.position.copy(item.home);
      item.previous.copy(item.home);
      item.turn.set(0, item.turn.y, 0);
    }
  }

  /** `body` is null while nobody flies the pigeon; whatever is in the air falls on. */
  step(body: PigeonBody | null, dt: number): BaubleEvent[] {
    if (body) {
      this.touch(body, dt);

      for (const event of body.events) {
        if (event.type === "bumped" && this.isBranch(body.position)) {
          this.shake(body.position, event.impact);
        }
      }
    }

    this.moveShards(dt);
    const events: BaubleEvent[] = [];

    for (const [i, item] of this.items.entries()) {
      if (item.state === "falling" && this.fall(item, dt)) {
        item.state = "broken";
        this.shatter(item, colorOf(i));
        events.push({ type: "baubleBroke", position: item.position.clone() });
      }
    }

    if (events.length > 0 && this.items.every(({ state }) => state === "broken")) {
      events.push({ type: "treeStripped", position: events[0].position });
    }

    return events;
  }

  render(viewpoint: Vector3, alpha: number, isVisible: boolean, contourDistance: number): void {
    const distance = this.tree.distanceTo(viewpoint);
    this.group.visible = isVisible && distance < VISIBLE_RANGE;
    this.contour.visible = distance < contourDistance;

    if (!this.group.visible) {
      return;
    }

    const matrix = new Matrix4();
    const position = new Vector3();
    const turn = new Quaternion();

    for (const [i, item] of this.items.entries()) {
      position.lerpVectors(item.previous, item.position, alpha);
      this.mesh.setMatrixAt(i, matrix.compose(item.state === "broken" ? NOWHERE : position, turn.setFromEuler(item.turn), ONE));
    }

    for (const [i, shard] of this.shards.entries()) {
      const size = MathUtils.clamp((SHARD_TIME - shard.age) / SHARD_FADE, 0.01, 1);
      this.glass.setMatrixAt(i, matrix.compose(shard.position, turn.setFromEuler(shard.turn), new Vector3(size, size, size)));
      this.glass.setColorAt(i, shard.color);
    }

    this.glass.count = this.shards.length;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.glass.instanceMatrix.needsUpdate = true;

    if (this.glass.instanceColor) {
      this.glass.instanceColor.needsUpdate = true;
    }
  }

  /** Between the lowest branches and the star. */
  private isBranch({ x, y, z }: Vector3): boolean {
    return y > this.tree.y + BRANCHES.bottom && y < this.tree.y + 16 && Math.hypot(x - this.tree.x, z - this.tree.z) < BRANCHES.radius + TUNING.radius;
  }

  /** Those that the pigeon flies through go along with it for a bit. */
  private touch({ position, velocity, speed, radius, mode }: PigeonBody, dt: number): void {
    if (mode !== "flying" || speed < TOUCH.speed) {
      return;
    }

    const way = velocity.clone().multiplyScalar(dt);
    const start = position.clone().sub(way);

    for (const item of this.items) {
      if (item.state !== "hanging") {
        continue;
      }

      const share = MathUtils.clamp(item.home.clone().sub(start).dot(way) / way.lengthSq(), 0, 1);

      if (start.clone().addScaledVector(way, share).distanceTo(item.home) < radius + RADIUS + TOUCH.distance) {
        this.release(item, 0, velocity.clone().multiplyScalar(0.3));
      }
    }
  }

  /** Shakes off those around a place, more of them after a harder impact. */
  private shake(at: Vector3, impact: number): void {
    const count = Math.round(MathUtils.clamp(MathUtils.mapLinear(impact, SHAKE.lightest, SHAKE.hardest, SHAKE.least, SHAKE.most), SHAKE.least, SHAKE.most));

    const near = this.items
      .filter(({ state }) => state === "hanging")
      .map((item) => ({ item, distance: item.home.distanceTo(at) }))
      .filter(({ distance }) => distance < SHAKE.reach)
      .sort((a, b) => a.distance - b.distance);

    for (const { item, distance } of near.slice(0, count)) {
      this.release(item, distance * DELAY.perMetre + this.random() * DELAY.random, new Vector3());
    }
  }

  /** Lets one go, away from the trunk. */
  private release(item: Bauble, wait: number, velocity: Vector3): void {
    const outward = item.home.clone().sub(this.tree).setY(0).normalize();
    item.state = "falling";
    item.wait = wait;
    item.velocity.copy(velocity).addScaledVector(outward, 0.5 + this.random());
    item.velocity.x += this.random() - 0.5;
    item.velocity.z += this.random() - 0.5;
  }

  /** Moves one of them and returns whether it broke. */
  private fall(item: Bauble, dt: number): boolean {
    const { position, previous, velocity, turn } = item;
    previous.copy(position);

    if (item.wait > 0) {
      item.wait -= dt;

      return false;
    }

    item.age += dt;
    velocity.y -= TUNING.gravity * dt;
    turn.x += velocity.z * dt * 2;
    turn.z -= velocity.x * dt * 2;
    // Short steps, so that none gets into the branches or through the ground.
    const steps = Math.max(1, Math.ceil((velocity.length() * dt) / (RADIUS * 0.7)));

    for (let i = 0; i < steps; i++) {
      position.addScaledVector(velocity, dt / steps);
      const contact = this.collider.sphereContact(position, RADIUS);

      if (!contact) {
        continue;
      }

      if (!this.isBranch(position)) {
        return true;
      }

      position.addScaledVector(contact.normal, contact.depth);
      const into = -velocity.dot(contact.normal);

      if (into > 0) {
        velocity.addScaledVector(contact.normal, into * (1 + BOUNCE));
      }
    }

    return item.age > LONGEST_FALL;
  }

  private shatter({ position, velocity }: Bauble, color: Color): void {
    for (let i = 0; i < SHARDS && this.shards.length < MOST_SHARDS; i++) {
      const direction = new Vector3(Math.random() - 0.5, 0, Math.random() - 0.5).multiplyScalar(5);
      direction.y = 0.8 + Math.random() * 2.2;

      this.shards.push({
        position: position.clone(),
        velocity: direction.add(new Vector3(velocity.x, 0, velocity.z).multiplyScalar(0.3)),
        turn: new Euler(Math.random() * 6, Math.random() * 6, 0),
        spin: 6 + Math.random() * 14,
        floor: position.y - RADIUS + 0.03,
        age: 0,
        color,
      });
    }
  }

  /** They fly apart, stay where they come down and melt away. */
  private moveShards(dt: number): void {
    for (const shard of this.shards) {
      shard.age += dt;

      if (shard.position.y <= shard.floor && shard.velocity.y <= 0) {
        shard.position.y = shard.floor;
        shard.turn.x = 0;
        shard.turn.z = 0;
        continue;
      }

      shard.velocity.y -= TUNING.gravity * dt;
      shard.position.addScaledVector(shard.velocity, dt);
      shard.turn.x += shard.spin * dt;
    }

    this.shards.splice(0, Infinity, ...this.shards.filter(({ age }) => age < SHARD_TIME));
  }
}

const colorOf = (index: number): Color => COLORS[(index * 2) % COLORS.length];

/** Below the tips of all layers of branches, counted from the foot of the tree. */
function hangingPlaces(random: () => number): Vector3[] {
  return TREE_EDGES.flatMap(({ height, radius }, layer) => {
    const around = radius * INSIDE;
    const count = Math.round((around * Math.PI * 2) / SPACING);

    return Array.from({ length: count }, (_, i) => {
      const angle = ((i + (layer % 2) / 2 + random() * 0.3) / count) * Math.PI * 2;
      // There is less room between the layers near the top.
      const drop = RADIUS + MathUtils.lerp(STRING.shortest, STRING.longest, random()) * (radius / TREE_EDGES[0].radius);

      return new Vector3(Math.cos(angle) * around, height - drop, Math.sin(angle) * around);
    });
  });
}

/** In shades of grey that each of them tints: a ball with a bright stripe and a cap. */
function createBauble() {
  return mergeVertices(
    join([
      ball(RADIUS, "#d2d2d2"),
      column({ bottom: RADIUS + 0.004, height: 0.05, sides: 12 }, "#ffffff", [0, -0.025, 0]),
      column({ bottom: 0.045, height: 0.06, sides: 9 }, "#ffffff", [0, RADIUS - 0.015, 0]),
    ]),
    1e-4,
  );
}

const createShard = () => paint(facet(new TetrahedronGeometry(0.075).scale(1, 0.4, 1)), new Color("#ffffff"));
