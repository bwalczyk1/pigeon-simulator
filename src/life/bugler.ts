import { Color, Group, MathUtils, Matrix4, Mesh, Vector3 } from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import type { Note } from "../engine/trumpet.ts";
import type { Collider } from "../world/collider.ts";
import { createOutlineMaterial, createToonMaterial } from "../world/toon.ts";
import { ActorMesh, type ActorLook, createSilhouette } from "./actor-mesh.ts";
import { BELL, BUGLER_DEFORMATION, createBalcony, createBugler } from "./bugler-model.ts";
import { HEJNAL, HEJNAL_TIME, repeated } from "./hejnal.ts";
import { MusicNotes } from "./music-notes.ts";
import { PERSON_HEIGHT } from "./person.ts";

/** Sill of the upper window of the taller tower of St. Mary's Basilica, 50 m above the square and facing it. */
const WINDOW = { x: 110.15, y: 51.64, z: -15.3, yaw: Math.PI / 2 };
/** Places in front of and behind the wall. */
const OUTSIDE = 0.5;
const INSIDE = -1.4;
const SIZE = 1.12;
/** Generous, because reaching somebody up there is hard enough. */
const RADIUS = 0.5;

/** Seconds until the first call, and from the end of one until the next. */
const FIRST_CALL = [20, 40] as const;
const NEXT_CALL = [70, 130] as const;
const TIMES = 2;
const BREAK = 3;

/** Everything played during one appearance. */
export const CALL: readonly Note[] = repeated(HEJNAL, TIMES, BREAK);
export const CALL_TIME = HEJNAL_TIME * TIMES + BREAK * (TIMES - 1);

type Act = "away" | "coming" | "playing" | "waving" | "shocked" | "leaving";

const { damp, lerp } = MathUtils;

/** The trumpeter of St. Mary's: comes to the window now and then, plays the Hejnał and minds being interrupted. */
export class Bugler {
  readonly size = SIZE;
  readonly radius = RADIUS;
  readonly height = (PERSON_HEIGHT + 0.12) * SIZE;
  act: Act = "away";
  /** Animation: seconds, 1 for playing to -1 for waving, raised arms and droppings on the head. */
  clock = 0;
  pose = 0;
  panic = 0;
  splat = 0;
  /** Seconds since the act began, and how long it takes. */
  private elapsed = 0;
  private length = 0;
  private distance = INSIDE;
  private isDirty = false;
  private readonly random: () => number;

  constructor(random: () => number = Math.random) {
    this.random = random;
    this.reset();
  }

  get x(): number {
    return WINDOW.x - this.distance;
  }

  get y(): number {
    return WINDOW.y;
  }

  get z(): number {
    return WINDOW.z;
  }

  get yaw(): number {
    return WINDOW.yaw;
  }

  /** Whether somebody stands on the balcony. */
  get isOutside(): boolean {
    return this.distance > 0;
  }

  /** Nobody is hit twice during one appearance. */
  get isTarget(): boolean {
    return this.isOutside && (this.act === "coming" || this.act === "playing" || this.act === "waving");
  }

  /** Seconds since the first note, or null when nothing is played. */
  get playedFor(): number | null {
    return this.act === "playing" ? this.elapsed : null;
  }

  /** The end of the trumpet while playing. */
  get bell(): Vector3 {
    const [, y, z] = BELL;

    return new Vector3(this.x + z * SIZE, this.y + y * SIZE, this.z);
  }

  /** Goes back into the tower until the next call, counted from now. */
  reset(): void {
    this.begin("away", FIRST_CALL);
    this.distance = INSIDE;
    this.pose = 0;
    this.panic = 0;
    this.clean();
  }

  /** Something landed on the head, or somebody flew into it. */
  hit(isDropping = true): void {
    this.begin("shocked", [1.9, 1.9]);
    this.isDirty = isDropping;
  }

  /** Tells whether a point is inside the body. */
  contains({ x, y, z }: { x: number; y: number; z: number }): boolean {
    return y > this.y && y < this.y + this.height && Math.hypot(x - this.x, z - this.z) < RADIUS;
  }

  /** Returns true when the first note is played. */
  step(dt: number): boolean {
    this.clock += dt;
    this.elapsed += dt;
    const isOver = this.elapsed >= this.length;

    if (isOver) {
      this.changeAct();
    }

    const { act } = this;
    const isInside = act === "away" || act === "leaving";
    this.distance = damp(this.distance, isInside ? INSIDE : OUTSIDE, isInside ? 3 : 5, dt);
    this.pose = damp(this.pose, act === "playing" ? 1 : act === "waving" ? -1 : 0, 7, dt);
    this.panic = damp(this.panic, act === "shocked" ? 1 : 0, act === "shocked" ? 16 : 5, dt);
    this.splat = damp(this.splat, Number(this.isDirty), 9, dt);

    return isOver && act === "playing";
  }

  private changeAct(): void {
    switch (this.act) {
      case "away":
        this.begin("coming", [1.3, 1.3]);
        break;

      case "coming":
        this.begin("playing", [CALL_TIME, CALL_TIME]);
        break;

      case "playing":
        this.begin("waving", [3, 3]);
        break;

      case "waving":
      case "shocked":
        this.begin("leaving", [2, 2]);
        break;

      case "leaving":
        this.begin("away", NEXT_CALL);
        this.clean();
    }
  }

  private begin(act: Act, [shortest, longest]: readonly [number, number]): void {
    this.act = act;
    this.elapsed = 0;
    this.length = lerp(shortest, longest, this.random());
  }

  private clean(): void {
    this.isDirty = false;
    this.splat = 0;
  }
}

const LOOK: ActorLook<Bugler> = {
  deformation: BUGLER_DEFORMATION,

  tints: {
    shirt: () => new Color("#2b3f73"),
    trousers: () => new Color("#24345c"),
    hair: () => new Color("#5b3a22"),
    skin: () => new Color("#f6cfae"),
  },

  pose(bugler, matrix, motion, light) {
    const { x, y, z, size } = bugler;
    matrix.makeRotationY(bugler.yaw).scale({ x: size, y: size, z: size } as Vector3).setPosition(x, y, z);
    motion.set(bugler.clock, bugler.pose, bugler.panic, bugler.splat);
    light.set("#ffffff");
  },
};

/** Draws the trumpeter, the balcony and the music in the air. */
export class BuglerStage {
  readonly group = new Group();
  private readonly mesh = new ActorMesh(createBugler(), LOOK, 1);
  private readonly notes = new MusicNotes(CALL);

  constructor(collider: Collider) {
    const { geometry, collision } = createBalcony();
    const place = new Matrix4().makeRotationY(WINDOW.yaw).setPosition(WINDOW.x, WINDOW.y, WINDOW.z);
    const balcony = new Mesh(mergeVertices(geometry, 1e-4), createToonMaterial());
    const contour = new Mesh(createSilhouette(geometry), createOutlineMaterial("#2b2f42", 0.0013));

    for (const mesh of [balcony, contour]) {
      mesh.geometry.applyMatrix4(place);
      this.group.add(mesh);
    }

    for (const name of ["color", "normal"]) {
      collision.deleteAttribute(name);
    }

    collider.addGeometry(mergeVertices(collision.applyMatrix4(place)), new Vector3(), "prop");
    this.group.add(this.mesh.group, this.notes.group);
  }

  render(bugler: Bugler, viewpoint: Vector3, contourDistance: number): void {
    this.mesh.update(bugler.act === "away" ? [] : [bugler], viewpoint, contourDistance);
    this.notes.render(bugler.playedFor, bugler.bell, viewpoint);
  }
}
