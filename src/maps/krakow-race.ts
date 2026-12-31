import { MathUtils } from "three";
import type { Entrant, RacePlan } from "../life/race.ts";

const { clamp, lerp } = MathUtils;

const RIVALS: Entrant[] = [
  // Nobody is faster at the start, and nobody more tired at the end.
  { id: "turbo", scarf: "#e8413c", feathers: "#ffffff", pace: (share) => lerp(1.16, 0.92, clamp((share - 0.3) / 0.35, 0, 1)), reaction: 0.05 },
  {
    id: "cwaniak",
    scarf: "#9b4fd0",
    feathers: "#b9bccb",
    pace: () => 0.92,
    reaction: 0.3,
    // Out of Floriańska street and above the roofs, without going below the bridge.
    detours: [{ from: 15, to: 24, way: [[219, 17, -224, 1.5], [222, 26, -243, 2], [208, 30, -272, 3], [180, 30.5, -296, 3]], topic: "shortCut" }],
  },
  {
    id: "lasuch",
    scarf: "#ff9d2b",
    feathers: "#e6cdbb",
    // Would win easily if there was nothing to eat.
    pace: () => 1.08,
    reaction: 0.25,

    detours: [
      // A cheeseburger in front of Floriańska 55, and a pretzel right before the finish.
      { from: 17, to: 18, way: [[279, 6.4, -336, 1], [282, 4.84, -340, 0], [281, 6.4, -345, 1]], meal: 1 },
      { from: 37, to: 38, way: [[49, 6, -44, 1], [46.3, 1.9, -38.4, 0], [47, 6, -30, 1], [51, 7.5, -14, 1]], meal: 1 },
    ],
  },
  { id: "zenek", scarf: "#3f8fd2", feathers: "#d6dae6", pace: () => 0.89, reaction: 0.4 },
  // Takes it easy until the last third.
  { id: "krysia", scarf: "#45b35c", feathers: "#f3ead8", pace: (share) => lerp(0.87, 1.09, clamp((share - 0.55) / 0.2, 0, 1)), reaction: 0.6 },
];

/** The Great Pretzel Race. The city behind St. Florian's Gate ends too soon to turn around there, so it turns off before. */
export const PRETZEL_RACE: RacePlan = {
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
  rivals: RIVALS,
  cruise: 13.4,
  patience: 0.88,
  finish: "pretzel",
  words: { name: "🥨 Wielki Wyścig o Obwarzanka", victory: ["Obwarzanek jest twój!", "Najszybsze skrzydła w mieście!"] },
};
