import sharp from "sharp";
import type { MapConfig } from "../../maps/map-config.ts";
import { Grid } from "./grid.ts";
import type { Bounds } from "./open-space.ts";
import { loadSheet, sheetBounds, sheetTextures, unpackSheet } from "./sheets.ts";

/** Below every surface of the map. */
export const NOTHING = -1000;

export interface TopView {
  /** Height of the topmost surface, NOTHING where there is none. */
  heights: Grid;
  /** Its photographed colour, RGB bytes. */
  colors: Uint8Array;
}

/** Looks at the scanned city straight from above, like an aerial photograph without perspective. */
export async function renderTopView(
  config: MapConfig,
  bounds: Bounds,
  step: number,
  sheets = config.sheets,
): Promise<TopView> {
  const heights = Grid.covering(bounds, step);
  heights.data.fill(NOTHING);
  const colors = new Uint8Array(heights.data.length * 3);

  const near = sheets.filter((sheet) => {
    const { minX, maxX, minZ, maxZ } = sheetBounds(config, sheet);

    return maxX > bounds.minX && minX < bounds.maxX && maxZ > bounds.minZ && minZ < bounds.maxZ;
  });

  for (const sheet of near) {
    await drawSheet(config, sheet, heights, colors);
  }

  return { heights, colors };
}

async function drawSheet(config: MapConfig, sheet: string, heights: Grid, colors: Uint8Array): Promise<void> {
  const mesh = await loadSheet(config, sheet);
  const textures = new Map((await sheetTextures(await unpackSheet(config, sheet))).map((t) => [t.material, t.file]));
  const { width, height, minX, minZ, step } = heights;

  /** First corners of the triangles that reach into the view; those of neighbouring sheets hardly ever do. */
  const visible = ({ start, count }: { start: number; count: number }) => {
    const maxX = minX + width * step;
    const maxZ = minZ + height * step;
    const { positions, cornerPositions } = mesh;
    const found: number[] = [];

    for (let corner = start; corner < start + count; corner += 3) {
      const [a, b, c] = [cornerPositions[corner] * 3, cornerPositions[corner + 1] * 3, cornerPositions[corner + 2] * 3];

      if (
        Math.max(positions[a], positions[b], positions[c]) >= minX &&
        Math.min(positions[a], positions[b], positions[c]) <= maxX &&
        Math.max(positions[a + 2], positions[b + 2], positions[c + 2]) >= minZ &&
        Math.min(positions[a + 2], positions[b + 2], positions[c + 2]) <= maxZ
      ) {
        found.push(corner);
      }
    }

    return found;
  };

  for (const group of mesh.groups) {
    const triangles = visible(group);

    if (triangles.length === 0) {
      continue;
    }

    const { data, info } = await sharp(textures.get(group.material)!, { limitInputPixels: false })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    for (const corner of triangles) {
      const [a, b, c] = [0, 1, 2].map((k) => {
        const position = mesh.cornerPositions[corner + k] * 3;
        const uv = mesh.cornerUvs[corner + k] * 2;

        return {
          x: (mesh.positions[position] - minX) / step - 0.5,
          y: mesh.positions[position + 1],
          z: (mesh.positions[position + 2] - minZ) / step - 0.5,
          u: mesh.uvs[uv] * info.width,
          v: (1 - mesh.uvs[uv + 1]) * info.height,
        };
      });

      const area = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z);

      if (Math.abs(area) < 1e-9) {
        continue;
      }

      const left = Math.max(0, Math.ceil(Math.min(a.x, b.x, c.x)));
      const right = Math.min(width - 1, Math.floor(Math.max(a.x, b.x, c.x)));
      const top = Math.max(0, Math.ceil(Math.min(a.z, b.z, c.z)));
      const bottom = Math.min(height - 1, Math.floor(Math.max(a.z, b.z, c.z)));

      for (let row = top; row <= bottom; row++) {
        for (let column = left; column <= right; column++) {
          const dx = column - a.x;
          const dz = row - a.z;
          const s = (dx * (c.z - a.z) - (c.x - a.x) * dz) / area;
          const t = ((b.x - a.x) * dz - dx * (b.z - a.z)) / area;

          if (s < -1e-6 || t < -1e-6 || s + t > 1 + 1e-6) {
            continue;
          }

          const y = a.y + s * (b.y - a.y) + t * (c.y - a.y);
          const at = row * width + column;

          if (y <= heights.data[at]) {
            continue;
          }

          const u = Math.max(0, Math.min(info.width - 1, Math.floor(a.u + s * (b.u - a.u) + t * (c.u - a.u))));
          const v = Math.max(0, Math.min(info.height - 1, Math.floor(a.v + s * (b.v - a.v) + t * (c.v - a.v))));
          const texel = (v * info.width + u) * 3;
          heights.data[at] = y;
          colors[at * 3] = data[texel];
          colors[at * 3 + 1] = data[texel + 1];
          colors[at * 3 + 2] = data[texel + 2];
        }
      }
    }
  }
}
