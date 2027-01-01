import type { SquareConfig } from "../../maps/map-config.ts";
import type { Place, PropLayout, Turned, Umbrella } from "../../src/world/prop-layout.ts";
import type { PaintedCar } from "./cars.ts";
import { blur } from "./grid.ts";
import type { Clutter, OpenSpace } from "./open-space.ts";
import { middle, type OsmObject, type Point } from "./osm.ts";

/** Heights of the tips in metres and how close to each other they can be. */
const UMBRELLAS = { min: 2.1, max: 4.3, spacing: 1.9 };
const UMBRELLA_RADIUS = { min: 1.2, max: 1.75 };

/** Umbrellas come in groups; a lone light spot of the right height is something else. */
const GROUP_DISTANCE = 4.5;
const STALL_DISTANCE = 2;
const TREE_SPACING = 2.5;
const VAN_HEIGHT = 1.95;

type Kind = "cafe" | "flowers" | "plant";

const distance = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

const round = (value: number) => Math.round(value * 1000) / 1000;

/** Rotation that turns the local x axis into a direction on the ground. */
const yawOf = (dx: number, dz: number) => Math.atan2(-dz, dx);

function averageColor(clutter: Clutter, x: number, z: number, radius: number): [number, number, number] {
  const { heights, colors } = clutter;
  const reach = Math.round(radius / heights.step);
  const column = Math.floor((x - heights.minX) / heights.step);
  const row = Math.floor((z - heights.minZ) / heights.step);
  const sum: [number, number, number] = [0, 0, 0];
  const count = (2 * reach + 1) ** 2;

  for (let r = row - reach; r <= row + reach; r++) {
    for (let c = column - reach; c <= column + reach; c++) {
      for (let channel = 0; channel < 3; channel++) {
        sum[channel] += colors[(r * heights.width + c) * 3 + channel] / count;
      }
    }
  }

  return sum;
}

/** Tells what a peak of the height map is by its colour; shade makes everything darker and bluer. */
export function kindOf([r, g, b]: [number, number, number]): Kind {
  if (r > 150 && b < r * 0.8) {
    return "flowers";
  }

  if (g > b * 1.08 && r < 150) {
    return "plant";
  }

  return r + g + b > 270 ? "cafe" : "plant";
}

/** Tips of umbrellas, highest first. */
function findPeaks({ heights }: Clutter): { x: number; z: number; height: number }[] {
  const { min, max, spacing } = UMBRELLAS;
  const smooth = blur(heights, 1);
  const { width, height: rows, data } = smooth;
  const candidates: { x: number; z: number; height: number }[] = [];

  for (let row = 2; row < rows - 2; row++) {
    for (let column = 2; column < width - 2; column++) {
      const at = row * width + column;
      const value = data[at];

      if (value < min || value > max) {
        continue;
      }

      let isPeak = true;

      for (let r = -2; r <= 2 && isPeak; r++) {
        for (let c = -2; c <= 2; c++) {
          if (data[at + r * width + c] > value) {
            isPeak = false;

            break;
          }
        }
      }

      if (isPeak) {
        candidates.push({ x: smooth.x(column), z: smooth.z(row), height: value });
      }
    }
  }

  candidates.sort((a, b) => b.height - a.height);
  const peaks: typeof candidates = [];

  for (const candidate of candidates) {
    if (peaks.every((peak) => distance(peak, candidate) >= spacing)) {
      peaks.push(candidate);
    }
  }

  return peaks;
}

/** Longest side of an outline: its middle, direction and both dimensions. */
function boxOf(points: Point[]): { middle: Point; yaw: number; length: number; width: number } {
  const sides = points.slice(1).map(([x, z], i) => ({ dx: x - points[i][0], dz: z - points[i][1] }));
  const lengths = sides.map(({ dx, dz }) => Math.hypot(dx, dz)).sort((a, b) => b - a);
  const longest = sides.reduce((a, b) => (Math.hypot(b.dx, b.dz) > Math.hypot(a.dx, a.dz) ? b : a));

  return {
    middle: middle(points),
    yaw: yawOf(longest.dx, longest.dz),
    length: lengths[0],
    width: lengths[Math.min(2, lengths.length - 1)],
  };
}

type TagTest = (tags: Record<string, string>) => boolean;

/** Puts objects of OpenStreetMap on the clean ground. */
function placer(osm: OsmObject[], { inside, ground }: OpenSpace) {
  const isOpen = ([x, z]: Point, margin = 0.4) => inside.contains(x, z) && inside.sample(x, z) > margin;
  const place = ([x, z]: Point): Place => ({ x: round(x), y: round(ground.sample(x, z)), z: round(z) });
  const turned = (point: Point, yaw: number): Turned => ({ ...place(point), yaw: round(yaw) });
  const select = (test: TagTest) => osm.filter(({ tags }) => test(tags));

  const points = (test: TagTest) =>
    select(test).filter(({ points }) => points.length === 1 && isOpen(points[0])).map(({ points }) => points[0]);

  return { isOpen, place, turned, select, points };
}

/** Umbrellas of one kind just touch each other. */
function findUmbrellas(
  clutter: Clutter,
  yaw: number,
  isFree: (spot: { x: number; z: number }) => boolean,
  turned: (point: Point, yaw: number) => Turned,
): Record<"cafe" | "flowers", Umbrella[]> {
  const result = { cafe: [] as Umbrella[], flowers: [] as Umbrella[] };

  const spots = findPeaks(clutter)
    .filter(isFree)
    .filter((spot, _, all) => all.some((other) => other !== spot && distance(other, spot) < GROUP_DISTANCE));

  for (const { x, z, height } of spots) {
    const kind = kindOf(averageColor(clutter, x, z, 0.5));

    if (kind !== "plant") {
      result[kind].push({ ...turned([x, z], yaw), height: round(Math.max(2.6, height)), radius: 0 });
    }
  }

  for (const group of [result.cafe, result.flowers]) {
    for (const umbrella of group) {
      const nearest = Math.min(...group.filter((other) => other !== umbrella).map((other) => distance(other, umbrella)));
      umbrella.radius = round(Math.max(UMBRELLA_RADIUS.min, Math.min(UMBRELLA_RADIUS.max, nearest * 0.52)));
    }
  }

  return result;
}

/** Everything of the layout that streets have, too. */
export type StreetLayout = Pick<PropLayout, "cars" | "streetLamps" | "benches" | "bins" | "bollards" | "cafeUmbrellas">;

/** What the squares of other maps have. */
export const NO_PROPS: PropLayout = {
  lamps: [],
  benches: [],
  trees: [],
  planters: [],
  cafeUmbrellas: [],
  flowerUmbrellas: [],
  flowerTents: [],
  pretzelCarts: [],
  cars: [],
  streetLamps: [],
  bins: [],
  bollards: [],
  walls: [],
  monument: null,
  fountain: null,
};

export function findStreetProps(osm: OsmObject[], space: OpenSpace, clutter: Clutter, cars: PaintedCar[]): StreetLayout {
  const { place, turned, points, isOpen } = placer(osm, space);
  const isFree = (spot: { x: number; z: number }) => isOpen([spot.x, spot.z], 0.8) && cars.every((car) => distance(car, spot) > 3);

  return {
    cars: cars.map(({ x, z, angle, length, height, color }) => ({
      ...turned([x, z], -angle),
      kind: height > VAN_HEIGHT ? "van" : "car",
      length: round(length),
      color,
    })),

    streetLamps: points((tags) => tags.highway === "street_lamp").map(place),
    benches: points((tags) => tags.amenity === "bench").map((point) => ({ ...turned(point, 0), length: 1.9 })),
    bins: points((tags) => tags.amenity === "waste_basket").map(place),
    bollards: points((tags) => tags.barrier === "bollard").map(place),
    cafeUmbrellas: findUmbrellas(clutter, 0, isFree, turned).cafe,
  };
}

export function joinLayouts(layouts: StreetLayout[]): StreetLayout {
  return {
    cars: layouts.flatMap(({ cars }) => cars),
    streetLamps: layouts.flatMap(({ streetLamps }) => streetLamps),
    benches: layouts.flatMap(({ benches }) => benches),
    bins: layouts.flatMap(({ bins }) => bins),
    bollards: layouts.flatMap(({ bollards }) => bollards),
    cafeUmbrellas: layouts.flatMap(({ cafeUmbrellas }) => cafeUmbrellas),
  };
}

export function findProps(square: SquareConfig, osm: OsmObject[], space: OpenSpace, clutter: Clutter): PropLayout {
  const { isOpen, place, turned, select, points } = placer(osm, space);

  const [rosette] = square.rosettes;
  const fountain = osm.find(({ id }) => id === square.fountain);

  if (!fountain || !rosette) {
    throw new Error("the square needs a fountain and a rosette");
  }

  const alongPaving = -square.pavingAngle;

  /** Size of the crown around a trunk, as far as the scan shows it. */
  const crown = ([x, z]: Point) => {
    let height = 0;

    for (let dx = -1.5; dx <= 1.5; dx += 0.25) {
      for (let dz = -1.5; dz <= 1.5; dz += 0.25) {
        height = Math.max(height, clutter.heights.sample(x + dx, z + dz));
      }
    }

    return { height: round(height), radius: round(Math.max(0.6, Math.min(3.2, height * 0.36))) };
  };

  const tubs = select((tags) => tags.landuse === "grass")
    .filter(({ points }) => points.length === 5 && isOpen(middle(points)))
    .map(({ points }) => boxOf(points))
    .filter(({ length }) => length < 5);

  const planters = tubs.map(({ middle, yaw }) => ({ ...turned(middle, yaw), ...crown(middle) }));
  const isInTub = ([x, z]: Point) => tubs.some(({ middle }) => Math.hypot(middle[0] - x, middle[1] - z) < 2);

  const trees = points((tags) => tags.natural === "tree")
    .filter((point) => !isInTub(point))
    .map((point) => ({ ...place(point), ...crown(point) }))
    .filter((tree, i, all) => tree.height > 2.5 && all.slice(0, i).every((other) => distance(other, tree) > TREE_SPACING));

  const seats = select((tags) => tags.amenity === "bench");

  const benches = [
    ...seats
      .filter(({ points, tags }) => points.length === 1 && tags.backrest !== "yes" && isOpen(points[0]))
      .map(({ points: [[x, z]] }) => {
        const aroundRosette = distance({ x, z }, rosette) < rosette.radius;
        const yaw = aroundRosette ? yawOf(-(z - rosette.z), x - rosette.x) : alongPaving;

        return { ...turned([x, z], yaw), length: 1.9 };
      }),

    ...seats
      .filter(({ points }) => points.length > 3 && isOpen(middle(points)))
      .map(({ points }) => boxOf(points))
      .map(({ middle, yaw, length }) => ({ ...turned(middle, yaw), length: round(length) })),
  ];

  const pretzelCarts = square.pretzelCarts.map((point) => turned(point, alongPaving));
  const flowerTents = square.flowerTents.map((point) => turned(point, alongPaving));

  const isFree = (spot: { x: number; z: number }) =>
    isOpen([spot.x, spot.z], 0.8) &&
    [...trees, ...planters].every((tree) => distance(tree, spot) >= tree.radius * 0.7) &&
    [...pretzelCarts, ...flowerTents].every((stall) => distance(stall, spot) >= STALL_DISTANCE) &&
    distance(rosette, spot) >= rosette.radius;

  const umbrellas = findUmbrellas(clutter, alongPaving, isFree, turned);

  const walls = select((tags) => tags.barrier === "wall" && tags.height !== undefined)
    .filter(({ points }) => points.length > 4 && isOpen(points[0], 0))
    .map(({ points, tags }) => ({
      points: points.map(([x, z]): Point => [round(x), round(z)]),
      y: place(middle(points)).y,
      height: Number(tags.height),
    }));

  const basin = boxOf(fountain.points);

  return {
    lamps: points((tags) => tags.highway === "street_lamp").map(place),
    benches,
    trees,
    planters,
    cafeUmbrellas: umbrellas.cafe,
    flowerUmbrellas: umbrellas.flowers,
    flowerTents,
    pretzelCarts,
    cars: [],
    streetLamps: [],
    bins: points((tags) => tags.amenity === "waste_basket").map(place),
    bollards: points((tags) => tags.barrier === "bollard").map(place),
    walls,
    monument: turned([rosette.x, rosette.z], Math.PI / 2 - square.monumentFacing),
    fountain: { ...turned(basin.middle, basin.yaw), size: round(basin.length) },
  };
}
