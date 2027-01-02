import { type BufferGeometry, Color, DynamicDrawUsage, Group, InstancedMesh, MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import { TUNING } from "../pigeon/tuning.ts";
import { ball, join, turnedShape } from "../props/parts.ts";
import type { Collider, SurfaceHit } from "../world/collider.ts";
import { isEvening } from "../world/season.ts";
import { SHADE } from "../world/shade.ts";
import { SUN_DIRECTION } from "../world/sun.ts";
import { createOutlineMaterial, createToonMaterial } from "../world/toon.ts";
import { Decals } from "./decals.ts";

const MOST_FALLING = 16;
const MOST_SPLATS = 80;
const MOST_DROPS = 60;
const LONGEST_FALL = 12;
const UP = new Vector3(0, 1, 0);
const WHITE = new Color("#f3f5ea");
/** Leaves the pigeon a little downwards. */
const PUSH = 1.2;
/** Droppings keep most of the pigeon's speed. */
const CARRY = 0.92;
const AIM_STEP = 0.08;
const AIM_COLOR = new Color("#ffffff");

interface Falling {
  position: Vector3;
  previous: Vector3;
  velocity: Vector3;
  startHeight: number;
  age: number;
}

interface Drop {
  position: Vector3;
  velocity: Vector3;
  age: number;
  size: number;
}

export interface Impact<T> {
  position: Vector3;
  /** Metres fallen. */
  height: number;
  person: T | null;
  surface: SurfaceHit | null;
}

/** What the pigeon drops: falls in an arc, splashes and leaves a stain. */
export class Droppings<T> {
  readonly group = new Group();
  private readonly falling: Falling[] = [];
  private readonly drops: Drop[] = [];
  private readonly splats = new Decals("splat", MOST_SPLATS);
  private readonly aim = new Decals("ring", 1);
  private readonly mesh: InstancedMesh;
  private readonly contour: InstancedMesh;
  private splatCount = 0;
  private readonly collider: Collider;
  private readonly personAt: (point: Vector3) => T | null;
  private readonly bellyDepth: number;

  /** `bellyDepth` is how far below its middle a bird drops something. */
  constructor(collider: Collider, personAt: (point: Vector3) => T | null, bellyDepth = TUNING.radius) {
    this.bellyDepth = bellyDepth;
    this.collider = collider;
    this.personAt = personAt;
    const blob = createDropping();
    this.mesh = new InstancedMesh(blob, createToonMaterial(), MOST_FALLING + MOST_DROPS);
    this.contour = new InstancedMesh(blob, createOutlineMaterial(), MOST_FALLING + MOST_DROPS);
    this.contour.instanceMatrix = this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);

    for (const mesh of [this.mesh, this.contour]) {
      mesh.frustumCulled = false;
      mesh.renderOrder = 2;
    }

    this.group.add(this.mesh, this.contour, this.splats.mesh, this.aim.mesh);
  }

  release(position: Vector3, velocity: Vector3): void {
    if (this.falling.length === MOST_FALLING) {
      this.falling.shift();
    }

    const start = position.clone();
    start.y -= this.bellyDepth;

    this.falling.push({
      position: start,
      previous: start.clone(),
      velocity: initialVelocity(velocity),
      startHeight: position.y,
      age: 0,
    });
  }

  /** Forgets everything in the air and all stains. */
  clear(): void {
    this.falling.length = 0;
    this.drops.length = 0;
    this.splatCount = 0;
    this.splats.count = 0;
  }

  step(dt: number): Impact<T>[] {
    const impacts: Impact<T>[] = [];

    for (const item of [...this.falling]) {
      item.age += dt;
      item.previous.copy(item.position);
      item.velocity.y -= TUNING.gravity * dt;
      const impact = this.move(item, dt);

      if (impact) {
        impacts.push(impact);
      }

      if (impact || item.age > LONGEST_FALL) {
        this.falling.splice(this.falling.indexOf(item), 1);
      }
    }

    for (const drop of this.drops) {
      drop.age += dt;
      drop.velocity.y -= TUNING.gravity * dt;
      drop.position.addScaledVector(drop.velocity, dt);
    }

    const alive = this.drops.filter(({ age }) => age < 0.5);
    this.drops.splice(0, Infinity, ...alive);

    return impacts;
  }

  /** Where something released now would land; follows the same arc as `step`. */
  predict(position: Vector3, velocity: Vector3): SurfaceHit | null {
    const from = position.clone();
    from.y -= this.bellyDepth;
    const speed = initialVelocity(velocity);
    const direction = new Vector3();

    for (let time = 0; time < LONGEST_FALL; time += AIM_STEP) {
      speed.y -= TUNING.gravity * AIM_STEP;
      const length = speed.length() * AIM_STEP;
      const hit = this.collider.raycast(from, direction.copy(speed).normalize(), length);

      if (hit) {
        return hit;
      }

      from.addScaledVector(speed, AIM_STEP);
    }

    return null;
  }

  /** `aimAt` is where the ring shows the next impact. */
  render(alpha: number, aimAt: SurfaceHit | null): void {
    const matrix = new Matrix4();
    const position = new Vector3();
    const turn = new Quaternion();
    let count = 0;

    for (const item of this.falling) {
      position.lerpVectors(item.previous, item.position, alpha);
      turn.setFromUnitVectors(UP, item.velocity.clone().negate().normalize());
      this.mesh.setMatrixAt(count++, matrix.compose(position, turn, new Vector3(1, 1, 1)));
    }

    // The small drops would be all contour.
    this.contour.count = count;

    for (const { position: at, size, age } of this.drops) {
      const scale = size * (1 - age / 0.5);
      this.mesh.setMatrixAt(count++, matrix.compose(at, turn.identity(), new Vector3(scale, scale, scale)));
    }

    this.mesh.count = count;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.aim.count = aimAt ? 1 : 0;

    if (aimAt) {
      // Stays about equally large on the screen up to a point.
      const radius = MathUtils.clamp(aimAt.distance * 0.02 + 0.45, 0.45, 1.1);
      this.aim.set(0, { position: aimAt.point, normal: aimAt.normal, radius, color: AIM_COLOR });
    }
  }

  private move(item: Falling, dt: number): Impact<T> | null {
    const { position, velocity, startHeight } = item;
    const length = velocity.length() * dt;
    const direction = velocity.clone().normalize();
    const surface = this.collider.raycast(position, direction, length);
    const end = surface?.distance ?? length;

    // Short steps, so that nobody is skipped at full speed.
    for (let travelled = 0; travelled <= end; travelled += 0.12) {
      const point = position.clone().addScaledVector(direction, travelled);
      const person = this.personAt(point);

      if (person) {
        this.splash(point, UP);

        return { position: point, height: startHeight - point.y, person, surface: null };
      }
    }

    position.addScaledVector(direction, end);

    if (!surface) {
      return null;
    }

    // A stain would not go along with something that moves.
    if (!surface.carrier) {
      this.stain(surface);
    }

    this.splash(surface.point, surface.normal);

    return { position: surface.point, height: startHeight - surface.point.y, person: null, surface };
  }

  private stain({ point, normal, kind }: SurfaceHit): void {
    const index = this.splatCount++ % MOST_SPLATS;
    const sunny = isEvening() || kind !== "ground" || this.collider.isClear(point.clone().addScaledVector(UP, 0.3), SUN_DIRECTION, 150);
    const color = sunny ? WHITE : WHITE.clone().multiply(SHADE).multiplyScalar(1.5);
    this.splats.set(index, { position: point, normal, radius: 0.2 + Math.random() * 0.08, color, turn: Math.random() * 6 });
    this.splats.count = Math.min(this.splatCount, MOST_SPLATS);
  }

  private splash(point: Vector3, normal: Vector3): void {
    for (let i = 0; i < 9 && this.drops.length < MOST_DROPS; i++) {
      const velocity = new Vector3(Math.random() - 0.5, Math.random() * 0.5, Math.random() - 0.5).multiplyScalar(3.4);
      velocity.addScaledVector(normal, 1.6);
      this.drops.push({ position: point.clone(), velocity, age: 0, size: 0.35 + Math.random() * 0.4 });
    }
  }
}

/** Drop with a thin tail pointing up and a darker core at the front. */
function createDropping(): BufferGeometry {
  return join([
    turnedShape([[0.001, -0.045], [0.028, -0.036], [0.042, -0.01], [0.036, 0.022], [0.018, 0.062], [0.008, 0.1], [0.001, 0.14]], "#f3f5ea", 10),
    ball(0.03, "#838a6c", [0, -0.026, 0]),
  ]);
}

function initialVelocity(velocity: Vector3): Vector3 {
  const start = velocity.clone().multiplyScalar(CARRY);
  start.y -= PUSH;

  return start;
}
