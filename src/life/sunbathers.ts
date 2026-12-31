import { Group, MathUtils, Matrix4, Vector3 } from "three";
import type { Towel } from "../props/beach.ts";
import { daylight } from "../world/shade.ts";
import { ActorMesh, type ActorLook } from "./actor-mesh.ts";
import { type BatherKind, createBather, SUNBATHER_DEFORMATION, SWIMWEAR } from "./bather-model.ts";
import { type Dressed, dress, type Pedestrian, PERSON_LOOK } from "./crowd.ts";
import type { MealKind } from "./meals.ts";
import { Person } from "./person.ts";
import { HIP } from "./person-model.ts";

type SunbatherKind = Extract<BatherKind, "baskingMan" | "baskingWoman">;

/** Share of the towels with somebody on them; the others are swimming. */
const OCCUPIED = 0.75;
/** Metres up to which they are drawn. */
const VISIBLE = 190;

/** Lean of the body, in radians from upright: flat on the towel, and sitting. */
const FLAT = Math.PI / 2;
const SEATED = 0.3;
/** Height of the hips above the towel. */
const HIPS = 0.19;
/** Seconds in one position, of sitting now and then, and of being angry about a dropping. */
const LIE = { shortest: 14, longest: 50 };
const SIT = { shortest: 6, longest: 16 };
const ANGRY = 6;
/** Arms below the head, like those of somebody who is startled but at rest. */
const FOLDED = 0.94;
/** Height and half the width of somebody who lies. */
const THICKNESS = 0.42;
const HALF_BODY = 0.33;

type Position = "back" | "belly" | "seat";

const { clamp, damp, lerp } = MathUtils;

/** Somebody on a towel, who turns over, sits up now and then, and jumps up when something falls down. */
export class Sunbather extends Person implements Pedestrian, Dressed {
  readonly kind: SunbatherKind;
  readonly snack: MealKind | null = null;
  readonly shirt: Dressed["shirt"];
  readonly trousers: Dressed["trousers"];
  readonly hair: Dressed["hair"];
  readonly skin: Dressed["skin"];
  /** How far the body leans back, and how far it has rolled onto the belly. */
  lean = FLAT;
  roll = 0;
  position: Position = "back";
  /** Direction from the hips to the head. */
  private readonly headX: number;
  private readonly headZ: number;
  private readonly foldsArms: boolean;

  constructor(kind: SunbatherKind, { x, y, z, yaw }: Towel, random: () => number) {
    super(random, 0.92 + random() * 0.12);
    this.kind = kind;
    const { shirt, trousers, hair, skin } = dress(random, SWIMWEAR);
    this.shirt = shirt;
    this.trousers = trousers;
    this.hair = hair;
    this.skin = skin;
    this.yaw = yaw + (random() < 0.5 ? 0 : Math.PI);
    this.headX = Math.sin(this.yaw);
    this.headZ = Math.cos(this.yaw);
    this.foldsArms = random() < 0.55;
    // The hips are a little below the middle of the body.
    this.x = x - this.headX * 0.13 * this.size;
    this.y = y;
    this.z = z - this.headZ * 0.13 * this.size;
    this.reset();
  }

  /** From 0 for lying to 1 for sitting upright. */
  get upright(): number {
    return (FLAT - this.lean) / (FLAT - SEATED);
  }

  override get height(): number {
    return lerp(THICKNESS, 1.1 * this.size, this.upright);
  }

  letGo(): MealKind | null {
    return null;
  }

  reset(): void {
    this.dirty = 0;
    this.splat = 0;
    this.panic = 0;
    this.ducking = 0;
    this.mood = "standing";
    this.position = this.random() < 0.55 ? "back" : "belly";
    this.roll = Number(this.position === "belly");
    this.lean = FLAT;
    this.timer = this.random() * LIE.longest;
  }

  /** Nobody pushes them off their towel. */
  override nudge(_x: number, _z: number): void {}

  override contains({ x, y, z }: { x: number; y: number; z: number }, margin = 0): boolean {
    const [dx, dz] = [x - this.x, z - this.z];
    // The head comes closer to the hips when somebody sits up.
    const along = clamp(dx * this.headX + dz * this.headZ, -0.72 * this.size, lerp(0.95, 0.25, this.upright) * this.size);
    const isBesideHips = along > -0.2;
    const height = isBesideHips ? this.height : THICKNESS;

    return y > this.y - margin && y < this.y + height + margin && Math.hypot(dx - this.headX * along, dz - this.headZ * along) < HALF_BODY + margin;
  }

  bask(dt: number): void {
    this.timer -= dt;
    this.calm = Math.max(0, this.calm - dt);
    this.ducking = Math.max(0, this.ducking - dt);
    this.dirty = Math.max(0, this.dirty - dt);

    if (this.mood === "shocked") {
      this.position = "seat";
    }

    if (this.timer <= 0) {
      this.changePosition();
    }

    const isStartled = this.mood === "shocked" || this.ducking > 0;
    const isSeated = this.position === "seat";
    this.lean = damp(this.lean, isSeated ? SEATED : FLAT, isStartled ? 9 : 3, dt);
    this.roll = damp(this.roll, Number(this.position === "belly"), 3.5, dt);
    const rest = isSeated ? 0 : this.position === "belly" || this.foldsArms ? FOLDED : 0;
    this.panic = damp(this.panic, isStartled ? 1 : rest, isStartled ? 14 : 4, dt);
    this.splat = damp(this.splat, this.dirty > 0 ? 1 : 0, this.dirty > 0 ? 9 : 0.8, dt);
    // Folded arms do not shake.
    this.stride = isStartled ? this.stride + 6 * dt : 0;
  }

  private changePosition(): void {
    if (this.mood === "shocked") {
      this.mood = "standing";
      this.timer = ANGRY;
    } else if (this.position !== "seat" && this.random() < 0.3) {
      this.position = "seat";
      this.timer = lerp(SIT.shortest, SIT.longest, this.random());
    } else {
      this.position = this.position === "back" ? "belly" : "back";
      this.timer = lerp(LIE.shortest, LIE.longest, this.random());
    }
  }
}

const part = new Matrix4();

const SUNBATHER_LOOK: ActorLook<Sunbather> = {
  deformation: SUNBATHER_DEFORMATION,
  tints: PERSON_LOOK.tints,

  pose(person, matrix, motion, light) {
    const { x, y, z, yaw, size, lean, roll } = person;
    // Turns around the hips: along the towel, back, and from the back onto the belly.
    matrix
      .makeRotationY(yaw)
      .multiply(part.makeRotationX(lean))
      .multiply(part.makeRotationY(roll * Math.PI))
      .scale(new Vector3(size, size, size))
      .multiply(part.makeTranslation(0, -HIP, 0));
    matrix.elements[12] += x;
    matrix.elements[13] += y + HIPS * size;
    matrix.elements[14] += z;
    // The legs stay on the towel, whatever the body does.
    motion.set(person.stride, FLAT - lean, person.panic, person.splat);
    daylight(1, light);
  },
};

/** People on their towels all along the beach. */
export class Sunbathers {
  readonly group = new Group();
  readonly people: readonly Sunbather[];
  private readonly meshes = new Map<SunbatherKind, ActorMesh<Sunbather>>();

  constructor(towels: readonly Towel[], random: () => number = Math.random) {
    this.people = towels.filter(() => random() < OCCUPIED).map((towel, i) => new Sunbather(i % 2 === 0 ? "baskingWoman" : "baskingMan", towel, random));

    for (const kind of ["baskingMan", "baskingWoman"] as const) {
      const mesh = new ActorMesh<Sunbather>(createBather(kind), SUNBATHER_LOOK, Math.max(1, this.people.length));
      this.meshes.set(kind, mesh);
      this.group.add(mesh.group);
    }
  }

  reset(): void {
    for (const person of this.people) {
      person.reset();
    }
  }

  step(dt: number): void {
    for (const person of this.people) {
      person.bask(dt);
    }
  }

  update(viewpoint: Vector3, contourDistance: number): void {
    const near = this.people.filter(({ x, z }) => Math.hypot(x - viewpoint.x, z - viewpoint.z) < VISIBLE);

    for (const [kind, mesh] of this.meshes) {
      mesh.update(near.filter((person) => person.kind === kind), viewpoint, contourDistance);
    }
  }
}
