import { CatmullRomCurve3, MathUtils, Vector3 } from "three";
import { fillHoles, smoothBed } from "./rail-bed.ts";

/** A groomed way down a slope. */
export interface PistePlan {
  /** From the top to the bottom. */
  way: readonly [x: number, z: number][];
  /** Metres from the top to the edges that a board jumps off. */
  kickers: readonly number[];
  /** Metres from the top to the line where a run ends; below it lies loose snow in which a board stops. */
  finish: number;
}

/** Metres on both sides of its middle. */
export const HALF_WIDTH = 7;
/** Metres along the way over which it leans to the side like most of the slope there, whatever the scan shows below trees. */
const LEANING = { like: 24, smooth: 10 };

/** Finds the even ground below a piste; the map tools use it, too, to clear the same slope. */
export class PisteBed {
  readonly length: number;
  private readonly curve: CatmullRomCurve3;
  /** At every metre: the height in the middle, and how much it rises per metre to the right. */
  private readonly heights: number[];
  private readonly banks: number[];
  private readonly middle: Vector3[];

  constructor({ way }: Pick<PistePlan, "way">, heightAt: (x: number, z: number) => number) {
    this.curve = new CatmullRomCurve3(way.map(([x, z]) => new Vector3(x, 0, z)), false, "centripetal");
    this.curve.arcLengthDivisions = 800;
    this.length = this.curve.getLength();
    const metres = Array.from({ length: Math.ceil(this.length) + 1 }, (_, i) => Math.min(i, this.length));

    const [left, middle, right] = [-HALF_WIDTH, 0, HALF_WIDTH].map((aside) =>
      metres.map((metre) => {
        const { x, z } = this.flatAt(metre, aside);

        return heightAt(x, z);
      }),
    );

    this.heights = smoothBed(fillHoles(middle));
    const slopes = metres.map((_, i) => (right[i] - left[i]) / (2 * HALF_WIDTH));
    const usual = slopes.map((_, i) => median(around(slopes, i, LEANING.like)));
    this.banks = usual.map((_, i) => average(around(usual, i, LEANING.smooth)));
    this.middle = metres.map((metre) => this.flatAt(metre, 0));
  }

  /** A place on the ground, some metres down the way and to the right of its middle. */
  at(way: number, aside = 0): Vector3 {
    const point = this.flatAt(way, aside);
    const place = MathUtils.clamp(way, 0, this.length);
    const index = Math.min(this.heights.length - 2, Math.floor(place));
    const between = (values: number[]) => MathUtils.lerp(values[index], values[index + 1], place - index);
    point.y = between(this.heights) + aside * between(this.banks);

    return point;
  }

  /** Looking down the way. */
  yawAt(way: number): number {
    const { x, z } = this.tangentAt(way);

    return Math.atan2(-x, -z);
  }

  /** How many metres down the way a place is, or null beside it. */
  wayAt(x: number, z: number): number | null {
    let nearest = 0;
    let distance = Infinity;

    for (const [way, point] of this.middle.entries()) {
      const found = (point.x - x) ** 2 + (point.z - z) ** 2;

      if (found < distance) {
        distance = found;
        nearest = way;
      }
    }

    return distance < HALF_WIDTH ** 2 ? nearest : null;
  }

  private tangentAt(way: number): Vector3 {
    return this.curve.getTangentAt(MathUtils.clamp(way / this.length, 0, 1));
  }

  private flatAt(way: number, aside: number): Vector3 {
    const along = this.tangentAt(way);
    const point = this.curve.getPointAt(MathUtils.clamp(way / this.length, 0, 1));

    return point.set(point.x - along.z * aside, 0, point.z + along.x * aside);
  }
}

const around = (values: number[], i: number, reach: number) => values.slice(Math.max(0, i - reach), i + reach + 1);
const median = (values: number[]) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];
const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
