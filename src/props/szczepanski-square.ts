import type { Car, Turned } from "../world/prop-layout.ts";
import { box, column, join, turnedShape } from "./parts.ts";
import type { PropModel } from "./prop-model.ts";

/** What the map pipeline takes for cars: the fountain in front of the Palace of Art and the hedge beside it. */
const NO_CARS = [{ x: -152.3, z: -259.8 }, { x: -149.2, z: -267.4 }];

export const isRealCar = ({ x, z }: Pick<Car, "x" | "z">): boolean => NO_CARS.every((other) => Math.hypot(other.x - x, other.z - z) > 1);

const STONE = "#c4beb4";
const WET_STONE = "#a9a59d";
const WATER = "#5fb0c6";
const SHALLOW = "#7cc3d2";
const BASIN = { radius: 4.5, rim: 0.45, height: 0.46, water: 0.34 };

/** Where the basin is, how far its water reaches, and its outer edge. */
export const BASIN_PLACE = { x: -151.6, z: -258.6, radius: BASIN.radius - BASIN.rim, rim: BASIN.radius + 0.1 };

/** Low round basin with a nozzle in the middle and smaller ones around it. */
function createBasin(): PropModel {
  const { radius, rim, height, water } = BASIN;

  const wall = (sides: number) =>
    turnedShape([[radius, 0], [radius, height - 0.06], [radius - 0.06, height], [radius - rim, height], [radius - rim, 0.1]], STONE, sides);

  const nozzles = Array.from({ length: 8 }, (_, i) => {
    const angle = (i / 8) * Math.PI * 2;

    return column({ bottom: 0.09, top: 0.06, height: water + 0.1 }, WET_STONE, [Math.cos(angle) * 2.7, 0, Math.sin(angle) * 2.7]);
  });

  return {
    geometry: join([
      wall(48),
      column({ bottom: radius - rim + 0.02, height: water, sides: 48 }, WATER),
      column({ bottom: 1.9, height: water + 0.015, sides: 32 }, SHALLOW),
      column({ bottom: 0.95, top: 0.8, height: 0.62, sides: 20 }, STONE),
      column({ bottom: 0.14, top: 0.09, height: 0.85 }, WET_STONE),
      ...nozzles,
    ]),
    collision: join([wall(20), column({ bottom: radius - rim, height: water, sides: 20 }, WATER), column({ bottom: 0.9, height: 0.62, sides: 10 }, STONE)]),
  };
}

const HEDGE = { length: 4.7, height: 2.3, depth: 2.3 };
const LEAVES = ["#5f7a3c", "#6d8746", "#57703a", "#66803f", "#748d4b"];

/** The part of the hedge that was cut out of the scan together with the car. */
function createHedge(): PropModel {
  const { length, height, depth } = HEDGE;
  const width = length / 12;

  return {
    geometry: join(
      Array.from({ length: 12 }, (_, i) =>
        box([width, height, depth - (i % 3) * 0.05], LEAVES[(i * 3) % LEAVES.length], [(i + 0.5) * width - length / 2, 0, 0])),
    ),
    collision: box([length, height, depth], LEAVES[0]),
  };
}

/** Our own models that repair the square. */
export const createRepairs = (): { model: PropModel; at: Turned }[] => [
  { model: createBasin(), at: { x: BASIN_PLACE.x, y: 0.2, z: BASIN_PLACE.z, yaw: 0 } },
  { model: createHedge(), at: { x: -148.5, y: 0.2, z: -264.9, yaw: 0.74 } },
];
