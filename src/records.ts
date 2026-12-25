import { load, save, type Store } from "./storage.ts";

const KEY = "pigeon-simulator.records";

/** Best results of timed rounds, kept in the browser. */
export class Records {
  points: number;
  combo: number;
  private readonly store: Store | null;

  constructor(store: Store | null) {
    this.store = store;
    ({ points: this.points, combo: this.combo } = load(store, KEY, { points: 0, combo: 0 }));
  }

  /** Returns whether the points are a new record. */
  submit({ points, combo }: { points: number; combo: number }): boolean {
    const isRecord = points > this.points;
    this.points = Math.max(this.points, points);
    this.combo = Math.max(this.combo, combo);
    save(this.store, KEY, { points: this.points, combo: this.combo });

    return isRecord;
  }
}
