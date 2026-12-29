import { MathUtils, type PerspectiveCamera, Vector3 } from "three";
import { directionOf } from "../pigeon/pigeon-body.ts";
import type { Collider } from "../world/collider.ts";
import type { Waves } from "../world/shore.ts";
import type { Input } from "./input.ts";

const LOOK_SPEED = 0.0022;
const PITCH = { min: -1.35, max: 1.05 };

/** Turning with the arrow keys: radians per second, reached gradually so that a tap is a small correction. */
const ARROWS = { yaw: 1.9, pitch: 1.25, response: 9 };

const CLEARANCE = 0.12;
const FIELD_OF_VIEW = 62;
const FIRST_PERSON_FIELD_OF_VIEW = 82;
/** A phone held upright would otherwise look through a slit. */
const NARROWEST_VIEW = 46;
const TALLEST_VIEW = 96;

/** Eyes relative to the centre of the body. */
const EYE_HEIGHT = 0.1;

export type CameraMode = "third-person" | "first-person";

export interface CameraTarget {
  position: Vector3;
  roll: number;
  speed: number;
  grounded: boolean;
}

/** Follows the pigeon from behind, avoiding walls, or looks through its eyes. */
export class PigeonCamera {
  mode: CameraMode = "third-person";
  yaw = 0;
  pitch = -0.1;
  /** Where there is a sea, the camera stays above it. */
  waves: Waves | null = null;
  private distance = 1.6;
  private readonly arrowSpeed = { yaw: 0, pitch: 0 };
  private readonly focus = new Vector3();
  private readonly camera: PerspectiveCamera;
  private readonly collider: Collider;

  constructor(camera: PerspectiveCamera, collider: Collider) {
    this.camera = camera;
    this.collider = collider;
  }

  look(input: Input, sensitivity = 1, invertY = false): void {
    const { x, y } = input.takeLook();
    const speed = LOOK_SPEED * sensitivity;
    this.yaw -= x * speed;
    this.pitch = MathUtils.clamp(this.pitch - y * speed * (invertY ? -1 : 1), PITCH.min, PITCH.max);
  }

  /**
   * Does the same as the mouse with the arrow keys or a finger resting beside its starting point; up raises the beak.
   * Call once per simulation step.
   */
  turn(input: Pick<Input, "axis" | "touchTurn">, dt: number): void {
    const speed = this.arrowSpeed;
    const turn = MathUtils.clamp(input.axis("ArrowRight", "ArrowLeft") - input.touchTurn, -1, 1);
    speed.yaw = MathUtils.damp(speed.yaw, turn * ARROWS.yaw, ARROWS.response, dt);
    speed.pitch = MathUtils.damp(speed.pitch, input.axis("ArrowDown", "ArrowUp") * ARROWS.pitch, ARROWS.response, dt);
    this.yaw += speed.yaw * dt;
    this.pitch = MathUtils.clamp(this.pitch + speed.pitch * dt, PITCH.min, PITCH.max);
  }

  /** False when the camera is so close that the pigeon would fill the view. */
  get showsPigeon(): boolean {
    return this.mode === "first-person" || this.distance > 0.42;
  }

  /** Jumps to the target without easing. */
  snap(target: CameraTarget): void {
    this.focus.copy(target.position);
    this.distance = this.wantedDistance(target);
  }

  toggleMode(): void {
    this.mode = this.mode === "third-person" ? "first-person" : "third-person";
    this.distance = 0.4;
  }

  update(target: CameraTarget, dt: number): void {
    const firstPerson = this.mode === "first-person";

    if (firstPerson) {
      this.focus.copy(target.position);
      this.camera.position.copy(target.position);
      this.camera.position.y += EYE_HEIGHT;
      this.camera.rotation.set(this.pitch, this.yaw, target.roll * 0.45, "YXZ");
    } else {
      this.follow(target, dt);
    }

    const speedUp = MathUtils.clamp((target.speed - 10) / 20, 0, 1) * 20;
    const fieldOfView = this.fitHeight((firstPerson ? FIRST_PERSON_FIELD_OF_VIEW : FIELD_OF_VIEW) + speedUp);
    this.camera.fov = MathUtils.damp(this.camera.fov, fieldOfView, 4, dt);
    this.camera.updateProjectionMatrix();
  }

  /** Raises the vertical angle on upright screens until the horizontal one is wide enough. */
  private fitHeight(fieldOfView: number): number {
    const width = Math.tan(MathUtils.degToRad(NARROWEST_VIEW) / 2);
    const needed = MathUtils.radToDeg(Math.atan(width / this.camera.aspect)) * 2;

    return Math.max(fieldOfView, Math.min(TALLEST_VIEW, needed));
  }

  private follow(target: CameraTarget, dt: number): void {
    // The focus trails a little, so that speed can be felt.
    const stiffness = target.grounded ? 14 : 22;
    this.focus.lerp(target.position, 1 - Math.exp(-stiffness * dt));

    const pivot = this.focus.clone();
    pivot.y += target.grounded ? 0.16 : 0.3;
    const backwards = directionOf(this.yaw, this.pitch).negate();
    const wanted = this.wantedDistance(target);
    const obstacle = this.collider.raycast(pivot, backwards, wanted + CLEARANCE);
    const free = obstacle ? Math.max(0.25, obstacle.distance - CLEARANCE) : wanted;

    // Closing in has to be immediate, otherwise the camera would see through the wall.
    this.distance = free < this.distance ? free : MathUtils.damp(this.distance, free, 4, dt);
    this.camera.position.copy(pivot).addScaledVector(backwards, this.distance);
    this.pushOut();
    this.camera.rotation.set(this.pitch, this.yaw, 0, "YXZ");
  }

  private wantedDistance(target: CameraTarget): number {
    return target.grounded ? 1.15 : 1.6 + target.speed * 0.022;
  }

  private pushOut(): void {
    const contact = this.collider.sphereContact(this.camera.position, CLEARANCE);

    if (contact) {
      this.camera.position.addScaledVector(contact.normal, contact.depth);
    }

    stayDry(this.camera.position, this.waves);
  }
}

/** Lifts a camera out of a wave. */
export function stayDry(position: Vector3, waves: Waves | null): void {
  if (waves) {
    position.y = Math.max(position.y, waves(position.x, position.z) + CLEARANCE);
  }
}
