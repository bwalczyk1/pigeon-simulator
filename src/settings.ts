import { load, save, type Store } from "./storage.ts";

export type Quality = "low" | "medium" | "high";

/** What a level of quality means for the picture. */
export interface QualityLevel {
  /** Highest number of drawn pixels per screen pixel. */
  pixelRatio: number;
  /** Distances up to which tiles have full and half-size textures. */
  tileDistances: [full: number, half: number];
  /** Streets further away than this are not loaded. */
  streetDistance: number;
  /** Share of the usual distance at which our own models disappear, and the reach of their contours. */
  propDistance: number;
  contourDistance: number;
  people: number;
  pigeons: number;
  /** Snowflakes in the air. */
  flakes: number;
}

export const QUALITY: Record<Quality, QualityLevel> = {
  low: {
    pixelRatio: 1.35,
    tileDistances: [-Infinity, 110],
    streetDistance: 190,
    propDistance: 0.5,
    contourDistance: 35,
    people: 45,
    pigeons: 16,
    flakes: 1300,
  },

  medium: {
    pixelRatio: 1.5,
    tileDistances: [15, 220],
    streetDistance: 350,
    propDistance: 0.75,
    contourDistance: 60,
    people: 90,
    pigeons: 28,
    flakes: 3000,
  },

  high: {
    pixelRatio: 2,
    tileDistances: [45, 320],
    streetDistance: Infinity,
    propDistance: 1,
    contourDistance: 90,
    people: 150,
    pigeons: 44,
    flakes: 6000,
  },
};

export interface SettingValues {
  quality: Quality | "auto";
  /** 0 to 1. */
  volume: number;
  muted: boolean;
  /** Factor for mouse and touch steering. */
  sensitivity: number;
  invertY: boolean;
  /** Winter evening with the Christmas market instead of the day of the photographs. */
  christmas: boolean;
  /** Id of the map that was played last. */
  map: string;
}

const DEFAULTS: SettingValues = { quality: "auto", volume: 0.7, muted: false, sensitivity: 1, invertY: false, christmas: true, map: "" };
const KEY = "pigeon-simulator.settings";

/** The player's choices, kept in the browser. */
export class Settings {
  private values: SettingValues;
  private readonly store: Store | null;
  private readonly listeners: ((key: keyof SettingValues) => void)[] = [];
  /** Phones get a lighter picture unless the player decides otherwise. */
  private readonly isPhone: boolean;

  constructor(store: Store | null, isPhone: boolean) {
    this.store = store;
    this.isPhone = isPhone;
    this.values = load(store, KEY, DEFAULTS);

    if (this.values.quality !== "auto" && !(this.values.quality in QUALITY)) {
      this.values.quality = "auto";
    }
  }

  get<K extends keyof SettingValues>(key: K): SettingValues[K] {
    return this.values[key];
  }

  set<K extends keyof SettingValues>(key: K, value: SettingValues[K]): void {
    this.values = { ...this.values, [key]: value };
    save(this.store, KEY, this.values);

    for (const listener of this.listeners) {
      listener(key);
    }
  }

  get quality(): Quality {
    const { quality } = this.values;

    if (quality !== "auto") {
      return quality;
    }

    return this.isPhone ? "low" : "high";
  }

  get level(): QualityLevel {
    return QUALITY[this.quality];
  }

  onChange(listener: (key: keyof SettingValues) => void): void {
    this.listeners.push(listener);
  }
}
