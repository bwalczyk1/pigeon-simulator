import { DynamicDrawUsage, Group, InstancedMesh, MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import type { Note } from "../engine/trumpet.ts";
import { createOutlineMaterial, createToonMaterial } from "../world/toon.ts";
import { createSilhouette } from "./actor-mesh.ts";
import { createNote } from "./bugler-model.ts";

const MOST_VISIBLE = 14;
/** Seconds a note stays in the air. */
const LIFETIME = 4;
const UP = new Vector3(0, 1, 0);
const LOWEST = 260;
const HIGHEST = 700;

/** Shows a melody as notes that leave the trumpet, high ones above low ones. */
export class MusicNotes {
  readonly group = new Group();
  private readonly melody: readonly Note[];
  private readonly meshes: InstancedMesh[];
  /** Metres per second along x and z. */
  private readonly drift: readonly [x: number, z: number];

  /** The notes drift towards the west unless something else is wanted. */
  constructor(melody: readonly Note[], drift: readonly [x: number, z: number] = [-2.2, 0]) {
    this.melody = melody;
    this.drift = drift;
    const model = createNote();
    const mesh = new InstancedMesh(model, createToonMaterial(), MOST_VISIBLE);
    const contour = new InstancedMesh(createSilhouette(model), createOutlineMaterial(), MOST_VISIBLE);
    contour.instanceMatrix = mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.meshes = [mesh, contour];

    for (const each of this.meshes) {
      each.frustumCulled = false;
      each.count = 0;
      this.group.add(each);
    }
  }

  /** `time` counts from the first note; null hides everything. The notes rise from `origin`. */
  render(time: number | null, origin: Vector3, viewpoint: Vector3): void {
    const visible = time === null ? [] : this.melody.filter(({ start }) => start <= time && start > time - LIFETIME).slice(-MOST_VISIBLE);
    const turn = new Quaternion().setFromAxisAngle(UP, Math.atan2(viewpoint.x - origin.x, viewpoint.z - origin.z));
    // Stays recognisable from the other end of the square.
    const size = MathUtils.clamp(origin.distanceTo(viewpoint) / 40, 0.7, 3);
    const matrix = new Matrix4();
    const position = new Vector3();
    const [driftX, driftZ] = this.drift;

    for (const [i, { pitch, start }] of visible.entries()) {
      const age = time! - start;
      const height = MathUtils.inverseLerp(LOWEST, HIGHEST, pitch);
      // Never so small that only the contour is left.
      const fade = MathUtils.clamp(Math.min(age * 5, (LIFETIME - age) * 1.5), 0.25, 1);

      position.set(
        origin.x + driftX * (0.14 + age),
        origin.y + (0.25 + height * 0.5) * age + Math.sin(age * 3 + start) * 0.15,
        origin.z + driftZ * (0.14 + age) + Math.sin(start * 5) * age * 0.35,
      );

      matrix.compose(position, turn, new Vector3().setScalar(size * fade));
      this.meshes[0].setMatrixAt(i, matrix);
    }

    for (const mesh of this.meshes) {
      mesh.count = visible.length;
    }

    this.meshes[0].instanceMatrix.needsUpdate = true;
  }
}
