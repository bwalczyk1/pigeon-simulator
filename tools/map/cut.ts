import type { ObjMesh } from "./obj.ts";

/** Triangles are split until their sides are shorter than this, so that the cut follows its outline. */
const MAX_SIDE = 0.6;

/**
 * Removes the part of a mesh where `cut` is positive. Triangles crossing the border are clipped where the value,
 * taken as linear along their sides, passes zero.
 *
 * `curtain` may return a height for a point of the new edge; the mesh is then continued straight down to it, which
 * closes the gap below a wall whose foot has been cut off. `lean` is the y component of the normal there, 0 for a wall.
 */
export function cutMesh(
  mesh: ObjMesh,
  cut: (x: number, y: number, z: number) => number,
  curtain?: (x: number, y: number, z: number, lean: number) => number | null,
): ObjMesh {
  const positions = Array.from(mesh.positions);
  const uvs = Array.from(mesh.uvs);
  const known: number[] = new Array(positions.length / 3).fill(NaN);
  const newPositions = new Map<string, number>();
  const newUvs = new Map<string, number>();
  const cornerPositions: number[] = [];
  const cornerUvs: number[] = [];
  const groups: ObjMesh["groups"] = [];

  type Corner = { position: number; uv: number };

  const valueOf = (position: number) => {
    known[position] ??= NaN;

    if (Number.isNaN(known[position])) {
      known[position] = cut(positions[position * 3], positions[position * 3 + 1], positions[position * 3 + 2]);
    }

    return known[position];
  };

  /** Point between two corners; shared by both triangles of that side, so no cracks open. */
  const between = (a: Corner, b: Corner, share: number, kind: string): Corner => {
    const [from, to, t] = a.position < b.position ? [a, b, share] : [b, a, 1 - share];

    const interpolate = (cache: Map<string, number>, values: number[], size: number, i: number, j: number) => {
      const key = `${kind} ${from.position} ${to.position} ${i} ${j}`;
      let index = cache.get(key);

      if (index === undefined) {
        index = values.length / size;

        for (let k = 0; k < size; k++) {
          values.push(values[i * size + k] * (1 - t) + values[j * size + k] * t);
        }

        cache.set(key, index);
      }

      return index;
    };

    return {
      position: interpolate(newPositions, positions, 3, from.position, to.position),
      uv: interpolate(newUvs, uvs, 2, from.uv, to.uv),
    };
  };

  const side = (a: Corner, b: Corner) =>
    Math.hypot(...[0, 1, 2].map((axis) => positions[a.position * 3 + axis] - positions[b.position * 3 + axis]));

  const keep = (...corners: Corner[]) => {
    for (const { position, uv } of corners) {
      cornerPositions.push(position);
      cornerUvs.push(uv);
    }
  };

  const hang = (from: Corner, to: Corner, lean: number) => {
    const bottoms = [from, to].map(({ position, uv }): Corner | null => {
      const [x, y, z] = positions.slice(position * 3, position * 3 + 3);
      const bottom = curtain!(x, y, z, lean);

      if (bottom === null || bottom >= y) {
        return null;
      }

      const key = `bottom ${position}`;
      let index = newPositions.get(key);

      if (index === undefined) {
        index = positions.length / 3;
        positions.push(x, bottom, z);
        newPositions.set(key, index);
      }

      return { position: index, uv };
    });

    const [fromBottom, toBottom] = bottoms;

    if (fromBottom && toBottom) {
      keep(to, from, fromBottom);
      keep(to, fromBottom, toBottom);
    }
  };

  const leanOf = (corners: Corner[]) => {
    const [a, b, c] = corners.map(({ position }) => positions.slice(position * 3, position * 3 + 3));
    const [u, v] = [b, c].map((point) => point.map((value, axis) => value - a[axis]));
    const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];

    return Math.abs(normal[1]) / (Math.hypot(...normal) || 1);
  };

  const clip = (corners: Corner[]) => {
    const kept: Corner[] = [];
    let exit: Corner | null = null;
    let entry: Corner | null = null;

    for (const [i, corner] of corners.entries()) {
      const next = corners[(i + 1) % 3];
      const value = valueOf(corner.position);
      const nextValue = valueOf(next.position);

      if (value <= 0) {
        kept.push(corner);
      }

      if (value <= 0 !== nextValue <= 0) {
        const border = between(corner, next, value / (value - nextValue), "cut");
        kept.push(border);

        if (value <= 0) {
          exit = border;
        } else {
          entry = border;
        }
      }
    }

    for (let i = 2; i < kept.length; i++) {
      keep(kept[0], kept[i - 1], kept[i]);
    }

    if (curtain && exit && entry) {
      hang(exit, entry, leanOf(corners));
    }
  };

  const process = (a: Corner, b: Corner, c: Corner) => {
    const sides = [side(a, b), side(b, c), side(c, a)];
    const longest = Math.max(...sides);
    const own = [a, b, c].map(({ position }) => valueOf(position));

    // The values change by at most one per metre, so distant triangles need no closer look.
    if (own.every((value) => value < -longest)) {
      keep(a, b, c);
    } else if (own.every((value) => value > longest)) {
      return;
    } else if (longest <= MAX_SIDE) {
      clip([a, b, c]);
    } else {
      const first = sides.indexOf(longest);
      const [p, q, r] = [[a, b, c], [b, c, a], [c, a, b]][first];
      const half = between(p, q, 0.5, "half");
      process(p, half, r);
      process(half, q, r);
    }
  };

  for (const { material, start, count } of mesh.groups) {
    const from = cornerPositions.length;

    for (let corner = start; corner < start + count; corner += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => ({
        position: mesh.cornerPositions[corner + k],
        uv: mesh.cornerUvs[corner + k],
      }));

      process(a, b, c);
    }

    groups.push({ material, start: from, count: cornerPositions.length - from });
  }

  return {
    positions: Float64Array.from(positions),
    uvs: Float32Array.from(uvs),
    cornerPositions: Uint32Array.from(cornerPositions),
    cornerUvs: Uint32Array.from(cornerUvs),
    groups: groups.filter(({ count }) => count > 0),
  };
}
