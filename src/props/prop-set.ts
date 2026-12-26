import { type BufferGeometry, Color, Euler, Group, InstancedMesh, MathUtils, Matrix4, type MeshToonMaterial, Quaternion, type Sphere, Vector3 } from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import type { QualityLevel } from "../settings.ts";
import type { Collider, Part, SurfaceKind } from "../world/collider.ts";
import type { Place } from "../world/prop-layout.ts";
import type { SnowCover } from "../world/season.ts";
import { daylight } from "../world/shade.ts";
import { createOutlineMaterial, createToonMaterial } from "../world/toon.ts";
import { join } from "./parts.ts";
import type { PropModel } from "./prop-model.ts";

export interface Instance {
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

export interface Placed {
  /** Some parts belong to a model that is solid already. */
  model: Omit<PropModel, "collision"> & { collision?: PropModel["collision"] };
  kind: SurfaceKind;
  instances: Instance[];
  matrices: Matrix4[];
  mesh: InstancedMesh;
  contour: InstancedMesh;
  bounds: Sphere;
  /** Whether the sun reaches each instance by day. */
  sunny: boolean[];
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

/** Models of which many stand around, drawn together and solid if they have a shape to bump into. */
export class PropSet {
  readonly group = new Group();
  protected readonly placed: Placed[] = [];
  private readonly materials = new Map<SnowCover, MeshToonMaterial>();
  private readonly outline = createOutlineMaterial("#2b2f42", 0.0013);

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

  /** Lets the pigeon stand on the models and bump into them. Returns what was added. */
  addTo(collider: Collider): Part[] {
    return [...Map.groupBy(this.placed, (item) => item.kind)].map(([kind, placed]) => {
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

      return collider.addGeometry(mergeVertices(join(parts)), new Vector3(), kind);
    });
  }

  /** Finds out what stands in the shade of a building. Needs the collisions of the map. */
  shade(isSunlit: (point: Vector3) => boolean): void {
    for (const { instances, model, sunny } of this.placed) {
      model.geometry.computeBoundingBox();
      const top = model.geometry.boundingBox!.max.y;

      for (const [i, { at, scale }] of instances.entries()) {
        sunny[i] = isSunlit(new Vector3(at.x, at.y + Math.min(3, top * (scale?.[1] ?? 1) + 0.1), at.z));
      }
    }

    this.recolor();
  }

  /** Darkens whatever stands in the shade; to be called again when the season changes. */
  recolor(): void {
    for (const { instances, mesh, sunny } of this.placed) {
      for (const [i, { tint = "#ffffff" }] of instances.entries()) {
        mesh.setColorAt(i, daylight(Number(sunny[i])).multiply(new Color(tint)));
      }

      mesh.instanceColor!.needsUpdate = true;
    }
  }

  private material(snow: SnowCover): MeshToonMaterial {
    const material = this.materials.get(snow) ?? createToonMaterial(snow);
    this.materials.set(snow, material);

    return material;
  }

  protected add(model: Placed["model"], instances: Instance[], kind: SurfaceKind = "prop", snow: SnowCover = "tops"): void {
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

      const mesh = new InstancedMesh(geometry, this.material(snow), members.length);
      const contour = new InstancedMesh(outline, this.outline, members.length);

      for (const [i, matrix] of matrices.entries()) {
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, new Color(members[i].tint ?? "#ffffff"));
        contour.setMatrixAt(i, matrix);
      }

      mesh.computeBoundingSphere();
      this.group.add(mesh, contour);
      this.placed.push({
        model,
        kind,
        instances: members,
        matrices,
        mesh,
        contour,
        bounds: mesh.boundingSphere!,
        sunny: members.map(() => true),
        range,
      });
    }
  }
}
