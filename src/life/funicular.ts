import { CatmullRomCurve3, Group, MathUtils, Mesh, Vector3 } from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { createOutlineGeometry } from "../props/prop-set.ts";
import type { Collider, MovingPart } from "../world/collider.ts";
import { createOutlineMaterial, createToonMaterial } from "../world/toon.ts";
import { CAR, createFunicularCar, createFunicularCollision, createTrack } from "./funicular-model.ts";

/** The line on the map, from the lower station to the upper one. */
export interface FunicularPlan {
  track: readonly [x: number, z: number][];
  /** Metres between the two places where one car passes the other, counted from the lower station. */
  loop: readonly [from: number, to: number];
}

/** Metres per second, and per second squared. */
const SPEED = 9;
const ACCELERATION = 0.9;
/** Seconds at a station. */
const STOP = 9;
/** Metres that each car moves aside where they pass each other, and over which it does. */
const ASIDE = 1.75;
const SWITCH = 14;
/** Distance from the middle of a car to its wheels, and the height of the rails that these stand on. */
const WHEELS = CAR.length * 0.33;
const RAILS = 0.3;
/** Metres on both sides over which the height of the track is smoothed; the scan shows a car on it somewhere. */
const SMOOTHING = { lowest: 9, average: 12 };
const PAINTS = ["#d8433a", "#2f6fb8"];

const { smoothstep, clamp } = MathUtils;

export interface FunicularCar {
  readonly position: Vector3;
  yaw: number;
  /** How steeply its front points up. */
  pitch: number;
}

/** The ground below every metre of a line. */
function findHeights(curve: CatmullRomCurve3, length: number, heightAt: (x: number, z: number) => number): number[] {
  const count = Math.ceil(length) + 1;

  const ground = Array.from({ length: count }, (_, i) => {
    const { x, z } = curve.getPointAt(Math.min(1, i / length));

    return heightAt(x, z);
  });

  // Measured from a straight line, because the lowest place nearby would always lie further down the slope.
  const slope = (ground[count - 1] - ground[0]) / (count - 1);
  const level = ground.map((height, i) => height - slope * i);

  const around = (values: number[], i: number, reach: number) => values.slice(Math.max(0, i - reach), i + reach + 1);
  const eroded = level.map((_, i) => Math.min(...around(level, i, SMOOTHING.lowest)));
  const opened = eroded.map((_, i) => Math.max(...around(eroded, i, SMOOTHING.lowest)));

  return opened.map((_, i) => {
    const near = around(opened, i, SMOOTHING.average);

    return near.reduce((sum, height) => sum + height, 0) / near.length + slope * i;
  });
}

/** Two cars on one rope: while one goes up, the other one comes down. Birds may ride on the roofs. */
export class Funicular {
  readonly group = new Group();
  readonly cars: FunicularCar[];
  readonly length: number;
  /** Metres that the first car is away from the lower station; the second one is as far from the upper one. */
  way = 0;
  speed = 0;
  private direction = 1;
  private waiting = STOP;
  private readonly plan: FunicularPlan;
  private readonly curve: CatmullRomCurve3;
  private readonly heights: number[];
  private readonly parts: MovingPart[];
  private readonly models: Group[];
  private readonly contours: Mesh[] = [];
  private readonly previous: FunicularCar[];

  constructor(collider: Collider, plan: FunicularPlan, heightAt: (x: number, z: number) => number) {
    this.plan = plan;
    this.curve = new CatmullRomCurve3(plan.track.map(([x, z]) => new Vector3(x, 0, z)), false, "centripetal");
    this.curve.arcLengthDivisions = 1500;
    this.length = this.curve.getLength();
    this.heights = findHeights(this.curve, this.length, heightAt);

    const collision = createFunicularCollision();
    collision.deleteAttribute("color");
    collision.deleteAttribute("normal");
    const solid = mergeVertices(collision);
    const outline = createOutlineMaterial();
    const toon = createToonMaterial("tops");

    this.parts = PAINTS.map(() => collider.addMoving(solid.clone(), "funicular"));

    this.models = PAINTS.map((paint) => {
      const geometry = mergeVertices(createFunicularCar(paint), 1e-4);
      const contour = new Mesh(createOutlineGeometry(geometry), outline);
      const model = new Group().add(new Mesh(geometry, toon), contour);
      model.rotation.order = "YXZ";
      this.contours.push(contour);
      this.group.add(model);

      return model;
    });

    this.group.add(new Mesh(createTrack(this.pointsOf(-1, 0, this.length)), toon));
    this.group.add(new Mesh(createTrack(this.pointsOf(1, plan.loop[0] - SWITCH, plan.loop[1] + SWITCH)), toon));
    this.cars = PAINTS.map(() => ({ position: new Vector3(), yaw: 0, pitch: 0 }));
    this.place();
    this.previous = this.cars.map(({ position, ...car }) => ({ ...car, position: position.clone() }));
  }

  reset(): void {
    this.way = 0;
    this.speed = 0;
    this.direction = 1;
    this.waiting = STOP;
    this.place();
    this.remember();
  }

  step(dt: number): void {
    this.remember();

    if (this.waiting > 0) {
      this.waiting -= dt;

      return;
    }

    const left = this.direction > 0 ? this.length - this.way : this.way;
    // As fast as it can still stop in time.
    const allowed = Math.min(SPEED, Math.sqrt(2 * ACCELERATION * Math.max(0, left)) + 0.15);
    this.speed = Math.min(allowed, this.speed + ACCELERATION * dt);
    this.way = clamp(this.way + this.direction * this.speed * dt, 0, this.length);

    if (this.way === 0 || this.way === this.length) {
      this.direction *= -1;
      this.speed = 0;
      this.waiting = STOP;
    }

    this.place();
  }

  render(viewpoint: Vector3, alpha: number, contourDistance: number): void {
    for (const [i, { position, yaw, pitch }] of this.cars.entries()) {
      const before = this.previous[i];
      const model = this.models[i];
      model.position.lerpVectors(before.position, position, alpha);
      model.rotation.set(MathUtils.lerp(before.pitch, pitch, alpha), MathUtils.lerp(before.yaw, yaw, alpha), 0);
      this.contours[i].visible = position.distanceTo(viewpoint) < contourDistance;
    }
  }

  /** Where the middle of the track is after some metres, and how far it is to the side where cars pass each other. */
  private at(way: number, side: number): Vector3 {
    const place = clamp(way, 0, this.length);
    const point = this.curve.getPointAt(place / this.length);
    const along = this.curve.getTangentAt(place / this.length);
    const [from, to] = this.plan.loop;
    const aside = side * ASIDE * smoothstep(place, from - SWITCH, from) * (1 - smoothstep(place, to, to + SWITCH));
    const below = Math.min(this.heights.length - 2, Math.floor(place));
    point.y = MathUtils.lerp(this.heights[below], this.heights[below + 1], place - below);
    point.x -= along.z * aside;
    point.z += along.x * aside;

    return point;
  }

  /** Places along one side of the track, for its rails. */
  private pointsOf(side: number, from: number, to: number): Vector3[] {
    const count = Math.round((to - from) / 2);

    return Array.from({ length: count + 1 }, (_, i) => this.at(MathUtils.lerp(from, to, i / count), side));
  }

  private place(): void {
    for (const [i, car] of this.cars.entries()) {
      const side = i === 0 ? 1 : -1;
      // The stations are as long as the cars, which never leave the track.
      const way = MathUtils.mapLinear(i === 0 ? this.way : this.length - this.way, 0, this.length, CAR.length / 2, this.length - CAR.length / 2);
      const [lower, upper] = [this.at(way - WHEELS, side), this.at(way + WHEELS, side)];
      car.position.addVectors(lower, upper).multiplyScalar(0.5);
      car.position.y += RAILS;
      car.yaw = Math.atan2(lower.x - upper.x, lower.z - upper.z);
      car.pitch = Math.atan2(upper.y - lower.y, Math.hypot(upper.x - lower.x, upper.z - lower.z));
      this.parts[i].place(car.position.x, car.position.y, car.position.z, car.yaw, car.pitch);
    }
  }

  private remember(): void {
    for (const [i, { position, yaw, pitch }] of this.cars.entries()) {
      this.previous[i].position.copy(position);
      Object.assign(this.previous[i], { yaw, pitch });
    }
  }
}
