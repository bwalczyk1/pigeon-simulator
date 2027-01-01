import { MathUtils, Vector3 } from "three";
import type { Updraft } from "./breeze.ts";

/** What the wind has to know about the ground. */
export interface Slopes {
  heightAt(x: number, z: number): number;
  slopeAt(x: number, z: number): { x: number; z: number };
}

/** A steady wind over the mountains; it blows towards `x` and `z`, as fast as these are long, in metres per second. */
export interface WindPlan {
  x: number;
  z: number;
}

/** Metres per second that the air rises at most, and heights above the ground between which that fades out. */
const STRONGEST = 3.3;
const REACH = { bottom: 1.5, full: 7, fade: 55, top: 120 };

const { smoothstep } = MathUtils;

/** Wind that meets a slope has to go up, and carries birds along. */
export class SlopeWind implements Updraft {
  private readonly slopes: Slopes;
  private readonly plan: WindPlan;

  constructor(slopes: Slopes, plan: WindPlan) {
    this.slopes = slopes;
    this.plan = plan;
  }

  updraftAt({ x, y, z }: { x: number; y: number; z: number }): number {
    const height = y - this.slopes.heightAt(x, z);

    if (height < REACH.bottom || height > REACH.top) {
      return 0;
    }

    const slope = this.slopes.slopeAt(x, z);
    const rise = this.plan.x * slope.x + this.plan.z * slope.z;

    return MathUtils.clamp(rise, 0, STRONGEST) * smoothstep(height, REACH.bottom, REACH.full) * (1 - smoothstep(height, REACH.fade, REACH.top));
  }

  driftAt(): Vector3 {
    return new Vector3(this.plan.x, 0, this.plan.z).normalize();
  }
}
