import { Vector3 } from "three";
import type { CourseSpot } from "../life/courses.ts";
import { GULL } from "../pigeon/species.ts";
import { WoodenPier } from "../props/pier.ts";
import type { MapPlan } from "./map-plan.ts";

const COURSES: CourseSpot[][] = [];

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
  food: [],
  litterAt: () => "crumbs",
  createLandmarks: (_, shore) => (shore ? shore.info.piers.map((pier) => new WoodenPier(pier, shore)) : []),
  createRepairs: () => [],
  isRealCar: () => true,
};
