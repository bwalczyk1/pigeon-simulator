/** Length of a round in seconds. */
export const ROUND_TIME = 180;

export type RoundKind = "timed" | "free";

/** Time left in a round; free flights never end. */
export class Round {
  kind: RoundKind = "free";
  timeLeft = Infinity;

  start(kind: RoundKind): void {
    this.kind = kind;
    this.timeLeft = kind === "timed" ? ROUND_TIME : Infinity;
  }

  /** Returns true once, when the time is up. */
  step(dt: number): boolean {
    if (this.timeLeft <= 0) {
      return false;
    }

    this.timeLeft = Math.max(0, this.timeLeft - dt);

    return this.timeLeft === 0;
  }
}
