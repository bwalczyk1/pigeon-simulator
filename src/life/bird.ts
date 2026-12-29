import { Euler, MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import { angleTo } from "../pigeon/pigeon-body.ts";
import type { Ground, Spot } from "./ground.ts";
import type { Meal, Meals } from "./meals.ts";

/** Height of the body above the feet of a bird of the size of a pigeon. */
const BIRD_HEIGHT = 0.12;

const WALK_SPEED = 0.42;
const HURRY_SPEED = 1.5;
const STRIDE_LENGTH = 0.13;
const FOOD_SIGHT = 7;
/** Seconds between two bites, slower than the player. */
const BITE_TIME = 2.4;
const CRUISE_SPEED = 8.5;
const TAKEOFF_TIME = 1.7;

const { damp, lerp } = MathUtils;

interface Flight {
  from: Vector3;
  to: Spot;
  time: number;
  duration: number;
  height: number;
  /** Sideways bulge of the path. */
  curve: number;
  delay: number;
}

/** A pigeon of the flock: pecks around on the ground and flies off when something scares it. */
export class Bird {
  readonly position = new Vector3();
  readonly previous = new Vector3();
  /** Position and attitude as drawn. */
  readonly matrix = new Matrix4();
  readonly size: number;
  /** Of the body above the feet. */
  readonly height: number;
  private readonly scale: Vector3;
  yaw = 0;
  pitch = 0;
  roll = 0;
  light = 1;
  /** Animation: wing beat, spread wings, pecking and position in the stride. */
  beat: number;
  air = 0;
  peck = 0;
  stride = 0;
  /** Where the bird pecks around. */
  home: Spot = { x: 0, y: 0, z: 0, sunny: true };
  private readonly random: () => number;
  private spot: Spot = this.home;
  private goal: Spot[] = [];
  private speed = WALK_SPEED;
  private meal: Meal | null = null;
  private wait = 0;
  private pecking = false;
  private untilBite = BITE_TIME;
  private flight: Flight | null = null;

  /** `size` compared with a pigeon. */
  constructor(random: () => number, size = 1) {
    this.random = random;
    this.size = size;
    this.height = BIRD_HEIGHT * size;
    this.scale = new Vector3(size, size, size);
    this.beat = random() * 6;
  }

  // The drawing code sorts by these.
  get x(): number {
    return this.position.x;
  }

  get z(): number {
    return this.position.z;
  }

  get isFlying(): boolean {
    return this.flight !== null;
  }

  /** Waiting for its turn to take off does not count as flying yet. */
  get isAirborne(): boolean {
    return this.flight !== null && this.flight.delay <= 0;
  }

  place(spot: Spot, home: Spot): void {
    this.settle(spot);
    this.home = home;
    this.yaw = this.random() * Math.PI * 2;
    this.previous.copy(this.position);
    this.light = Number(spot.sunny);
    this.wait = this.random() * 3;
  }

  flyTo(to: Spot, home: Spot, delay: number): void {
    const distance = Math.hypot(to.x - this.position.x, to.z - this.position.z);
    this.home = home;
    this.meal = null;

    this.flight = {
      from: this.position.clone(),
      to,
      time: 0,
      duration: TAKEOFF_TIME + distance / CRUISE_SPEED,
      height: 2.5 + distance * 0.13 + this.random() * 2.5,
      curve: (this.random() - 0.3) * Math.min(9, distance * 0.35),
      delay,
    };
  }

  /** Runs a few steps away from somebody. */
  avoid(ground: Ground, x: number, z: number): void {
    const away = Math.atan2(this.spot.z - z, this.spot.x - x) + (this.random() - 0.5) * 0.8;
    const way = ground.way(this.spot, this.spot.x + Math.cos(away) * 1.4, this.spot.z + Math.sin(away) * 1.4);

    if (way) {
      this.goal = way;
      this.speed = HURRY_SPEED;
      this.pecking = false;
      this.meal = null;
    }
  }

  step(ground: Ground, meals: Meals | null, dt: number): void {
    this.previous.copy(this.position);

    if (this.flight) {
      this.fly(this.flight, dt);
    } else {
      this.feed(ground, meals, dt);
    }

    this.light = damp(this.light, Number(this.spot.sunny), 3, dt);
  }

  /** `alpha` is the position between the last two steps. */
  updateMatrix(alpha: number): void {
    const place = this.previous.clone().lerp(this.position, alpha);
    this.matrix.compose(place, new Quaternion().setFromEuler(new Euler(this.pitch, this.yaw, this.roll, "YXZ")), this.scale);
  }

  private fly(flight: Flight, dt: number): void {
    if (flight.delay > 0) {
      flight.delay -= dt;

      return;
    }

    flight.time += dt;
    const { from, to, duration, height, curve } = flight;
    const share = Math.min(1, flight.time / duration);

    if (share === 1) {
      this.flight = null;
      this.settle(to);
      this.wait = 0.4 + this.random();
      this.pecking = false;

      return;
    }

    // Leaves steeply, slows down before landing.
    const along = share * share * (3 - 2 * share) * 0.6 + share * 0.4;
    const bulge = Math.sin(share * Math.PI) * curve;
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const length = Math.hypot(dx, dz) || 1;

    this.position.set(
      from.x + dx * along - (dz / length) * bulge,
      lerp(from.y, to.y + this.height, along) + Math.sin(share ** 0.75 * Math.PI) * height,
      from.z + dz * along + (dx / length) * bulge,
    );

    const moved = this.position.clone().sub(this.previous);
    const heading = Math.atan2(-moved.x, -moved.z);
    const turn = angleTo(this.yaw, heading);
    this.yaw += turn * Math.min(1, 9 * dt);
    this.roll = damp(this.roll, MathUtils.clamp(turn * 1.2, -0.8, 0.8), 6, dt);
    this.pitch = damp(this.pitch, MathUtils.clamp(Math.atan2(moved.y, Math.hypot(moved.x, moved.z)) * 0.6, -0.5, 0.7), 8, dt);
    this.air = damp(this.air, 1, 16, dt);
    this.peck = damp(this.peck, 0, 14, dt);
    this.spot = to;

    const gliding = share > 0.45 && share < 0.8;

    if (gliding) {
      // Comes to rest with the wings spread.
      this.beat += angleTo(this.beat, 0.1) * Math.min(1, 10 * dt);
    } else {
      this.beat += dt * Math.PI * 2 * (share < 0.4 ? 7.5 : 6);
    }
  }

  private feed(ground: Ground, meals: Meals | null, dt: number): void {
    this.air = damp(this.air, 0, 12, dt);
    this.pitch = damp(this.pitch, 0, 10, dt);
    this.roll = damp(this.roll, 0, 10, dt);

    if (this.goal.length > 0) {
      this.walk(dt);
    } else {
      this.wait -= dt;

      if (this.wait <= 0) {
        this.choose(ground, meals);
      }
    }

    this.eat(meals, dt);
    const nod = this.pecking ? 0.72 + Math.sin(this.beat * 2.2) * 0.28 : 0;
    this.beat += this.pecking ? dt * 9 : 0;
    this.peck = damp(this.peck, nod, 18, dt);
  }

  private choose(ground: Ground, meals: Meals | null): void {
    const food = meals?.within(this.spot.x, this.spot.y, this.spot.z, FOOD_SIGHT) ?? null;

    if (food && Math.hypot(food.x - this.spot.x, food.z - this.spot.z) > 0.3) {
      // Stops with the beak above the food.
      const angle = Math.atan2(this.spot.z - food.z, this.spot.x - food.x) + (this.random() - 0.5);
      this.goal = ground.way(this.spot, food.x + Math.cos(angle) * 0.2, food.z + Math.sin(angle) * 0.2) ?? [];
      this.meal = this.goal.length > 0 ? food : null;
      this.speed = WALK_SPEED * 1.8;
      this.pecking = false;
    } else if (this.random() < 0.55) {
      this.pecking = this.random() < 0.75;
      this.wait = 0.6 + this.random() * 2.2;

      return;
    } else {
      const angle = this.random() * Math.PI * 2;
      const distance = this.random() * 3.2;
      const way = ground.way(this.spot, this.home.x + Math.cos(angle) * distance, this.home.z + Math.sin(angle) * distance);
      this.goal = way ?? [];
      this.speed = WALK_SPEED;
      this.pecking = false;
    }

    this.wait = 0.3 + this.random();
  }

  private walk(dt: number): void {
    const [next] = this.goal;
    const dx = next.x - this.spot.x;
    const dz = next.z - this.spot.z;
    const length = Math.hypot(dx, dz);
    const step = this.speed * dt;
    this.yaw += angleTo(this.yaw, Math.atan2(-dx, -dz)) * Math.min(1, 9 * dt);
    this.stride += (step / (STRIDE_LENGTH * this.size)) * Math.PI;

    if (length <= step) {
      this.goal.shift();
      this.settle(next, false);

      if (this.goal.length === 0 && this.meal) {
        this.pecking = true;
        this.wait = 60;
        this.untilBite = BITE_TIME;
      }
    } else {
      const share = step / length;
      const { x, y, z } = this.spot;
      this.settle({ x: x + dx * share, y: y + (next.y - y) * share, z: z + dz * share, sunny: next.sunny }, false);
    }
  }

  private eat(meals: Meals | null, dt: number): void {
    const { meal } = this;

    if (!meal || !meals || this.goal.length > 0) {
      return;
    }

    if (!meals.items.includes(meal)) {
      this.meal = null;
      this.pecking = false;
      this.wait = 0;

      return;
    }

    this.yaw += angleTo(this.yaw, Math.atan2(this.spot.x - meal.x, this.spot.z - meal.z)) * Math.min(1, 8 * dt);
    this.untilBite -= dt;

    if (this.untilBite <= 0) {
      this.untilBite = BITE_TIME;
      meals.bite(meal);
    }
  }

  private settle(spot: Spot, stop = true): void {
    this.spot = spot;
    this.position.set(spot.x, spot.y + this.height, spot.z);

    if (stop) {
      this.goal = [];
      this.meal = null;
    }
  }
}
