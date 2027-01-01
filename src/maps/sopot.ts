import { Vector3 } from "three";
import type { CourseSpot } from "../life/courses.ts";
import { GULL } from "../pigeon/species.ts";
import { Beach, kioskFood, type KioskPlace } from "../props/beach.ts";
import { isWithin, WoodenPier } from "../props/pier.ts";
import { type TownPlan, TownProps } from "../props/town.ts";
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
  // From Krzywy Domek along Monciak, over the squares to the lighthouse.
  [[-338, 272], [-308, 257], [-279, 239], [-254, 212], [-228, 186], [-205, 159], [-173, 146], [-146, 137], [-122, 121], [-98, 107]],
];

const DECK = 3.1;

/** All of them stand beside the way and look at it. */
const KIOSKS: KioskPlace[] = [
  // In the wider parts of the pier and on the wooden square in front of it.
  { x: 96.6, y: DECK, z: -67.6, yaw: 0.55, treat: "waffle" },
  { x: 189.8, y: DECK, z: -101.2, yaw: 0.55 + Math.PI, treat: "iceCream" },
  { x: 2, y: DECK, z: 17.6, yaw: 0.52 + Math.PI, treat: "fries" },
  // On Monciak, from the upper end down to the sea.
  { x: -371.5, y: 3.7, z: 278.5, yaw: 0.85, treat: "waffle" },
  { x: -330.3, y: 3.4, z: 274.3, yaw: 2.43, treat: "fries" },
  { x: -286.5, y: 3.17, z: 238, yaw: 0.3, treat: "iceCream" },
  // On Plac Przyjaciół Sopotu, Plac Zdrojowy and Skwer Kuracyjny.
  { x: -235.5, y: 3, z: 176.5, yaw: 1.37, treat: "fries" },
  { x: -150.3, y: 2.9, z: 144.5, yaw: 2.68, treat: "waffle" },
  { x: -109, y: 2.7, z: 48.5, yaw: 0.58, treat: "iceCream" },
];

/** An accordion near Krzywy Domek, Neptune on Plac Przyjaciół Sopotu, and concerts in front of the old shell. */
const TOWN: TownPlan = {
  musician: { x: -319.5, y: 3.29, z: 257.5, yaw: -2.9 },
  statue: { x: -219, y: 3.05, z: 168, yaw: -1.9 },
  stage: { x: -173.8, y: 3, z: 35.6, yaw: -1.912 },
};

/** People stroll all along the pier and Monciak, and some of them stop at a booth. */
const STROLL = [
  ...Array.from({ length: 24 }, (_, i) => ({ x: 14 + i * 12, z: -5 - i * 7.32 })),
  ...([[-416, 313], [-388, 299], [-366, 288], [-351, 280], [-321, 264], [-306, 256], [-292, 248], [-278, 236], [-262, 216], [-240, 196], [-214, 170], [-190, 150], [-165, 146], [-138, 136], [-124, 122]] as const)
    .map(([x, z]) => ({ x, z })),
];

/** The pier and the beach of Sopot, where a gull belongs. */
export const SOPOT: MapPlan = {
  id: "sopot-molo",
  icon: "🌊",
  title: "Sopot",
  unlock: { map: KRAKOW.id, points: 3000 },

  words: {
    greeting: "Pozdrowienia z Sopotu!",
    souvenir: "Pamiątka z Sopotu!",
    champion: "Mistrz plaży!",
    fileName: "mewa-sopot",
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
  town: TOWN,
  // A good way out at sea, where no tiles are.
  area: { minX: -498, maxX: 640, minZ: -520, maxZ: 404 },
  meetingPoints: [...STROLL, ...KIOSKS, TOWN.musician, TOWN.statue],
  food: kioskFood(KIOSKS),
  litterAt: () => "crumbs",

  createLandmarks(_, shore) {
    if (!shore) {
      return [];
    }

    const { piers } = shore.info;
    const isFree = (x: number, z: number) => piers.every(({ outline }) => !isWithin([x, z], outline) && outline.every(([px, pz]) => Math.hypot(px - x, pz - z) > 5));

    return [...piers.map((pier) => new WoodenPier(pier, shore, KIOSKS)), new Beach(shore, KIOSKS, isFree), new TownProps(TOWN)];
  },

  createRepairs: () => [],
  isRealCar: () => true,
};
