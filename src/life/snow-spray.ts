import { DynamicDrawUsage, InstancedMesh, MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import { ball } from "../props/parts.ts";
import { createToonMaterial } from "../world/toon.ts";

const MOST = 90;
const LIFE = 0.65;
const RADIUS = 0.075;
/** Falls slower than a stone. */
const GRAVITY = 6;

interface Crumb {
  position: Vector3;
  velocity: Vector3;
  age: number;
  size: number;
}

/** Snow that flies up behind a board. */
export class SnowSpray {
  readonly mesh = new InstancedMesh(ball(RADIUS, "#f4f9ff"), createToonMaterial(), MOST);
  private readonly crumbs: Crumb[] = [];

  constructor() {
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  throwUp(at: Vector3, velocity: Vector3, count: number): void {
    for (let i = 0; i < count && this.crumbs.length < MOST; i++) {
      const spread = new Vector3(Math.random() - 0.5, Math.random() * 0.7, Math.random() - 0.5).multiplyScalar(2.6);
      this.crumbs.push({ position: at.clone(), velocity: spread.add(velocity), age: 0, size: MathUtils.lerp(0.5, 1.5, Math.random()) });
    }
  }

  step(dt: number): void {
    for (const crumb of this.crumbs) {
      crumb.age += dt;
      crumb.velocity.y -= GRAVITY * dt;
      crumb.position.addScaledVector(crumb.velocity, dt);
    }

    this.crumbs.splice(0, Infinity, ...this.crumbs.filter(({ age }) => age < LIFE));
  }

  render(): void {
    const matrix = new Matrix4();
    const turn = new Quaternion();
    const size = new Vector3();

    for (const [i, { position, age, size: scale }] of this.crumbs.entries()) {
      this.mesh.setMatrixAt(i, matrix.compose(position, turn, size.setScalar(scale * (1 - age / LIFE))));
    }

    this.mesh.count = this.crumbs.length;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
