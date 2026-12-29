import { MathUtils, type PerspectiveCamera, Vector3 } from "three";
import type { Input } from "../engine/input.ts";
import { stayDry } from "../engine/pigeon-camera.ts";
import { directionOf } from "../pigeon/pigeon-body.ts";
import type { Collider } from "../world/collider.ts";
import type { Waves } from "../world/shore.ts";

const UP = new Vector3(0, 1, 0);

const LOOK_SPEED = 0.005;
/** Radians and metres per second with the keys. */
const TURN_SPEED = 1.5;
const MOVE_SPEED = 1.6;
/** The camera moves aside from the pigeon at most this far. */
const LONGEST_MOVE = 5;
const CLEARANCE = 0.12;
export const DISTANCE = { min: 0.45, max: 14 };
export const ZOOM = { min: 1, max: 4 };
export const TILT = { min: -30, max: 30 };
const HIGHEST_PITCH = 1.45;

/** Camera that moves freely around the pigeon while the world stands still. */
export class PhotoCamera {
  distance = 1.6;
  zoom = 1;
  /** Degrees. */
  tilt = 0;
  /** Where there is a sea, the camera stays above it. */
  waves: Waves | null = null;
  private yaw = 0;
  private pitch = 0;
  private fieldOfView = 62;
  private readonly subject = new Vector3();
  private readonly offset = new Vector3();
  private readonly camera: PerspectiveCamera;
  private readonly collider: Collider;

  constructor(camera: PerspectiveCamera, collider: Collider) {
    this.camera = camera;
    this.collider = collider;
  }

  /** Begins with what the player saw last, so that nothing jumps. */
  start(subject: Vector3, yaw: number, pitch: number): void {
    this.subject.copy(subject);
    this.offset.set(0, 0.16, 0);
    this.yaw = yaw;
    this.pitch = pitch;
    this.zoom = 1;
    this.tilt = 0;
    this.fieldOfView = this.camera.fov;
    this.distance = MathUtils.clamp(this.camera.position.distanceTo(subject), 1.1, 3);
  }

  /** Gives the lens back as it was. */
  stop(): void {
    this.camera.fov = this.fieldOfView;
    this.camera.updateProjectionMatrix();
  }

  update(input: Input, dt: number): void {
    const look = input.takeLook();
    // Turning is finer the closer the picture is.
    const speed = LOOK_SPEED / this.zoom;
    this.yaw -= look.x * speed + input.axis("ArrowLeft", "ArrowRight") * TURN_SPEED * dt;
    this.pitch = MathUtils.clamp(this.pitch - look.y * speed + input.axis("ArrowUp", "ArrowDown") * -TURN_SPEED * dt, -HIGHEST_PITCH, HIGHEST_PITCH);

    const move = new Vector3(input.axis("KeyA", "KeyD"), input.axis("KeyS", "KeyW"), 0).multiplyScalar(MOVE_SPEED * dt);
    this.offset.add(move.applyAxisAngle(UP, this.yaw)).clampLength(0, LONGEST_MOVE);
    this.place();
  }

  private place(): void {
    const { camera } = this;
    const pivot = this.reach(this.subject, this.offset);
    const backwards = directionOf(this.yaw, this.pitch).negate();
    camera.position.copy(this.reach(pivot, backwards.multiplyScalar(this.distance)));
    stayDry(camera.position, this.waves);
    camera.rotation.set(this.pitch, this.yaw, MathUtils.degToRad(this.tilt), "YXZ");
    camera.fov = MathUtils.radToDeg(Math.atan(Math.tan(MathUtils.degToRad(this.fieldOfView) / 2) / this.zoom)) * 2;
    camera.updateProjectionMatrix();
  }

  /** As far along a way as nothing is in between. */
  private reach(from: Vector3, way: Vector3): Vector3 {
    const length = way.length();

    if (length < 1e-4) {
      return from.clone();
    }

    const direction = way.clone().divideScalar(length);
    const obstacle = this.collider.raycast(from, direction, length + CLEARANCE);

    return from.clone().addScaledVector(direction, obstacle ? Math.max(0, obstacle.distance - CLEARANCE) : length);
  }
}
