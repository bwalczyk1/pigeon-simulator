import { Vector3 } from "three";
import { RAVEN } from "../pigeon/species.ts";
import type { MapPlan } from "./map-plan.ts";
import { SOPOT } from "./sopot.ts";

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
  courses: [],
  haze: [700, 15000],
  // From the south over the main ridge, as it does before the weather changes.
  wind: { x: -2.5, z: -9 },
  meetingPoints: [],
  food: [],
  litterAt: () => "crumbs",
  createLandmarks: () => [],
  createRepairs: () => [],
  isRealCar: () => true,
};
