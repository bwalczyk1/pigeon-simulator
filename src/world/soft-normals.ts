import { VERTEX_STRIDE } from "./tile-format.ts";

/** 16-bit numbers in a packed vertex. */
const ITEMS = VERTEX_STRIDE / 2;

/**
 * Directions in which a scanned surface faces on the whole, four signed bytes per vertex. Walls of the scan consist of
 * triangles that lean here and there, so every point takes the average of its surroundings, `rounds` times.
 */
export function softNormals(vertices: ArrayBuffer, indices: Uint32Array, rounds: number): Int8Array<ArrayBuffer> {
  const packed = new Int16Array(vertices);
  const count = packed.length / ITEMS;
  const points = new Uint32Array(count);
  const known = new Map<number, number>();

  // Where two pieces of the photograph meet, there are several vertices at the same place.
  for (let vertex = 0; vertex < count; vertex++) {
    const at = vertex * ITEMS;
    const place = packed[at] + 32768 + (packed[at + 1] + 32768) * 65536 + (packed[at + 2] + 32768) * 4294967296;
    let point = known.get(place);

    if (point === undefined) {
      point = known.size;
      known.set(place, point);
    }

    points[vertex] = point;
  }

  let normals = new Float32Array(known.size * 3);

  for (let corner = 0; corner < indices.length; corner += 3) {
    const [a, b, c] = [indices[corner] * ITEMS, indices[corner + 1] * ITEMS, indices[corner + 2] * ITEMS];
    const [ux, uy, uz] = [packed[b] - packed[a], packed[b + 1] - packed[a + 1], packed[b + 2] - packed[a + 2]];
    const [vx, vy, vz] = [packed[c] - packed[a], packed[c + 1] - packed[a + 1], packed[c + 2] - packed[a + 2]];
    const [x, y, z] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];

    // Larger triangles count for more.
    for (let k = 0; k < 3; k++) {
      const at = points[indices[corner + k]] * 3;
      normals[at] += x;
      normals[at + 1] += y;
      normals[at + 2] += z;
    }
  }

  normalize(normals);

  for (let round = 0; round < rounds; round++) {
    const next = normals.slice();

    for (let corner = 0; corner < indices.length; corner += 3) {
      const [a, b, c] = [points[indices[corner]] * 3, points[indices[corner + 1]] * 3, points[indices[corner + 2]] * 3];

      for (let axis = 0; axis < 3; axis++) {
        const sum = normals[a + axis] + normals[b + axis] + normals[c + axis];
        next[a + axis] += sum;
        next[b + axis] += sum;
        next[c + axis] += sum;
      }
    }

    normalize(next);
    normals = next;
  }

  const result = new Int8Array(count * 4);

  for (let vertex = 0; vertex < count; vertex++) {
    for (let axis = 0; axis < 3; axis++) {
      result[vertex * 4 + axis] = Math.round(normals[points[vertex] * 3 + axis] * 127);
    }
  }

  return result;
}

function normalize(vectors: Float32Array): void {
  for (let at = 0; at < vectors.length; at += 3) {
    const length = Math.hypot(vectors[at], vectors[at + 1], vectors[at + 2]) || 1;
    vectors[at] /= length;
    vectors[at + 1] /= length;
    vectors[at + 2] /= length;
  }
}
