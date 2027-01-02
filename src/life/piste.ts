import { Group, Mesh, Vector3 } from "three";
import { createOutlineGeometry } from "../props/prop-set.ts";
import type { Collider } from "../world/collider.ts";
import { createOutlineMaterial, createToonMaterial } from "../world/toon.ts";
import { HALF_WIDTH, PisteBed, type PistePlan } from "./piste-bed.ts";
import { createGate, createGateCollision, createKicker, createPoles, createSlope } from "./piste-model.ts";

/** A run counts from the gate at the top on, which is this far down. */
const START = 8;
/** Snow on top of the scanned ground. */
const DEPTH = 0.36;

/** Smooth snow with kickers, between poles and two gates. */
export class Piste {
  readonly group = new Group();
  readonly length: number;
  readonly finish: number;
  readonly start = START;
  private readonly bed: PisteBed;

  constructor(collider: Collider, plan: PistePlan, heightAt: (x: number, z: number) => number) {
    this.finish = plan.finish;
    this.bed = new PisteBed(plan, heightAt);
    this.length = this.bed.length;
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
    const point = this.bed.at(way, aside);

    return point.setY(point.y + DEPTH);
  }

  /** Looking down the way. */
  yawAt(way: number): number {
    return this.bed.yawAt(way);
  }

  /** How many metres down the way a place is, or null beside it. */
  wayAt(x: number, z: number): number | null {
    return this.bed.wayAt(x, z);
  }
}
