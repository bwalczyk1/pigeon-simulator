import { load, save, type Store } from "./storage.ts";

/** Records of the first map keep the name they had when there was only one. */
const KEY = "pigeon-simulator.records";
const FIRST_MAP = "krakow-rynek";

/** Best results on one map, kept in the browser. */
export class Records {
  points: number;
  combo: number;
  /** Seconds of the fastest race, or 0 before the first one. */
  race: number;
  private readonly store: Store | null;

  private readonly key: string;

  constructor(store: Store | null, map = FIRST_MAP) {
    this.store = store;
    this.key = map === FIRST_MAP ? KEY : `${KEY}.${map}`;
    ({ points: this.points, combo: this.combo, race: this.race } = load(store, this.key, { points: 0, combo: 0, race: 0 }));
  }

  /** Returns whether the points are a new record. */
  submit({ points, combo }: { points: number; combo: number }): boolean {
    const isRecord = points > this.points;
    this.points = Math.max(this.points, points);
    this.combo = Math.max(this.combo, combo);
    this.save();

    return isRecord;
  }

  /** The same for the seconds of a race, which count in endless flights, too. */
  submitRace(seconds: number): boolean {
    const isRecord = this.race === 0 || seconds < this.race;
    this.race = isRecord ? seconds : this.race;
    this.save();

    return isRecord;
  }

  private save(): void {
    const { points, combo, race } = this;
    save(this.store, this.key, { points, combo, race });
  }
}
