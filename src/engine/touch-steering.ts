/** Mouse pixels per screen pixel; a swipe across a phone turns the pigeon about half way round. */
const SWIPE = { x: 3.4, y: 2.3 };

/**
 * A finger resting this far beside its starting point keeps turning the view, like an arrow key does, so that long
 * turns do not end at the edge of the screen.
 */
const REST = { from: 42, to: 130 };

/** Turns the movement of one finger into steering. */
export class TouchSteering {
  private originX = 0;
  private lastX = 0;
  private lastY = 0;

  begin(x: number, y: number): void {
    this.originX = x;
    this.lastX = x;
    this.lastY = y;
  }

  /** Returns how far the mouse would have moved. */
  move(x: number, y: number): { x: number; y: number } {
    const look = { x: (x - this.lastX) * SWIPE.x, y: (y - this.lastY) * SWIPE.y };
    this.lastX = x;
    this.lastY = y;

    // The starting point follows a finger that goes further, so that turning back works at once.
    this.originX = Math.max(x - REST.to, Math.min(x + REST.to, this.originX));

    return look;
  }

  /** -1 (left) to 1 (right) while the finger rests beside its starting point. */
  get turn(): number {
    const offset = this.lastX - this.originX;
    const strength = Math.min(1, Math.max(0, Math.abs(offset) - REST.from) / (REST.to - REST.from));

    return Math.sign(offset) * strength;
  }
}
