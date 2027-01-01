import type { ObjMesh } from "./obj.ts";

/** Largest distance of a wall or roof from its ideal plane that counts as scanning noise, in metres. */
const TOLERANCE = 0.24;
/** Largest angle between a triangle and the plane it belongs to, as the cosine. */
const MIN_ALIGNMENT = Math.cos((32 * Math.PI) / 180);
/** Smaller planes are left as they are: they belong to ornaments, statues and trees. */
const MIN_AREA = 2.5;
/** Planes leaning less than this are walls and become exactly vertical (y component of the normal). */
const WALL_LEAN = 0.14;
const NORMAL_SMOOTHING = 4;
/** How strongly a point resists being moved away from its scanned position. */
const INERTIA = 0.02;

interface Plane {
  normal: [number, number, number];
  offset: number;
  area: number;
}

interface Faces {
  count: number;
  normals: Float32Array;
  centers: Float32Array;
  areas: Float32Array;
  /** Three neighbours per face, -1 where the surface ends. */
  neighbors: Int32Array;
}

function analyse({ positions, cornerPositions }: ObjMesh): Faces {
  const count = cornerPositions.length / 3;
  const normals = new Float32Array(count * 3);
  const centers = new Float32Array(count * 3);
  const areas = new Float32Array(count);
  const neighbors = new Int32Array(count * 3).fill(-1);
  const open = new Map<number, number>();
  const points = positions.length / 3;

  for (let face = 0; face < count; face++) {
    const [a, b, c] = [0, 1, 2].map((k) => cornerPositions[face * 3 + k] * 3);
    const u = [0, 1, 2].map((axis) => positions[b + axis] - positions[a + axis]);
    const v = [0, 1, 2].map((axis) => positions[c + axis] - positions[a + axis]);
    const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const length = Math.hypot(...normal);
    areas[face] = length / 2;

    for (let axis = 0; axis < 3; axis++) {
      normals[face * 3 + axis] = length > 0 ? normal[axis] / length : 0;
      centers[face * 3 + axis] = (positions[a + axis] + positions[b + axis] + positions[c + axis]) / 3;
    }

    for (let k = 0; k < 3; k++) {
      const from = cornerPositions[face * 3 + k];
      const to = cornerPositions[face * 3 + ((k + 1) % 3)];
      const key = Math.min(from, to) * points + Math.max(from, to);
      const other = open.get(key);

      if (other === undefined) {
        open.set(key, face * 3 + k);
      } else {
        neighbors[face * 3 + k] = Math.floor(other / 3);
        neighbors[other] = face;
        open.delete(key);
      }
    }
  }

  return { count, normals, centers, areas, neighbors };
}

/** Averages normals with their neighbours, but not across edges. */
function smoothNormals({ count, normals, areas, neighbors }: Faces): Float32Array {
  let current = normals;

  for (let pass = 0; pass < NORMAL_SMOOTHING; pass++) {
    const next = new Float32Array(current.length);

    for (let face = 0; face < count; face++) {
      const at = face * 3;
      let x = current[at] * areas[face];
      let y = current[at + 1] * areas[face];
      let z = current[at + 2] * areas[face];

      for (let k = 0; k < 3; k++) {
        const other = neighbors[at + k];

        if (other >= 0) {
          const o = other * 3;
          const alignment = current[at] * current[o] + current[at + 1] * current[o + 1] + current[at + 2] * current[o + 2];
          const weight = areas[other] * Math.max(0, alignment) ** 2;
          x += current[o] * weight;
          y += current[o + 1] * weight;
          z += current[o + 2] * weight;
        }
      }

      const length = Math.hypot(x, y, z) || 1;
      next[at] = x / length;
      next[at + 1] = y / length;
      next[at + 2] = z / length;
    }

    current = next;
  }

  return current;
}

/** Plane through the middles of faces, facing the average of their normals. */
class PlaneFit {
  area = 0;
  private readonly normal = [0, 0, 0];
  private readonly center = [0, 0, 0];

  add(normals: Float32Array, centers: Float32Array, area: number, face: number): void {
    this.area += area;

    for (let axis = 0; axis < 3; axis++) {
      this.normal[axis] += normals[face * 3 + axis] * area;
      this.center[axis] += centers[face * 3 + axis] * area;
    }
  }

  result(): Plane {
    let [x, y, z] = this.normal;

    let length = Math.hypot(x, y, z) || 1;

    if (Math.abs(y / length) < WALL_LEAN) {
      y = 0;
      length = Math.hypot(x, z) || 1;
    }

    const normal: Plane["normal"] = [x / length, y / length, z / length];
    const offset = normal.reduce((sum, value, axis) => sum + (value * this.center[axis]) / this.area, 0);

    return { normal, offset, area: this.area };
  }
}

/** Splits the surface into flat regions. Returns the plane of every face, or -1. */
export function findPlanes(mesh: ObjMesh): { planes: Plane[]; faces: Int32Array } {
  const geometry = analyse(mesh);
  const { count, centers, areas, neighbors } = geometry;
  const normals = smoothNormals(geometry);
  const faces = new Int32Array(count).fill(-1);
  const planes: Plane[] = [];

  // Start in the calmest places: where the neighbours face the same way.
  const calm = new Float32Array(count);

  for (let face = 0; face < count; face++) {
    let sum = 0;

    for (let k = 0; k < 3; k++) {
      const other = neighbors[face * 3 + k];
      sum += other < 0 ? 0 : normals[face * 3] * normals[other * 3] + normals[face * 3 + 1] * normals[other * 3 + 1] + normals[face * 3 + 2] * normals[other * 3 + 2];
    }

    calm[face] = sum * Math.min(1, areas[face] * 20);
  }

  const order = Uint32Array.from({ length: count }, (_, i) => i).sort((a, b) => calm[b] - calm[a]);
  const visited = new Int32Array(count).fill(-1);

  for (const [attempt, seed] of order.entries()) {
    if (faces[seed] >= 0 || visited[seed] >= 0) {
      continue;
    }

    const fit = new PlaneFit();
    fit.add(normals, centers, areas[seed] + 1e-6, seed);
    let plane = fit.result();
    let refitAt = 0.3;
    const region = [seed];
    visited[seed] = attempt;

    for (let i = 0; i < region.length; i++) {
      for (let k = 0; k < 3; k++) {
        const face = neighbors[region[i] * 3 + k];

        if (face < 0 || faces[face] >= 0 || visited[face] === attempt) {
          continue;
        }

        const at = face * 3;
        const [x, y, z] = plane.normal;
        const alignment = normals[at] * x + normals[at + 1] * y + normals[at + 2] * z;
        const distance = Math.abs(centers[at] * x + centers[at + 1] * y + centers[at + 2] * z - plane.offset);

        if (alignment < MIN_ALIGNMENT || distance > TOLERANCE) {
          continue;
        }

        visited[face] = attempt;
        region.push(face);
        fit.add(normals, centers, areas[face], face);

        if (fit.area > refitAt) {
          plane = fit.result();
          refitAt = fit.area * 1.3;
        }
      }
    }

    if (fit.area < MIN_AREA) {
      continue;
    }

    for (const face of region) {
      faces[face] = planes.length;
    }

    planes.push(fit.result());
  }

  return { planes, faces };
}

/** Solves a symmetric 3x3 system by Cramer's rule. */
function solve([a, b, c, d, e, f]: number[], [x, y, z]: number[]): [number, number, number] {
  const det = a * (d * f - e * e) - b * (b * f - c * e) + c * (b * e - c * d);

  return [
    (x * (d * f - e * e) - b * (y * f - e * z) + c * (y * e - d * z)) / det,
    (a * (y * f - e * z) - x * (b * f - c * e) + c * (b * z - y * c)) / det,
    (a * (d * z - y * e) - b * (b * z - y * c) + x * (b * e - c * d)) / det,
  ];
}

/** Marks the points of all edges that belong to one triangle only. */
function findBorder(mesh: ObjMesh): Uint8Array {
  const { count, neighbors } = analyse(mesh);
  const border = new Uint8Array(mesh.positions.length / 3);

  for (let side = 0; side < count * 3; side++) {
    if (neighbors[side] < 0) {
      const face = Math.floor(side / 3) * 3;
      border[mesh.cornerPositions[side]] = 1;
      border[mesh.cornerPositions[face + ((side + 1) % 3)]] = 1;
    }
  }

  return border;
}

/**
 * Removes scanning noise from buildings: points of walls and roofs move onto the planes these are made of, and points
 * where planes meet move to the exact edge or corner. Anything further than TOLERANCE from a plane keeps its shape.
 * `keepsBorder` leaves the border of the sheet alone, whose neighbour would move the same points elsewhere.
 */
export function flattenWalls(mesh: ObjMesh, keepsBorder = false): ObjMesh {
  const { planes, faces } = findPlanes(mesh);
  const fixed = keepsBorder ? findBorder(mesh) : null;
  const points = mesh.positions.length / 3;
  const touching: (number[] | undefined)[] = new Array(points);

  for (let corner = 0; corner < mesh.cornerPositions.length; corner++) {
    const plane = faces[Math.floor(corner / 3)];

    if (plane >= 0) {
      const list = (touching[mesh.cornerPositions[corner]] ??= []);

      if (!list.includes(plane)) {
        list.push(plane);
      }
    }
  }

  const positions = mesh.positions.slice();

  for (let point = 0; point < points; point++) {
    const list = touching[point];

    if (!list || fixed?.[point]) {
      continue;
    }

    const at = point * 3;
    const old = [positions[at], positions[at + 1], positions[at + 2]];
    const matrix = [INERTIA, 0, 0, INERTIA, 0, INERTIA];
    const target = [0, 0, 0];

    for (const index of list) {
      const { normal: [x, y, z], offset } = planes[index];
      const miss = offset - (x * old[0] + y * old[1] + z * old[2]);
      matrix[0] += x * x;
      matrix[1] += x * y;
      matrix[2] += x * z;
      matrix[3] += y * y;
      matrix[4] += y * z;
      matrix[5] += z * z;
      target[0] += x * miss;
      target[1] += y * miss;
      target[2] += z * miss;
    }

    const move = solve(matrix, target);
    // Nearly parallel planes meet far away; such points stay close to where they were.
    const scale = Math.min(1, (TOLERANCE * 2) / (Math.hypot(...move) || 1));

    for (let axis = 0; axis < 3; axis++) {
      positions[at + axis] = old[axis] + move[axis] * scale;
    }
  }

  return { ...mesh, positions };
}
