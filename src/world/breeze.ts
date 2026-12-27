import { BoxGeometry, Color, DynamicDrawUsage, InstancedMesh, MathUtils, Matrix4, MeshBasicMaterial, Quaternion, Vector3 } from "three";
import type { Shore } from "./shore.ts";

const STREAKS = 90;
/** Metres around the viewer in which they appear, and how long they last in seconds. */
const REACH = { across: 34, up: 16 };
const LIFETIME = [1.6, 3.2] as const;
/** Slower air is not worth showing. */
const WEAKEST = 0.9;
const LENGTH = 1.1;
/** They drift inland while they rise. */
const DRIFT = 1.8;

interface Streak {
  position: Vector3;
  direction: Vector3;
  speed: number;
  age: number;
  lifetime: number;
}

/** Thin white lines that rise where the wind from the sea carries birds. */
export class Breeze {
  readonly mesh: InstancedMesh;
  private readonly shore: Shore;
  private readonly random: () => number;
  private readonly streaks: Streak[];

  constructor(shore: Shore, random: () => number = Math.random) {
    this.shore = shore;
    this.random = random;

    this.streaks = Array.from({ length: STREAKS }, () => ({
      position: new Vector3(),
      direction: new Vector3(0, 1, 0),
      speed: 0,
      // They begin one after the other.
      age: -random() * LIFETIME[1],
      lifetime: 0,
    }));

    const material = new MeshBasicMaterial({ color: new Color("#ffffff"), transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false });
    this.mesh = new InstancedMesh(new BoxGeometry(0.022, 1, 0.022), material, STREAKS);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  update(viewpoint: Vector3, dt: number): void {
    const matrix = new Matrix4();
    const turn = new Quaternion();
    const up = new Vector3(0, 1, 0);
    let count = 0;

    for (const streak of this.streaks) {
      streak.age += dt;

      if (streak.age > streak.lifetime && !this.begin(streak, viewpoint)) {
        continue;
      }

      streak.position.addScaledVector(streak.direction, streak.speed * dt);

      if (streak.age <= 0) {
        continue;
      }

      const share = Math.sin((streak.age / streak.lifetime) * Math.PI);
      matrix.compose(streak.position, turn.setFromUnitVectors(up, streak.direction), new Vector3(share, LENGTH * share, share));
      this.mesh.setMatrixAt(count++, matrix);
    }

    this.mesh.count = count;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  /** Lets a streak appear somewhere around the viewer; returns false where no wind blows. */
  private begin(streak: Streak, viewpoint: Vector3): boolean {
    const { random, shore } = this;
    const angle = random() * Math.PI * 2;
    const distance = Math.sqrt(random()) * REACH.across;
    const place = new Vector3(viewpoint.x + Math.cos(angle) * distance, viewpoint.y + (random() - 0.6) * REACH.up, viewpoint.z + Math.sin(angle) * distance);
    const speed = shore.updraftAt(place);

    if (speed < WEAKEST) {
      streak.age = 0;
      streak.lifetime = 0;

      return false;
    }

    // Away from the water, which is where the distance to it grows.
    const here = shore.offshoreAt(place.x, place.z);
    const inland = new Vector3(here - shore.offshoreAt(place.x + 1, place.z), 0, here - shore.offshoreAt(place.x, place.z + 1));
    streak.direction.set(0, speed, 0).addScaledVector(inland.normalize(), DRIFT);
    streak.speed = streak.direction.length() * 1.6;
    streak.direction.normalize();
    streak.position.copy(place);
    streak.lifetime = MathUtils.lerp(...LIFETIME, random());
    streak.age = 0;

    return true;
  }
}
