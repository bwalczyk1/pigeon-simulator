import type { MealKind } from "./meals.ts";
import type { Trick } from "./skateboard.ts";
import type { SnowTrick } from "./snowboard.ts";
import type { SurfTrick } from "./surfboard.ts";

/** Seconds within which another hit raises the multiplier. */
export const COMBO_TIME = 12;
const HIGHEST_MULTIPLIER = 5;
/** Extra points per metre of height. */
const HEIGHT_BONUS = 2;

export type Target = "bugler" | "lajkonik" | "whiteBear" | "rival" | "carriage" | "christmasTree" | "stall" | "highlandStall" | "funicular" | "kiosk" | "parasol" | "person" | "dirtyPerson" | "swimmer" | "sunbather" | "car" | "monument" | "table" | "ground";

const VALUES: Record<Target, number> = {
  bugler: 1000,
  lajkonik: 1000,
  whiteBear: 1000,
  rival: 150,
  carriage: 70,
  christmasTree: 120,
  stall: 50,
  highlandStall: 60,
  funicular: 120,
  kiosk: 60,
  parasol: 40,
  person: 100,
  dirtyPerson: 50,
  swimmer: 120,
  sunbather: 100,
  car: 30,
  monument: 150,
  table: 40,
  ground: 0,
};

export const NEAR_MISS = 15;
/** For taking off right in front of the hands of a child. */
export const ESCAPE = 30;
/** For leaving the water when a shark is on its way. */
export const SHARK_ESCAPE = 50;
export const MEAL = 5;
/** For every bauble of the Christmas tree that breaks, and for the last one. */
export const BAUBLES = { each: 15, all: 500 };
/** For food out of somebody's hands; corn is only there now and then. */
const THEFT = 80;
const RARE_THEFT: Partial<Record<MealKind, number>> = { corn: 150 };
/** For being in a picture that somebody else has paid for. */
const PHOTOBOMB = 250;
/** What can be done with any board. */
export type AnyTrick = Trick | SurfTrick | SnowTrick;

export const TRICKS: Record<AnyTrick, number> = {
  bench: 40,
  fountain: 40,
  hop: 60,
  down: 20,
  kickflip: 100,
  carriage: 500,
  wave: 50,
  spin: 120,
  slalom: 70,
  under: 90,
  air: 30,
  twist: 80,
  backflip: 110,
  descent: 100,
};
/** A flip counts twice in a row of hits and tricks. */
const STEPS: Partial<Record<AnyTrick, number>> = { kickflip: 2, spin: 2, twist: 2, backflip: 2 };

export interface Award {
  points: number;
  multiplier: number;
}

/** For every ring of an obstacle course, for all of them in time, and for every second left. */
export const COURSE = { ring: 20, finished: 1000, second: 50 };
/** For the first three places of a race. */
export const RACE_PLACES = [2500, 1500, 800];

/** Points of one flight. */
export class Score {
  points = 0;
  hits = 0;
  /** Number of hits in a row. */
  combo = 0;
  longestCombo = 0;
  /** Seconds left to keep the combo. */
  timeLeft = 0;

  get multiplier(): number {
    return Math.min(HIGHEST_MULTIPLIER, Math.max(1, this.combo));
  }

  reset(): void {
    this.points = 0;
    this.hits = 0;
    this.combo = 0;
    this.longestCombo = 0;
    this.timeLeft = 0;
  }

  step(dt: number): void {
    this.timeLeft = Math.max(0, this.timeLeft - dt);

    if (this.timeLeft === 0) {
      this.combo = 0;
    }
  }

  /** Ends the hits in a row; the points stay. */
  breakCombo(): void {
    this.combo = 0;
    this.timeLeft = 0;
  }

  /** Counts something hit from the given height in metres. */
  hit(target: Target, height: number): Award {
    const value = VALUES[target];

    if (value === 0) {
      return { points: 0, multiplier: this.multiplier };
    }

    this.hits++;

    return this.chain(value + Math.round(Math.max(0, height)) * HEIGHT_BONUS);
  }

  /** Counts something done with a board, which belongs to the same row as the hits. */
  trick(trick: AnyTrick): Award {
    return this.chain(TRICKS[trick], STEPS[trick]);
  }

  /** Counts food taken out of somebody's hands, which belongs to the same row, too. */
  steal(kind: MealKind): Award {
    return this.chain(RARE_THEFT[kind] ?? THEFT);
  }

  /** Counts getting into a picture, which is as good as a hit. */
  photobomb(): Award {
    return this.chain(PHOTOBOMB);
  }

  /** Makes the row longer and multiplies the points with it. */
  private chain(value: number, steps = 1): Award {
    this.combo += steps;
    this.longestCombo = Math.max(this.longestCombo, this.combo);
    this.timeLeft = COMBO_TIME;

    return this.add(value, this.multiplier);
  }

  /** Small rewards that do not count for the combo. */
  add(value: number, multiplier = 1): Award {
    const points = value * multiplier;
    this.points += points;

    return { points, multiplier };
  }
}
