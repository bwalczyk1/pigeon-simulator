import { type PerspectiveCamera, Vector3 } from "three";
import type { Input } from "./input.ts";

const LOOK_SPEED = 0.0025;
const SPEED = 25;
const FAST_SPEED = 90;

/** Developer camera flying through everything. */
export class FreeCamera {
  yaw = 0;
  pitch = -0.4;
  private readonly camera: PerspectiveCamera;

  constructor(camera: PerspectiveCamera) {
    this.camera = camera;
  }

  update(input: Input, dt: number): void {
    const look = input.takeLook();
    this.yaw -= look.x * LOOK_SPEED;
    this.pitch = Math.max(-1.55, Math.min(1.55, this.pitch - look.y * LOOK_SPEED));
    this.camera.rotation.set(this.pitch, this.yaw, 0, "YXZ");

    const speed = input.isHeld("ShiftLeft") ? FAST_SPEED : SPEED;

    const move = new Vector3(input.axis("KeyA", "KeyD"), 0, input.axis("KeyW", "KeyS"))
      .applyQuaternion(this.camera.quaternion)
      .setY(0);

    if (move.lengthSq() > 0) {
      move.normalize();
    }

    move.y = input.axis("KeyQ", "KeyE");
    this.camera.position.addScaledVector(move, speed * dt);
  }
}
