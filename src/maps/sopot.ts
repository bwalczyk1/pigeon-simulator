import { Vector3 } from "three";
import type { CourseSpot } from "../life/courses.ts";
import { GULL } from "../pigeon/species.ts";
import { Beach, kioskFood, type KioskPlace } from "../props/beach.ts";
import { isWithin, WoodenPier } from "../props/pier.ts";
import type { MapPlan } from "./map-plan.ts";

const COURSES: CourseSpot[][] = [];

/** In the wider parts of the pier and on the wooden square in front of it; all of them look at the way in the middle. */
const KIOSKS: KioskPlace[] = [
  { x: 96.6, z: -67.6, yaw: 0.55, treat: "waffle" },
  { x: 189.8, z: -101.2, yaw: 0.55 + Math.PI, treat: "iceCream" },
  { x: 2, z: 17.6, yaw: 0.52 + Math.PI, treat: "fries" },
];
const DECK = 3.1;

/** The pier and the beach of Sopot, where a gull belongs. */
export const SOPOT: MapPlan = {
  id: "sopot-molo",
  icon: "🌊",
  title: "Sopot",
  species: GULL,
  // Above the square in front of the pier, looking along it at the sea.
  start: { position: new Vector3(-75, 17, 62), yaw: -1.02 },
  openings: [],
  attractions: ["surfboard"],
  people: ["waffleEater", "lady", "iceCreamEater", "tourist", "friesEater", "stroller"],
  hasWinter: false,
  paving: "grains",
  courses: COURSES,
  // A good way out at sea, where no tiles are.
  area: { minX: -498, maxX: 640, minZ: -520, maxZ: 404 },
  meetingPoints: KIOSKS,
  food: kioskFood(KIOSKS, DECK),
  litterAt: () => "crumbs",

  createLandmarks(_, shore) {
    if (!shore) {
      return [];
    }

    const { piers } = shore.info;
    const isFree = (x: number, z: number) => piers.every(({ outline }) => !isWithin([x, z], outline) && outline.every(([px, pz]) => Math.hypot(px - x, pz - z) > 5));

    return [...piers.map((pier) => new WoodenPier(pier, shore, KIOSKS)), new Beach(shore, KIOSKS, isFree)];
  },

  createRepairs: () => [],
  isRealCar: () => true,
};
