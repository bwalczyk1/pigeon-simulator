import { MathUtils, type Vector3 } from "three";
import { BEAR } from "./white-bear-model.ts";

const SIZE = 1.06;

/** Seconds that he complains with his head off, and until he is worth hitting again. */
const UNDRESSED = 6.5;
const REST = 60;
/** Somebody can sit on his head, but flying into it this fast is something else. */
const KNOCK = { speed: 3, margin: 0.1, steepest: 0.8 };

const { damp } = MathUtils;

/** A man dressed up as a white bear, with whom people on Krupówki have had their picture taken for a hundred years. */
export class WhiteBear {
  readonly size = SIZE;
  readonly height = BEAR.height * SIZE;
  readonly radius = BEAR.radius * SIZE;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  y = 0;
  /** Somebody stands beside him for a photograph. */
  isPosing = false;
  /** Animation: seconds, an arm around somebody, the head in his hands, and droppings on it. */
  clock = 0;
  cuddle = 0;
  headless = 0;
  splat = 0;
  private untilDressed = 0;
  private untilTarget = 0;
  private isDirty = false;

  constructor({ x, z, yaw }: { x: number; z: number; yaw: number }) {
    this.x = x;
    this.z = z;
    this.yaw = yaw;
  }

  /** Whether his head is where it belongs, so that one can sit on it. */
  get isDressed(): boolean {
    return this.untilDressed === 0 && this.headless < 0.3;
  }

  /** Nobody is hit twice in a row. */
  get isTarget(): boolean {
    return this.untilTarget === 0;
  }

  /** Middle of the head above the ground. */
  get face(): number {
    return this.y + BEAR.mask.y * SIZE;
  }

  reset(): void {
    this.isPosing = false;
    this.untilDressed = 0;
    this.untilTarget = 0;
    this.isDirty = false;
    this.cuddle = 0;
    this.headless = 0;
    this.splat = 0;
  }

  /** Something landed on him, or somebody flew into him: he takes his head off to see who that was. */
  hit(isDropping = true): void {
    this.untilDressed = UNDRESSED;
    this.untilTarget = REST;
    this.isDirty ||= isDropping;
  }

  contains({ x, y, z }: { x: number; y: number; z: number }, margin = 0): boolean {
    return y > this.y - margin && y < this.y + this.height + margin && Math.hypot(x - this.x, z - this.z) < this.radius + margin;
  }

  /** Whether somebody with a velocity flies into him, instead of coming down on his head. */
  isHitBy(position: Vector3, velocity: Vector3, radius: number): boolean {
    if (!this.contains(position, radius + KNOCK.margin)) {
      return false;
    }

    // Away from the line in his middle that runs from the feet to the head.
    const along = MathUtils.clamp(position.y, this.y, this.face);
    const away = position.clone();
    away.x -= this.x;
    away.y -= along;
    away.z -= this.z;
    away.normalize();

    return away.y < KNOCK.steepest && -velocity.dot(away) > KNOCK.speed;
  }

  step(dt: number): void {
    this.clock += dt;
    this.untilTarget = Math.max(0, this.untilTarget - dt);
    const wasUndressed = this.untilDressed > 0;
    this.untilDressed = Math.max(0, this.untilDressed - dt);

    if (wasUndressed && this.untilDressed === 0) {
      // Wiped clean while it was off.
      this.isDirty = false;
    }

    this.cuddle = damp(this.cuddle, Number(this.isPosing), 6, dt);
    this.headless = damp(this.headless, Number(this.untilDressed > 0), 5, dt);
    this.splat = damp(this.splat, Number(this.isDirty), this.isDirty ? 9 : 3, dt);
  }
}
