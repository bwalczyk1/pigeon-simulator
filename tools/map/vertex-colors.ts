import sharp from "sharp";
import type { ObjMesh } from "./obj.ts";

/** Sampling the half-size image is plenty for a colour per vertex and four times lighter. */
const DOWNSCALE = 2;
const MAX_SAMPLES_PER_EDGE = 8;

/** Averages the texture around every source position. Returns sRGB bytes. */
export async function sampleVertexColors(mesh: ObjMesh, textures: Map<string, string>): Promise<Uint8Array> {
  const count = mesh.positions.length / 3;
  const sums = new Float64Array(count * 3);
  const weights = new Float64Array(count);

  for (const group of mesh.groups) {
    const file = textures.get(group.material);

    if (!file) {
      throw new Error(`material ${group.material} has no texture`);
    }

    const meta = await sharp(file, { limitInputPixels: false }).metadata();

    const { data, info } = await sharp(file, { limitInputPixels: false })
      .resize({ width: Math.max(1, meta.width / DOWNSCALE), height: Math.max(1, meta.height / DOWNSCALE), fit: "fill" })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    for (let corner = group.start; corner < group.start + group.count; corner += 3) {
      const uv = [0, 1, 2].map((k) => {
        const index = mesh.cornerUvs[corner + k] * 2;

        return [mesh.uvs[index] * info.width, (1 - mesh.uvs[index + 1]) * info.height];
      });

      const longest = Math.max(
        Math.hypot(uv[0][0] - uv[1][0], uv[0][1] - uv[1][1]),
        Math.hypot(uv[1][0] - uv[2][0], uv[1][1] - uv[2][1]),
        Math.hypot(uv[2][0] - uv[0][0], uv[2][1] - uv[0][1]),
      );

      const steps = Math.max(1, Math.min(MAX_SAMPLES_PER_EDGE, Math.ceil(longest / 2)));

      for (let i = 0; i < steps; i++) {
        for (let j = 0; j < steps - i; j++) {
          const b = [(i + 1 / 3) / steps, (j + 1 / 3) / steps, 0];
          b[2] = 1 - b[0] - b[1];
          const x = Math.min(info.width - 1, Math.floor(b[0] * uv[0][0] + b[1] * uv[1][0] + b[2] * uv[2][0]));
          const y = Math.min(info.height - 1, Math.floor(b[0] * uv[0][1] + b[1] * uv[1][1] + b[2] * uv[2][1]));
          const texel = (Math.max(0, y) * info.width + Math.max(0, x)) * info.channels;

          for (let k = 0; k < 3; k++) {
            const vertex = mesh.cornerPositions[corner + k];
            const weight = b[k] * b[k];
            weights[vertex] += weight;

            for (let channel = 0; channel < 3; channel++) {
              sums[vertex * 3 + channel] += data[texel + channel] * weight;
            }
          }
        }
      }
    }
  }

  const colors = new Uint8Array(count * 3);

  for (let vertex = 0; vertex < count; vertex++) {
    for (let channel = 0; channel < 3; channel++) {
      colors[vertex * 3 + channel] = Math.round(sums[vertex * 3 + channel] / Math.max(1e-9, weights[vertex]));
    }
  }

  return colors;
}
