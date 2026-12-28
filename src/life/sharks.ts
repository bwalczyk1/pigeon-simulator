import { Group, MathUtils, Vector3 } from "three";
import { angleTo, directionOf, type PigeonBody } from "../pigeon/pigeon-body.ts";
import type { Collider } from "../world/collider.ts";
import type { Shore, Waves } from "../world/shore.ts";
import { MOUTH, SharkModel } from "./shark-model.ts";

const PACK = 2;
/** Metres from the beach: where a swimmer catches their eye, where they give up, and how close they dare to come. */
const OFFSHORE = { noticed: 9, safe: 7, closest: 6 };
/** Seconds on the water until they come, and how much faster that is forgotten elsewhere. */
const PATIENCE = 15;
const FORGETTING = 3;
/** Seconds without anybody after they have left. */
const PAUSE = 14;

/** They come from this far out, and get this close within some seconds before one of them attacks. */
const ARRIVAL = { distance: 30, spread: 0.55 };
const CIRCLE = { time: 13, wide: 19, narrow: 6.5, waiting: 9, lead: 0.55 };
/** Seconds in the air after which they look for somebody else. */
const LOST = 2.5;
/** Seconds in which their fins can still be seen on the way back. */
const FAREWELL = 1.2;

const SPEED = { cruise: 4.4, aim: 1.6, attack: 7.2, leave: 5.5 };
const TURN_RATE = { cruise: 1.7, attack: 5 };
/** Metres between the surface and the middle of the body: with the fin in the air, at the bite, and out of sight. */
const DEPTH = { cruise: 0.42, bite: -0.04, hold: -0.14, dived: 1.9 };
/** How fast it gets there, and at the end of an attack. */
const DIVING = { usual: 2.6, attack: 9 };
/** Whoever dives this deep cannot be seen any more. */
const HIDDEN = 1.6;
/** Metres ahead in which they look for piles and ships above them. */
const LOOKOUT = 4;
const LOOK_AGAIN = 0.12;

/** The mouth opens on the last metres. */
const RISE = { from: 4.8, to: 2.2, pitch: 0.42 };
const BITE = 1.25;
/** Seconds in which it turns towards the gull before it rushes at it, which is the last warning. */
const TAKING_AIM = 0.85;
const LONGEST_ATTACK = 5;
/** Seconds in the mouth; every tug makes it shorter. */
const GRIP = 1.9;
const TUG = 0.3;

const GRAVITY = 9.8;
const LEAP = { climb: 5.2, speed: 3.4 };

/** What just happened: they came, one bit, let go, snapped at nothing or fell back into the water. */
export interface SharkEvent {
  type: "sharksCame" | "sharkBit" | "sharkSpat" | "sharkMissed" | "splashed";
  position: Vector3;
}

type State = "away" | "circling" | "attacking" | "holding" | "leaping" | "leaving";

const { clamp, damp, lerp, smoothstep } = MathUtils;

interface Swimming {
  speed: number;
  turnRate?: number;
  depth?: number;
  diving?: number;
}

/** One of them: how it moves, wherever it wants to go. */
class Shark {
  readonly position = new Vector3();
  yaw = 0;
  pitch = 0;
  mouth = 0;
  depth: number = DEPTH.dived;
  speed = 0;
  /** Metres per second upwards while it is in the air. */
  climb: number | null = null;
  private stroke = 0;
  private untilLook = 0;
  private isCovered = false;
  private readonly model = new SharkModel();
  private readonly previous = { position: new Vector3(), yaw: 0, pitch: 0, mouth: 0 };
  private readonly collider: Collider;
  private readonly shore: Shore;
  private readonly surfaceAt: Waves;

  constructor(collider: Collider, shore: Shore, surfaceAt: Waves) {
    this.collider = collider;
    this.shore = shore;
    this.surfaceAt = surfaceAt;
  }

  get group(): Group {
    return this.model.group;
  }

  get isHidden(): boolean {
    return this.climb === null && this.depth > HIDDEN;
  }

  /** Between its teeth. */
  get jaws(): Vector3 {
    const ahead = directionOf(this.yaw, this.pitch);

    return this.position.clone().addScaledVector(ahead, -MOUTH.z).setY(this.position.y - MOUTH.z * ahead.y + MOUTH.y);
  }

  appear(x: number, z: number, yaw: number): void {
    this.depth = DEPTH.dived;
    this.position.set(x, this.surfaceAt(x, z) - this.depth, z);
    this.yaw = yaw;
    this.pitch = 0;
    this.mouth = 0;
    this.climb = null;
    this.speed = SPEED.cruise;
    this.untilLook = 0;
    this.remember();
  }

  remember(): void {
    this.previous.position.copy(this.position);
    this.previous.yaw = this.yaw;
    this.previous.pitch = this.pitch;
    this.previous.mouth = this.mouth;
  }

  /** Swims on towards a place. */
  swim(target: { x: number; z: number }, { speed, turnRate = TURN_RATE.cruise, depth = DEPTH.cruise, diving = DIVING.usual }: Swimming, dt: number): void {
    const { position } = this;
    const wanted = Math.atan2(position.x - target.x, position.z - target.z);
    this.yaw += clamp(angleTo(this.yaw, wanted) * 5, -turnRate, turnRate) * dt;
    this.speed = damp(this.speed, speed, 3, dt);
    position.x -= Math.sin(this.yaw) * this.speed * dt;
    position.z -= Math.cos(this.yaw) * this.speed * dt;
    this.stayOffshore();
    this.lookAhead(dt);
    this.depth = damp(this.depth, this.isCovered && diving === DIVING.usual ? DEPTH.dived : depth, diving, dt);
    position.y = this.surfaceAt(position.x, position.z) - this.depth;
    this.stroke += (3 + this.speed * 1.3) * dt;
  }

  /** Stays where it is, with the head out of the water. */
  hover(depth: number, dt: number): void {
    const { x, z } = this.position;
    this.speed = 0;
    this.depth = damp(this.depth, depth, 7, dt);
    this.position.y = this.surfaceAt(x, z) - this.depth;
    this.stroke += 9 * dt;
  }

  leap(): void {
    this.climb = LEAP.climb;
  }

  /** Flies through the air; returns whether it is back in the water. */
  fall(dt: number): boolean {
    const { position } = this;
    this.climb! -= GRAVITY * dt;
    position.x -= Math.sin(this.yaw) * LEAP.speed * dt;
    position.z -= Math.cos(this.yaw) * LEAP.speed * dt;
    this.stayOffshore();
    position.y += this.climb! * dt;
    this.pitch = damp(this.pitch, clamp(this.climb! * 0.22, -1, 0.95), 9, dt);
    this.stroke += 12 * dt;
    const depth = this.surfaceAt(position.x, position.z) - position.y;

    if (this.climb! > 0 || depth < DEPTH.cruise) {
      return false;
    }

    this.climb = null;
    this.depth = depth;

    return true;
  }

  render(alpha: number): void {
    const { previous, group } = this;
    group.visible = !this.isHidden;

    if (group.visible) {
      group.position.lerpVectors(previous.position, this.position, alpha);
      this.model.pose(lerp(previous.mouth, this.mouth, alpha), this.stroke);
      group.rotation.set(lerp(previous.pitch, this.pitch, alpha), previous.yaw + angleTo(previous.yaw, this.yaw) * alpha, group.rotation.z);
    }
  }

  private stayOffshore(): void {
    const { position } = this;
    const missing = OFFSHORE.closest - this.shore.offshoreAt(position.x, position.z);

    if (missing > 0) {
      const { x, z } = seawards(this.shore, position);
      position.x += x * missing;
      position.z += z * missing;
    }
  }

  /** The fin gets out of the way of piles, decks and ships. */
  private lookAhead(dt: number): void {
    this.untilLook -= dt;

    if (this.untilLook > 0) {
      return;
    }

    this.untilLook = LOOK_AGAIN;

    this.isCovered = [-1, 0.5, 2, LOOKOUT].some((ahead) => {
      const { x, z } = this.position;
      const place = new Vector3(x - Math.sin(this.yaw) * ahead, this.shore.level + 12, z - Math.cos(this.yaw) * ahead);
      const above = this.collider.groundBelow(place, 13);

      return above !== null && above.kind !== "water";
    });
  }
}

const angleAround = ({ x, z }: Vector3, { position }: Shark) => Math.atan2(position.z - z, position.x - x);

/** Direction in which the beach gets farther away. */
function seawards(shore: Shore, { x, z }: { x: number; z: number }): Vector3 {
  const reach = 0.5;
  const dx = shore.offshoreAt(x + reach, z) - shore.offshoreAt(x - reach, z);
  const dz = shore.offshoreAt(x, z + reach) - shore.offshoreAt(x, z - reach);

  return new Vector3(dx, 0, dz).normalize();
}

/** Come for a gull that sits on the water for too long. The surfboard and the air are safe. */
export class Sharks {
  readonly group = new Group();
  readonly items: readonly Shark[];
  state: State = "away";
  /** Seconds on the water that they have noticed. */
  onWater = 0;
  private pause = 0;
  /** Seconds in the current state. */
  private time = 0;
  private missing = 0;
  private grip = 0;
  private attacker: Shark;
  /** Where the attack goes. */
  private readonly aim = new Vector3();
  private hasMissed = false;
  private readonly shore: Shore;
  private readonly random: () => number;

  constructor(collider: Collider, shore: Shore, surfaceAt: Waves, random: () => number = Math.random) {
    this.shore = shore;
    this.random = random;
    this.items = Array.from({ length: PACK }, () => new Shark(collider, shore, surfaceAt));
    this.attacker = this.items[0];
    this.group.add(...this.items.map(({ group }) => group));
    this.group.visible = false;
  }

  /** Whether the gull should better get off the water. */
  get isHunting(): boolean {
    return this.state === "circling" || this.state === "attacking";
  }

  reset(): void {
    this.enter("away");
    this.onWater = 0;
    this.pause = 0;
    this.missing = 0;
  }

  /** `view` is the direction in which the player looks, from where they like to attack, and `isTugging` an attempt to get free. */
  step(body: PigeonBody, { view, isTugging }: { view: number; isTugging: boolean }, dt: number): SharkEvent[] {
    this.time += dt;

    for (const shark of this.items) {
      shark.remember();
    }

    switch (this.state) {
      case "away":
        return this.wait(body, dt);

      case "circling":
        return this.circle(body, view, dt);

      case "attacking":
        return this.attack(body, dt);

      case "holding":
        return this.hold(body, isTugging, dt);

      case "leaping":
        return this.fallBack(body, dt);

      case "leaving":
        this.leave(dt);

        return [];
    }
  }

  render(alpha: number): void {
    this.group.visible = this.state !== "away";

    if (this.group.visible) {
      for (const shark of this.items) {
        shark.render(alpha);
      }
    }
  }

  private enter(state: State): void {
    this.state = state;
    this.time = 0;
  }

  private wait(body: PigeonBody, dt: number): SharkEvent[] {
    const { x, z } = body.position;
    this.pause = Math.max(0, this.pause - dt);
    const isBait = this.pause === 0 && body.mode === "swimming" && this.shore.offshoreAt(x, z) > OFFSHORE.noticed;
    this.onWater = isBait ? this.onWater + dt : Math.max(0, this.onWater - FORGETTING * dt);

    if (this.onWater < PATIENCE) {
      return [];
    }

    const out = seawards(this.shore, body.position);

    for (const [index, shark] of this.items.entries()) {
      // One from each side of the open sea.
      const angle = Math.atan2(out.z, out.x) + (index - (PACK - 1) / 2) * 2 * ARRIVAL.spread + (this.random() - 0.5) * 0.3;
      const place = { x: x + Math.cos(angle) * ARRIVAL.distance, z: z + Math.sin(angle) * ARRIVAL.distance };
      shark.appear(place.x, place.z, Math.atan2(place.x - x, place.z - z));
    }

    this.onWater = 0;
    this.missing = 0;
    this.enter("circling");

    return [{ type: "sharksCame", position: body.position.clone() }];
  }

  /** Around the gull, closer and closer. */
  private circle(body: PigeonBody, view: number, dt: number): SharkEvent[] {
    const { position } = body;
    this.missing = body.mode === "swimming" ? 0 : this.missing + dt;

    if (this.isSafe(body) || this.missing > LOST) {
      this.giveUp(body);

      return [];
    }

    const radius = lerp(CIRCLE.wide, CIRCLE.narrow, Math.min(1, this.time / CIRCLE.time));
    const [first, second] = this.items.map((shark) => angleAround(position, shark));
    // They end up on opposite sides.
    const gap = MathUtils.euclideanModulo(second - first, Math.PI * 2) - Math.PI;

    for (const [index, shark] of this.items.entries()) {
      const hurry = 1 + clamp(gap * (index === 0 ? 0.25 : -0.25), -0.3, 0.3);
      shark.swim(this.around(position, shark, radius), { speed: SPEED.cruise * hurry }, dt);
      settle(shark, dt);
    }

    if (this.time > CIRCLE.time && this.missing === 0) {
      const ahead = directionOf(view, 0);
      const inView = (shark: Shark) => shark.position.clone().sub(position).setY(0).normalize().dot(ahead);
      this.attacker = this.items.reduce((best, shark) => (inView(shark) > inView(best) ? shark : best));
      this.hasMissed = false;
      this.aim.copy(position);
      this.enter("attacking");
    }

    return [];
  }

  private attack(body: PigeonBody, dt: number): SharkEvent[] {
    const { attacker, aim } = this;
    this.escort(dt);

    if (!this.hasMissed && body.mode === "swimming") {
      aim.copy(body.position);
    } else {
      this.hasMissed = true;
    }

    // Nobody leaps after a surfboard or onto the beach.
    if (this.isSafe(body) || this.time > LONGEST_ATTACK) {
      this.giveUp(body);

      return this.hasMissed ? [{ type: "sharkMissed", position: attacker.jaws }] : [];
    }

    const distance = Math.hypot(attacker.position.x - aim.x, attacker.position.z - aim.z);
    const rise = 1 - smoothstep(distance, RISE.to, RISE.from);
    // Turns first, or it would swim around the gull in a circle.
    const facing = Math.max(0.3, directionOf(attacker.yaw, 0).dot(aim.clone().sub(attacker.position).setY(0).normalize()));
    const speed = this.time < TAKING_AIM ? SPEED.aim : SPEED.attack * facing;
    const diving = rise > 0 ? DIVING.attack : DIVING.usual;
    attacker.swim(aim, { speed, turnRate: TURN_RATE.attack, depth: lerp(DEPTH.cruise, DEPTH.bite, rise), diving }, dt);
    attacker.mouth = damp(attacker.mouth, rise, 16, dt);
    attacker.pitch = damp(attacker.pitch, rise * RISE.pitch, 12, dt);

    if (distance > BITE) {
      return [];
    }

    if (this.hasMissed) {
      attacker.leap();
      this.enter("leaping");

      return [
        { type: "splashed", position: attacker.jaws },
        { type: "sharkMissed", position: attacker.jaws },
      ];
    }

    this.grip = GRIP;
    this.enter("holding");
    this.carry(body, dt);

    return [{ type: "sharkBit", position: body.position.clone() }];
  }

  private hold(body: PigeonBody, isTugging: boolean, dt: number): SharkEvent[] {
    const { attacker } = this;
    this.escort(dt);
    this.grip -= dt + (isTugging ? TUG : 0);

    if (this.grip > 0 && body.mode === "held") {
      this.carry(body, dt);

      return [];
    }

    attacker.mouth = 1;
    this.giveUp(body);

    if (body.mode === "held") {
      body.release(directionOf(attacker.yaw, 0));
    }

    return [
      { type: "sharkSpat", position: attacker.jaws },
      { type: "splashed", position: attacker.jaws },
    ];
  }

  /** Shakes the gull a little between its teeth. */
  private carry(body: PigeonBody, dt: number): void {
    const { attacker } = this;
    attacker.hover(DEPTH.hold, dt);
    attacker.pitch = damp(attacker.pitch, 0.5, 9, dt);
    attacker.mouth = damp(attacker.mouth, 0.55, 16, dt);
    attacker.yaw += Math.sin(this.time * 15) * 1.1 * dt;
    body.hold(body.position.clone().lerp(attacker.jaws, 1 - Math.exp(-18 * dt)));
  }

  private fallBack(body: PigeonBody, dt: number): SharkEvent[] {
    const { attacker } = this;
    this.escort(dt);
    const isBack = attacker.fall(dt);
    // It snaps on the highest point.
    attacker.mouth = damp(attacker.mouth, attacker.climb !== null && attacker.climb > 0.6 ? 1 : 0, 22, dt);

    if (!isBack) {
      return [];
    }

    this.giveUp(body);

    return [{ type: "splashed", position: attacker.position.clone() }];
  }

  /** The others keep their distance while one attacks. */
  private escort(dt: number): void {
    for (const shark of this.items) {
      if (shark !== this.attacker) {
        shark.swim(this.around(this.aim, shark, CIRCLE.waiting), { speed: SPEED.cruise }, dt);
        settle(shark, dt);
      }
    }
  }

  private leave(dt: number): void {
    for (const shark of this.items) {
      const away = seawards(this.shore, shark.position).add(shark.position.clone().sub(this.aim).setY(0).normalize());
      const depth = this.time < FAREWELL ? DEPTH.cruise : DEPTH.dived;
      shark.swim(shark.position.clone().addScaledVector(away, 20), { speed: SPEED.leave, depth }, dt);
      settle(shark, dt);
    }

    if (this.time > FAREWELL && this.items.every(({ isHidden }) => isHidden)) {
      this.enter("away");
    }
  }

  private giveUp(body: PigeonBody): void {
    this.aim.copy(body.position);
    this.pause = PAUSE;
    this.enter("leaving");
  }

  private isSafe({ mode, position: { x, z } }: PigeonBody): boolean {
    return mode === "riding" || mode === "grounded" || (mode === "swimming" && this.shore.offshoreAt(x, z) < OFFSHORE.safe);
  }

  /** Where a shark has to go to swim around a place, without touching the beach. */
  private around(middle: Vector3, shark: Shark, radius: number): { x: number; z: number } {
    const angle = angleAround(middle, shark) + CIRCLE.lead;
    const place = { x: middle.x + Math.cos(angle) * radius, z: middle.z + Math.sin(angle) * radius };
    const missing = OFFSHORE.closest + 1 - this.shore.offshoreAt(place.x, place.z);

    if (missing <= 0) {
      return place;
    }

    const { x, z } = seawards(this.shore, place);

    return { x: place.x + x * missing, z: place.z + z * missing };
  }
}

/** Closes its mouth and swims level again. */
function settle(shark: Shark, dt: number): void {
  shark.mouth = damp(shark.mouth, 0, 6, dt);
  shark.pitch = damp(shark.pitch, 0, 5, dt);
}
