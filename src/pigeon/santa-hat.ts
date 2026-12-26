import { BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, Group, type Material, Matrix4, Mesh, Vector3 } from "three";
import { ball, join, ring } from "../props/parts.ts";

const RED = new Color("#d3262f");
const WHITE = "#fbf8f2";

/** Joints of the soft part from the brim to the bobble: their distances and the directions in which they like to hang. */
const LINKS: { length: number; rest: Vector3; stiffness: number }[] = [
  { length: 0.036, rest: new Vector3(0, 1, 0.12), stiffness: 60 },
  { length: 0.038, rest: new Vector3(0.3, 0.8, 0.5), stiffness: 17 },
  { length: 0.038, rest: new Vector3(0.6, -0.05, 0.75), stiffness: 7 },
  { length: 0.04, rest: new Vector3(0.45, -0.9, 0.35), stiffness: 4.5 },
].map(({ rest, ...link }) => ({ ...link, rest: rest.normalize() }));

const BASE = new Vector3(0, 0.034, 0.006);
/** The brim sits higher above the beak. */
const TILT = 0.3;
const RINGS = 11;
const SIDES = 12;
const RADIUS = { brim: 0.053, tip: 0.009 };
const GRAVITY = 5.5;
/** Share of the speed per second that the air takes, which is what blows the tip backwards in flight. */
const DRAG = 7;
const LONGEST_STEP = 1 / 30;

/** Father Christmas hat whose tip swings, hangs and flutters behind, depending on what the head does. */
export class SantaHat {
  readonly object = new Group();
  private readonly bobble = new Group();
  private readonly geometry = new BufferGeometry();
  private readonly positions = new BufferAttribute(new Float32Array(RINGS * (SIDES + 1) * 3), 3);
  private readonly normals = new BufferAttribute(new Float32Array(RINGS * (SIDES + 1) * 3), 3);
  /** Joints in the world: where they are and where they were. */
  private readonly joints = LINKS.map(() => ({ now: new Vector3(), before: new Vector3() }));
  private time = 0;
  private hasStarted = false;

  constructor(materials: Material[]) {
    const vertices = RINGS * (SIDES + 1);
    const colors = Float32Array.from({ length: vertices * 3 }, (_, i) => RED.toArray()[i % 3]);
    const faces: number[] = [];

    for (let row = 0; row < RINGS - 1; row++) {
      for (let side = 0; side < SIDES; side++) {
        const at = row * (SIDES + 1) + side;
        faces.push(at, at + 1, at + SIDES + 1, at + 1, at + SIDES + 2, at + SIDES + 1);
      }
    }

    this.geometry.setAttribute("position", this.positions);
    this.geometry.setAttribute("normal", this.normals);
    this.geometry.setAttribute("color", new BufferAttribute(colors, 3));
    this.geometry.setIndex(faces);

    const brim = join([
      ring(RADIUS.brim, 0.0125, WHITE, 26).rotateX(Math.PI / 2),
      // Uneven like fur.
      ...Array.from({ length: 11 }, (_, i) => {
        const angle = (i / 11) * Math.PI * 2;

        return ball(0.0145, WHITE, [Math.cos(angle) * RADIUS.brim, 0.001, Math.sin(angle) * RADIUS.brim]);
      }),
    ]).rotateX(TILT).translate(BASE.x, BASE.y, BASE.z);

    const bobble = ball(0.02, WHITE);

    for (const material of materials) {
      const soft = new Mesh(this.geometry, material);
      const pieces = [soft, new Mesh(brim, material)];
      const tip = new Mesh(bobble, material);
      this.object.add(...pieces);
      this.bobble.add(tip);

      for (const mesh of [...pieces, tip]) {
        mesh.frustumCulled = false;
      }
    }

    this.object.add(this.bobble);
  }

  /** The tip relative to the head. */
  get tip(): Vector3 {
    return this.bobble.position;
  }

  /** `head` is the matrix of the head in the world, `speed` that of the pigeon in metres per second. */
  update(head: Matrix4, speed: number, dt: number): void {
    if (dt > 0) {
      this.swing(head, speed, Math.min(dt, LONGEST_STEP));
    }

    this.shape(head);
  }

  private swing(head: Matrix4, speed: number, dt: number): void {
    this.time += dt;
    const parent = BASE.clone().applyMatrix4(head);
    const flutter = Math.min(1, speed / 12);

    for (const [i, { length, rest, stiffness }] of LINKS.entries()) {
      const { now, before } = this.joints[i];
      const wanted = rest.clone().transformDirection(head);

      if (!this.hasStarted) {
        now.copy(parent).addScaledVector(wanted, length);
        before.copy(now);
      }

      const moved = now.clone().sub(before).multiplyScalar(Math.exp(-DRAG * dt));
      before.copy(now);
      now.add(moved);
      now.y -= GRAVITY * dt * dt;
      // The faster, the wilder the tip beats.
      now.x += Math.sin(this.time * 31 + i * 1.3) * flutter * 0.0022 * i;
      now.y += Math.sin(this.time * 37 + i * 1.7) * flutter * 0.0026 * i;

      const direction = now.clone().sub(parent);

      if (direction.lengthSq() < 1e-10) {
        direction.copy(wanted);
      }

      // Cloth resists bending, most of all where it is wide.
      direction.normalize().lerp(wanted, 1 - Math.exp(-stiffness * dt)).normalize();
      now.copy(parent).addScaledVector(direction, length);
      parent.copy(now);
    }

    this.hasStarted = true;
  }

  /** Draws the cloth around a smooth line through the joints. */
  private shape(head: Matrix4): void {
    const toHead = head.clone().invert();
    const line = new CatmullRomCurve3([BASE.clone(), ...this.joints.map(({ now }) => now.clone().applyMatrix4(toHead))]);
    const up = new Vector3();
    const side = new Vector3();
    const outward = new Vector3();
    // Turned along with the line, so that the cloth never twists.
    const front = new Vector3(0, 0, -1);

    for (let row = 0; row < RINGS; row++) {
      const share = row / (RINGS - 1);
      const middle = line.getPoint(share);
      up.copy(line.getTangent(share));

      if (row === 0) {
        up.set(0, Math.cos(TILT), Math.sin(TILT));
      }

      side.crossVectors(up, front).normalize();
      front.crossVectors(side, up).normalize();
      const radius = RADIUS.tip + (RADIUS.brim - RADIUS.tip) * (1 - share) ** 0.85;

      for (let i = 0; i <= SIDES; i++) {
        const angle = (i / SIDES) * Math.PI * 2;
        outward.copy(side).multiplyScalar(Math.cos(angle)).addScaledVector(front, -Math.sin(angle));
        const index = row * (SIDES + 1) + i;
        this.positions.setXYZ(index, middle.x + outward.x * radius, middle.y + outward.y * radius, middle.z + outward.z * radius);
        this.normals.setXYZ(index, outward.x, outward.y, outward.z);
      }
    }

    this.positions.needsUpdate = true;
    this.normals.needsUpdate = true;
    this.bobble.position.copy(line.getPoint(1));
  }
}
