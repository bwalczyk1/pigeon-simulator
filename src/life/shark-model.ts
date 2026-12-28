import { BufferAttribute, BufferGeometry, Color, Group, MathUtils, Mesh, SphereGeometry, type Vector3 } from "three";
import { paint } from "../engine/paint.ts";
import { ball, column, hull, join, limb, type Outline, type Vector } from "../props/parts.ts";
import { createOutlineGeometry } from "../props/prop-set.ts";
import { createOutlineMaterial, createToonMaterial } from "../world/toon.ts";

/** Half the width and height of the body, and how far it reaches from its middle. */
const BODY = { width: 0.36, top: 0.34, bottom: 0.32, front: 1.15, back: 1.05 };
/** Where the jaw hangs, and how far it reaches; the snout is longer. */
const HINGE = { y: -0.07, z: -0.36 };
const JAW_LENGTH = 0.68;
const TAIL = { y: 0.03, z: 0.86 };

/** What the mouth holds is this far from the middle of the body. */
export const MOUTH = { y: -0.1, z: -0.98 };
/** Turn of the jaw when the mouth is wide open. */
const WIDE_OPEN = 0.72;

const BACK = new Color("#5f86a8");
const BELLY = new Color("#f4f7f8");
const GUMS = new Color("#e8788a");
const THROAT = "#7a2f46";
const FIN = "#53799b";
const INK = "#242a3a";

/** Width and height of the body at a distance from its middle, compared with its thickest part. */
function girthAt(z: number): number {
  const share = Math.min(1, Math.abs(z) / (z < 0 ? BODY.front : BODY.back));

  // A blunt snout, and a long way back to a thin tail.
  return z < 0 ? Math.sqrt(1 - share ** 2.2) : 1 - 0.86 * share ** 1.5;
}

/** Dark above and light below, with a soft edge that rises towards the head. */
function shade({ y, z }: Vector3): Color {
  return BELLY.clone().lerp(BACK, MathUtils.smoothstep(y + 0.045 + Math.max(0, z) * 0.06, -0.022, 0.022));
}

/** Pink, but not at the tip of the snout, where it could be seen from the front. */
const gums = ({ z }: Vector3) => (z < -0.99 ? BELLY : GUMS);

/** Skin between rings of points along the body; every ring runs from one side to the other. */
function skin(rings: Vector[][], color: Color | ((point: Vector3) => Color)): BufferGeometry {
  const width = rings[0].length;
  const indices: number[] = [];

  for (let row = 0; row + 1 < rings.length; row++) {
    for (let column = 0; column + 1 < width; column++) {
      const [a, b] = [row * width + column, (row + 1) * width + column];
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(rings.flat(2)), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  return paint(geometry, color);
}

const range = (count: number) => Array.from({ length: count + 1 }, (_, i) => i / count);

/** Outline of the body across, from the angle `from` to `to`; 0 is its right side and a quarter turn its top. */
function arc(z: number, from: number, to: number, steps: number): Vector[] {
  const girth = girthAt(z);

  return range(steps).map((share) => {
    const angle = from + (to - from) * share;
    const height = Math.sin(angle);

    return [Math.cos(angle) * BODY.width * girth, height * girth * (height > 0 ? BODY.top : BODY.bottom), z];
  });
}

/** Angle at which the outline reaches the height of the mouth. */
const lipAt = (z: number) => -Math.asin(Math.min(0.95, -HINGE.y / (BODY.bottom * Math.max(0.24, girthAt(z)))));

/** Flat inside of the mouth between the two ends of an outline. */
const across = (ring: Vector[]): Vector[] => range(4).map((share) => [ring[0][0] + (ring.at(-1)![0] - ring[0][0]) * share, ring[0][1], ring[0][2]]);

/** Teeth along both sides of the mouth and around its tip; `up` is the direction in which they point. */
function teeth(reach: number, up: 1 | -1): BufferGeometry[] {
  const count = 7;

  return [-1, 1].flatMap((side) =>
    range(count).map((share) => {
      const z = HINGE.z - 0.1 - (reach - 0.14) * share;
      const [x, y] = arc(z, lipAt(z), 0, 1)[0];
      const size = 0.055 + 0.02 * share;
      const cone = column({ bottom: size * 0.42, top: 0.002, height: size, sides: 5 }, "#ffffff");

      return cone.rotateX(up > 0 ? 0 : Math.PI).translate(side * (x - 0.02), y, z);
    }),
  );
}

/** Side views have their front at negative x and are turned to -z afterwards. */
const side = (outline: Outline, width: number) => hull(outline, width, 0.02, FIN).rotateY(-Math.PI / 2);

/** Body, upper half of the head and all fins but that of the tail. */
function createBody(): BufferGeometry {
  const nose = -BODY.front + 0.001;
  const head = range(14).map((share) => HINGE.z + (nose - HINGE.z) * Math.sin((share * Math.PI) / 2));
  const upper = head.map((z) => arc(z, lipAt(z), Math.PI - lipAt(z), 22));
  const trunk = range(16).map((share) => arc(HINGE.z + (BODY.back - HINGE.z) * share, -Math.PI / 2, Math.PI * 1.5, 48));
  const end = trunk[0].map((): Vector => [0, 0, BODY.back + 0.03]);
  const dorsal: Outline = [[-0.32, 0.24], [-0.17, 0.55], [0, 0.79], [0.21, 0.92], [0.17, 0.72], [0.17, 0.5], [0.27, 0.27]];
  const small: Outline = [[0.6, 0.1], [0.72, 0.26], [0.8, 0.27], [0.8, 0.1]];

  const pectorals = [-1, 1].map((end) =>
    hull([[-0.1, 0], [0.1, 0.42], [0.22, 0.6], [0.3, 0.58], [0.26, 0.3], [0.24, 0]], 0.05, 0.02, FIN)
      // Lies flat, points outwards and hangs down a little.
      .rotateY(-Math.PI / 2)
      .rotateZ(end * -1.95)
      .translate(end * 0.27, -0.14, -0.14),
  );

  const gills = [-1, 1].flatMap((end) =>
    [-0.3, -0.23, -0.16].map((z) => limb([end * 0.352, 0.02, z], [end * 0.335, 0.15, z + 0.03], 0.009, "#3f5f7d", 5)),
  );

  const eyes = [-1, 1].flatMap((end) => [
    ball(0.092, "#ffffff", [end * 0.215, 0.16, -0.72], [0.7, 1, 0.95]),
    ball(0.05, INK, [end * 0.268, 0.155, -0.755], [0.5, 1, 0.9]),
    ball(0.016, "#ffffff", [end * 0.29, 0.178, -0.775]),
    // A brow that looks hungry, not cruel.
    limb([end * 0.185, 0.238, -0.82], [end * 0.265, 0.263, -0.64], 0.028, FIN, 8),
  ]);

  const nostrils = [-1, 1].map((end) => ball(0.018, INK, [end * 0.065, 0.075, -1.095]));

  return join([
    skin(upper, shade),
    skin(upper.map((ring) => across(ring).reverse()), gums),
    skin([...trunk, end].map((ring) => ring.reverse()), shade),
    paint(new SphereGeometry(0.3, 16, 10).scale(1, 0.78, 0.5).translate(0, -0.04, HINGE.z + 0.02), new Color(THROAT)),
    ...teeth(JAW_LENGTH + 0.03, -1),
    side(dorsal, 0.07),
    side(small, 0.04),
    ...pectorals,
    ...gills,
    ...eyes,
    ...nostrils,
  ]);
}

/** Lower half of the head around its hinge. */
function createJaw(): BufferGeometry {
  const length = range(12).map((share) => HINGE.z + 0.06 - (JAW_LENGTH + 0.06) * Math.sin((share * Math.PI) / 2));

  const rings = length.map((z, i) => {
    // Closes at its tip, where the snout goes on.
    const slim = Math.sqrt(1 - (i / (length.length - 1)) ** 5) * 0.97;

    return arc(z, Math.PI - lipAt(z), Math.PI * 2 + lipAt(z), 16).map(([x, y]): Vector => [x * slim, HINGE.y + (y - HINGE.y) * slim, z]);
  });

  return join([
    skin(rings, BELLY),
    skin(rings.map((ring) => across(ring).reverse()), GUMS),
    ball(0.15, "#f29aa6", [0, HINGE.y, HINGE.z - 0.27], [0.95, 0.3, 1.9]),
    ...teeth(JAW_LENGTH - 0.04, 1),
  ]).translate(0, -HINGE.y, -HINGE.z);
}

/** The big fin at the end around the point where it swings. */
function createTail(): BufferGeometry {
  const fin: Outline = [[-0.02, 0.05], [0.18, 0.2], [0.42, 0.62], [0.56, 0.64], [0.44, 0.16], [0.36, 0], [0.42, -0.14], [0.46, -0.36], [0.34, -0.38], [0.14, -0.16], [-0.02, -0.06]];

  return side(fin, 0.07);
}

const toon = createToonMaterial();
const contour = createOutlineMaterial();

function solid(geometry: BufferGeometry): Group {
  const group = new Group();
  group.add(new Mesh(geometry, toon), new Mesh(createOutlineGeometry(geometry), contour));

  return group;
}

/** Cartoon shark, 2.6 m long. It looks to -z, and the middle of its body is at the origin. */
export class SharkModel {
  readonly group = new Group();
  private readonly jaw = solid(createJaw());
  private readonly tail = solid(createTail());

  constructor() {
    this.jaw.position.set(0, HINGE.y, HINGE.z);
    this.tail.position.set(0, TAIL.y, TAIL.z);
    this.group.add(solid(createBody()), this.jaw, this.tail);
    this.group.rotation.order = "YXZ";
  }

  /** `mouth` is 0 when it is closed and 1 when it is wide open; `stroke` is the phase of the tail. */
  pose(mouth: number, stroke: number): void {
    // Forwards and down.
    this.jaw.rotation.x = -mouth * WIDE_OPEN;
    this.tail.rotation.y = Math.sin(stroke) * 0.45;
    this.group.rotation.z = Math.sin(stroke - 0.8) * 0.05;
  }
}
