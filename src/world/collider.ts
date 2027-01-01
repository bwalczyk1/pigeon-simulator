import { Box3, BufferAttribute, BufferGeometry, DoubleSide, Ray, Triangle, Vector3 } from "three";
import { MeshBVH } from "three-mesh-bvh";
import type { GeometryPool } from "./geometry-pool.ts";
import type { CollisionData } from "./geometry.worker.ts";
import type { Openings } from "./opening.ts";
import type { MapManifest } from "./tile-format.ts";

/** The scanned city, the smooth paving of streets and squares, a parked car, a horse-drawn carriage or one on rails, the sea or another model. */
export type SurfaceKind = "city" | "ground" | "car" | "carriage" | "funicular" | "water" | "prop";

export interface SurfaceHit {
  kind: SurfaceKind;
  point: Vector3;
  normal: Vector3;
  distance: number;
  /** What the surface belongs to when it moves. */
  carrier: MovingPart | null;
}

export interface Contact {
  /** Direction pushing the sphere out of the surface. */
  normal: Vector3;
  depth: number;
}

export interface Part {
  /** False while it is not there, like the Christmas market in summer. */
  isSolid: boolean;
  offset: Vector3;
  geometry: BufferGeometry;
  bvh: MeshBVH;
  /** Of the geometry without its offset; most queries are far away from most parts. */
  bounds: Box3;
  kind: SurfaceKind;
  mover: MovingPart | null;
}

export interface Pose {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/** Something solid that drives around. */
export class MovingPart {
  readonly pose: Pose = { x: 0, y: -1000, z: 0, yaw: 0 };
  /** Metres from its origin to its farthest corner. */
  readonly reach: number;
  private sin = 0;
  private cos = 1;
  /** The same for how steeply it goes up. */
  private rise = 0;
  private run = 1;

  constructor(reach: number) {
    this.reach = reach;
  }

  /** `pitch` lifts its front, which looks to -z. */
  place(x: number, y: number, z: number, yaw: number, pitch = 0): void {
    Object.assign(this.pose, { x, y, z, yaw });
    this.sin = Math.sin(yaw);
    this.cos = Math.cos(yaw);
    this.rise = Math.sin(pitch);
    this.run = Math.cos(pitch);
  }

  /** Turns a direction of the world into one of the part. */
  turnIn(direction: Vector3): Vector3 {
    const { x, y, z } = direction;
    const ahead = x * this.sin + z * this.cos;

    return direction.set(x * this.cos - z * this.sin, y * this.run + ahead * this.rise, ahead * this.run - y * this.rise);
  }

  turnOut(direction: Vector3): Vector3 {
    const { x, y, z } = direction;
    const ahead = y * this.rise + z * this.run;

    return direction.set(x * this.cos + ahead * this.sin, y * this.run - z * this.rise, ahead * this.cos - x * this.sin);
  }

  /** Moves a point that stood on the part when it had an earlier pose. */
  carry(point: Vector3, { x, y, z, yaw }: Pose): void {
    const sin = Math.sin(this.pose.yaw - yaw);
    const cos = Math.cos(this.pose.yaw - yaw);
    const dx = point.x - x;
    const dz = point.z - z;
    point.set(this.pose.x + dx * cos + dz * sin, point.y + this.pose.y - y, this.pose.z + dz * cos - dx * sin);
  }
}

/** Metres behind a surface at which a ray goes on. */
const PASSING = 1e-3;

const localRay = new Ray();
const localCenter = new Vector3();
const closest = new Vector3();
const push = new Vector3();

/** Static world geometry for ray and sphere queries. */
export class Collider {
  /** Where the scanned city has to be ignored. */
  readonly openings: Openings | null;
  /** A height above everything on the map, from where one looks down to find the ground. */
  sky = 150;
  private readonly parts: Part[] = [];

  constructor(openings: Openings | null = null) {
    this.openings = openings;
  }

  addGeometry(geometry: BufferGeometry, offset = new Vector3(), kind: SurfaceKind = "city"): Part {
    return this.add(geometry, new MeshBVH(geometry), offset, kind, null);
  }

  /** Adds something that can be moved around afterwards; its origin should be about in its middle. */
  addMoving(geometry: BufferGeometry, kind: SurfaceKind): MovingPart {
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    const reach = new Vector3(Math.max(-min.x, max.x), Math.max(-min.y, max.y), Math.max(-min.z, max.z)).length();
    const mover = new MovingPart(reach);
    this.add(geometry, new MeshBVH(geometry), new Vector3(), kind, mover);

    return mover;
  }

  addSerialized(data: CollisionData, offset: Vector3, kind: SurfaceKind = "city"): void {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(data.positions, 3));
    this.add(geometry, MeshBVH.deserialize(data.bvh, geometry), offset, kind, null);
  }

  private add(geometry: BufferGeometry, bvh: MeshBVH, offset: Vector3, kind: SurfaceKind, mover: MovingPart | null): Part {
    const part: Part = { geometry, offset, bvh, bounds: bvh.getBoundingBox(new Box3()), kind, mover, isSolid: true };
    this.parts.push(part);

    return part;
  }

  raycast(origin: Vector3, direction: Vector3, maxDistance: number): SurfaceHit | null {
    let best: SurfaceHit | null = null;

    for (const part of this.parts) {
      const hit = this.cast(part, origin, direction, best?.distance ?? maxDistance);

      if (hit) {
        const normal = triangleNormal(part.geometry, hit.face);
        part.mover?.turnOut(normal);

        if (normal.dot(direction) > 0) {
          normal.negate();
        }

        const point = origin.clone().addScaledVector(direction, hit.distance);
        best = { kind: part.kind, point, normal, distance: hit.distance, carrier: part.mover };
      }
    }

    return best;
  }

  /** Tells whether nothing but our own models lies in a direction. */
  isClear(origin: Vector3, direction: Vector3, distance: number): boolean {
    return this.parts.every(
      (part) => (part.kind !== "city" && part.kind !== "ground") || !this.cast(part, origin, direction, distance),
    );
  }

  /** Deepest contact of a sphere with the world, or null when it is free. */
  sphereContact(center: Vector3, radius: number): Contact | null {
    let depth = 0;
    let normal: Vector3 | null = null;

    for (const { offset, bvh, bounds, kind, mover, isSolid } of this.parts) {
      if (!isSolid) {
        continue;
      }

      const openings = kind === "city" ? this.openings : null;

      if (mover) {
        const { x, y, z } = mover.pose;
        localCenter.set(center.x - x, center.y - y, center.z - z);

        if (localCenter.length() > mover.reach + radius) {
          continue;
        }

        mover.turnIn(localCenter);
      } else {
        localCenter.copy(center).sub(offset);

        if (bounds.distanceToPoint(localCenter) > radius) {
          continue;
        }
      }

      bvh.shapecast({
        intersectsBounds: (box) => box.distanceToPoint(localCenter) < radius,

        intersectsTriangle: (triangle) => {
          triangle.closestPointToPoint(localCenter, closest);
          push.copy(localCenter).sub(closest);
          const distance = push.length();

          if (openings?.contains(closest.x + offset.x, closest.y + offset.y, closest.z + offset.z)) {
            return false;
          }

          if (radius - distance > depth && distance > 1e-6) {
            depth = radius - distance;
            normal = (normal ?? new Vector3()).copy(push).divideScalar(distance);
            mover?.turnOut(normal);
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

  /** The first triangle of a part on the way, passing through the openings of the city. */
  private cast(
    { offset, bvh, bounds, kind, mover, isSolid }: Part,
    origin: Vector3,
    direction: Vector3,
    maxDistance: number,
  ): { distance: number; face: number } | null {
    if (!isSolid) {
      return null;
    }

    const openings = kind === "city" ? this.openings : null;
    localRay.direction.copy(direction);

    if (mover) {
      const { x, y, z } = mover.pose;
      localRay.origin.set(origin.x - x, origin.y - y, origin.z - z);
      const along = -localRay.origin.dot(direction);

      // Most rays pass far away from it.
      if (along < -mover.reach || along > maxDistance + mover.reach || localRay.origin.lengthSq() - along * along > mover.reach ** 2) {
        return null;
      }

      mover.turnIn(localRay.origin);
      mover.turnIn(localRay.direction);
    } else {
      localRay.origin.copy(origin).sub(offset);

      if (!localRay.intersectsBox(bounds)) {
        return null;
      }
    }

    let travelled = 0;

    while (travelled < maxDistance) {
      // Both sides count: scanned surfaces are not reliably closed.
      const hit = bvh.raycastFirst(localRay, DoubleSide, 0, maxDistance - travelled);

      if (!hit) {
        return null;
      }

      const { x, y, z } = hit.point;

      if (!openings?.contains(x + offset.x, y + offset.y, z + offset.z)) {
        return { distance: travelled + hit.distance, face: hit.faceIndex! };
      }

      travelled += hit.distance + PASSING;
      localRay.origin.copy(hit.point).addScaledVector(direction, PASSING);
    }

    return null;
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
        this.addSerialized(await pool.loadCollision(tile.collision), new Vector3(tile.center.x, tile.center.y ?? 0, tile.center.z));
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
