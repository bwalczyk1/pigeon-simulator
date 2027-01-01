import { MathUtils, Vector3 } from "three";
import type { Collider, MovingPart, Pose } from "../world/collider.ts";
import type { Waves } from "../world/shore.ts";
import { TUNING, type Tuning } from "./tuning.ts";

export interface PigeonControls {
  /** Where the player looks; yaw 0 faces north (-z). */
  aimYaw: number;
  aimPitch: number;
  flap: boolean;
  dive: boolean;
  brake: boolean;
  /** Walking input relative to the view, -1..1. */
  walkSide: number;
  walkForward: number;
  run: boolean;
  takeoff: boolean;
}

export const IDLE_CONTROLS: PigeonControls = {
  aimYaw: 0,
  aimPitch: 0,
  flap: false,
  dive: false,
  brake: false,
  walkSide: 0,
  walkForward: 0,
  run: false,
  takeoff: false,
};

/** Horizontal limits of the map. */
export interface FlightArea {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** What the map consists of, if that is no rectangle; the bird may leave it, but not by far. */
  parts?: readonly FlightArea[];
}

/** Metres that a bird can get away from all parts of the map. */
const FARTHEST = 70;

/** The nearest place on any part of an area, and how far away it is. */
export function nearestIn(parts: readonly FlightArea[], x: number, z: number): { x: number; z: number; distance: number } {
  let nearest = { x, z, distance: Infinity };

  for (const { minX, maxX, minZ, maxZ } of parts) {
    const place = { x: MathUtils.clamp(x, minX, maxX), z: MathUtils.clamp(z, minZ, maxZ) };
    const distance = Math.hypot(place.x - x, place.z - z);

    if (distance < nearest.distance) {
      nearest = { ...place, distance };
    }
  }

  return nearest;
}

/** How fast the air rises at a place, in metres per second. */
export type Wind = (position: Vector3) => number;

/** Seconds without control after being knocked out of the air, in which the pigeon rolls over once. */
const LIMP_TIME = 0.9;

/** A bird on the water sinks in this far, compared with its radius, and paddles this fast, usually and in a hurry. */
export const SWIMMING = { draught: 0.62, speed: 1.9, rush: 3.2, acceleration: 2.2, turnRate: 3.2 };

/** "held" in somebody's hands and "riding" on a skateboard, which decide where the pigeon is. */
export type PigeonMode = "flying" | "grounded" | "swimming" | "held" | "riding";
export type PigeonEvent = { type: "landed" | "tookOff" } | { type: "bumped"; impact: number };

const UP = new Vector3(0, 1, 0);

export function directionOf(yaw: number, pitch: number, target = new Vector3()): Vector3 {
  return target.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
}

/** Shortest signed angle from `from` to `to`. */
export function angleTo(from: number, to: number): number {
  return MathUtils.euclideanModulo(to - from + Math.PI, Math.PI * 2) - Math.PI;
}

/** Physics of the pigeon: position, attitude and how both react to the controls. */
export class PigeonBody {
  readonly position = new Vector3();
  readonly velocity = new Vector3();
  readonly surfaceNormal = UP.clone();
  yaw = 0;
  pitch = 0;
  roll = 0;
  mode: PigeonMode = "flying";
  /** Share of the weight carried by the wings, 0..1. */
  lift = 1;
  /** Factor for the thrust of the wings; a hungry pigeon is weaker. */
  strength = 1;
  /** What happened during the last step. */
  events: PigeonEvent[] = [];

  private turnSpeed = 0;
  /** Seconds since take-off; the wings beat on their own for the first moment. */
  private airTime: number;
  private stun = 0;
  private limp = 0;
  /** Direction in which it rolls over while it falls. */
  private spin = 1;
  /** What the pigeon stands on when that moves, with the place where it was during the last step. */
  private carrier: { part: MovingPart; pose: Pose } | null = null;
  /** Carries the bird up without any effort. */
  wind: Wind | null = null;
  /** Height of the waves at a place, where there is a sea. */
  waves: Waves | null = null;
  readonly tuning: Tuning;
  private readonly collider: Collider;
  private readonly area: FlightArea;

  constructor(collider: Collider, area: FlightArea, tuning: Tuning = TUNING) {
    this.collider = collider;
    this.area = area;
    this.tuning = tuning;
    this.airTime = tuning.takeoff.boostTime;
  }

  /** Of the sphere around the body, whose lowest point are the feet. */
  get radius(): number {
    return this.tuning.radius;
  }

  get speed(): number {
    return this.velocity.length();
  }

  get stunned(): boolean {
    return this.stun > 0 || this.isLimp;
  }

  /** Falls without being able to do anything about it. */
  get isLimp(): boolean {
    return this.limp > 0;
  }

  place(position: Vector3, yaw: number, mode: PigeonMode = "flying"): void {
    this.position.copy(position);
    this.velocity.set(0, 0, 0);
    this.surfaceNormal.copy(UP);
    this.yaw = yaw;
    this.pitch = 0;
    this.roll = 0;
    this.stun = 0;
    this.limp = 0;
    this.turnSpeed = 0;
    this.airTime = this.tuning.takeoff.boostTime;
    this.carrier = null;
    this.mode = mode;
  }

  /** Something hit the pigeon in the air, which now falls for a moment. */
  knock(push: Vector3): void {
    if (this.mode !== "flying") {
      return;
    }

    const side = push.x * Math.cos(this.yaw) - push.z * Math.sin(this.yaw);
    this.spin = side > 0 ? -1 : 1;
    this.limp = LIMP_TIME;
    this.turnSpeed = 0;
    this.velocity.multiplyScalar(0.45).add(push);
  }

  step(controls: PigeonControls, dt: number): void {
    this.events = [];
    this.stun = Math.max(0, this.stun - dt);

    if (this.mode === "grounded") {
      this.walk(controls, dt);
    } else if (this.mode === "swimming") {
      this.swim(controls, dt);
    } else if (this.mode === "flying") {
      this.fly(controls, dt);
    }
  }

  /** Somebody carries the pigeon to a place. */
  hold(position: Vector3): void {
    this.mode = "held";
    this.position.copy(position);
    this.velocity.set(0, 0, 0);
    this.turnSpeed = 0;
    this.pitch = 0;
    this.roll = 0;
  }

  /** A skateboard carries the pigeon to a place. */
  standOnBoard(position: Vector3, yaw: number, velocity: Vector3): void {
    this.mode = "riding";
    this.position.copy(position);
    this.velocity.copy(velocity);
    this.yaw = yaw;
    this.turnSpeed = 0;
    this.pitch = 0;
    this.roll = 0;
    this.lift = 0;
    this.surfaceNormal.copy(UP);
  }

  /** Gets off something and into the air. */
  leap(velocity: Vector3): void {
    this.mode = "flying";
    this.airTime = 0;
    this.yaw = Math.atan2(-velocity.x, -velocity.z);
    this.pitch = 0.4;
    this.velocity.copy(velocity);
    this.events.push({ type: "tookOff" });
  }

  /** The pigeon flies up out of the hands that held it. */
  release(direction: Vector3): void {
    const { takeoff } = this.tuning;
    this.mode = "flying";
    this.airTime = 0;
    this.pitch = 0.6;
    this.velocity.copy(direction).multiplyScalar(takeoff.forward).setY(takeoff.up * 1.25);
    this.events.push({ type: "tookOff" });
  }

  /** Turns on the spot. */
  turnTowards({ x, z }: { x: number; z: number }, dt: number): void {
    const dx = x - this.position.x;
    const dz = z - this.position.z;

    // Right above it, every direction is as good as any other.
    if (Math.hypot(dx, dz) > 0.08) {
      this.yaw += angleTo(this.yaw, Math.atan2(-dx, -dz)) * (1 - Math.exp(-this.tuning.ground.turnRate * dt));
    }
  }

  /** Nothing but gravity, while the wings hang loose. */
  private fall(dt: number): void {
    const { velocity } = this;
    this.limp = Math.max(0, this.limp - dt);
    this.lift = 0;
    velocity.y -= this.tuning.gravity * dt;
    velocity.x = MathUtils.damp(velocity.x, 0, 0.7, dt);
    velocity.z = MathUtils.damp(velocity.z, 0, 0.7, dt);
    this.pitch = MathUtils.damp(this.pitch, -0.5, 3, dt);
    this.roll += ((this.spin * Math.PI * 2) / LIMP_TIME) * dt;

    if (this.limp === 0) {
      this.roll = angleTo(0, this.roll);
    }

    this.stayInside(dt);
    this.moveAndCollide(dt);
    this.meetWaves();
  }

  private fly(controls: PigeonControls, dt: number): void {
    const { flight, dive, takeoff } = this.tuning;
    this.airTime += dt;

    if (this.isLimp) {
      this.fall(dt);

      return;
    }

    const flapping = (controls.flap || this.airTime < takeoff.boostTime) && !this.stunned;
    const diving = controls.dive && !controls.brake;
    const speed = this.speed;
    this.lift = Math.min(1, (speed / flight.stallSpeed) ** 2) * (diving ? dive.lift : 1);

    this.steer(controls, flapping, dt);
    this.applyForces(controls, flapping, diving, dt);
    this.stayInside(dt);
    this.moveAndCollide(dt);
    this.meetWaves();
  }

  private steer(controls: PigeonControls, flapping: boolean, dt: number): void {
    const { flight } = this.tuning;
    // Slow birds pivot faster, fast ones carve wide turns.
    const agility = MathUtils.clamp(1.4 - this.speed / 40, 0.7, 1.4);
    const maxTurn = flight.turnRate * agility;
    const wanted = MathUtils.clamp(angleTo(this.yaw, controls.aimYaw) * 4.5, -maxTurn, maxTurn);
    this.turnSpeed = MathUtils.damp(this.turnSpeed, wanted, 10, dt);
    this.yaw += this.turnSpeed * dt;

    // Without enough lift the nose drops, which wins back speed.
    const stall = flapping || controls.brake ? 0 : (1 - this.lift) * 0.7;
    const aimPitch = MathUtils.clamp(controls.aimPitch - stall, -1.45, 1.1);
    const pitchStep = flight.pitchRate * dt;
    this.pitch += MathUtils.clamp((aimPitch - this.pitch) * Math.min(1, 6 * dt), -pitchStep, pitchStep);

    const roll = MathUtils.clamp(this.turnSpeed * flight.rollPerTurn * 1.6, -flight.maxRoll, flight.maxRoll);
    this.roll = MathUtils.damp(this.roll, controls.brake ? roll * 0.4 : roll, 7, dt);
  }

  private applyForces(controls: PigeonControls, flapping: boolean, diving: boolean, dt: number): void {
    const { flight, dive, brake, gravity } = this.tuning;
    const { velocity } = this;
    const forward = directionOf(this.yaw, this.pitch);
    const speed = velocity.length();

    // Wings turn the flight path towards the beak without costing energy.
    if (speed > 0.01) {
      const share = 1 - Math.exp(-flight.alignment * Math.max(this.lift, flapping ? 0.6 : 0) * dt);
      const reversed = velocity.dot(forward) < 0;
      velocity.lerp(forward.clone().multiplyScalar(speed), share);

      if (!reversed && velocity.lengthSq() > 0) {
        velocity.setLength(speed);
      }
    }

    // Lift cancels gravity across the flight path only, so diving accelerates and climbing costs speed.
    const path = speed > 0.01 ? velocity.clone().normalize() : forward;
    const alongPath = -gravity * path.y;
    const acrossPath = new Vector3(0, -gravity, 0).addScaledVector(path, -alongPath);
    velocity.addScaledVector(path, alongPath * dt);
    velocity.addScaledVector(acrossPath, (1 - this.lift) * dt);

    let deceleration = flight.drag * speed ** 2 * (diving ? dive.drag : 1) + flight.inducedDrag / Math.max(speed, 5) ** 2;

    if (controls.brake) {
      deceleration += brake.drag * speed ** 2 + brake.base;
    }

    if (speed > flight.maxSpeed) {
      deceleration += (speed - flight.maxSpeed) * 4;
    }

    velocity.addScaledVector(path, -Math.min(deceleration * dt, velocity.length()));

    if (flapping) {
      velocity.addScaledVector(forward, flight.flapThrust * this.strength * Math.max(0, 1 - speed / flight.flapTopSpeed) * dt);
      velocity.y += gravity * (1 - this.lift) * flight.flapSupport * dt;
    } else if (controls.brake && speed < flight.stallSpeed * 1.3) {
      velocity.y = MathUtils.damp(velocity.y, -brake.sinkSpeed, brake.sinkResponse, dt);
    }
  }

  /** Wind that gently carries the pigeon back from the edge of the map. */
  private stayInside(dt: number): void {
    const { bounds } = this.tuning;
    const { position, velocity, area } = this;
    velocity.y -= Math.max(0, position.y - bounds.ceiling) * 0.6 * dt;

    if (area.parts) {
      this.stayNear(area.parts, dt);

      return;
    }

    const pressure = (value: number, min: number, max: number) =>
      MathUtils.clamp((min + bounds.margin - value) / bounds.margin, 0, 1.5) -
      MathUtils.clamp((value - max + bounds.margin) / bounds.margin, 0, 1.5);

    velocity.x += pressure(position.x, area.minX, area.maxX) * bounds.push * dt;
    velocity.z += pressure(position.z, area.minZ, area.maxZ) * bounds.push * dt;

    // Nothing gets past the edge itself, however fast it is.
    position.x = MathUtils.clamp(position.x, area.minX, area.maxX);
    position.z = MathUtils.clamp(position.z, area.minZ, area.maxZ);
  }

  /** The same where the map is no rectangle. */
  private stayNear(parts: readonly FlightArea[], dt: number): void {
    const { bounds } = this.tuning;
    const { position, velocity } = this;
    const { x, z, distance } = nearestIn(parts, position.x, position.z);

    if (distance === 0) {
      return;
    }

    const push = (Math.min(1.5, distance / bounds.margin) * bounds.push * dt) / distance;
    velocity.x += (x - position.x) * push;
    velocity.z += (z - position.z) * push;

    if (distance > FARTHEST) {
      const share = FARTHEST / distance;
      position.x = MathUtils.lerp(x, position.x, share);
      position.z = MathUtils.lerp(z, position.z, share);
    }
  }

  private moveAndCollide(dt: number): void {
    const { landing, takeoff, radius } = this.tuning;
    const movement = this.velocity.clone();
    movement.y += this.wind?.(this.position) ?? 0;
    const touched = this.collider.moveSphere(this.position, movement.multiplyScalar(dt), radius);

    if (touched.length === 0) {
      return;
    }

    let impact = 0;
    let floor: Vector3 | null = null;

    for (const normal of touched) {
      const into = -this.velocity.dot(normal);

      if (into <= 0) {
        continue;
      }

      this.velocity.addScaledVector(normal, into);
      impact = Math.max(impact, into);

      if (normal.y >= landing.minNormalY && normal.y > (floor?.y ?? 0)) {
        floor = normal;
      }
    }

    const isHard = impact > landing.maxImpact;

    if (isHard) {
      this.events.push({ type: "bumped", impact });
    }

    if (floor && this.airTime > takeoff.boostTime && this.hasFooting()) {
      this.land(floor);
    } else if (isHard) {
      this.velocity.addScaledVector(touched[0], impact * landing.bounce);
      this.stun = landing.stunTime;
    }
  }

  /** Whether there is something to stand on, and not just an edge that was brushed. */
  private hasFooting(): boolean {
    const { ground, radius } = this.tuning;
    return this.collider.groundBelow(this.position, radius + ground.dropHeight) !== null;
  }

  private isAboveWater(): boolean {
    const { ground, radius } = this.tuning;

    return this.collider.groundBelow(this.position, radius + ground.dropHeight)?.kind === "water";
  }

  /** The water that the collider knows is flat; a crest catches a bird that flies lower than that. */
  private meetWaves(): void {
    const { takeoff, radius } = this.tuning;
    const { position, velocity } = this;

    if (this.mode !== "flying" || !this.waves) {
      return;
    }

    const lowest = this.waves(position.x, position.z) + radius;

    if (position.y >= lowest) {
      return;
    }

    position.y = lowest;
    velocity.y = Math.max(0, velocity.y);

    if (this.airTime > takeoff.boostTime) {
      this.land(UP, true);
    }
  }

  private land(normal: Vector3, isWet = this.isAboveWater()): void {
    this.mode = isWet && this.waves ? "swimming" : "grounded";
    this.carrier = null;
    this.surfaceNormal.copy(normal);
    this.velocity.multiplyScalar(0.25).setY(0);
    this.turnSpeed = 0;
    this.lift = 0;
    this.roll = angleTo(0, this.roll);

    if (this.isLimp) {
      this.limp = 0;
      this.stun = this.tuning.landing.stunTime;
    }

    this.events.push({ type: "landed" });
  }

  private walk(controls: PigeonControls, dt: number): void {
    const { ground } = this.tuning;
    this.ride();

    if (controls.takeoff && !this.stunned) {
      this.takeOff(controls);

      return;
    }

    const wanted = this.wayOf(controls);
    const moving = wanted.lengthSq() > 0.01;
    wanted.multiplyScalar(controls.run ? ground.runSpeed : ground.walkSpeed);

    this.velocity.setY(0);
    this.velocity.lerp(wanted, 1 - Math.exp(-ground.acceleration * dt));

    if (moving) {
      this.yaw += angleTo(this.yaw, Math.atan2(-wanted.x, -wanted.z)) * (1 - Math.exp(-ground.turnRate * dt));
    }

    this.pitch = MathUtils.damp(this.pitch, 0, 8, dt);
    this.roll = MathUtils.damp(this.roll, 0, 8, dt);
    this.followGround(dt);
  }

  /** Paddles up and down with the waves until there is sand below the feet. */
  private swim(controls: PigeonControls, dt: number): void {
    const { radius, ground } = this.tuning;
    const { position, velocity } = this;

    if (controls.takeoff && !this.stunned) {
      this.takeOff(controls);

      return;
    }

    const wanted = this.wayOf(controls).multiplyScalar(controls.run ? SWIMMING.rush : SWIMMING.speed);
    velocity.setY(0).lerp(wanted, 1 - Math.exp(-SWIMMING.acceleration * dt));

    if (wanted.lengthSq() > 0.01) {
      this.yaw += angleTo(this.yaw, Math.atan2(-wanted.x, -wanted.z)) * (1 - Math.exp(-SWIMMING.turnRate * dt));
    }

    const surface = this.waves!(position.x, position.z);
    const before = position.y;
    // Above the water, which would push the body out.
    position.y = surface + radius + 0.02;
    this.collider.moveSphere(position, velocity.clone().multiplyScalar(dt), radius);
    const floor = this.collider.groundBelow(new Vector3(position.x, surface + ground.stepHeight * 2, position.z), 1);

    if (floor && floor.kind !== "water") {
      this.mode = "grounded";

      return;
    }

    position.y = MathUtils.damp(before, surface + radius * (1 - SWIMMING.draught), 24, dt);
    // The bow follows the slope of the wave.
    const ahead = this.waves!(position.x - Math.sin(this.yaw) * 0.6, position.z - Math.cos(this.yaw) * 0.6);
    this.pitch = MathUtils.damp(this.pitch, MathUtils.clamp((ahead - surface) * 1.2, -0.35, 0.35), 8, dt);
    this.roll = MathUtils.damp(this.roll, MathUtils.clamp((position.y - before) * 4, -0.1, 0.1), 5, dt);
    this.surfaceNormal.copy(UP);
  }

  /** Where the player wants to go on foot, relative to the view; at most 1 long. */
  private wayOf({ aimYaw, walkSide: side, walkForward: ahead }: PigeonControls): Vector3 {
    const sin = Math.sin(aimYaw);
    const cos = Math.cos(aimYaw);

    return new Vector3(side * cos - ahead * sin, 0, -side * sin - ahead * cos).clampLength(0, 1);
  }

  /** Goes along with what the pigeon stands on. */
  private ride(): void {
    if (this.carrier) {
      const { part, pose } = this.carrier;
      part.carry(this.position, pose);
      this.yaw += part.pose.yaw - pose.yaw;
    }
  }

  private followGround(dt: number): void {
    const { ground, landing, takeoff, radius } = this.tuning;
    const { position, velocity } = this;
    const before = position.clone();
    const ceiling = this.collider.raycast(position, UP, radius + ground.stepHeight);

    // Walking slightly above the surface keeps small bumps of the scan from blocking the way. Where something is close
    // above, like the next branches of a tree, the pigeon must not end up inside of it.
    const raise = ceiling ? Math.max(0, ceiling.distance - radius) : ground.stepHeight;
    position.y += raise;
    this.collider.moveSphere(position, velocity.clone().multiplyScalar(dt), radius);
    const hit = this.collider.groundBelow(position, radius + ground.stepHeight + ground.dropHeight);
    this.carrier = hit?.carrier ? { part: hit.carrier, pose: { ...hit.carrier.pose } } : null;

    if (hit?.kind === "water" && this.waves) {
      position.y -= raise;
      this.mode = "swimming";

      return;
    }

    if (!hit) {
      position.y -= raise;
      this.mode = "flying";
      this.airTime = takeoff.boostTime;

      return;
    }

    if (hit.normal.y < landing.minNormalY && hit.point.y + radius > before.y) {
      // Too steep to climb.
      position.copy(before);
      velocity.set(0, 0, 0);

      return;
    }

    position.y = MathUtils.damp(before.y, hit.point.y + radius, 25, dt);
    position.y = Math.max(position.y, hit.point.y + radius * 0.8);
    this.surfaceNormal.lerp(hit.normal, 1 - Math.exp(-10 * dt)).normalize();
  }

  private takeOff(controls: PigeonControls): void {
    const { takeoff } = this.tuning;
    this.mode = "flying";
    this.airTime = 0;
    this.pitch = 0.5;
    this.velocity.addScaledVector(directionOf(controls.aimYaw, 0), takeoff.forward);
    this.velocity.y = takeoff.up;
    this.events.push({ type: "tookOff" });
  }
}
