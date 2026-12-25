import { CircleGeometry, MathUtils, Mesh, MeshBasicMaterial, Quaternion, type Scene, Vector3 } from "three";
import type { Input } from "../engine/input.ts";
import type { Collider } from "../world/collider.ts";
import { type FlightArea, IDLE_CONTROLS, PigeonBody, type PigeonControls } from "./pigeon-body.ts";
import { PigeonModel } from "./pigeon-model.ts";
import { TUNING } from "./tuning.ts";

const UP = new Vector3(0, 1, 0);
const SHADOW_RANGE = 40;
const TAKEOFF_POSE_TIME = 0.5;

/** The player: connects controls, physics and the animated model. */
export class Pigeon {
  readonly body: PigeonBody;
  /** Interpolated between simulation steps, used for drawing. */
  readonly position = new Vector3();
  private readonly model = new PigeonModel();
  private readonly previous = { position: new Vector3(), yaw: 0, pitch: 0, roll: 0 };
  private readonly shadow: Mesh<CircleGeometry, MeshBasicMaterial>;
  private readonly collider: Collider;
  private readonly tilt = new Quaternion();
  private controls: PigeonControls = IDLE_CONTROLS;
  private sinceTakeoff = Infinity;
  private pecking = false;

  constructor(scene: Scene, collider: Collider, area: FlightArea) {
    this.collider = collider;
    this.body = new PigeonBody(collider, area);
    this.model.object.rotation.order = "YXZ";

    this.shadow = new Mesh(
      new CircleGeometry(0.12, 32).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({
        color: "#141a2b",
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        // The drawn surface may lie a few centimetres above the one used for collisions.
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -30,
      }),
    );

    this.shadow.renderOrder = 1;
    scene.add(this.model.object, this.shadow);
  }

  set firstPerson(enabled: boolean) {
    this.model.firstPerson = enabled;
  }

  set visible(visible: boolean) {
    this.model.object.visible = visible;
  }

  /** Bank angle as drawn. */
  get roll(): number {
    return this.model.object.rotation.z;
  }

  place(position: Vector3, yaw: number): void {
    this.body.place(position, yaw);
    this.remember();
    this.position.copy(position);
  }

  /** Reads the player's input; the view direction decides where the pigeon heads. */
  static controlsFrom(input: Input, aimYaw: number, aimPitch: number): PigeonControls {
    return {
      aimYaw,
      aimPitch,
      flap: input.isHeld("Space", "KeyW"),
      dive: input.isHeld("ShiftLeft", "ShiftRight"),
      brake: input.isHeld("KeyS"),
      walkSide: input.axis("KeyA", "KeyD"),
      walkForward: input.axis("KeyS", "KeyW"),
      run: input.isHeld("ShiftLeft", "ShiftRight"),
      takeoff: input.wasPressed("Space"),
    };
  }

  step(controls: PigeonControls, pecking: boolean, dt: number): void {
    this.remember();
    this.controls = controls;
    this.pecking = pecking && this.body.mode === "grounded";
    this.body.step(this.pecking ? { ...controls, walkSide: 0, walkForward: 0 } : controls, dt);
    this.sinceTakeoff += dt;

    for (const event of this.body.events) {
      if (event.type === "tookOff") {
        this.sinceTakeoff = 0;
        this.model.bounce(-5);
      } else {
        this.model.bounce(event.type === "landed" ? 5 : 8);
      }
    }
  }

  render(alpha: number, dt: number): void {
    const { body, previous, model } = this;
    const grounded = body.mode === "grounded";
    this.position.lerpVectors(previous.position, body.position, alpha);
    model.object.position.copy(this.position);

    model.object.rotation.set(
      MathUtils.lerp(previous.pitch, body.pitch, alpha),
      MathUtils.lerp(previous.yaw, body.yaw, alpha),
      MathUtils.lerp(previous.roll, body.roll, alpha),
    );

    if (grounded) {
      this.tilt.setFromUnitVectors(UP, body.surfaceNormal);
      model.object.quaternion.premultiply(new Quaternion().slerp(this.tilt, 0.6));
    }

    model.update(
      {
        grounded,
        flapping: this.controls.flap && !body.stunned,
        diving: this.controls.dive && !this.controls.brake,
        braking: this.controls.brake,
        takingOff: this.sinceTakeoff < TAKEOFF_POSE_TIME,
        speed: body.speed,
        pitch: body.pitch,
        pecking: this.pecking,
      },
      dt,
    );

    this.updateShadow();
  }

  /** A soft disc below the pigeon, which also helps to judge the height. */
  private updateShadow(): void {
    const ground = this.collider.groundBelow(this.position, SHADOW_RANGE);
    this.shadow.visible = ground !== null;

    if (!ground) {
      return;
    }

    const height = Math.max(0, ground.distance - TUNING.radius);
    this.shadow.position.copy(ground.point).addScaledVector(ground.normal, 0.025);
    this.shadow.quaternion.setFromUnitVectors(UP, ground.normal);
    this.shadow.scale.setScalar(1 + Math.min(height, 1) * 0.5 + height * 0.05);
    this.shadow.material.opacity = 0.45 * (1 - height / SHADOW_RANGE) ** 2;
  }

  private remember(): void {
    this.previous.position.copy(this.body.position);
    this.previous.yaw = this.body.yaw;
    this.previous.pitch = this.body.pitch;
    this.previous.roll = this.body.roll;
  }
}
