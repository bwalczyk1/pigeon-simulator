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
  },

  medium: {
    pixelRatio: 1.5,
    tileDistances: [15, 220],
    streetDistance: 350,
    propDistance: 0.75,
    contourDistance: 60,
    people: 90,
    pigeons: 28,
  },

  high: {
    pixelRatio: 2,
    tileDistances: [45, 320],
    streetDistance: Infinity,
    propDistance: 1,
    contourDistance: 90,
    people: 150,
    pigeons: 44,
  },
};

export interface SettingValues {
  quality: Quality | "auto";
  /** 0 to 1. */
  volume: number;
  /** Factor for mouse and touch steering. */
  sensitivity: number;
  invertY: boolean;
}

const DEFAULTS: SettingValues = { quality: "auto", volume: 0.7, sensitivity: 1, invertY: false };
const KEY = "pigeon-simulator.settings";

type Store = Pick<Storage, "getItem" | "setItem">;

/** The player's choices, kept in the browser. */
export class Settings {
  private values: SettingValues;
  private readonly store: Store | null;
  private readonly listeners: (() => void)[] = [];
  /** Phones get a lighter picture unless the player decides otherwise. */
  private readonly isPhone: boolean;

  constructor(store: Store | null, isPhone: boolean) {
    this.store = store;
    this.isPhone = isPhone;
    this.values = { ...DEFAULTS, ...this.load() };
  }

  get<K extends keyof SettingValues>(key: K): SettingValues[K] {
    return this.values[key];
  }

  set<K extends keyof SettingValues>(key: K, value: SettingValues[K]): void {
    this.values = { ...this.values, [key]: value };

    try {
      this.store?.setItem(KEY, JSON.stringify(this.values));
    } catch {
      // Private windows may refuse to store anything; the choice then holds until the page is closed.
    }

    for (const listener of this.listeners) {
      listener();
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

  onChange(listener: () => void): void {
    this.listeners.push(listener);
  }

  private load(): Partial<SettingValues> {
    try {
      const saved = JSON.parse(this.store?.getItem(KEY) ?? "{}") as Partial<SettingValues>;
      const known = Object.keys(DEFAULTS) as (keyof SettingValues)[];

      // Anything else comes from another version of the game.
      const usable = known.filter((key) => typeof saved[key] === typeof DEFAULTS[key]);
      const values: Partial<SettingValues> = Object.fromEntries(usable.map((key) => [key, saved[key]]));

      return values.quality && !["auto", ...Object.keys(QUALITY)].includes(values.quality)
        ? { ...values, quality: "auto" }
        : values;
    } catch {
      return {};
    }
  }
}

/** Storage of the browser, or null where it is switched off. */
export function browserStore(): Store | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
