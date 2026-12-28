import { MathUtils } from "three";

const { damp, lerp, euclideanModulo } = MathUtils;

/** Strokes per second and the swing of the legs in radians, on the spot and at full speed. */
const PACE = [0.6, 1.9] as const;
const SWING = [0.45, 0.85] as const;
/** Share of a stroke in which the leg pushes, and how much further it swings back than forwards. */
const PUSH = 0.35;
const BACKWARDS = 0.2;
const SWAY = 0.05;

/** Where a leg is, from -1 (in front) to 1 (behind): it pushes quickly and comes back slowly. */
export function strokeAt(phase: number): number {
  const share = euclideanModulo(phase, 1);

  return share < PUSH ? -Math.cos((share / PUSH) * Math.PI) : Math.cos(((share - PUSH) / (1 - PUSH)) * Math.PI);
}

/** Legs of a swimming bird, which push in turn. */
export class Paddling {
  private strokes = 0;
  /** How far the legs swing now; 0 away from the water. */
  private swing = 0;

  /** `effort` goes from 0 on the spot to 1 at full speed and is null when the bird does not swim. */
  update(effort: number | null, dt: number): void {
    this.swing = damp(this.swing, effort === null ? 0 : lerp(...SWING, effort), 6, dt);
    this.strokes += lerp(...PACE, effort ?? 0) * dt;
  }

  /** Angle of the first (0) or the second leg (1), positive towards the tail. */
  legAt(index: number): number {
    return (strokeAt(this.strokes + index / 2) + BACKWARDS) * this.swing;
  }

  /** The body rolls a little with every stroke. */
  get sway(): number {
    return Math.sin(this.strokes * Math.PI * 2) * SWAY * this.swing;
  }
}
