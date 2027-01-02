import { type BufferGeometry, Group, type Material, MathUtils, Mesh, type Object3D, type Quaternion } from "three";
import { isEvening } from "../world/season.ts";
import { createOutlineMaterial, createToonMaterial } from "../world/toon.ts";
import { Paddling } from "./paddling.ts";
import { SantaHat } from "./santa-hat.ts";
import { createEye, createHead, createLeg, createNeck, createTailFeather, createTorso, tailScale } from "./shapes.ts";
import type { BirdLook } from "./species.ts";
import { MOUNT_HEIGHT, Wing, type WingPose } from "./wing.ts";

export interface PigeonPose {
  grounded: boolean;
  flapping: boolean;
  diving: boolean;
  braking: boolean;
  /** Set for a moment after leaving the ground. */
  takingOff: boolean;
  speed: number;
  /** Climb angle of the body, compensated by the neck. */
  pitch: number;
  pecking: boolean;
  /** Set while it is on the water: how hard it paddles, from 0 on the spot to 1 at full speed. */
  swimming: number | null;
  /** Set while it stands sideways on a board; `turnAt` is how both are turned in the air between two steps. */
  skating: { airborne: boolean; flipping: boolean; turnAt?(alpha: number): Quaternion | null } | null;
}

const { damp, clamp } = MathUtils;
const TAIL_FEATHERS = 5;
const STRIDE_LENGTH = 0.13;
/** On a skateboard the head looks ahead while the body stands sideways. */
const SIDEWAYS = 1.15;

/** Cartoon bird built from simple shapes. Its front faces -z, its feet are at y = -0.12. */
export class PigeonModel {
  readonly object = new Group();
  private readonly torso = new Group();
  private readonly torsoParts: Object3D[];
  private readonly neck = new Group();
  private readonly head = new Group();
  private readonly eyes: Group[] = [];
  private readonly legs: Group[] = [];
  private readonly tail = new Group();
  private readonly tailFeathers: Group[] = [];
  private readonly wings: Wing[];
  private readonly wingMounts: Group[] = [];
  private readonly wingPose: WingPose = { shoulder: 0, bend: 0, twist: 0, fold: 1, sweep: 0 };
  private readonly toon = createToonMaterial("none", 0.42);
  private readonly outline = createOutlineMaterial();
  /** What the bird has just stolen, at the tip of its beak. */
  private readonly loot: Mesh;
  private readonly hat = new SantaHat([this.toon, this.outline]);
  private time = 0;
  /** Number of downstrokes so far. */
  beats = 0;
  private flapPhase = 0;
  private flapAmount = 0;
  private stride = 0;
  private walkAmount = 0;
  private legTuck = 0;
  private readonly paddling = new Paddling();
  private tailSpread = 0;
  private peck = 0;
  private squash = 0;
  private squashSpeed = 0;
  private nextBlink = 2;
  private glance = 0;
  private nextGlance = 1;
  /** 0 to 1: how much the wings keep the balance when the skateboard jumps. */
  private balance = 0;

  constructor(look: BirdLook) {
    this.wings = [new Wing(1, look), new Wing(-1, look)];
    this.torsoParts = this.addPart(this.torso, createTorso(look));
    this.object.add(this.torso);

    this.neck.position.set(0, 0.025, -0.062);
    this.addPart(this.neck, createNeck(look));
    this.torso.add(this.neck);

    this.head.position.set(0, 0.095, 0);
    this.addPart(this.head, createHead(look));
    this.head.add(this.hat.object);
    this.loot = new Mesh(undefined, this.toon);
    this.loot.position.set(0, -0.03, -look.skull * 0.875 - look.beak.length);
    this.loot.visible = false;
    this.head.add(this.loot);
    this.neck.add(this.head);

    for (const side of [1, -1]) {
      const eye = new Group();
      eye.position.set(side * 0.04, 0.014, -0.032);
      eye.rotation.set(0.05, side * -0.78, 0);
      this.addPart(eye, createEye(look), false);
      this.eyes.push(eye);
      this.head.add(eye);

      const leg = new Group();
      leg.position.set(side * 0.036, -0.056, 0.012);
      this.addPart(leg, createLeg(look));
      this.legs.push(leg);
      this.torso.add(leg);
    }

    const feather = createTailFeather(look);
    this.tail.position.set(0, 0.022, 0.115);
    this.torso.add(this.tail);

    for (let i = 0; i < TAIL_FEATHERS; i++) {
      const group = new Group();
      group.position.y = -Math.abs(i - 2) * 0.004;
      group.scale.z = tailScale(look, Math.abs(i - 2));
      this.addPart(group, feather);
      this.tailFeathers.push(group);
      this.tail.add(group);
    }

    for (const wing of this.wings) {
      const mount = new Group();
      mount.position.y = MOUNT_HEIGHT;
      this.addPart(mount, wing.geometry);
      this.wingMounts.push(mount);
      this.torso.add(mount);
    }
  }

  /** Leaves only the wings and moves them forward to where the pigeon would notice them. */
  set firstPerson(enabled: boolean) {
    for (const part of [this.neck, this.tail, ...this.legs, ...this.torsoParts]) {
      part.visible = !enabled;
    }

    for (const [index, mount] of this.wingMounts.entries()) {
      const side = index === 0 ? 1 : -1;
      mount.position.set(enabled ? side * 0.13 : 0, enabled ? -0.02 : MOUNT_HEIGHT, enabled ? -0.27 : 0);
    }
  }

  /** Shows food in the beak that gets smaller, `share` being what is left of it. */
  carry(food: BufferGeometry | null, share: number): void {
    this.loot.visible = food !== null && share > 0;

    if (food) {
      this.loot.geometry = food;
      this.loot.scale.setScalar(0.62 * Math.sqrt(Math.max(0.05, share)));
      this.loot.rotation.set(0.5, 0.4, Math.sin(this.time * 24) * 0.25);
    }
  }

  /** Squeezes the body for a moment, e.g. on landing (positive) or take-off (negative). */
  bounce(strength: number): void {
    this.squashSpeed += strength;
  }

  update(pose: PigeonPose, dt: number): void {
    this.time += dt;
    this.updateWings(pose, dt);
    this.updateLegs(pose, dt);
    this.updateHead(pose, dt);
    this.updateTail(pose, dt);

    // Damped spring shared by all squash and stretch effects.
    this.squashSpeed += (-this.squash * 420 - this.squashSpeed * 22) * dt;
    this.squash = clamp(this.squash + this.squashSpeed * dt, -0.35, 0.35);
    const breath = pose.grounded ? Math.sin(this.time * 3) * 0.008 : 0;
    const height = 1 - this.squash + breath;
    this.torso.scale.set(1 + this.squash * 0.5, height, 1 + this.squash * 0.5);
    this.torso.position.y = pose.grounded ? (height - 1) * 0.12 : 0;

    this.hat.object.visible = isEvening();

    if (this.hat.object.visible) {
      this.head.updateWorldMatrix(true, false);
      this.hat.update(this.head.matrixWorld, pose.speed, dt);
    }
  }

  private addPart(parent: Group, geometry: BufferGeometry, outlined = true): Mesh[] {
    const materials = outlined ? [this.toon, this.outline] : [this.toon];

    const meshes = materials.map((material) => {
      const mesh = new Mesh<BufferGeometry, Material>(geometry, material);
      // The wings change shape every frame, so their bounds are never up to date.
      mesh.frustumCulled = false;

      return mesh;
    });

    parent.add(...meshes);

    return meshes;
  }

  private updateWings(pose: PigeonPose, dt: number): void {
    const fluttering = pose.braking && !pose.grounded && pose.speed < 8;
    const flapping = !pose.grounded && (pose.flapping || fluttering);
    const frequency = pose.takingOff || fluttering ? 7.5 : 4.6 + clamp(1 - pose.speed / 16, 0, 1) * 1.8;
    const phase = this.flapPhase + dt * frequency * Math.PI * 2;
    // The sound belongs to the moment when the wings start to press down.
    const turnedDown = Math.floor(phase / (Math.PI * 2) - 0.25) > Math.floor(this.flapPhase / (Math.PI * 2) - 0.25);
    this.beats += Number(turnedDown && this.flapAmount > 0.3);
    this.flapPhase = phase;
    this.flapAmount = damp(this.flapAmount, flapping ? 1 : 0, flapping ? 18 : 9, dt);

    const beat = Math.sin(this.flapPhase);
    const downstroke = Math.cos(this.flapPhase);
    const wobble = Math.sin(this.time * 2.3) * 0.03;
    const wing = this.wingPose;
    const glide = pose.diving ? 0.32 : 0.2 + wobble;
    const mix = this.flapAmount;

    this.balance = damp(this.balance, Number(pose.skating?.airborne ?? false), 12, dt);
    wing.shoulder = glide * (1 - mix) + (beat * 0.85 + 0.12) * mix + this.balance * (0.35 + Math.sin(this.time * 9) * 0.06);
    // The tips trail behind the arm, which is what makes the wing look soft.
    wing.bend = -0.12 * (1 - mix) + -downstroke * 0.95 * mix;
    wing.twist = downstroke * -0.35 * mix + (pose.braking ? -0.45 : 0);
    wing.sweep = damp(wing.sweep, pose.diving ? 1.5 : clamp(pose.speed / 40, 0, 0.4), 8, dt);
    wing.fold = damp(wing.fold, pose.skating ? 1 - this.balance * 0.75 : pose.grounded ? 1 : pose.diving ? 0.42 : 0, 13, dt);

    for (const item of this.wings) {
      item.pose(wing);
    }
  }

  private updateLegs(pose: PigeonPose, dt: number): void {
    const walking = pose.grounded ? clamp(pose.speed / 0.6, 0, 1) : 0;
    this.walkAmount = damp(this.walkAmount, walking, 14, dt);
    this.stride += (pose.speed / STRIDE_LENGTH) * Math.PI * (pose.grounded ? dt : 0);
    // The feet get out of the way of a board that turns over.
    this.legTuck = damp(this.legTuck, pose.skating?.flipping ? 0.7 : pose.grounded ? 0 : pose.braking ? -0.55 : 1.35, 9, dt);
    this.paddling.update(pose.swimming, dt);

    for (const [index, leg] of this.legs.entries()) {
      const phase = this.stride + index * Math.PI;
      const lift = Math.max(0, Math.cos(phase)) * this.walkAmount;
      leg.rotation.x = this.legTuck + Math.sin(phase) * 0.62 * this.walkAmount + this.paddling.legAt(index);
      leg.position.y = -0.056 + lift * 0.016;
    }

    this.torso.rotation.z = Math.sin(this.stride) * 0.09 * this.walkAmount + this.paddling.sway;
  }

  private updateHead(pose: PigeonPose, dt: number): void {
    if (pose.skating) {
      this.glance = SIDEWAYS;
    } else if (this.time > this.nextGlance || this.glance === SIDEWAYS) {
      this.nextGlance = this.time + 0.7 + Math.random() * 2.2;
      this.glance = pose.grounded && this.walkAmount < 0.3 ? (Math.random() - 0.5) * 1.7 : 0;
    }

    if (this.time > this.nextBlink) {
      this.nextBlink = this.time + 1.5 + Math.random() * 3.5;
    }

    // Pigeons keep the head still while the body catches up, then thrust it forward.
    const cycle = MathUtils.euclideanModulo((this.stride * 2) / (Math.PI * 2), 1);
    const thrust = cycle < 0.3 ? cycle / 0.3 : 1 - (cycle - 0.3) / 0.7;
    const bob = (thrust - 0.5) * this.walkAmount;

    this.peck = damp(this.peck, pose.pecking ? 1 : 0, 16, dt);
    const nod = this.peck * (0.85 + Math.sin(this.time * 26) * 0.15);
    const lean = pose.grounded ? -0.12 - bob * 0.65 - nod * 1.75 : -0.75 - pose.pitch * 0.25;
    this.neck.rotation.x = damp(this.neck.rotation.x, lean, pose.grounded ? 30 : 10, dt);
    this.neck.position.z = -0.062 - (pose.grounded ? bob * 0.028 : 0.006);
    const level = -this.neck.rotation.x * (1 - this.peck * 0.75) - (pose.grounded ? 0 : pose.pitch * 0.35);
    this.head.rotation.x = damp(this.head.rotation.x, level, 25, dt);
    this.head.rotation.y = damp(this.head.rotation.y, this.glance, 14, dt);

    const sinceBlink = this.nextBlink - this.time;
    const open = sinceBlink < 0.12 ? 0.12 : 1;

    for (const eye of this.eyes) {
      eye.scale.y = damp(eye.scale.y, open, 45, dt);
    }
  }

  private updateTail(pose: PigeonPose, dt: number): void {
    const spread = pose.grounded ? 0.1 : pose.braking ? 0.42 : pose.diving ? 0.06 : 0.2;
    this.tailSpread = damp(this.tailSpread, spread, 9, dt);
    this.tail.rotation.x = damp(this.tail.rotation.x, pose.braking && !pose.grounded ? 0.7 : 0.12, 9, dt);

    for (const [index, feather] of this.tailFeathers.entries()) {
      feather.rotation.y = (index - (TAIL_FEATHERS - 1) / 2) * this.tailSpread;
    }
  }
}
