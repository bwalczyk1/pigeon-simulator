import { Vector3 } from "three";
import type { CourseSpot } from "../life/courses.ts";
import type { FoodPlace, MealKind } from "../life/meals.ts";
import type { RacePlan } from "../life/race.ts";
import { PIGEON } from "../pigeon/species.ts";
import { CLOTH_HALL_FOOD, CLOTH_HALL_OPENINGS, ClothHall } from "../props/cloth-hall.ts";
import { PASSAGE_OPENINGS, Passages } from "../props/passages.ts";
import { createRepairs, isRealCar } from "../props/szczepanski-square.ts";
import type { Place } from "../world/prop-layout.ts";
import type { MapPlan } from "./map-plan.ts";

/** Pavement in front of the McDonald's restaurants (Szewska 2, Floriańska 55, Grodzka 26), from OpenStreetMap. */
const RESTAURANTS: Place[] = [
  { x: -105, y: 0.77, z: -62.3 },
  { x: 284.2, y: 4.73, z: -340.6 },
  { x: 35, y: 0.4, z: 288.3 },
];
const NEARBY = 30;

/** Above groups of trees in the Planty park, from the first ring to the last one. */
const COURSES: CourseSpot[][] = [
  // North-west, along Podwale and Dunajewskiego streets.
  [[-262, -208], [-252, -230], [-238, -254], [-226, -279], [-208, -300], [-190, -320], [-168, -334], [-146, -342]],
  // South-west, below the university and Franciszkańska street.
  [[-262, 172], [-240, 190], [-216, 208], [-204, 234], [-213, 262], [-234, 284], [-240, 311], [-220, 332], [-196, 344]],
  // South-east, from Sienna street towards Wawel.
  [[404, 108], [380, 124], [356, 141], [334, 158], [312, 174], [292, 192], [272, 212], [254, 234], [238, 257], [226, 283]],
];

/** The Great Pretzel Race. The city behind St. Florian's Gate ends too soon to turn around there, so it turns off before. */
const RACE: RacePlan = {
  // Between the monument and the place of the Christmas tree.
  stage: { x: 54, z: 2, yaw: 1.55 },

  rings: [
    // Across the Cloth Hall and around its northern end.
    [33, 4.6, 2.4, 2.4], [14.85, 4.3, -2.83, 1.95], [-20.35, 4.3, -23.94, 1.95], [-10, 8, -60, 3], [18, 13, -86, 3],
    // Up to the towers of St. Mary's and once around them.
    [58, 22, -68, 3], [86, 34, -40, 3], [101, 43, -8, 3], [113, 48, 15, 3], [131, 50, 4, 3], [140, 48, -18, 3],
    // Down into Floriańska street and along it.
    [140.5, 21, -66, 3], [158, 9.5, -105, 2.6], [184, 8, -157, 2.6], [212, 8, -209, 2.6], [240, 8, -262, 2.6], [269.5, 8, -322, 2.6],
    // Along Pijarska street, below the bridge.
    [278.5, 8.6, -350, 2.8], [252, 7.6, -362.5, 2.6], [221.5, 7, -357, 2.2], [206, 7, -355, 2.2], [174, 9, -350, 2.6],
    // Up from św. Jana street and above the roofs to the Planty park.
    [160, 19, -322, 3], [142, 28, -298, 3], [95, 31, -296, 3], [45, 31, -304, 3], [-12, 30, -318, 3], [-66, 29, -334, 3],
    [-118, 28, -334, 3], [-160, 27, -316, 3], [-182, 24, -282, 3], [-164, 14, -246, 3],
    // Szczepański Square, Szczepańska street and home.
    [-128, 8.5, -200, 2.8], [-79, 8.5, -164, 2.6], [-36, 10, -132, 2.8], [10, 11, -93, 3], [50, 11, -50, 3], [54, 7.4, 2, 2.4],
  ],

  bends: { 2: [[7.5, 4.2, -7.2, 1.6], [-2.8, 4.2, -13.2, 1.6], [-13, 4.2, -19.3, 1.6]] },
  landing: [[55, 7.4, 20, 2], [48, 8, 32, 2], [36, 8, 31, 2], [28, 7, 20, 2], [34, 5, 7, 2], [44, 3.4, 3, 1]],
  // Out of Floriańska street and above the roofs, without going below the bridge.
  shortCut: { from: 15, to: 24, way: [[219, 17, -224, 1.5], [222, 26, -243, 2], [208, 30, -272, 3], [180, 30.5, -296, 3]] },

  snacks: {
    // A cheeseburger in front of Floriańska 55, and a pretzel right before the finish.
    17: { way: [[279, 6.4, -336, 1]], food: [282, 4.84, -340, 0], back: [[281, 6.4, -345, 1]] },
    37: { way: [[49, 6, -44, 1]], food: [46.3, 1.9, -38.4, 0], back: [[47, 6, -30, 1], [51, 7.5, -14, 1]] },
  },
};

const FOOD: FoodPlace[] = [
  ...RESTAURANTS.flatMap((at) => [1, 2, 3].map((): FoodPlace => ({ at, nearest: 0.3, farthest: 3.6, kind: "burger" }))),
  ...CLOTH_HALL_FOOD.map((at, index): FoodPlace => ({ at, nearest: 0.2, farthest: 2.4, kind: index % 2 === 0 ? "pretzel" : "crumbs" })),
];

/** Main Market Square in Kraków, where a pigeon belongs. */
export const KRAKOW: MapPlan = {
  id: "krakow-rynek",
  icon: "🥨",
  title: "Kraków",

  words: {
    greeting: "Pozdrowienia z Krakowa!",
    souvenir: "Pamiątka z Krakowa!",
    champion: "Mistrz Plant!",
    fileName: "golab-krakow",
  },

  species: PIGEON,
  // East side of the square, looking west at the Cloth Hall.
  start: { position: new Vector3(75, 14, 25), yaw: 1.25 },
  tilesToStart: 6,
  openings: [...CLOTH_HALL_OPENINGS, ...PASSAGE_OPENINGS],
  attractions: ["bugler", "procession", "carriages", "skateboard", "christmasMarket"],
  people: ["stroller", "lady", "tourist", "snacker"],
  hasWinter: true,
  exposure: 1.04,
  paving: "slabs",
  courses: COURSES,
  race: RACE,
  meetingPoints: [],
  food: FOOD,

  litterAt: (x, z): MealKind => (RESTAURANTS.some((place) => Math.hypot(place.x - x, place.z - z) < NEARBY) ? "burger" : "crumbs"),

  createLandmarks: ({ square }) => [new ClothHall(), new Passages(square?.pavingAngle ?? 0)],
  createRepairs: () => createRepairs().map(({ model, at }) => ({ model, at, yaw: at.yaw })),
  isRealCar,
};
