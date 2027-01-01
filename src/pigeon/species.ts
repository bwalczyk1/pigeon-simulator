import { Color } from "three";
import { TUNING, type Tuning } from "./tuning.ts";

/** Colours and proportions of a bird. All lengths are those of a bird as large as the pigeon. */
export interface BirdLook {
  colors: Record<"back" | "belly" | "head" | "wingEdge" | "tailEnd" | "beak" | "cere" | "feet" | "eyeWhite" | "iris" | "pupil", Color>;
  /** Half axes of the torso; it tapers towards the tail. */
  torso: { front: number; back: number; width: number; top: number; bottom: number };
  /** Rings of colour around the neck, from the bottom up; the head begins above the last one. */
  collar: [upTo: number, color: Color][];
  neck: { bottom: number; top: number };
  skull: number;
  beak: { length: number; radius: number; droop: number };
  /** Red dot near the end of the beak. */
  hasSpot: boolean;
  /** Length of its middle feathers compared with those of the pigeon, and the share by which each further out is shorter. */
  tail?: { length: number; wedge: number };
  wing: {
    length: number;
    chord: number;
    /** How much narrower the tip is than the arm. */
    taper: number;
    /** Metres that the folded wing reaches along the body. */
    folded: number;
    feathers: number;
    /** `s` runs from the shoulder to the tip and `c` from the leading to the trailing edge, both from 0 to 1. */
    colorAt(s: number, c: number): Color;
  };
}

export interface Species {
  id: "pigeon" | "gull" | "raven";
  /** Compared with the pigeon. */
  size: number;
  /** Takes food out of hands instead of waiting until something falls down. */
  isThief: boolean;
  tuning: Tuning;
  look: BirdLook;
}

const PIGEON_WING = { wing: new Color("#aebbd1"), edge: new Color("#66749a"), bar: new Color("#353b52") };
const BACK = new Color("#8b9ab8");

export const PIGEON: Species = {
  id: "pigeon",
  size: 1,
  isThief: false,
  tuning: TUNING,

  look: {
    colors: {
      back: BACK,
      belly: new Color("#c9d2e2"),
      head: new Color("#6d7da0"),
      wingEdge: PIGEON_WING.edge,
      tailEnd: PIGEON_WING.bar,
      beak: new Color("#4b4d5e"),
      cere: new Color("#f6f3ee"),
      feet: new Color("#f4745c"),
      eyeWhite: new Color("#ffffff"),
      iris: new Color("#ff9d2b"),
      pupil: new Color("#1d1d28"),
    },

    torso: { front: 0.1, back: 0.15, width: 0.082, top: 0.07, bottom: 0.078 },
    collar: [[0.012, BACK], [0.034, new Color("#8f5cc2")], [0.062, new Color("#35b091")]],
    neck: { bottom: 0.066, top: 0.044 },
    skull: 0.06,
    beak: { length: 0.055, radius: 0.017, droop: 0.22 },
    hasSpot: false,

    wing: {
      length: 0.31,
      chord: 0.155,
      taper: 0.62,
      folded: 0.265,
      feathers: 7,

      colorAt(s, c) {
        if (s < 0.72 && ((c > 0.38 && c < 0.5) || (c > 0.62 && c < 0.74))) {
          return PIGEON_WING.bar;
        }

        return s > 0.86 || c > 0.88 ? PIGEON_WING.edge : PIGEON_WING.wing;
      },
    },
  },
};

const WHITE = new Color("#ffffff");
const GULL_WING = { mantle: new Color("#a9b8cb"), tip: new Color("#2a2d38") };

/** Herring gull: larger, white, with long grey wings that end black, made for gliding along a coast. */
export const GULL: Species = {
  id: "gull",
  size: 1.45,
  isThief: true,

  tuning: {
    ...TUNING,
    radius: TUNING.radius * 1.45,

    flight: {
      ...TUNING.flight,
      stallSpeed: 5.2,
      flapTopSpeed: 16,
      flapThrust: 11.5,
      drag: 0.0042,
      inducedDrag: 36,
      turnRate: 2.35,
      rollPerTurn: 0.5,
    },

    takeoff: { ...TUNING.takeoff, up: 5 },
    ground: { ...TUNING.ground, walkSpeed: 1.05, runSpeed: 2.6, stepHeight: 0.2 },
  },

  look: {
    colors: {
      // The grey of the wings goes on over the back.
      back: GULL_WING.mantle,
      belly: WHITE,
      head: WHITE,
      wingEdge: new Color("#f3f6f9"),
      tailEnd: WHITE,
      beak: new Color("#f7c23c"),
      cere: new Color("#f7c23c"),
      feet: new Color("#f2a3a0"),
      eyeWhite: WHITE,
      iris: new Color("#f6e37a"),
      pupil: new Color("#1d1d28"),
    },

    torso: { front: 0.1, back: 0.165, width: 0.074, top: 0.064, bottom: 0.074 },
    collar: [],
    neck: { bottom: 0.062, top: 0.046 },
    skull: 0.055,
    beak: { length: 0.078, radius: 0.0175, droop: 0.16 },
    hasSpot: true,

    wing: {
      length: 0.46,
      chord: 0.135,
      taper: 0.7,
      folded: 0.325,
      feathers: 9,

      colorAt(s, c) {
        if (s > 0.8) {
          // White mirrors in the black tip.
          return s > 0.955 || (s > 0.86 && s < 0.9 && c > 0.35 && c < 0.7) ? WHITE : GULL_WING.tip;
        }

        return c > 0.84 ? WHITE : GULL_WING.mantle;
      },
    },
  },
};

const RAVEN_WING = { wing: new Color("#343b54"), sheen: new Color("#4f6396"), tip: new Color("#20243a") };

/** Common raven: the largest of them, black with a blue sheen, at home where the wind rises along a slope. */
export const RAVEN: Species = {
  id: "raven",
  size: 1.6,
  isThief: true,

  tuning: {
    ...TUNING,
    radius: TUNING.radius * 1.6,

    flight: {
      ...TUNING.flight,
      stallSpeed: 5.3,
      flapTopSpeed: 17,
      flapThrust: 13,
      drag: 0.0044,
      inducedDrag: 40,
      // Nobody its size is as agile.
      turnRate: 2.6,
      rollPerTurn: 0.5,
    },

    takeoff: { ...TUNING.takeoff, up: 5.2 },
    ground: { ...TUNING.ground, walkSpeed: 1.1, runSpeed: 2.8, stepHeight: 0.22 },
    // A little above the highest mountain of its map.
    bounds: { ...TUNING.bounds, ceiling: 440 },
  },

  look: {
    colors: {
      back: RAVEN_WING.wing,
      belly: new Color("#2a2f45"),
      head: new Color("#2f3650"),
      wingEdge: RAVEN_WING.tip,
      tailEnd: RAVEN_WING.sheen,
      beak: new Color("#1f212c"),
      cere: new Color("#262a3b"),
      feet: new Color("#2b2c36"),
      eyeWhite: new Color("#ffffff"),
      iris: new Color("#8a5a33"),
      pupil: new Color("#14141c"),
    },

    torso: { front: 0.1, back: 0.16, width: 0.078, top: 0.066, bottom: 0.078 },
    // The throat glows blue and violet in the sun.
    collar: [[0.02, RAVEN_WING.wing], [0.046, RAVEN_WING.sheen], [0.066, new Color("#4a4378")]],
    neck: { bottom: 0.069, top: 0.051 },
    skull: 0.058,
    beak: { length: 0.085, radius: 0.0235, droop: 0.2 },
    hasSpot: false,
    tail: { length: 1.35, wedge: 0.17 },

    wing: {
      length: 0.43,
      chord: 0.17,
      taper: 0.5,
      folded: 0.33,
      feathers: 8,

      colorAt(s, c) {
        if (s > 0.9 || c > 0.9) {
          return RAVEN_WING.tip;
        }

        return c > 0.3 && c < 0.55 ? RAVEN_WING.sheen : RAVEN_WING.wing;
      },
    },
  },
};
