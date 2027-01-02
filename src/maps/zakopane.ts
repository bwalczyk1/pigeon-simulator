import { Vector3 } from "three";
import type { CourseSpot } from "../life/courses.ts";
import type { FunicularPlan } from "../life/funicular.ts";
import { RAVEN } from "../pigeon/species.ts";
import { HighlandStalls, inFrontOf, stallFood, type StallPlace } from "../props/highland-stalls.ts";
import type { MapPlan } from "./map-plan.ts";
import { SOPOT } from "./sopot.ts";
import { PISTE } from "./zakopane-piste.ts";

const booths = (goods: StallPlace["goods"], places: [x: number, y: number, z: number, yaw: number][]): StallPlace[] =>
  places.map(([x, y, z, yaw]) => ({ x, y, z, yaw, goods }));

/** In front of walls, where they leave the way free; all of them look at the middle of the street. */
const STALLS: StallPlace[] = [
  // Along Krupówki.
  ...booths("cheese", [
    [97.6, 22.3, 314, 2.41], [173, 26.1, 371.9, -0.76], [245.7, 30.2, 441.3, 2.72], [311, 34.1, 473, -0.73],
    [370.9, 37.2, 541.5, 2.5], [462.8, 41, 586.5, -0.51], [544.4, 44.1, 645.4, 2.63], [621.5, 46.6, 674.7, -0.51],
    [719.9, 50.3, 738.4, 2.81],
  ]),
  ...booths("souvenirs", [
    [134.1, 23.9, 337.9, -0.76], [276.4, 32, 457.4, 2.48], [418, 39.4, 573.6, 2.57], [506.6, 42.7, 622.9, 2.63],
    [597.1, 45.6, 661.9, -0.51], [700, 49.5, 718.8, -0.46],
  ]),
  // At the market below Gubałówka.
  ...booths("cheese", [
    [-94.9, 16.5, 128.5, -0.57], [-130.6, 18, 121.1, 2.57], [11.4, 17.9, 216.7, -1.5], [-19.9, 17.3, 170.6, -0.55],
    [5.2, 19.5, 250.3, 2.01],
  ]),
  ...booths("souvenirs", [
    [-109.1, 17.5, 113.6, -0.57], [-0.7, 17.7, 206, 1.61], [-160.4, 19.7, 84.7, -0.58],
  ]),
  // At the top, beside the upper station.
  ...booths("cheese", [
    [-1157.1, 322.2, -823.7, 0.48], [-1072.8, 320.6, -848.6, 0.48], [-988.4, 319.7, -897.3, 0.43], [-1235.2, 322.9, -768, -2.64],
  ]),
  ...booths("souvenirs", [
    [-1190.5, 322.1, -796.9, -2.66], [-1058.3, 320.5, -855.6, 0.48], [-1026.5, 320.2, -872.6, -1.08],
  ]),
];

/** The line that the funicular has in OpenStreetMap, as far as it lies under the open sky between both stations. */
const FUNICULAR: FunicularPlan = {
  track: [
    [-213, 60.8], [-412, -59.9], [-593.7, -169.6], [-621.2, -187.2], [-645.1, -205.3], [-658.9, -217], [-690.2, -247.8], [-706.9, -263.2], [-724.6, -281],
    [-741.6, -299.3], [-755.9, -316.1], [-778.2, -339], [-820.6, -384.5], [-841.5, -410.2], [-865.7, -445.6], [-944.6, -556.6], [-1100.5, -779],
  ],
  loop: [572, 662],
};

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
  // Above the roofs beside Krupówki, looking at Giewont.
  start: { position: new Vector3(338, 70, 432), yaw: Math.PI - 0.05 },
  tilesToStart: 6,
  openings: [],
  attractions: [],
  people: ["cheeseEater", "lady", "highlander", "tourist", "cheeseEater", "highlandWoman", "stroller", "tourist"],
  season: "winter",
  exposure: 1,
  paving: "grains",
  courses: COURSES,
  funicular: FUNICULAR,
  piste: PISTE,
  // Beside the pond, where the street is widest.
  photos: { x: 641, z: 702, yaw: -1.35 },
  haze: [900, 19000],
  // From the south over the main ridge, as it does before the weather changes.
  wind: { x: -2.5, z: -9 },
  meetingPoints: STALLS.map(inFrontOf),
  food: stallFood(STALLS),
  litterAt: () => "crumbs",
  createLandmarks: () => [new HighlandStalls(STALLS)],
  createRepairs: () => [],
  // Nobody parks where a booth stands.
  isRealCar: ({ x, z }) => STALLS.every((stall) => Math.hypot(stall.x - x, stall.z - z) > 4.5),
};
