import { BoxGeometry, BufferAttribute, BufferGeometry, Color, type Vector3 } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { ball, box, column, join, type Vector } from "../props/parts.ts";

/** A place on the snow, some metres down the way and to the right of its middle. */
type Surface = (way: number, aside?: number) => Vector3;

const SNOW = { light: new Color("#f8fbff"), dark: new Color("#e3ecf9"), edge: new Color("#cfdef3"), loose: new Color("#eef4fd") };
const LANES = 9;

/** Jump of packed snow: metres up, along the way and across. */
export const KICKER = { height: 1.2, length: 6.5, width: 5 };
const LINE = new Color("#2f7fd6");

const GATE = { width: 9, height: 4.1, banner: 0.8, post: 0.16 };
/** Metres between two poles along the edge. */
const POLES = 24;

/** Metres that a kicker is higher than the snow around it, some metres before its edge. */
export const rise = (before: number): number => (before < 0 || before > KICKER.length ? 0 : KICKER.height * (1 - before / KICKER.length) ** 2);

/** Collects triangles of one colour each. */
class Triangles {
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];

  /** Corners run clockwise when one looks at the front. */
  quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, color: Color): void {
    for (const corner of [a, c, b, a, d, c]) {
      this.positions.push(corner.x, corner.y, corner.z);
      this.colors.push(color.r, color.g, color.b);
    }
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(this.positions), 3));
    geometry.setAttribute("color", new BufferAttribute(new Float32Array(this.colors), 3));
    geometry.computeVertexNormals();

    return geometry;
  }
}

/** Lanes that the groomer left on the snow, whose outer edges go into the ground, and a bank at the lower end. */
export function createSlope(at: Surface, length: number, half: number, finish: number): BufferGeometry {
  const triangles = new Triangles();
  const rows = Math.floor(length);
  const asideOf = (lane: number) => (lane / LANES) * 2 * half - half;
  const bank = (way: number) => 1.3 * Math.max(0, 1 - (length - way) / 5) ** 2;

  const corner = (row: number, lane: number) => {
    const way = Math.min(row, length);

    if (lane < 0 || lane > LANES) {
      const edge = at(way, lane < 0 ? -half - 1.6 : half + 1.6);

      return edge.setY(edge.y - 1.4);
    }

    const point = at(way, asideOf(lane));

    return point.setY(point.y + bank(way));
  };

  for (let row = 0; row < rows; row++) {
    for (let lane = -1; lane <= LANES; lane++) {
      const isEdge = lane < 0 || lane === LANES;
      const color = isEdge ? SNOW.edge : row > finish ? SNOW.loose : lane % 2 === 0 ? SNOW.light : SNOW.dark;
      triangles.quad(corner(row, lane), corner(row + 1, lane), corner(row + 1, lane + 1), corner(row, lane + 1), color);
    }
  }

  // The bank ends steeply.
  for (let lane = 0; lane < LANES; lane++) {
    const [left, right] = [corner(rows, lane), corner(rows, lane + 1)];
    triangles.quad(left, left.clone().setY(left.y - 3), right.clone().setY(right.y - 3), right, SNOW.edge);
  }

  return triangles.build();
}

/** Bends up towards its edge, which is `edge` metres down the way and has a line that can be seen from afar. */
export function createKicker(at: Surface, edge: number): BufferGeometry {
  const triangles = new Triangles();
  const [rows, columns] = [10, 6];
  const half = KICKER.width / 2;

  const corner = (row: number, column: number, isTop = true) => {
    const before = KICKER.length * (1 - row / rows);
    const point = at(edge - before, (column / columns) * KICKER.width - half);

    return point.setY(point.y + (isTop ? rise(before) + 0.03 : -0.4));
  };

  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const isLine = row === rows - 1 || column === 0 || column === columns - 1;
      triangles.quad(corner(row, column), corner(row + 1, column), corner(row + 1, column + 1), corner(row, column + 1), isLine ? LINE : SNOW.light);
    }

    triangles.quad(corner(row, 0), corner(row, 0, false), corner(row + 1, 0, false), corner(row + 1, 0), SNOW.edge);
    triangles.quad(corner(row, columns), corner(row + 1, columns), corner(row + 1, columns, false), corner(row, columns, false), SNOW.edge);
  }

  for (let column = 0; column < columns; column++) {
    triangles.quad(corner(rows, column), corner(rows, column, false), corner(rows, column + 1, false), corner(rows, column + 1), SNOW.edge);
  }

  return triangles.build();
}

/** Poles with a red disc along both edges. */
export function createPoles(at: Surface, length: number, half: number): BufferGeometry {
  const poles: BufferGeometry[] = [];

  for (let way = POLES / 2; way < length; way += POLES) {
    for (const side of [-1, 1]) {
      const { x, y, z } = at(way, side * (half + 0.3));
      const place = (height: number): Vector => [x, y + height, z];
      poles.push(column({ bottom: 0.035, height: 2.2, sides: 7 }, "#f4b93e", place(-0.6)), ball(0.17, "#e2473c", place(1.6), [1, 1, 1]));
    }
  }

  return join(poles);
}

interface GatePlace {
  at: Vector3;
  yaw: number;
}

/** Two posts with a chequered banner between them. */
export function createGate({ at, yaw }: GatePlace): BufferGeometry {
  const { width, height, banner, post } = GATE;
  const fields = 18;
  const size = width / fields;

  const parts = [-1, 1].flatMap((side) => [
    column({ bottom: post, height: height + 1.2, sides: 10 }, "#c8402f", [(side * width) / 2, -1, 0]),
    ball(0.24, "#f4b93e", [(side * width) / 2, height + 0.3, 0]),
  ]);

  for (let field = 0; field < fields; field++) {
    for (const row of [0, 1]) {
      const color = (field + row) % 2 === 0 ? "#2b2f42" : "#ffffff";
      parts.push(box([size, banner / 2, 0.06], color, [(field + 0.5) * size - width / 2, height - banner + (row * banner) / 2, 0]));
    }
  }

  return join(parts).rotateY(yaw).translate(at.x, at.y, at.z);
}

export function createGateCollision({ at, yaw }: GatePlace): BufferGeometry {
  const { width, height, banner, post } = GATE;
  const posts = [-1, 1].map((side) => new BoxGeometry(post * 2, height + 1.2, post * 2).translate((side * width) / 2, (height - 1) / 2, 0));

  return mergeGeometries([...posts, new BoxGeometry(width, banner, 0.1).translate(0, height - banner / 2, 0)])!
    .rotateY(yaw)
    .translate(at.x, at.y, at.z);
}
