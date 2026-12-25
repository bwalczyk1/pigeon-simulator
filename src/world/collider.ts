import { BufferAttribute, BufferGeometry, DoubleSide, Ray, Triangle, Vector3 } from "three";
import { MeshBVH } from "three-mesh-bvh";
import type { GeometryPool } from "./geometry-pool.ts";
import type { CollisionData } from "./geometry.worker.ts";
import type { MapManifest } from "./tile-format.ts";

/** The scanned city, the smooth paving of streets and squares, a parked car or one of our other small models. */
export type SurfaceKind = "city" | "ground" | "car" | "prop";

export interface SurfaceHit {
  kind: SurfaceKind;
  point: Vector3;
  normal: Vector3;
  distance: number;
}

export interface Contact {
  /** Direction pushing the sphere out of the surface. */
  normal: Vector3;
  depth: number;
}

interface Part {
  offset: Vector3;
  geometry: BufferGeometry;
  bvh: MeshBVH;
  kind: SurfaceKind;
}

const localRay = new Ray();
const localCenter = new Vector3();
const closest = new Vector3();
const push = new Vector3();

/** Static world geometry for ray and sphere queries. */
export class Collider {
  private readonly parts: Part[] = [];

  addGeometry(geometry: BufferGeometry, offset = new Vector3(), kind: SurfaceKind = "city"): void {
    this.parts.push({ geometry, offset, bvh: new MeshBVH(geometry), kind });
  }

  addSerialized(data: CollisionData, offset: Vector3, kind: SurfaceKind = "city"): void {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(data.positions, 3));
    this.parts.push({ geometry, offset, bvh: MeshBVH.deserialize(data.bvh, geometry), kind });
  }

  raycast(origin: Vector3, direction: Vector3, maxDistance: number): SurfaceHit | null {
    let best: SurfaceHit | null = null;

    for (const { offset, bvh, geometry, kind } of this.parts) {
      localRay.origin.copy(origin).sub(offset);
      localRay.direction.copy(direction);
      // Both sides count: scanned surfaces are not reliably closed.
      const hit = bvh.raycastFirst(localRay, DoubleSide, 0, best?.distance ?? maxDistance);

      if (hit && hit.distance <= (best?.distance ?? maxDistance)) {
        const normal = triangleNormal(geometry, hit.faceIndex!);

        if (normal.dot(direction) > 0) {
          normal.negate();
        }

        best = { kind, point: hit.point.clone().add(offset), normal, distance: hit.distance };
      }
    }

    return best;
  }

  /** Tells whether nothing but our own models lies in a direction. */
  isClear(origin: Vector3, direction: Vector3, distance: number): boolean {
    return this.parts.every(({ offset, bvh, kind }) => {
      localRay.origin.copy(origin).sub(offset);
      localRay.direction.copy(direction);

      return kind === "prop" || kind === "car" || bvh.raycastFirst(localRay, DoubleSide, 0, distance) === null;
    });
  }

  /** Deepest contact of a sphere with the world, or null when it is free. */
  sphereContact(center: Vector3, radius: number): Contact | null {
    let depth = 0;
    let normal: Vector3 | null = null;

    for (const { offset, bvh } of this.parts) {
      localCenter.copy(center).sub(offset);

      bvh.shapecast({
        intersectsBounds: (box) => box.distanceToPoint(localCenter) < radius,

        intersectsTriangle: (triangle) => {
          triangle.closestPointToPoint(localCenter, closest);
          push.copy(localCenter).sub(closest);
          const distance = push.length();

          if (radius - distance > depth && distance > 1e-6) {
            depth = radius - distance;
            normal = (normal ?? new Vector3()).copy(push).divideScalar(distance);
          }

          return false;
        },
      });
    }

    return normal ? { normal, depth } : null;
  }

  /**
   * Moves a sphere and slides it along whatever it hits. The path is split so
   * that no step is longer than half the radius, which rules out tunnelling.
   * Returns the normals of all surfaces that were touched.
   */
  moveSphere(center: Vector3, movement: Vector3, radius: number): Vector3[] {
    const steps = Math.max(1, Math.ceil(movement.length() / (radius * 0.5)));
    const step = movement.clone().divideScalar(steps);
    const touched: Vector3[] = [];

    for (let i = 0; i < steps; i++) {
      center.add(step);

      for (let iteration = 0; iteration < 4; iteration++) {
        const contact = this.sphereContact(center, radius);

        if (!contact) {
          break;
        }

        center.addScaledVector(contact.normal, contact.depth + 1e-4);
        touched.push(contact.normal);
        const into = step.dot(contact.normal);

        if (into < 0) {
          step.addScaledVector(contact.normal, -into);
        }
      }
    }

    return touched;
  }

  /** Height of the highest surface below a point. */
  groundBelow(point: Vector3, maxDistance = 200): SurfaceHit | null {
    return this.raycast(point, DOWN, maxDistance);
  }

  /** Loads collision geometry of all tiles, the ones closest to `start` first. */
  async loadMap(manifest: MapManifest, pool: GeometryPool, start: Vector3, onTile: (done: number) => void): Promise<void> {
    const byDistance = [...manifest.tiles].sort(
      (a, b) =>
        Math.hypot(a.center.x - start.x, a.center.z - start.z) - Math.hypot(b.center.x - start.x, b.center.z - start.z),
    );

    let done = 0;

    await Promise.all(
      byDistance.map(async (tile) => {
        this.addSerialized(await pool.loadCollision(tile.collision), new Vector3(tile.center.x, 0, tile.center.z));
        onTile(++done);
      }),
    );
  }
}

const DOWN = new Vector3(0, -1, 0);
const triangle = new Triangle();

function triangleNormal(geometry: BufferGeometry, face: number): Vector3 {
  const index = geometry.index!;
  const position = geometry.attributes.position as BufferAttribute;
  triangle.setFromAttributeAndIndices(position, index.getX(face * 3), index.getX(face * 3 + 1), index.getX(face * 3 + 2));

  return triangle.getNormal(new Vector3());
}
