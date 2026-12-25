export const FIXED_STEP = 1 / 60;

/** Longest frame that is simulated in full; anything above (e.g. a hidden tab) is dropped. */
const MAX_FRAME = 0.1;

export interface LoopCallbacks {
  /** Advances the simulation by exactly FIXED_STEP seconds. */
  step(dt: number): void;
  /** Draws a frame; `alpha` is the position between the last two steps (0..1). */
  render(alpha: number, frameDt: number): void;
}

export class FixedStepClock {
  private accumulator = 0;

  /** Returns how many steps to run and the interpolation factor afterwards. */
  advance(frameDt: number): { steps: number; alpha: number } {
    this.accumulator += Math.min(frameDt, MAX_FRAME);
    const steps = Math.floor(this.accumulator / FIXED_STEP + 1e-9);
    this.accumulator = Math.max(0, this.accumulator - steps * FIXED_STEP);

    return { steps, alpha: this.accumulator / FIXED_STEP };
  }
}

export function startLoop(callbacks: LoopCallbacks): void {
  const clock = new FixedStepClock();
  let previous = performance.now();

  const frame = (now: number) => {
    const frameDt = Math.max(0, now - previous) / 1000;
    previous = now;
    const { steps, alpha } = clock.advance(frameDt);

    for (let i = 0; i < steps; i++) {
      callbacks.step(FIXED_STEP);
    }

    callbacks.render(alpha, frameDt);
    requestAnimationFrame(frame);
  };

  requestAnimationFrame(frame);
}
