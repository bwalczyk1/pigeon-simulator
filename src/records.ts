import { load, save, type Store } from "./storage.ts";

/** Records of the first map keep the name they had when there was only one. */
const KEY = "pigeon-simulator.records";
const FIRST_MAP = "krakow-rynek";

/** Best results of timed rounds on one map, kept in the browser. */
export class Records {
  points: number;
  combo: number;
  private readonly store: Store | null;

  private readonly key: string;

  constructor(store: Store | null, map = FIRST_MAP) {
    this.store = store;
    this.key = map === FIRST_MAP ? KEY : `${KEY}.${map}`;
    ({ points: this.points, combo: this.combo } = load(store, this.key, { points: 0, combo: 0 }));
  }

  /** Returns whether the points are a new record. */
  submit({ points, combo }: { points: number; combo: number }): boolean {
    const isRecord = points > this.points;
    this.points = Math.max(this.points, points);
    this.combo = Math.max(this.combo, combo);
    save(this.store, this.key, { points: this.points, combo: this.combo });

    return isRecord;
  }
}
