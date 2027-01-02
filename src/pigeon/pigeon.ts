import { type BufferGeometry, MathUtils, Quaternion, type Scene, Vector3 } from "three";
import { CLICK, type Input, TOUCH } from "../engine/input.ts";
import type { Collider } from "../world/collider.ts";
import { BlobShadow } from "./blob-shadow.ts";
import { angleTo, type FlightArea, IDLE_CONTROLS, PigeonBody, type PigeonControls, SWIMMING } from "./pigeon-body.ts";
import { PigeonModel, type PigeonPose } from "./pigeon-model.ts";
import { PIGEON, type Species } from "./species.ts";

const UP = new Vector3(0, 1, 0);
const TAKEOFF_POSE_TIME = 0.5;

/** The player: connects controls, physics and the animated model. */
export class Pigeon {
  readonly body: PigeonBody;
  /** Interpolated between simulation steps, used for drawing. */
  readonly position = new Vector3();
  private readonly model: PigeonModel;
  private readonly previous = { position: new Vector3(), yaw: 0, pitch: 0, roll: 0 };
  private readonly shadow: BlobShadow;
  private readonly collider: Collider;
  private readonly tilt = new Quaternion();
  private controls: PigeonControls = IDLE_CONTROLS;
  private sinceTakeoff = Infinity;
  private pecking = false;
  /** What the pigeon does on a skateboard. */
  skating: PigeonPose["skating"] = null;

  constructor(scene: Scene, collider: Collider, area: FlightArea, species: Species = PIGEON) {
    this.collider = collider;
    this.body = new PigeonBody(collider, area, species.tuning);
    this.model = new PigeonModel(species.look);
    this.model.object.scale.setScalar(species.size);
    this.shadow = new BlobShadow(species.size);
    this.model.object.rotation.order = "YXZ";
    BlobShadow.drawAbove(this.model.object);
    scene.add(this.model.object, this.shadow.object);
  }

  set firstPerson(enabled: boolean) {
    this.model.firstPerson = enabled;
  }

  set visible(visible: boolean) {
    this.model.object.visible = visible;
  }

  /** Whether the wings beat because the player wants them to. */
  get isFlapping(): boolean {
    return this.controls.flap && this.body.mode === "flying" && !this.body.stunned;
  }

  /** Number of downstrokes so far. */
  get beats(): number {
    return this.model.beats;
  }

  /** Bank angle as drawn; nobody wants to look at the world while it turns over. */
  get roll(): number {
    const { z } = this.model.object.rotation;

    if (this.body.mode === "riding") {
      return 0;
    }

    return this.body.isLimp ? Math.sin(z) : z;
  }

  place(position: Vector3, yaw: number): void {
    this.body.place(position, yaw);
    this.remember();
    this.position.copy(position);
  }

  /** Reads the player's input; the view direction decides where the pigeon heads. */
  static controlsFrom(
    input: Pick<Input, "isHeld" | "wasPressed" | "axis">,
    aimYaw: number,
    aimPitch: number,
  ): PigeonControls {
    // The left mouse button and a finger do the same as W while they are held, and the same as the space bar when they
    // are released at once.
    const ahead = input.isHeld("KeyW", "Mouse0", TOUCH);

    return {
      aimYaw,
      aimPitch,
      flap: ahead || input.isHeld("Space"),
      dive: input.isHeld("ShiftLeft", "ShiftRight"),
      brake: input.isHeld("KeyS"),
      walkSide: input.axis("KeyA", "KeyD"),
      walkForward: Number(ahead) - Number(input.isHeld("KeyS")),
      run: input.isHeld("ShiftLeft", "ShiftRight"),
      takeoff: input.wasPressed("Space", CLICK),
    };
  }

  /** `meal` is what lies next to the pigeon; it turns there and pecks unless it has to walk on. */
  step(controls: PigeonControls, meal: { x: number; z: number } | null, dt: number): void {
    this.remember();
    this.controls = controls;
    this.pecking = meal !== null && this.body.mode === "grounded";
    this.body.step(controls, dt);

    if (this.pecking && controls.walkSide === 0 && controls.walkForward === 0) {
      this.body.turnTowards(meal!, dt);
    }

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

  /** Shows stolen food in the beak; `share` is what is left of it. */
  carry(food: BufferGeometry | null, share = 0): void {
    this.model.carry(food, share);
  }

  render(alpha: number, dt: number): void {
    const { body, previous, model } = this;
    const riding = body.mode === "riding";
    const swimming = body.mode === "swimming";
    const grounded = body.mode === "grounded" || riding || swimming;
    this.position.lerpVectors(previous.position, body.position, alpha);
    model.object.position.copy(this.position);

    model.object.rotation.set(
      MathUtils.lerp(previous.pitch, body.pitch, alpha),
      previous.yaw + angleTo(previous.yaw, body.yaw) * alpha,
      // Rolling over ends where it began.
      previous.roll + angleTo(previous.roll, body.roll) * alpha,
    );

    if (grounded) {
      this.tilt.setFromUnitVectors(UP, body.surfaceNormal);
      model.object.quaternion.premultiply(new Quaternion().slerp(this.tilt, 0.6));
    }

    const turn = riding ? this.skating?.turnAt?.(alpha) : null;

    if (turn) {
      model.object.quaternion.premultiply(turn);
    }

    model.update(
      {
        grounded,
        flapping: (this.controls.flap && !body.stunned) || body.mode === "held",
        diving: (this.controls.dive && !this.controls.brake) || body.isLimp,
        braking: this.controls.brake && !body.isLimp,
        takingOff: this.sinceTakeoff < TAKEOFF_POSE_TIME,
        speed: riding || swimming ? 0 : body.speed,
        pitch: body.pitch,
        pecking: this.pecking,
        swimming: swimming ? Math.min(1, body.speed / SWIMMING.rush) : null,
        skating: riding ? this.skating : null,
      },
      dt,
    );

    const ground = this.collider.groundBelow(this.position, BlobShadow.RANGE);
    this.shadow.update(ground, Math.max(0, (ground?.distance ?? 0) - this.body.radius));
  }

  private remember(): void {
    this.previous.position.copy(this.body.position);
    this.previous.yaw = this.body.yaw;
    this.previous.pitch = this.body.pitch;
    this.previous.roll = this.body.roll;
  }
}
