import type { SeaConfig } from "../../maps/map-config.ts";
import { Grid } from "./grid.ts";
import { distanceField, distanceToLines } from "./open-space.ts";
import type { ShoreInfo } from "../../src/world/tile-format.ts";
import { isInside, type OsmObject, type Point } from "./osm.ts";

/** How far from the coastline distances are known. */
const REACH = 40;
/** The beach begins to slope towards the water this many metres before the coastline. */
const BEACH = 9;
/** Metres that the ground falls with every metre on its way into the water. */
const SLOPE = 0.07;
/** The bottom of the sea ends where the water hides it. */
export const DEEPEST = 1.4;
/** Close to a pier, the sand is hidden by it. */
const PIER_MARGIN = 0.5;

export interface Sea {
  level: number;
  /** Metres from the coastline, positive over the water. */
  offshore: Grid;
  /** Metres to the edge of all piers together, positive inside, limited to a few metres. */
  piers: Grid;
  /** What the game needs to build them anew. */
  shore: ShoreInfo;
}

function outlinesOf(osm: OsmObject[], ids: number[]): Point[][] {
  return ids.map((id) => {
    const way = osm.find((object) => object.id === id);

    if (!way) {
      throw new Error(`OpenStreetMap data has no way ${id}`);
    }

    return way.points;
  });
}

const rounded = (points: Point[]) => points.map(([x, z]): Point => [Math.round(x * 100) / 100, Math.round(z * 100) / 100]);

export function findSea(shape: Grid, osm: OsmObject[], { level, coast, offshore, piers }: SeaConfig): Sea {
  const line = outlinesOf(osm, coast).flat();
  const side = distanceField(shape, [[...line, ...offshore]]);
  const distance = distanceToLines(shape, [line], REACH);
  const outlines = outlinesOf(osm, piers.map(({ way }) => way));

  return {
    level,
    offshore: distance.map((metres, i) => (side.data[i] > 0 ? metres : -metres)),
    piers: distanceField(shape, outlines),
    shore: { level, coast: rounded(line), piers: outlines.map((outline, i) => ({ outline: rounded(outline), deck: piers[i].deck })) },
  };
}

export const isOnPier = ({ shore }: Sea, point: Point): boolean => shore.piers.some(({ outline }) => isInside(point, outline));

/** Whether something else takes the place of the scan, however high it is: the water and piers. */
export const clearedBy = ({ offshore, piers }: Sea, index: number): number => Math.max(offshore.data[index], piers.data[index]);

/** Whether the scan shows the ground there, and not the water or the planks of a pier. */
export const showsGround = ({ offshore, piers }: Sea, index: number): boolean =>
  offshore.data[index] < 0 && piers.data[index] < -PIER_MARGIN;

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
