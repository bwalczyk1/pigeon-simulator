/** Longest press in milliseconds that still is a click or a tap. */
const LONGEST_CLICK = 230;

/** Tells a click from a press that is held or dragged. */
export class Press {
  private start = -Infinity;
  private travelled = 0;
  /** Pixels that a click may wobble. */
  private readonly tolerance: number;

  constructor(tolerance: number) {
    this.tolerance = tolerance;
  }

  begin(now: number): void {
    this.start = now;
    this.travelled = 0;
  }

  move(x: number, y: number): void {
    this.travelled += Math.hypot(x, y);
  }

  /** Returns whether the press that ends now was a click. */
  end(now: number): boolean {
    const isClick = now - this.start <= LONGEST_CLICK && this.travelled <= this.tolerance;
    this.start = -Infinity;

    return isClick;
  }
}
