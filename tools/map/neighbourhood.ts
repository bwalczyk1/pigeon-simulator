import type { Neighbourhood } from "../../src/world/tile-format.ts";
import type { Grid } from "./grid.ts";
import { type Bounds, distanceField, distanceToLines } from "./open-space.ts";
import { isInside, middle, type OsmObject, type Point } from "./osm.ts";

/** Metres between spruces close to the tiles, and how far they stand from the scan and from a railway. */
const TREES = { spacing: 11, fromTiles: 3, fromRails: 9, shortest: 11, tallest: 24 };
/** Smaller buildings are sheds, larger ones would need a better model. */
const HOUSES = { smallest: 5, largest: 45 };

const round = (value: number) => Math.round(value * 10) / 10;

/** Repeatable number from 0 to 1 for a place. */
const chance = (x: number, z: number, salt: number) => {
  const value = Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453;

  return value - Math.floor(value);
};

const within = ({ minX, maxX, minZ, maxZ }: Bounds, [x, z]: Point, margin = 0) =>
  x > minX - margin && x < maxX + margin && z > minZ - margin && z < maxZ + margin;

export const isForest = ({ tags, points }: OsmObject) => points.length > 3 && (tags.landuse === "forest" || tags.natural === "wood");

/** Rectangle along the longest wall of a house. */
function rectangleOf(points: Point[]): { x: number; z: number; yaw: number; length: number; width: number } {
  const sides = points.slice(1).map(([x, z], i) => [x - points[i][0], z - points[i][1]]);
  const [dx, dz] = sides.reduce((a, b) => (Math.hypot(b[0], b[1]) > Math.hypot(a[0], a[1]) ? b : a));
  const size = Math.hypot(dx, dz);
  const [ux, uz] = [dx / size, dz / size];
  const along = points.map(([x, z]) => x * ux + z * uz);
  const across = points.map(([x, z]) => z * ux - x * uz);
  const [length, width] = [along, across].map((values) => Math.max(...values) - Math.min(...values));
  const u = (Math.max(...along) + Math.min(...along)) / 2;
  const v = (Math.max(...across) + Math.min(...across)) / 2;
  const yaw = Math.atan2(0 - uz, ux);

  return length >= width
    ? { x: u * ux - v * uz, z: u * uz + v * ux, yaw, length, width }
    : { x: u * ux - v * uz, z: u * uz + v * ux, yaw: yaw + Math.PI / 2, length: width, width: length };
}

/** Houses and woods where the scan has ended, for simple models: the town does not stop at the last tile. */
export function findNeighbourhood(osm: OsmObject[], ground: Grid, tiles: Bounds[]): Neighbourhood {
  const isScanned = (point: Point, margin = 0) => tiles.some((tile) => within(tile, point, margin));

  const houses = osm
    .filter(({ tags, points }) => tags.building && tags.building !== "roof" && points.length > 3)
    .filter(({ points }) => ground.contains(...middle(points)) && !isScanned(middle(points)))
    .map(({ points }) => rectangleOf(points))
    .filter(({ length, width }) => width > HOUSES.smallest && length < HOUSES.largest)
    .map(({ x, z, yaw, length, width }) => {
      const floors = 1 + Math.round(chance(x, z, 1) * 0.8 + Math.min(1.6, (length * width) / 320));

      return [x, ground.sample(x, z), z, Math.round(yaw * 100) / 100, length, width, floors * 2.9].map((value, i) => (i === 3 ? value : round(value)));
    });

  const forest = distanceField(ground, osm.filter(isForest).map(({ points }) => points));
  const rails = distanceToLines(ground, osm.filter(({ tags }) => tags.railway).map(({ points }) => points), TREES.fromRails * 2);
  const trees: number[][] = [];
  const { minX, minZ, step, width, height } = ground;

  for (let px = minX; px < minX + width * step; px += TREES.spacing) {
    for (let pz = minZ; pz < minZ + height * step; pz += TREES.spacing) {
      const x = px + (chance(px, pz, 2) - 0.5) * TREES.spacing * 1.1;
      const z = pz + (chance(px, pz, 3) - 0.5) * TREES.spacing * 1.1;

      // Gardens have a tree here and there as well.
      const isWanted = ground.contains(x, z) && rails.sample(x, z) > TREES.fromRails && (forest.sample(x, z) > 0 || chance(px, pz, 4) < 0.05);

      if (isWanted && !isScanned([x, z], TREES.fromTiles) && !houses.some(([hx, , hz, , length]) => Math.hypot(hx - x, hz - z) < length / 2 + 4)) {
        trees.push([x, ground.sample(x, z), z, TREES.shortest + (TREES.tallest - TREES.shortest) * chance(px, pz, 5)].map(round));
      }
    }
  }

  return { houses, trees };
}

/** Tells for every cell whether it lies in a forest. */
export function findWoods(osm: OsmObject[], shape: Grid): Uint8Array {
  const outlines = osm.filter(isForest).map(({ points }) => points);

  return Uint8Array.from(shape.data, (_, i) => {
    const point: Point = [shape.x(i % shape.width), shape.z(Math.floor(i / shape.width))];

    return Number(outlines.some((outline) => isInside(point, outline)));
  });
}
