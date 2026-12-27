import type { SeaConfig } from "../../maps/map-config.ts";
import type { ShoreInfo } from "../../src/world/tile-format.ts";
import { cutMesh } from "./cut.ts";
import { Grid } from "./grid.ts";
import type { ObjMesh } from "./obj.ts";
import { distanceField, distanceToLines } from "./open-space.ts";
import { isInside, type OsmObject, type Point } from "./osm.ts";

/** Everything within this distance from the beach is cleaned; further out, only the water itself is cut away. */
const SHALLOWS = 30;
/** How far from the coastline distances are known. */
const REACH = 40;
/** The beach begins to slope towards the water this many metres before the coastline. */
const BEACH = 9;
/** Metres that the ground falls with every metre on its way into the water. */
const SLOPE = 0.07;
/** The bottom of the sea ends where the water hides it. */
export const DEEPEST = 1.4;
/** Railings and lamps stick out of the outline of a pier. */
const PIER_MARGIN = 0.8;
/** Waves may be scanned this much higher than the water. */
const WAVES = 0.12;
const KEEL = 0.4;
/** Whatever does not rise higher than this out of the water is spray. */
const SPRAY = 0.55;

export interface Sea {
  level: number;
  /** Metres from the coastline, positive over the water. */
  offshore: Grid;
  /** Metres to the edge of all piers together, positive inside, limited to a few metres. */
  piers: Grid;
  /** What the game needs to build them anew. */
  shore: ShoreInfo;
}

const rounded = (points: Point[]) => points.map(([x, z]): Point => [Math.round(x * 100) / 100, Math.round(z * 100) / 100]);

export function findSea(shape: Grid, osm: OsmObject[], { level, coast, offshore, piers }: SeaConfig): Sea {
  const line = coast.flatMap((id) => {
    const way = osm.find((object) => object.id === id);

    if (!way) {
      throw new Error(`OpenStreetMap data has no coastline ${id}`);
    }

    return way.points;
  });

  const side = distanceField(shape, [[...line, ...offshore]]);
  const distance = distanceToLines(shape, [line], REACH);

  return {
    level,
    offshore: distance.map((metres, i) => (side.data[i] > 0 ? metres : -metres)),
    piers: distanceField(shape, piers.map(({ outline }) => outline)),
    shore: { level, coast: rounded(line), piers },
  };
}

/** Metres to the edge of what is replaced, however high it is: the water close to the beach, and piers. */
export function clearedBy({ offshore, piers }: Sea, index: number): number {
  const distance = offshore.data[index];

  return Math.max(Math.min(distance, SHALLOWS - distance), piers.data[index] + PIER_MARGIN);
}

/** Whether the scan shows the ground there, and not the water or the planks of a pier. */
export const showsGround = ({ offshore, piers }: Sea, index: number): boolean =>
  offshore.data[index] < 0 && piers.data[index] < -PIER_MARGIN;

export const isOnPier = ({ shore }: Sea, point: Point): boolean => shore.piers.some(({ outline }) => isInside(point, outline));

/** Lets the beach run evenly into the water, which hides where the scan went wrong. */
export function slopeIntoSea(ground: Grid, { level, offshore }: Sea): Grid {
  return ground.map((height, i) => {
    const distance = offshore.data[i];
    const slope = level - Math.min(DEEPEST + 1, distance * SLOPE);
    const share = Math.max(0, Math.min(1, 1 + distance / BEACH));
    const smooth = share * share * (3 - 2 * share);

    return height + (slope - height) * smooth;
  });
}

/** Cuts the scanned water off, so that boats and harbours rise from that of the game. */
export function cutWater(mesh: ObjMesh, offshore: Grid, level: number): ObjMesh {
  const isWater = (x: number, z: number) => offshore.sample(x, z) > SHALLOWS / 2;

  const dry = cutMesh(
    mesh,
    (x, y, z) => (isWater(x, z) ? level + WAVES - y : -Infinity),
    // Hulls and walls go on below the surface.
    (x, _, z) => (isWater(x, z) ? level - KEEL : null),
  );

  return dropLowPieces(dry, isWater, level + SPRAY);
}

/** Removes everything that is not connected to something higher than `height`, where `isWater` tells to look. */
function dropLowPieces(mesh: ObjMesh, isWater: (x: number, z: number) => boolean, height: number): ObjMesh {
  const { positions, cornerPositions, cornerUvs } = mesh;
  const parents = Uint32Array.from({ length: positions.length / 3 }, (_, i) => i);

  const root = (point: number) => {
    while (parents[point] !== point) {
      parents[point] = parents[parents[point]];
      point = parents[point];
    }

    return point;
  };

  for (let corner = 0; corner < cornerPositions.length; corner += 3) {
    const a = root(cornerPositions[corner]);
    parents[root(cornerPositions[corner + 1])] = a;
    parents[root(cornerPositions[corner + 2])] = a;
  }

  const stays = new Uint8Array(parents.length);

  for (const point of cornerPositions) {
    const [x, y, z] = positions.subarray(point * 3, point * 3 + 3);

    if (y > height || !isWater(x, z)) {
      stays[root(point)] = 1;
    }
  }

  const kept: { positions: number[]; uvs: number[] } = { positions: [], uvs: [] };

  const groups = mesh.groups.map(({ material, start, count }) => {
    const from = kept.positions.length;

    for (let corner = start; corner < start + count; corner++) {
      if (stays[root(cornerPositions[corner])]) {
        kept.positions.push(cornerPositions[corner]);
        kept.uvs.push(cornerUvs[corner]);
      }
    }

    return { material, start: from, count: kept.positions.length - from };
  });

  return {
    ...mesh,
    cornerPositions: Uint32Array.from(kept.positions),
    cornerUvs: Uint32Array.from(kept.uvs),
    groups: groups.filter(({ count }) => count > 0),
  };
}
