import { Vector3 } from "three";
import type { CourseSpot } from "../life/courses.ts";
import type { FoodPlace, MealKind } from "../life/meals.ts";
import { PIGEON } from "../pigeon/species.ts";
import { CLOTH_HALL_FOOD, CLOTH_HALL_OPENINGS, ClothHall } from "../props/cloth-hall.ts";
import { PASSAGE_OPENINGS, Passages } from "../props/passages.ts";
import { createRepairs, isRealCar } from "../props/szczepanski-square.ts";
import type { Place } from "../world/prop-layout.ts";
import { PRETZEL_RACE } from "./krakow-race.ts";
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
    place: "w Krakowie",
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
  season: "choice",
  exposure: 1.04,
  paving: "slabs",
  courses: COURSES,
  race: PRETZEL_RACE,
  meetingPoints: [],
  food: FOOD,

  litterAt: (x, z): MealKind => (RESTAURANTS.some((place) => Math.hypot(place.x - x, place.z - z) < NEARBY) ? "burger" : "crumbs"),

  createLandmarks: ({ square }) => [new ClothHall(), new Passages(square?.pavingAngle ?? 0)],
  createRepairs: () => createRepairs().map(({ model, at }) => ({ model, at, yaw: at.yaw })),
  isRealCar,
};
