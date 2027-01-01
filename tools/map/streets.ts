import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { MapConfig } from "../../maps/map-config.ts";
import { SUN_DIRECTION } from "../../src/world/sun.ts";
import type { ShoreInfo } from "../../src/world/tile-format.ts";
import { cornersOf, findCars, type FoundCar, overlaps, paintCar, type PaintedCar, standsFree } from "./cars.ts";
import { blur, Grid } from "./grid.ts";
import { findLevels } from "./levels.ts";
import {
  type Bounds,
  type Clutter,
  distanceField,
  distanceToLines,
  distanceToMarked,
  FIELD_STEP,
  findGround,
  type OpenSpace,
  saveField,
  saveOpenSpace,
  workDirectory,
} from "./open-space.ts";
import { isInside, loadOsm, middle, type OsmObject, type Point } from "./osm.ts";
import { findStreetProps, joinLayouts, type StreetLayout } from "./props.ts";
import { clearedBy, findSea, findWaterline, isOnPier, type Sea, showsGround, slopeIntoSea } from "./sea.ts";
import { sheetBounds, tileBounds, tileKey } from "./sheets.ts";

/** Roads whose surroundings are cleaned, up to the next wall. Paths in parks are left alone. */
const STREETS = /^(residential|living_street|pedestrian|service|tertiary|secondary|unclassified)$/;
const STREET_REACH = 13;
const GREENERY = /^(park|garden)$/;

/** Buildings, trees, trams: anything this high stays as scanned, together with its lower parts. */
const TALL = 3.7;
const LOW = 2.3;
const STANDING = 0.3;
const MARGIN = 0.35;
const NOTHING_NEAR = 1.5;

export interface CityView {
  /** Lowest and highest surface in every cell. */
  low: Grid;
  high: Grid;
  /** Average colour, three sRGB values per cell. */
  colors: Float32Array;
}

export function mapBounds(config: MapConfig): Bounds {
  const tiles = config.sheets.map((sheet) => tileBounds(config, tileKey(sheet)));

  return {
    minX: Math.min(...tiles.map(({ minX }) => minX)),
    maxX: Math.max(...tiles.map(({ maxX }) => maxX)),
    minZ: Math.min(...tiles.map(({ minZ }) => minZ)),
    maxZ: Math.max(...tiles.map(({ maxZ }) => maxZ)),
  };
}

/** A part of the map whose streets are cleaned together. */
export interface District {
  /** The names of its files begin with this. */
  name: string;
  bounds: Bounds;
  /** What belongs to it; the rest is there only for the surroundings. */
  core: Bounds;
}

function wholeMap(config: MapConfig): District {
  const bounds = mapBounds(config);

  return { name: "", bounds, core: bounds };
}

/** The whole map, unless every sheet is cleaned on its own. */
export function districtOf(config: MapConfig, key: string): District {
  if (!config.slopes) {
    return wholeMap(config);
  }

  const core = tileBounds(config, key);
  const { margin } = config.slopes;

  return {
    name: `${key}.`,
    bounds: { minX: core.minX - margin, maxX: core.maxX + margin, minZ: core.minZ - margin, maxZ: core.maxZ + margin },
    core,
  };
}

/** Cells of a grid whose middles lie within an outline. */
function cellsWithin(shape: Grid, outline: Point[]): number[] {
  const [xs, zs] = [outline.map(([x]) => x), outline.map(([, z]) => z)];
  const cells: number[] = [];

  for (let x = Math.max(shape.x(0), Math.min(...xs)); x < Math.min(shape.x(shape.width), Math.max(...xs)); x += shape.step) {
    for (let z = Math.max(shape.z(0), Math.min(...zs)); z < Math.min(shape.z(shape.height), Math.max(...zs)); z += shape.step) {
      if (isInside([x, z], outline)) {
        cells.push(shape.indexAt(x, z));
      }
    }
  }

  return cells;
}

/** Marks the higher parts of everything that is too high to be a car, a person or an umbrella. */
function findFixtures(heights: Grid, isOpen: (index: number) => boolean): Uint8Array {
  const { width, height, data } = heights;
  const fixtures = new Uint8Array(data.length);
  const seen = new Uint8Array(data.length);
  const stack: number[] = [];

  for (let start = 0; start < data.length; start++) {
    if (seen[start] || !isOpen(start) || data[start] < STANDING) {
      continue;
    }

    const cells: number[] = [];
    let highest = 0;
    stack.push(start);
    seen[start] = 1;

    for (let at = stack.pop(); at !== undefined; at = stack.pop()) {
      cells.push(at);
      highest = Math.max(highest, data[at]);
      const column = at % width;

      for (const next of [column > 0 ? at - 1 : -1, column < width - 1 ? at + 1 : -1, at - width, at + width]) {
        if (next >= 0 && next < width * height && !seen[next] && isOpen(next) && data[next] >= STANDING) {
          seen[next] = 1;
          stack.push(next);
        }
      }
    }

    if (highest > TALL) {
      for (const cell of cells) {
        // Only the high parts: cars may be parked right next to them.
        fixtures[cell] = data[cell] > LOW ? 1 : 0;
      }
    }
  }

  return fixtures;
}

/**
 * Finds all streets and beaches of the map with everything that stands on them. `square` is cleaned separately, and
 * whatever lies within the outlines of `keep` stays as scanned. `isSteep` tells that the streets go up and down.
 */
export function findStreets(
  osm: OsmObject[],
  view: CityView,
  square: OpenSpace | null,
  keep: Point[][] = [],
  sea: Sea | null = null,
  isSteep = false,
): { space: OpenSpace; clutter: Clutter } {
  const shape = view.low;
  const lines = osm.filter(({ tags, points }) => STREETS.test(tags.highway) && tags.area !== "yes" && points.length > 1);

  const places = osm.filter(
    ({ tags, points }) =>
      points.length > 3 &&
      ((STREETS.test(tags.highway) && tags.area === "yes") ||
        tags.place === "square" ||
        tags.amenity === "parking" ||
        tags.amenity === "marketplace" ||
        tags.natural === "beach"),
  );

  // Known a little further, so that what lies beyond a street does not count as its edge.
  const reach = distanceToLines(shape, lines.map(({ points }) => points), STREET_REACH + NOTHING_NEAR);
  const open = distanceField(shape, places.map(({ points }) => points));

  const occupied = distanceField(shape, [
    ...keep,
    ...osm
      .filter(({ tags, points }) => {
        // Including roofs on posts, which are too low to be recognised by their height.
        const isBuilding = tags.building || tags["building:part"];

        return points.length > 3 && (isBuilding || GREENERY.test(tags.leisure) || tags.landuse === "grass");
      })
      .map(({ points }) => points),
  ]);

  let inside = shape.map((_, i) => {
    if (sea && sea.offshore.data[i] > 0) {
      // Ways of a harbour are no streets; it stays as scanned.
      return -NOTHING_NEAR;
    }

    const street = Math.max(STREET_REACH - reach.data[i], open.data[i]);
    const x = shape.x(i % shape.width);
    const z = shape.z(Math.floor(i / shape.width));
    const beside = square?.inside.contains(x, z) ? -square.inside.sample(x, z) : NOTHING_NEAR * 4;

    return Math.min(street, -occupied.data[i], beside, 5);
  });

  const isGround = (i: number, margin: number) => inside.data[i] > margin && (!sea || showsGround(sea, i));

  const levels = isSteep
    ? findLevels(
        view.low,
        (i) => isGround(i, 0.4),
        lines.map(({ points }) => points),
        places.map(({ points }) => cellsWithin(shape, points)),
      )
    : null;

  if (levels) {
    const other = distanceToMarked(shape, (i) => levels.isOther[i] > 0, NOTHING_NEAR);
    inside = inside.map((distance, i) => (other.data[i] < NOTHING_NEAR ? Math.min(distance, other.data[i] - MARGIN) : distance));
  }

  const roughGround = levels?.ground ?? findGround(view.low, (i) => isGround(i, 0.4));
  const heights = view.high.map((height, i) => (Number.isFinite(height) ? height - roughGround.data[i] : 0));
  const tall = distanceToMarked(shape, (i) => inside.data[i] > 0 && heights.data[i] > TALL, NOTHING_NEAR);
  const fixtures = findFixtures(heights, (i) => inside.data[i] > 0 && tall.data[i] > MARGIN);
  const fixed = distanceToMarked(shape, (i) => fixtures[i] > 0, NOTHING_NEAR);

  inside = inside.map((distance, i) => {
    const near = Math.min(tall.data[i], fixed.data[i]);

    return near < NOTHING_NEAR ? Math.min(distance, near - MARGIN) : distance;
  });

  let ground = levels?.ground ?? findGround(view.low, (i) => isGround(i, 0.3));

  if (sea) {
    ground = slopeIntoSea(ground, sea);
    inside = inside.map((distance, i) => Math.min(5, Math.max(distance, clearedBy(sea, i))));
  }

  const space = { inside: blur(inside, 1), ground };

  const clutter = {
    heights: view.high.map((height, i) => {
      const isOpen = space.inside.data[i] > 0.1 && (!sea || clearedBy(sea, i) < 0);

      return isOpen ? Math.max(0, height - space.ground.data[i]) : 0;
    }),

    colors: view.colors,
  };

  return { space, clutter };
}

/** Puts the reduced sheets of reduce-sheet.ts together. */
export async function loadCityView(config: MapConfig, bounds: Bounds): Promise<CityView> {
  const low = Grid.covering(bounds, FIELD_STEP);
  low.data.fill(Infinity);
  const high = low.map(() => -Infinity);
  const colors = new Float32Array(low.data.length * 3);

  const near = config.sheets.filter((sheet) => {
    const { minX, maxX, minZ, maxZ } = sheetBounds(config, sheet);

    return maxX > bounds.minX && minX < bounds.maxX && maxZ > bounds.minZ && minZ < bounds.maxZ;
  });

  for (const sheet of near) {
    const key = tileKey(sheet);
    const part = Grid.covering(sheetBounds(config, sheet), FIELD_STEP);

    const load = async (name: string) => {
      const { buffer, byteOffset, byteLength } = await readFile(join(workDirectory(config, "streets"), `${key}.${name}`));

      return new Float32Array(buffer.slice(byteOffset, byteOffset + byteLength));
    };

    const [lowest, highest, average] = await Promise.all(["low", "high", "colors"].map(load));

    // Neighbours overlap where their sheets stick out of their places.
    for (let i = 0; i < part.data.length; i++) {
      const x = part.x(i % part.width);
      const z = part.z(Math.floor(i / part.width));

      if (!Number.isFinite(highest[i]) || !low.contains(x, z)) {
        continue;
      }

      const at = low.indexAt(x, z);

      if (highest[i] > high.data[at]) {
        high.data[at] = highest[i];
        colors.set(average.subarray(i * 3, i * 3 + 3), at * 3);
      }

      low.data[at] = Math.min(low.data[at], lowest[i]);
    }
  }

  return { low, high, colors };
}

/** Cars stand this close to the middle of a street. */
const PARKING_REACH = 8.5;
const WALL_TOLERANCE = 0.25;
const SKY_REACH = 60;

/** Direction of the nearest street, or null where nobody parks. */
function streetFinder(osm: OsmObject[], amongPedestrians: boolean): (x: number, z: number) => number | null {
  const roads = osm.filter(
    ({ tags, points }) =>
      STREETS.test(tags.highway) && tags.area !== "yes" && points.length > 1 && (amongPedestrians || tags.highway !== "pedestrian"),
  );

  const lots = osm.filter(({ tags, points }) => tags.amenity === "parking" && points.length > 3);
  const markets = osm.filter(({ tags, points }) => (tags.place === "square" || tags.area === "yes") && points.length > 3);

  const sides = roads.flatMap(({ points }) => points.slice(1).map((to, i) => ({ from: points[i], to })));

  return (x, z) => {
    let nearest = { distance: PARKING_REACH, angle: 0 };

    for (const { from: [ax, az], to: [bx, bz] } of sides) {
      if (Math.min(ax, bx) > x + PARKING_REACH || Math.max(ax, bx) < x - PARKING_REACH || Math.min(az, bz) > z + PARKING_REACH || Math.max(az, bz) < z - PARKING_REACH) {
        continue;
      }

      const length2 = Math.max(1e-9, (bx - ax) ** 2 + (bz - az) ** 2);
      const along = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / length2));
      const distance = Math.hypot(x - ax - along * (bx - ax), z - az - along * (bz - az));

      if (distance < nearest.distance) {
        nearest = { distance, angle: Math.atan2(bz - az, bx - ax) };
      }
    }

    const isLot = lots.some(({ points }) => isInside([x, z], points));

    if (!isLot && (nearest.distance >= PARKING_REACH || markets.some(({ points }) => isInside([x, z], points)))) {
      return null;
    }

    return nearest.angle;
  };
}

/** Whether something high enough to be a building stands between a point and the sun. */
function isShaded(high: Grid, x: number, y: number, z: number): boolean {
  const { x: dx, y: dy, z: dz } = SUN_DIRECTION;

  for (let distance = 1; distance < SKY_REACH; distance += 0.5) {
    const px = x + dx * distance;
    const pz = z + dz * distance;

    if (!high.contains(px, pz)) {
      return false;
    }

    if (high.data[high.indexAt(px, pz)] > y + dy * distance) {
      return true;
    }
  }

  return false;
}

/** Green cars are rare in Kraków, bushes of the size of a car are not. */
const isBush = ([r, g, b]: [number, number, number]) => g > r * 1.04 && g > b * 1.04;

const foundFile = (config: MapConfig, key: string) => join(workDirectory(config, "streets"), `${key}.found.json`);

/** Cleans the streets of one sheet, where that does not happen for the whole map at once. */
export async function cleanSheet(config: MapConfig, sheet: string): Promise<void> {
  const key = tileKey(sheet);
  const found = await cleanDistrict(config, await loadOsm(config), null, districtOf(config, key));
  await writeFile(foundFile(config, key), JSON.stringify(found));
}

/** What was found on all sheets by cleanSheet. */
async function joinSheets(config: MapConfig): Promise<CleanDistrict> {
  const cars: PaintedCar[] = [];
  const layouts: StreetLayout[] = [];

  for (const sheet of config.sheets) {
    const found = JSON.parse(await readFile(foundFile(config, tileKey(sheet)), "utf8")) as CleanDistrict;
    // Neighbours see a car on their border slightly differently.
    const isNew = found.cars.map((own) => cars.every((car) => !overlaps(car, own)));
    layouts.push({ ...found.layout, cars: found.layout.cars.filter((_, i) => isNew[i]) });
    cars.push(...found.cars.filter((_, i) => isNew[i]));
  }

  return { layout: joinLayouts(layouts), cars, shore: undefined };
}

/** Cleans the streets of the whole map and its beaches. Every sheet has to be reduced before, and on slopes cleaned as well. */
export async function buildStreets(
  config: MapConfig,
  square: OpenSpace | null,
): Promise<{ layout: StreetLayout; shore: ShoreInfo | undefined }> {
  const { layout, cars, shore } = config.slopes
    ? await joinSheets(config)
    : await cleanDistrict(config, await loadOsm(config), square, wholeMap(config));

  await writeFile(join(workDirectory(config, "streets"), "cars.json"), JSON.stringify(cars));

  return { layout, shore };
}

interface CleanDistrict {
  layout: StreetLayout;
  /** As long as the cars of the layout. */
  cars: PaintedCar[];
  shore: ShoreInfo | undefined;
}

async function cleanDistrict(config: MapConfig, osm: OsmObject[], square: OpenSpace | null, { name, bounds, core }: District): Promise<CleanDistrict> {
  const view = await loadCityView(config, bounds);
  const sea = config.sea ? findSea(view.low, osm, config.sea) : null;
  const { space, clutter } = findStreets(osm, view, square, config.square?.keep, sea, config.slopes !== undefined);
  const directory = workDirectory(config, "streets");
  await saveOpenSpace(config, "streets", space, name);

  if (sea) {
    await saveField(config, "streets", "offshore", sea.offshore);
    await saveField(config, "streets", "waterline", findWaterline(view.high, view.colors, sea));
  }

  await writeFile(join(directory, `${name}clutter.f32`), new Uint8Array(clutter.heights.data.buffer));

  // A car a little inside of a wall was in fact something leaning against it.
  const isFree = (car: FoundCar) => cornersOf(car).every(([x, z]) => space.inside.sample(x, z) > -WALL_TOLERANCE);

  const carFree = [...(config.carFree ?? []), ...osm.filter(({ tags }) => tags.natural === "beach").map(({ points }) => points)];
  const isOpen = (x: number, z: number) => space.inside.sample(x, z) > 0;

  const mayPark = (car: FoundCar) =>
    !carFree.some((outline) => isInside([car.x, car.z], outline)) && (!config.slopes || standsFree(car, clutter.heights, isOpen));

  const all = findCars(clutter.heights, streetFinder(osm, config.carsAmongPedestrians)).filter((car) => isFree(car) && mayPark(car)).flatMap((car) => {
    const cell = view.high.indexAt(car.x, car.z);
    const color = [0, 1, 2].map((channel) => view.colors[cell * 3 + channel]) as [number, number, number];

    if (isBush(color)) {
      return [];
    }

    return paintCar(car, color, isShaded(view.high, car.x, space.ground.sample(car.x, car.z) + car.height + 0.3, car.z));
  });

  // Whatever stands on a pier belongs to the model of the pier.
  const onLand = sea ? osm.filter(({ points }) => !isOnPier(sea, middle(points))) : osm;
  const layout = findStreetProps(onLand, space, clutter, all);
  const isOwn = ({ x, z }: { x: number; z: number }) => x >= core.minX && x < core.maxX && z >= core.minZ && z < core.maxZ;
  const cars = layout.cars.filter((_, i) => isOwn(all[i]));

  for (const kind of Object.keys(layout) as (keyof StreetLayout)[]) {
    Object.assign(layout, { [kind]: layout[kind].filter(isOwn) });
  }

  return { layout: { ...layout, cars }, cars: all.filter(isOwn), shore: sea?.shore };
}
