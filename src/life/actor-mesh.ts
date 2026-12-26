import {
  type BufferGeometry,
  Color,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Vector4,
} from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { createDeformedMaterials, type Deformation } from "./deform.ts";

/** Frames between sorting the actors by distance. */
const SORT_INTERVAL = 30;
/** Above the blob shadows, which are drawn right after the map. */
const RENDER_ORDER = 2;

export interface ActorLook<T> {
  deformation: Deformation;
  /** Colours that never change, by the name of the shader attribute. */
  tints: Record<string, (actor: T) => Color>;
  /** Fills in where an actor stands, what its limbs do and how much light there is. */
  pose(actor: T, matrix: Matrix4, motion: Vector4, light: Color): void;
}

/** Draws many moving characters of one shape at once. */
export class ActorMesh<T extends { x: number; z: number }> {
  readonly group = new Group();
  private readonly mesh: InstancedMesh;
  private readonly contour: InstancedMesh;
  private readonly motions: InstancedBufferAttribute;
  private readonly tints: Map<string, InstancedBufferAttribute>;
  private readonly look: ActorLook<T>;
  private order: T[] = [];
  private frame = 0;

  constructor(model: BufferGeometry, look: ActorLook<T>, capacity: number) {
    this.look = look;
    const { toon, outline } = createDeformedMaterials(look.deformation);
    const geometry = mergeVertices(model, 1e-4);
    this.motions = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage);

    this.tints = new Map(
      Object.keys(look.tints).map((name) => [name, new InstancedBufferAttribute(new Float32Array(capacity * 3), 3)]),
    );

    geometry.setAttribute("motion", this.motions);

    for (const [name, attribute] of this.tints) {
      geometry.setAttribute(name, attribute);
    }

    const silhouette = createSilhouette(model);
    silhouette.setAttribute("motion", this.motions);
    this.mesh = new InstancedMesh(geometry, toon, capacity);
    this.contour = new InstancedMesh(silhouette, outline, capacity);
    this.contour.instanceMatrix = this.mesh.instanceMatrix;
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.setColorAt(0, new Color());
    this.mesh.instanceColor!.setUsage(DynamicDrawUsage);

    for (const mesh of [this.mesh, this.contour]) {
      // The actors walk around, so there are no fixed bounds.
      mesh.frustumCulled = false;
      mesh.renderOrder = RENDER_ORDER;
      this.group.add(mesh);
    }
  }

  /** Call once per frame. Only actors within `contourDistance` get a contour. */
  update(actors: readonly T[], viewpoint: { x: number; z: number }, contourDistance: number): void {
    const { order, mesh, look, motions } = this;

    if (this.frame++ % SORT_INTERVAL === 0 || order.length !== actors.length) {
      this.sort(actors, viewpoint);
    }

    const matrix = new Matrix4();
    const motion = new Vector4();
    const light = new Color();
    let near = 0;

    for (const [i, actor] of this.order.entries()) {
      look.pose(actor, matrix, motion, light);
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, light);
      motion.toArray(motions.array, i * 4);
      near += Number(Math.hypot(actor.x - viewpoint.x, actor.z - viewpoint.z) < contourDistance);
    }

    mesh.count = this.order.length;
    this.contour.count = near;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = true;
    motions.needsUpdate = true;
  }

  /** The nearest ones come first, so that the contours can stop after them. */
  private sort(actors: readonly T[], { x, z }: { x: number; z: number }): void {
    this.order = [...actors].sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));

    for (const [name, attribute] of this.tints) {
      for (const [i, actor] of this.order.entries()) {
        this.look.tints[name](actor).toArray(attribute.array, i * 3);
      }

      attribute.needsUpdate = true;
    }
  }
}

/** Limbs stay separate, but within them all faces share their normals, or the contour would break open. */
export function createSilhouette(model: BufferGeometry): BufferGeometry {
  const bare = model.clone();
  bare.deleteAttribute("color");
  bare.deleteAttribute("normal");
  const silhouette = mergeVertices(bare, 1e-3);
  silhouette.computeVertexNormals();

  return silhouette;
}
