import type { Grid } from "./grid.ts";

/** Car found in the height map. */
export interface FoundCar {
  x: number;
  z: number;
  /** Direction of its length in radians from the x axis towards z. */
  angle: number;
  length: number;
  width: number;
  height: number;
}

const SIZE = { length: 4.3, width: 1.75 };
const SHORTEST = 3.6;
/** Scans melt neighbours together, so longer ones are more than one car. */
const LONGEST = { car: 4.6, van: 5.9 };
/** Heights of the roof above the ground. */
const ROOF = { min: 1.15, max: 2.75 };
/** Higher vehicles are vans, which are longer, too; umbrellas are not. */
const VAN = { height: 2.05, length: 4.7 };
/** Anything lower than this between two cars is a gap. */
const BODY = 0.55;
const ANGLES = 24;
const MIN_SCORE = 0.47;
/** Drivers park along the street or at a right angle to it. */
const CARELESSNESS = 0.3;
/** Room every car needs around its middle, across and along. */
const SPACING = { along: 3.9, across: 1.65 };

const share = (from: number, to: number, count: number) =>
  Array.from({ length: count }, (_, i) => from + ((to - from) * i) / (count - 1));

const INSIDE = share(-0.42, 0.42, 7).flatMap((u) => share(-0.36, 0.36, 4).map((v) => [u * SIZE.length, v * SIZE.width]));

/** Ground is expected beside the car more than in front of it, where others may stand close. */
const BESIDE = share(-0.35, 0.35, 5).flatMap((u) => [-1, 1].map((side) => [u * SIZE.length, side * (SIZE.width / 2 + 0.55)]));
const BEFORE = [-1, 1].flatMap((end) => [-0.4, 0, 0.4].map((v) => [end * (SIZE.length / 2 + 0.45), v]));

/** Looks for shapes of the size of a car. `streetAt` gives the direction of the street, or null away from streets. */
export function findCars(clutter: Grid, streetAt: (x: number, z: number) => number | null): FoundCar[] {
  const { width, height, data } = clutter;
  const candidates: (FoundCar & { score: number })[] = [];

  const covered = (x: number, z: number, cos: number, sin: number, points: number[][]) => {
    let count = 0;

    for (const [u, v] of points) {
      count += clutter.sample(x + u * cos - v * sin, z + u * sin + v * cos) > BODY ? 1 : 0;
    }

    return count / points.length;
  };

  for (let row = 4; row < height - 4; row += 1) {
    for (let column = 4 + (row % 2); column < width - 4; column += 2) {
      const roof = data[row * width + column];

      if (roof < ROOF.min || roof > ROOF.max) {
        continue;
      }

      const x = clutter.x(column);
      const z = clutter.z(row);

      const street = streetAt(x, z);

      if (street === null) {
        continue;
      }

      let best = { score: MIN_SCORE, angle: -1 };

      for (let i = 0; i < ANGLES; i++) {
        const angle = (i / ANGLES) * Math.PI;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const inside = covered(x, z, cos, sin, INSIDE);

        if (inside < 0.8) {
          continue;
        }

        const score = inside - covered(x, z, cos, sin, BESIDE) * 0.5 - covered(x, z, cos, sin, BEFORE) * 0.2;

        if (score > best.score) {
          best = { score, angle };
        }
      }

      if (best.angle >= 0) {
        candidates.push({ x, z, angle: alongStreet(best.angle, street), ...SIZE, height: roof, score: best.score });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const cars: FoundCar[] = [];

  for (const { score: _, ...candidate } of candidates) {
    const cos = Math.cos(candidate.angle);
    const sin = Math.sin(candidate.angle);

    const isFree = cars.every((car) => {
      const dx = car.x - candidate.x;
      const dz = car.z - candidate.z;
      const along = Math.abs(dx * cos + dz * sin);
      const across = Math.abs(dz * cos - dx * sin);
      const isParallel = Math.abs(Math.cos(car.angle - candidate.angle)) > 0.9;

      return isParallel ? along > SPACING.along || across > SPACING.across : Math.hypot(dx, dz) > 3.9;
    });

    if (isFree) {
      const car = measure(clutter, candidate);

      // Next to another car the shape may have been measured too long.
      const fitting = [car, { ...car, length: SHORTEST }].find((size) => cars.every((other) => !overlaps(size, other)));

      if (fitting && (car.height < VAN.height || car.length > VAN.length)) {
        cars.push(fitting);
      }
    }
  }

  return cars;
}

function alongStreet(angle: number, street: number): number {
  const quarter = Math.PI / 2;
  const turn = Math.round((angle - street) / quarter) * quarter + street;

  return Math.abs(angle - turn) < CARELESSNESS ? turn : angle;
}

/** Moves a car to the middle of its shape and reads its real length and height from it. */
function measure(clutter: Grid, car: FoundCar): FoundCar {
  const cos = Math.cos(car.angle);
  const sin = Math.sin(car.angle);
  const at = (u: number, v: number) => clutter.sample(car.x + u * cos - v * sin, car.z + u * sin + v * cos);

  const reach = (direction: number, points: (distance: number) => number[], from: number, to: number) => {
    let distance = from;

    while (distance < to && points((distance + 0.1) * direction).filter((height) => height > BODY).length >= 2) {
      distance += 0.1;
    }

    return distance;
  };

  const lengthwise = (u: number) => [-0.4, 0, 0.4].map((v) => at(u, v));
  const crosswise = (v: number) => [-1.2, 0, 1.2].map((u) => at(u, v));
  const front = reach(1, lengthwise, 1.6, 3.4);
  const back = reach(-1, lengthwise, 1.6, 3.4);
  const right = reach(1, crosswise, 0.6, 1.2);
  const left = reach(-1, crosswise, 0.6, 1.2);
  const u = Math.max(-0.6, Math.min(0.6, (front - back) / 2));
  const v = Math.max(-0.35, Math.min(0.35, (right - left) / 2));
  const roofs = share(-0.8, 0.8, 5).flatMap((du) => share(-0.4, 0.4, 3).map((dv) => at(u + du, v + dv)));
  roofs.sort((a, b) => a - b);
  const height = roofs[Math.floor(roofs.length * 0.7)];

  return {
    ...car,
    x: car.x + u * cos - v * sin,
    z: car.z + u * sin + v * cos,
    length: Math.max(SHORTEST, Math.min(height > VAN.height ? LONGEST.van : LONGEST.car, front + back)),
    height,
  };
}

/** Corners of the ground plan, one after another. */
export function cornersOf({ x, z, angle, length, width }: FoundCar): [x: number, z: number][] {
  return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([u, v]) => {
    const along = (u * length) / 2;
    const across = (v * width) / 2;

    return [x + along * Math.cos(angle) - across * Math.sin(angle), z + along * Math.sin(angle) + across * Math.cos(angle)];
  });
}

/**
 * Whether one can get at a car from both ends or from three sides. Strips along walls and banks have the height of a car,
 * too, but they go on and on. `isOpen` tells where the ground is known to be free or to have something on it.
 */
export function standsFree({ x, z, angle, length, width }: FoundCar, clutter: Grid, isOpen: (x: number, z: number) => boolean): boolean {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];

  const isFree = (points: [u: number, v: number][]) => {
    const free = points.filter(([u, v]) => {
      const [px, pz] = [x + u * cos - v * sin, z + u * sin + v * cos];

      return isOpen(px, pz) && clutter.sample(px, pz) < BODY;
    });

    return free.length > points.length / 2;
  };

  const across = [-0.5, 0, 0.5];
  const along = [-1.2, -0.4, 0.4, 1.2];
  const [front, back] = [1, -1].map((side) => isFree(across.map((v) => [side * (length / 2 + 0.7), v])));
  const [right, left] = [1, -1].map((side) => isFree(along.map((u) => [u, side * (width / 2 + 0.6)])));

  return (front && back) || Number(front) + Number(back) + Number(right) + Number(left) > 2;
}

/** Whether two cars stand on the same ground; they do not if a line along one of their sides separates them. */
export function overlaps(a: FoundCar, b: FoundCar): boolean {
  if (Math.hypot(a.x - b.x, a.z - b.z) > (a.length + b.length) / 2 + a.width) {
    return false;
  }

  return [a.angle, a.angle + Math.PI / 2, b.angle, b.angle + Math.PI / 2].every((direction) => {
    const [first, second] = [a, b].map((car) =>
      cornersOf(car).map(([x, z]) => x * Math.cos(direction) + z * Math.sin(direction)),
    );

    return Math.min(Math.max(...first), Math.max(...second)) - Math.max(Math.min(...first), Math.min(...second)) > 0.1;
  });
}

export interface PaintedCar extends FoundCar {
  color: string;
}

/** Clean paints and what they look like in the photographs, sunlit sRGB. */
const PAINTS: [name: string, seen: [number, number, number]][] = [
  ["#f4f2ec", [225, 225, 222]],
  ["#c3c9d1", [175, 180, 185]],
  ["#7d8794", [115, 120, 128]],
  ["#3b4150", [55, 60, 70]],
  ["#d9443a", [165, 60, 50]],
  ["#3c74c4", [60, 95, 150]],
  ["#e8b23c", [200, 165, 70]],
  ["#8a6247", [120, 90, 70]],
];

/** Gives a car the clean paint closest to its photographed roof. `inShade` undoes the blue tint of shadows. */
export function paintCar(car: FoundCar, [r, g, b]: [number, number, number], inShade: boolean): PaintedCar {
  // The shade keeps about 40, 47 and 60 percent of the sRGB values.
  const seen = inShade ? [r / 0.4, g / 0.47, b / 0.6] : [r, g, b];
  const difference = ([, paint]: (typeof PAINTS)[number]) => Math.hypot(...paint.map((value, i) => value - seen[i]));

  return { ...car, color: PAINTS.reduce((best, paint) => (difference(paint) < difference(best) ? paint : best))[0] };
}
