import { Vector3 } from "three";
import type { CourseSpot } from "../life/courses.ts";
import { GULL } from "../pigeon/species.ts";
import { Beach, kioskFood, type KioskPlace } from "../props/beach.ts";
import { isWithin, WoodenPier } from "../props/pier.ts";
import { KRAKOW } from "./krakow.ts";
import type { MapPlan } from "./map-plan.ts";
import { CHIP_RACE } from "./sopot-race.ts";

const COURSES: CourseSpot[][] = [
  // South along the beach, where the wind carries.
  [[34, -8], [62, 14], [86, 42], [98, 76], [105, 111], [110, 146], [117, 181], [128, 215], [141, 248]],
  // North along the beach, past the Grand Hotel.
  [[-52, -118], [-73, -150], [-96, -182], [-119, -214], [-141, -246], [-160, -280], [-178, -313], [-196, -346]],
  // Above the pier, around the marina and along its breakwater.
  [
    [122, -73], [150, -91], [180, -109], [210, -127], [240, -146], [270, -164], [300, -184], [331, -203], [362, -217],
    [391, -219], [414, -200], [430, -172], [445, -143], [460, -114], [472, -84], [477, -52],
  ],
];

/** In the wider parts of the pier and on the wooden square in front of it; all of them look at the way in the middle. */
const KIOSKS: KioskPlace[] = [
  { x: 96.6, z: -67.6, yaw: 0.55, treat: "waffle" },
  { x: 189.8, z: -101.2, yaw: 0.55 + Math.PI, treat: "iceCream" },
  { x: 2, z: 17.6, yaw: 0.52 + Math.PI, treat: "fries" },
];
const DECK = 3.1;

/** People stroll all along the pier, and some of them stop at a booth. */
const STROLL = Array.from({ length: 24 }, (_, i) => ({ x: 14 + i * 12, z: -5 - i * 7.32 }));

/** The pier and the beach of Sopot, where a gull belongs. */
export const SOPOT: MapPlan = {
  id: "sopot-molo",
  icon: "🌊",
  title: "Sopot",
  unlock: { map: KRAKOW.id, points: 3000 },

  words: {
    place: "w Sopocie",
    greeting: "Pozdrowienia z Sopotu!",
    souvenir: "Pamiątka z Sopotu!",
    champion: "Mistrz plaży!",
    fileName: "mewa-sopot",
    wind: "Wiatr znad morza niesie. Nad plażą szybujesz bez machania",
  },

  species: GULL,
  // Above the square in front of the pier, looking along it at the sea.
  start: { position: new Vector3(-75, 17, 62), yaw: -1.02 },
  // These are half as long and wide as those of Kraków.
  tilesToStart: 16,
  openings: [],
  attractions: ["surfboard", "sharks", "cornSeller", "bathers"],
  people: ["waffleEater", "lady", "iceCreamEater", "tourist", "friesEater", "stroller"],
  hasWinter: false,
  exposure: 0.86,
  paving: "grains",
  courses: COURSES,
  race: CHIP_RACE,
  // A good way out at sea, where no tiles are.
  area: { minX: -498, maxX: 640, minZ: -520, maxZ: 404 },
  meetingPoints: [...STROLL, ...KIOSKS],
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
