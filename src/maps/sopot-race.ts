import { MathUtils } from "three";
import type { Entrant, RacePlan } from "../life/race.ts";

const { clamp, lerp } = MathUtils;

const RIVALS: Entrant[] = [
  // Nobody glides better, but beating the wings is for others.
  { id: "kapitan", color: "#2f56b0", hat: "captain", feathers: "#ffffff", pace: (share) => lerp(0.95, 1.18, clamp((share - 0.72) / 0.05, 0, 1)), reaction: 0.2 },
  {
    id: "frytka",
    color: "#ffc21f",
    hat: "chips",
    feathers: "#fff4dc",
    pace: () => 1.11,
    reaction: 0.1,

    detours: [
      // Above the pier instead of below it, where the ice cream is sold, and to the chips right before the finish.
      { from: 4, to: 9, way: [[137.2, 6.5, -69.3, 0.8], [145, 7.8, -79.6, 0.6], [164.3, 5.6, -94, 0.6], [176.7, 4.7, -100.5, 0.4], [187.2, 3.31, -104.5, 0], [199.7, 6, -120.4, 0.6], [210.9, 5.5, -136.6, 1]], meal: 4 },
      { from: 30, to: 31, way: [[-44, 11, 13, 1], [-12, 6, 21, 1], [-1, 3.31, 13.5, 0], [4, 6.5, 4, 1], [-9, 9, 4, 1]], meal: 2 },
    ],
  },
  { id: "surfer", color: "#22b8a7", hat: "shades", feathers: "#ffffff", pace: () => 1.05, reaction: 0.15, skims: true },
  // Never makes a mistake.
  { id: "bosman", color: "#d8402f", hat: "sailor", feathers: "#e3e7ee", pace: () => 0.94, reaction: 0.35, isWary: true },
  {
    id: "turystka",
    color: "#ef6fae",
    hat: "straw",
    feathers: "#f1e6dc",
    pace: (share) => (share < 0.43 ? 1 : 1.2),
    reaction: 0.5,
    // Out of the marina and on towards the open sea.
    detours: [{ from: 14, to: 15, way: [[440, 6, -92, 2], [492, 7, -92, 2], [512, 8, -122, 2], [482, 8, -156, 2], [436, 7, -164, 2]], topic: "lost" }],
  },
];

/** The Great Race for the Golden Chip, a little harder than the one of the pigeons. */
export const CHIP_RACE: RacePlan = {
  // On the wide part of the pier, looking along it.
  stage: { x: -20, z: 10, yaw: -1.02 },

  rings: [
    // Beside the pier, above the waves near the beach.
    [34.7, 5.6, -6.8, 2.4], [71.4, 3.4, -27.4, 2.2], [109.2, 3, -42.2, 2.2], [125.1, 2.1, -60.2, 1.8],
    // Below it, between the piles, out on the other side and back across the deck.
    [137.3, 1.5, -78.7, 1.25], [159.5, 1.5, -92.3, 1.25], [181.7, 1.5, -105.8, 1.25], [207.3, 1.5, -121.5, 1.25], [226.2, 2.1, -144.1, 1.8],
    [255.9, 9, -157, 2.4], [289.7, 7, -155.3, 2.4],
    // Through the marina.
    [300, 6, -95, 2.4], [350, 6, -78, 2.4], [414, 5.4, -104, 2.4], [412, 5.4, -156, 2.4], [378, 8.4, -206, 2.4], [335, 6, -240, 2.4],
    // Across the open sea, where the sharks are.
    [262, 3.6, -232, 2.4], [190, 3.4, -222, 2.4], [118, 3.4, -212, 2.4], [46, 3.4, -202, 2.4], [-20, 3.6, -194, 2.4], [-66, 5, -188, 2.4],
    // Up with the wind above the beach, past the Grand Hotel and home.
    [-94, 11, -176, 2.6], [-126, 18, -158, 2.6], [-165, 25, -132, 2.6], [-196, 28, -98, 2.6], [-186, 27, -62, 2.6], [-140, 22, -28, 2.6],
    [-82, 20, -4, 2.6], [-20, 9.6, 10, 2.4],
  ],

  // In the very middle between the piles.
  bends: { 4: [[131.2, 1.95, -69.5, 0.8]], 5: [[144.1, 1.5, -82.9, 0.8]], 7: [[199.6, 1.5, -116.8, 0.8]], 8: [[216.7, 1.8, -132.8, 0.8]] },
  landing: [[8, 10, 14, 2], [26, 10, 4, 2], [22, 9, -14, 2], [0, 8, -18, 2], [-18, 6.5, -10, 2], [-26, 5, 2, 1]],
  rivals: RIVALS,
  cruise: 13.2,
  patience: 0.92,
  sharks: [[226, -227], [154, -217], [82, -207]],
  finish: "lifebuoy",
  words: { name: "🍟 Wielki Wyścig o Złotą Frytkę", victory: ["Złota Frytka jest twoja!", "Król Bałtyku!"] },
};
