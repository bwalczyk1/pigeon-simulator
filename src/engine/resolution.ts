/** Frames that one decision is based on. */
const WINDOW = 90;
/** Slower frames than this in seconds make the picture coarser. */
const SLOW = 1 / 44;
const STEP = 0.84;
const LOWEST = 0.58;
/** A coarser picture has to save at least this share of the time, or something else is the limit. */
const WORTH_IT = 0.93;

/** Lowers the resolution on devices that cannot keep up, and leaves it alone where that does not help. */
export class Resolution {
  /** Share of the full resolution, for both width and height. */
  scale = 1;
  private times: number[] = [];
  private slowWindows = 0;
  private before: { scale: number; time: number } | null = null;
  private settled = false;

  reset(): void {
    this.scale = 1;
    this.times = [];
    this.slowWindows = 0;
    this.before = null;
    this.settled = false;
  }

  /** Call once per frame while playing. Returns whether `scale` changed. */
  update(frameDt: number): boolean {
    if (this.settled) {
      return false;
    }

    this.times.push(frameDt);

    if (this.times.length < WINDOW) {
      return false;
    }

    // The middle one, because single long frames come from loading.
    const time = this.times.sort((a, b) => a - b)[WINDOW / 2];
    this.times = [];

    if (this.before && time > this.before.time * WORTH_IT) {
      this.scale = this.before.scale;
      this.settled = true;

      return true;
    }

    this.before = null;
    this.slowWindows = time > SLOW ? this.slowWindows + 1 : 0;

    if (this.slowWindows < 2 || this.scale <= LOWEST) {
      return false;
    }

    this.before = { scale: this.scale, time };
    this.scale = Math.max(LOWEST, this.scale * STEP);
    this.slowWindows = 1;

    return true;
  }
}
