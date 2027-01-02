import type { PisteConfig } from "../../maps/map-config.ts";
import { smoothBed } from "../../src/life/rail-bed.ts";
import { cutMesh } from "./cut.ts";
import type { Grid } from "./grid.ts";
import type { ObjMesh } from "./obj.ts";

/** What lies lower than this above the rails is ground. */
const LOWEST = 0.45;

interface Place {
  x: number;
  y: number;
  z: number;
}

/** Lines beside each other that cover a slope, which may lean to one side. */
export function lanesOf({ way, halfWidth }: PisteConfig, width: number): [x: number, z: number][][] {
  const count = Math.ceil((halfWidth * 2) / width);

  return Array.from({ length: count }, (_, lane) => {
    const aside = ((lane + 0.5) / count) * 2 * halfWidth - halfWidth;

    return way.map(([x, z], i) => {
      const [[ax, az], [bx, bz]] = [way[Math.max(0, i - 1)], way[Math.min(way.length - 1, i + 1)]];
      const length = Math.hypot(bx - ax, bz - az);

      return [x - ((bz - az) / length) * aside, z + ((bx - ax) / length) * aside];
    });
  });
}

/** The parts of railways or other ways that cross a grid of heights, with a place at every metre. */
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
