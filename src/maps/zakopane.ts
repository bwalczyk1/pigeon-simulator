import { Vector3 } from "three";
import type { CourseSpot } from "../life/courses.ts";
import { RAVEN } from "../pigeon/species.ts";
import type { MapPlan } from "./map-plan.ts";
import { SOPOT } from "./sopot.ts";

const COURSES: CourseSpot[][] = [
  // Down the slope above the rails of the funicular, between the trees, where the cars pass below the rings.
  [
    [-1051, -708, 9], [-1030, -678, 9], [-1008, -647, 9], [-987, -617, 9], [-966, -587, 9], [-945, -557, 9], [-923, -526, 9], [-901, -495, 9], [-880, -466, 9],
    [-859, -436, 9], [-837, -406, 9], [-814, -377, 9], [-788, -350, 9], [-763, -324, 9], [-737, -297, 9], [-712, -270, 9], [-686, -244, 9],
  ],
  // Along the slope above the forest, where the wind carries.
  [[-860, -420], [-838, -448], [-815, -476], [-793, -504], [-769, -532], [-745, -559], [-722, -586], [-697, -612], [-671, -636], [-644, -661], [-617, -685], [-590, -708]],
  // Above Krupówki, up the street.
  [[181, 387], [208, 410], [237, 432], [267, 452], [297, 472], [326, 493], [354, 516], [382, 538], [410, 561], [440, 581], [472, 598], [503, 615]],
];

/** Krupówki street in Zakopane and the slope of Gubałówka, where a raven belongs. */
export const ZAKOPANE: MapPlan = {
  id: "zakopane",
  icon: "⛰️",
  title: "Zakopane",
  unlock: { map: SOPOT.id, points: 3000 },

  words: {
    place: "w Zakopanem",
    greeting: "Pozdrowienia z Zakopanego!",
    souvenir: "Pamiątka spod Giewontu!",
    champion: "Mistrz halnego!",
    fileName: "kruk-zakopane",
    wind: "Halny niesie wzdłuż stoku. Szybujesz bez machania",
  },

  species: RAVEN,
  // Above the middle of Krupówki, looking at Giewont.
  start: { position: new Vector3(330, 60, 480), yaw: Math.PI - 0.27 },
  tilesToStart: 6,
  openings: [],
  attractions: [],
  people: ["stroller", "lady", "tourist", "tourist", "snacker"],
  hasWinter: false,
  exposure: 1,
  paving: "grains",
  courses: COURSES,
  haze: [900, 19000],
  // From the south over the main ridge, as it does before the weather changes.
  wind: { x: -2.5, z: -9 },
  meetingPoints: [],
  food: [],
  litterAt: () => "crumbs",
  createLandmarks: () => [],
  createRepairs: () => [],
  isRealCar: () => true,
};
