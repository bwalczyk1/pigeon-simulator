import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import type { MapConfig, SquareConfig } from "../../maps/map-config.ts";
import type { PropLayout } from "../../src/world/prop-layout.ts";
import { SQUARE_STEPS, type SquareInfo } from "../../src/world/tile-format.ts";
import { cutMesh } from "./cut.ts";
import { encodeTextured, simplify, weld } from "./geometry.ts";
import type { ObjMesh } from "./obj.ts";
import { type Bounds, findClutter, findOpenSpace, type OpenSpace, saveOpenSpace } from "./open-space.ts";
import { loadOsm } from "./osm.ts";
import { cleanPhoto } from "./photo.ts";
import { findProps, NO_PROPS, type StreetLayout } from "./props.ts";
import { outputDirectory } from "./sheets.ts";
import { encode } from "./textures.ts";
import { renderTopView } from "./top-view.ts";

/** Metres per pixel of the surface texture; the photographs have the same resolution. */
const TEXTURE_STEP = 0.05;

/** Seen at a flat angle far into the distance, so it needs far more mipmaps than the walls. */
const TEXTURE_LEVEL = { divisor: 1, quality: 160, flatten: 3, mipmaps: 9 };

const SURFACE_STEP = 1;
export const SURFACE_ERROR = 0.01;

/** The surface continues below the scan around it, so that no gap can open between them. */
const OVERLAP = 0.6;
const OVERLAP_DEPTH = 0.04;

const directory = (config: MapConfig) => join(outputDirectory(config), "square");

/** Smooth ground of an open space within some bounds, as far as it is above `lowest`; the texture covers exactly these. */
export function buildSurface(bounds: Bounds, { inside, ground }: OpenSpace, lowest = -Infinity): ObjMesh {
  const columns = Math.round((bounds.maxX - bounds.minX) / SURFACE_STEP) + 1;
  const rows = Math.round((bounds.maxZ - bounds.minZ) / SURFACE_STEP) + 1;
  const positions = new Float64Array(columns * rows * 3);
  const uvs = new Float32Array(columns * rows * 2);
  const corners: number[] = [];

  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const at = row * columns + column;
      const x = bounds.minX + column * SURFACE_STEP;
      const z = bounds.minZ + row * SURFACE_STEP;
      positions.set([x, ground.sample(x, z), z], at * 3);
      uvs.set([column / (columns - 1), 1 - row / (rows - 1)], at * 2);

      if (row < rows - 1 && column < columns - 1) {
        corners.push(at, at + columns, at + 1, at + 1, at + columns, at + columns + 1);
      }
    }
  }

  const cornerPositions = Uint32Array.from(corners);
  const groups = [{ material: "square", start: 0, count: corners.length }];
  const sheet: ObjMesh = { positions, uvs, cornerPositions, cornerUvs: cornerPositions, groups };
  const mesh = cutMesh(sheet, (x, y, z) => Math.max(-OVERLAP - inside.sample(x, z), lowest - y));

  // Close to the edge the surface dives below the scan, which has its own picture of the ground there.
  for (let i = 0; i < mesh.positions.length; i += 3) {
    const distance = inside.sample(mesh.positions[i], mesh.positions[i + 2]);
    mesh.positions[i + 1] -= OVERLAP_DEPTH * Math.max(0, Math.min(1, (0.3 - distance) / 0.3));
  }

  return mesh;
}

export async function buildSquare(
  config: MapConfig,
  square: SquareConfig,
): Promise<{ info: SquareInfo; space: OpenSpace; props: PropLayout }> {
  const { bounds } = square;
  const center = { x: Math.round((bounds.minX + bounds.maxX) / 2), z: Math.round((bounds.minZ + bounds.maxZ) / 2) };
  const osm = await loadOsm(config);
  const view = await renderTopView(config, bounds, TEXTURE_STEP);
  const space = findOpenSpace(config, square, osm, view);
  const clutter = findClutter(view, space);
  await saveOpenSpace(config, "square", space);
  await mkdir(directory(config), { recursive: true });

  const mesh = weld(buildSurface(bounds, space), center);
  const surface = encodeTextured(mesh, simplify(mesh, { share: 0, maxError: SURFACE_ERROR }), SQUARE_STEPS);
  await writeFile(join(directory(config), "surface.bin"), surface.bytes);

  const { width, height } = view.heights;
  const photo = cleanPhoto(view, space, clutter, square.rosettes);
  await sharp(photo, { raw: { width, height, channels: 3 } }).png({ compressionLevel: 1 }).toFile(photoFile(config));

  const info: SquareInfo = {
    center,
    bounds,
    surface: {
      file: "square/surface.bin",
      vertices: surface.vertices,
      indices: surface.indices,
      vertexBytes: surface.vertexBytes,
      steps: SQUARE_STEPS,
    },
    texture: "square/surface.ktx2",
    pavingAngle: square.pavingAngle,
    rosettes: square.rosettes,
    props: "square/props.json",
  };

  await writeFile(join(directory(config), "square.json"), JSON.stringify(info, null, 2));

  return { info, space, props: findProps(square, osm, space, clutter) };
}

/** Saves where everything stands on the square, if there is one, and in the streets. Returns the name of the file. */
export async function writeProps(config: MapConfig, square: PropLayout | null, streets: StreetLayout): Promise<string> {
  const props = square ?? NO_PROPS;
  const layout = { ...props };

  for (const [kind, places] of Object.entries(streets)) {
    Object.assign(layout, { [kind]: [...(props[kind as keyof StreetLayout] as unknown[]), ...places] });
  }

  const file = square ? "square/props.json" : "props.json";
  await writeFile(join(outputDirectory(config), file), JSON.stringify(layout));

  return file;
}

const photoFile = (config: MapConfig) => join("data/work", config.id, "square", "photo.png");

export async function buildSquareTexture(config: MapConfig): Promise<void> {
  await encode(photoFile(config), join(directory(config), "surface.ktx2"), TEXTURE_LEVEL);
}
