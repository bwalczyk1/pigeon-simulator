import { CatmullRomCurve3, Group, MathUtils, Mesh, Vector3 } from "three";
import { createOutlineGeometry } from "../props/prop-set.ts";
import type { Collider } from "../world/collider.ts";
import { createOutlineMaterial, createToonMaterial } from "../world/toon.ts";
import { createGate, createGateCollision, createKicker, createPoles, createSlope } from "./piste-model.ts";
import { smoothBed } from "./rail-bed.ts";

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
/** A run counts from the gate at the top on, which is this far down. */
const START = 8;
/** Snow on top of the scanned ground. */
const DEPTH = 0.25;

/** Smooth snow with kickers, between poles and two gates. */
export class Piste {
  readonly group = new Group();
  readonly length: number;
  readonly finish: number;
  readonly start = START;
  private readonly curve: CatmullRomCurve3;
  /** Heights at every metre along its left edge, its middle and its right edge. */
  private readonly lines: number[][];
  private readonly middle: Vector3[];

  constructor(collider: Collider, plan: PistePlan, heightAt: (x: number, z: number) => number) {
    this.finish = plan.finish;
    this.curve = new CatmullRomCurve3(plan.way.map(([x, z]) => new Vector3(x, 0, z)), false, "centripetal");
    this.curve.arcLengthDivisions = 800;
    this.length = this.curve.getLength();
    const metres = Array.from({ length: Math.ceil(this.length) + 1 }, (_, i) => Math.min(i, this.length));

    this.lines = [-1, 0, 1].map((side) =>
      smoothBed(
        metres.map((way) => {
          const { x, z } = this.flatAt(way, side * HALF_WIDTH);

          return heightAt(x, z);
        }),
      ));

    this.middle = metres.map((way) => this.at(way));
    const at = this.at.bind(this);
    const slope = createSlope(at, this.length, HALF_WIDTH, plan.finish);
    const kickers = plan.kickers.map((edge) => createKicker(at, edge));
    const gates = [START, plan.finish].map((way) => ({ at: this.at(way), yaw: this.yawAt(way) }));
    const toon = createToonMaterial();
    const outline = createOutlineMaterial();
    this.group.add(new Mesh(slope, toon));

    for (const geometry of [...kickers, createPoles(at, this.length, HALF_WIDTH), ...gates.map(createGate)]) {
      this.group.add(new Mesh(geometry, toon), new Mesh(createOutlineGeometry(geometry), outline));
    }

    // Nothing of it is paving, on which people would walk.
    for (const geometry of [slope, ...kickers.map((kicker) => kicker.clone()), ...gates.map(createGateCollision)]) {
      collider.addGeometry(geometry, new Vector3(), "prop");
    }
  }

  /** A place on the snow, some metres down the way and to the right of its middle. */
  at(way: number, aside = 0): Vector3 {
    const point = this.flatAt(way, aside);
    const place = MathUtils.clamp(way, 0, this.length);
    const index = Math.min(this.lines[0].length - 2, Math.floor(place));
    const [left, middle, right] = this.lines.map((line) => MathUtils.lerp(line[index], line[index + 1], place - index));
    point.y = MathUtils.lerp(middle, aside < 0 ? left : right, Math.abs(aside) / HALF_WIDTH) + DEPTH;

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
