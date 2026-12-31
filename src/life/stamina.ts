/** Seconds of flapping that a full stomach lasts for. */
const ENDURANCE = 130;
/** Resting on the ground brings back a little strength, but only up to this share. */
const REST = { limit: 0.35, perSecond: 0.02 };
const BITE_ENERGY = 0.08;
/** Wings of a hungry pigeon are this strong. */
const WEAKEST = 0.6;
const HUNGRY = 0.12;

export const MOST_DROPPINGS = 12;
const START = { energy: 0.7, droppings: 5 };

/** What eating is good for: strength in the wings and something to drop. */
export class Stamina {
  /** 0 to 1. */
  energy = START.energy;
  droppings = START.droppings;

  reset(): void {
    this.energy = START.energy;
    this.droppings = START.droppings;
  }

  step(activity: { flapping: boolean; resting: boolean }, dt: number): void {
    if (activity.flapping) {
      this.energy = Math.max(0, this.energy - dt / ENDURANCE);
    } else if (activity.resting && this.energy < REST.limit) {
      this.energy = Math.min(REST.limit, this.energy + REST.perSecond * dt);
    }
  }

  eat(): void {
    this.energy = Math.min(1, this.energy + BITE_ENERGY);
    this.droppings = Math.min(MOST_DROPPINGS, this.droppings + 1);
  }

  /** A proper meal before something exhausting. */
  feast(droppings: number): void {
    this.energy = 1;
    this.droppings = Math.max(this.droppings, droppings);
  }

  /** A fright takes some strength. */
  tire(share: number): void {
    this.energy = Math.max(0, this.energy - share);
  }

  /** Takes one dropping if there is any. */
  drop(): boolean {
    if (this.droppings === 0) {
      return false;
    }

    this.droppings--;

    return true;
  }

  get isHungry(): boolean {
    return this.energy < HUNGRY;
  }

  /** Factor for the thrust of the wings. */
  get strength(): number {
    return WEAKEST + (1 - WEAKEST) * Math.min(1, this.energy / HUNGRY);
  }
}
