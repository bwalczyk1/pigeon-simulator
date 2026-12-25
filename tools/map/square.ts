import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { krakowRynek } from "../../maps/krakow-rynek/map.config.ts";
import type { MapConfig, SquareConfig } from "../../maps/map-config.ts";
import { SQUARE_STEPS, type SquareInfo } from "../../src/world/tile-format.ts";
import { cutMesh } from "./cut.ts";
import { encodeTextured, simplify, weld } from "./geometry.ts";
import type { ObjMesh } from "./obj.ts";
import { findClutter, findOpenSpace, type OpenSpace, saveOpenSpace } from "./open-space.ts";
import { loadOsm } from "./osm.ts";
import { cleanPhoto } from "./photo.ts";
import { findProps } from "./props.ts";
import { outputDirectory } from "./sheets.ts";
import { encode } from "./textures.ts";
import { renderTopView } from "./top-view.ts";

/** Metres per pixel of the surface texture; the photographs have the same resolution. */
const TEXTURE_STEP = 0.05;

/** Seen at a flat angle far into the distance, so it needs far more mipmaps than the walls. */
const TEXTURE_LEVEL = { divisor: 1, quality: 160, flatten: 3, mipmaps: 9 };

const SURFACE_STEP = 1;
const SURFACE_ERROR = 0.01;

/** The surface continues below the scan around it, so that no gap can open between them. */
const OVERLAP = 0.6;
const OVERLAP_DEPTH = 0.04;

const directory = (config: MapConfig) => join(outputDirectory(config), "square");

function buildSurface({ bounds }: SquareConfig, { inside, ground }: OpenSpace) {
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
  const mesh = cutMesh(sheet, (x, _, z) => -OVERLAP - inside.sample(x, z));

  // Close to the edge the surface dives below the scan, which has its own picture of the ground there.
  for (let i = 0; i < mesh.positions.length; i += 3) {
    const distance = inside.sample(mesh.positions[i], mesh.positions[i + 2]);
    mesh.positions[i + 1] -= OVERLAP_DEPTH * Math.max(0, Math.min(1, (0.3 - distance) / 0.3));
  }

  return mesh;
}

export async function buildSquare(config: MapConfig, square: SquareConfig): Promise<SquareInfo> {
  const { bounds } = square;
  const center = { x: Math.round((bounds.minX + bounds.maxX) / 2), z: Math.round((bounds.minZ + bounds.maxZ) / 2) };
  const osm = await loadOsm(config);
  const view = await renderTopView(config, bounds, TEXTURE_STEP);
  const space = findOpenSpace(config, square, osm, view);
  const clutter = findClutter(view, space);
  await saveOpenSpace(config, space);
  await mkdir(directory(config), { recursive: true });

  const mesh = weld(buildSurface(square, space), center);
  const surface = encodeTextured(mesh, simplify(mesh, 0, SURFACE_ERROR), SQUARE_STEPS);
  await writeFile(join(directory(config), "surface.bin"), surface.bytes);

  await writeFile(
    join(directory(config), "props.json"),
    JSON.stringify(findProps(square, osm, space, clutter)),
  );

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

  return info;
}

const photoFile = (config: MapConfig) => join("data/work", config.id, "square", "photo.png");

export async function buildSquareTexture(config: MapConfig): Promise<void> {
  await encode(photoFile(config), join(directory(config), "surface.ktx2"), TEXTURE_LEVEL);
}

if (import.meta.main && krakowRynek.square) {
  const started = performance.now();
  const lap = (step: string) => console.log(`${step}: ${((performance.now() - started) / 1000).toFixed(1)} s`);

  if (!process.argv.includes("--texture-only") || !existsSync(photoFile(krakowRynek))) {
    const { surface } = await buildSquare(krakowRynek, krakowRynek.square);
    lap(`surface with ${surface.indices / 3} triangles`);
  }

  if (!process.argv.includes("--geometry-only")) {
    await buildSquareTexture(krakowRynek);
    lap("texture");
  }
}
