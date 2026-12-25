import { BufferAttribute, BufferGeometry, type Color, DynamicDrawUsage, MathUtils } from "three";
import { PALETTE } from "./palette.ts";
import { torsoHalfWidth } from "./shapes.ts";

const SPAN_STEPS = 40;
const CHORD_STEPS = 16;
const LENGTH = 0.31;
const THICKNESS = 0.011;
const FEATHERS = 7;

/** Height of the shoulders above the centre of the torso. */
export const MOUNT_HEIGHT = 0.022;

export interface WingPose {
  /** Elevation at the shoulder and additional bend towards the tip, radians. */
  shoulder: number;
  bend: number;
  /** Tilt of the wing surface, leading edge down when positive. */
  twist: number;
  /** 0 spread, 1 folded against the body. */
  fold: number;
  /** Moves the tips back, used in fast flight. */
  sweep: number;
}

const { lerp, smoothstep } = MathUtils;

function leadingEdge(s: number): number {
  return -0.055 - Math.sin(s * Math.PI * 0.75) * 0.03 + s ** 3 * 0.06;
}

/** Rounded feather tips along the trailing edge, deeper towards the wing tip. */
function scallop(s: number): number {
  return 0.84 + 0.16 * Math.abs(Math.sin(s * Math.PI * FEATHERS)) ** 0.6 * lerp(0.6, 1.3, s);
}

function chord(s: number): number {
  return 0.155 * (1 - smoothstep(s, 0.55, 1) * 0.62) * scallop(s);
}

function colorAt(s: number, c: number): Color {
  if (s < 0.72 && ((c > 0.38 && c < 0.5) || (c > 0.62 && c < 0.74))) {
    return PALETTE.bar;
  }

  return s > 0.86 || c > 0.88 ? PALETTE.wingEdge : PALETTE.wing;
}

/** A closed, bendable wing whose vertices are posed on the CPU every frame. */
export class Wing {
  readonly geometry = new BufferGeometry();
  private readonly side: number;
  private readonly positions: BufferAttribute;
  /** Resting place of every vertex when the wing is folded, for the right side. */
  private readonly folded: Float32Array;
  private readonly columns = SPAN_STEPS + 1;
  private readonly rows = CHORD_STEPS + 1;

  /** `side` is 1 for the right wing and -1 for the left one. */
  constructor(side: number) {
    this.side = side;
    const sheet = this.columns * this.rows;
    const colors = new Float32Array(sheet * 2 * 3);
    this.positions = new BufferAttribute(new Float32Array(sheet * 2 * 3), 3).setUsage(DynamicDrawUsage);

    for (let layer = 0; layer < 2; layer++) {
      for (let i = 0; i < this.columns; i++) {
        for (let j = 0; j < this.rows; j++) {
          const s = i / SPAN_STEPS;
          // Undoing the feather scallops keeps the dark bars straight.
          colorAt(s, (j / CHORD_STEPS) * scallop(s)).toArray(colors, this.vertex(layer, i, j) * 3);
        }
      }
    }

    this.folded = this.createFoldedPose();
    this.geometry.setAttribute("position", this.positions);
    this.geometry.setAttribute("color", new BufferAttribute(colors, 3));
    this.geometry.setIndex(this.createIndices());
    this.pose({ shoulder: 0, bend: 0, twist: 0, fold: 0, sweep: 0 });
  }

  pose(pose: WingPose): void {
    const step = LENGTH / SPAN_STEPS;
    const array = this.positions.array;
    let x = 0;
    let y = 0;

    for (let i = 0; i < this.columns; i++) {
      const s = i / SPAN_STEPS;
      const angle = pose.shoulder + pose.bend * s;
      const front = leadingEdge(s) + pose.sweep * s * s * 0.16;
      const depth = chord(s);
      const twist = pose.twist * (0.3 + 0.7 * s);

      for (let j = 0; j < this.rows; j++) {
        const c = j / CHORD_STEPS;
        // Lens-shaped profile, closed along the whole outline.
        const half = THICKNESS * Math.sqrt(Math.max(0, 4 * c * (1 - c))) * (1 - s ** 6) * 0.5 + 0.0005;
        const camber = Math.sin(c * Math.PI) * 0.012;
        const spreadX = 0.045 + x - Math.sin(angle) * (camber - (c - 0.3) * depth * twist);
        const spreadY = y + Math.cos(angle) * (camber - (c - 0.3) * depth * twist * -1);
        const spreadZ = front + c * depth;

        const at = (i * this.rows + j) * 3;
        const foldedX = this.folded[at];
        const foldedY = this.folded[at + 1];
        const foldedZ = this.folded[at + 2];

        for (let layer = 0; layer < 2; layer++) {
          // Folding turns the upper side of the wing towards the body.
          const offset = layer === 0 ? half : -half;
          const target = this.vertex(layer, i, j) * 3;
          const px = lerp(spreadX - Math.sin(angle) * offset, foldedX - offset, pose.fold);
          array[target] = px * this.side;
          array[target + 1] = lerp(spreadY + Math.cos(angle) * offset, foldedY, pose.fold);
          array[target + 2] = lerp(spreadZ, foldedZ, pose.fold);
        }
      }

      x += Math.cos(angle) * step;
      y += Math.sin(angle) * step;
    }

    this.positions.needsUpdate = true;
    this.geometry.computeVertexNormals();
  }

  /** The span runs along the flank and the chord hangs down from the back, resting on the torso. */
  private createFoldedPose(): Float32Array {
    const folded = new Float32Array(this.columns * this.rows * 3);

    for (let i = 0; i < this.columns; i++) {
      const s = i / SPAN_STEPS;
      const drop = 0.088 * (1 - s ** 1.7 * 0.8) * Math.min(1, 0.5 + s * 3);

      for (let j = 0; j < this.rows; j++) {
        const c = j / CHORD_STEPS;
        const y = 0.046 - s * 0.02 - c * drop;
        const z = -0.075 + (0.86 * s + 0.14 * c) * 0.265;
        // Tips reach past the body, where they meet above the tail.
        const x = Math.max(torsoHalfWidth(y, z), 0.014 + 0.016 * (1 - s)) + 0.006;
        folded.set([x, y - MOUNT_HEIGHT, z], (i * this.rows + j) * 3);
      }
    }

    return folded;
  }

  private vertex(layer: number, i: number, j: number): number {
    return layer * this.columns * this.rows + i * this.rows + j;
  }

  private createIndices(): number[] {
    const indices: number[] = [];

    const quad = (a: number, b: number, c: number, d: number) => {
      // The left wing is a mirror image, so its triangles have to be reversed.
      indices.push(...(this.side > 0 ? [a, b, c, b, d, c] : [a, c, b, b, c, d]));
    };

    for (let i = 0; i < SPAN_STEPS; i++) {
      for (let j = 0; j < CHORD_STEPS; j++) {
        quad(this.vertex(0, i, j), this.vertex(0, i, j + 1), this.vertex(0, i + 1, j), this.vertex(0, i + 1, j + 1));
        quad(this.vertex(1, i, j), this.vertex(1, i + 1, j), this.vertex(1, i, j + 1), this.vertex(1, i + 1, j + 1));
      }

      quad(this.vertex(0, i, 0), this.vertex(0, i + 1, 0), this.vertex(1, i, 0), this.vertex(1, i + 1, 0));

      quad(
        this.vertex(0, i, CHORD_STEPS),
        this.vertex(1, i, CHORD_STEPS),
        this.vertex(0, i + 1, CHORD_STEPS),
        this.vertex(1, i + 1, CHORD_STEPS),
      );
    }

    for (let j = 0; j < CHORD_STEPS; j++) {
      quad(
        this.vertex(0, SPAN_STEPS, j),
        this.vertex(0, SPAN_STEPS, j + 1),
        this.vertex(1, SPAN_STEPS, j),
        this.vertex(1, SPAN_STEPS, j + 1),
      );
    }

    return indices;
  }
}
