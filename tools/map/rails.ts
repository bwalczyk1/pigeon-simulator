import { PisteBed, type PistePlan } from "../../src/life/piste-bed.ts";
import { smoothBed } from "../../src/life/rail-bed.ts";
import { cutMesh } from "./cut.ts";
import type { Grid } from "./grid.ts";
import type { ObjMesh } from "./obj.ts";

/** What lies lower than this above the rails is ground. */
const LOWEST = 0.45;

/** Metres to the side that are cleared, between two places there, and above them. */
const PISTE = { halfWidth: 8.4, step: 1.2, height: 30 };

interface Place {
  x: number;
  y: number;
  z: number;
}

/** Places all over a slope for snowboards, and a little beyond its edges. */
export function findPiste(plan: Pick<PistePlan, "way">, heights: Grid): Place[] {
  const bed = new PisteBed(plan, (x, z) => {
    const height = heights.contains(x, z) ? heights.data[heights.indexAt(x, z)] : Infinity;

    // Lower than everything else, like a hole.
    return Number.isFinite(height) ? height : -1000;
  });

  const places: Place[] = [];

  for (let way = 0; way <= bed.length; way++) {
    for (let aside = -PISTE.halfWidth; aside <= PISTE.halfWidth; aside += PISTE.step) {
      const { x, y, z } = bed.at(way, aside);
      places.push({ x, y, z });
    }
  }

  return places;
}

/** The parts of railways that cross a grid of heights, with a place at every metre. */
export function findTrack(lines: readonly (readonly [x: number, z: number][])[], heights: Grid): Place[][] {
  const parts: Place[][] = [];

  for (const points of lines) {
    let part: Place[] = [];
    parts.push(part);

    for (const [i, [bx, bz]] of points.slice(1).entries()) {
      const [ax, az] = points[i];
      const count = Math.ceil(Math.hypot(bx - ax, bz - az));

      for (let k = 0; k < count; k++) {
        const [x, z] = [ax + ((bx - ax) * k) / count, az + ((bz - az) * k) / count];
        const y = heights.contains(x, z) ? heights.data[heights.indexAt(x, z)] : Infinity;

        if (Number.isFinite(y)) {
          part.push({ x, y, z });
        } else if (part.length > 0) {
          part = [];
          parts.push(part);
        }
      }
    }
  }

  return parts
    .filter((part) => part.length > 1)
    .map((part) => {
      const bed = smoothBed(part.map(({ y }) => y));

      return part.map((place, i) => ({ ...place, y: bed[i] }));
    });
}

/** Removes the trees and bushes of a slope for snowboards. */
export const clearPiste = (mesh: ObjMesh, places: Place[]): ObjMesh => clearTrack(mesh, [places], { halfWidth: PISTE.step * 0.8, height: PISTE.height });

/** Removes branches and bridges that would be in the way, like above the cars of a railway. */
export function clearTrack(mesh: ObjMesh, parts: Place[][], { halfWidth, height }: { halfWidth: number; height: number }): ObjMesh {
  const places = parts.flat();

  if (places.length === 0) {
    return mesh;
  }

  const [xs, zs] = [places.map(({ x }) => x), places.map(({ z }) => z)];
  const box = { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };

  return cutMesh(mesh, (x, y, z) => {
    const outside = Math.max(box.minX - x, x - box.maxX, box.minZ - z, z - box.maxZ);

    if (outside > halfWidth) {
      return halfWidth - outside;
    }

    let nearest = Infinity;
    let bed = 0;

    for (const place of places) {
      const distance = (place.x - x) ** 2 + (place.z - z) ** 2;

      if (distance < nearest) {
        nearest = distance;
        bed = place.y;
      }
    }

    return Math.min(halfWidth - Math.sqrt(nearest), y - bed - LOWEST, bed + height - y);
  });
}
