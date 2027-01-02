import { BufferAttribute, BufferGeometry, Group, Mesh, Vector3 } from "three";
import type { Collider } from "./collider.ts";
import { unzip } from "./geometry-decoder.ts";
import { createMapMaterial } from "./map-material.ts";
import { retry } from "./retry.ts";
import { NeighbourhoodModels } from "../props/neighbourhood.ts";
import { type MapManifest, type Neighbourhood, TERRAIN_STEP, type TerrainPatch } from "./tile-format.ts";
import { SRGB_TO_LINEAR } from "./tile-streamer.ts";

/**
 * Metres by which the ground dives where something finer lies above it, so that no gap can open between them. Below the
 * tiles it goes on, because the scan has holes below eaves and behind walls through which one would see the sky.
 */
const DIVE = { belowTiles: 3, belowPatch: 9 };

export interface Rectangle {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

const contains = ({ minX, maxX, minZ, maxZ }: Rectangle, x: number, z: number) => x >= minX && x <= maxX && z >= minZ && z <= maxZ;

const areaOf = ({ minX, minZ, step, columns, rows }: TerrainPatch): Rectangle => ({ minX, maxX: minX + (columns - 1) * step, minZ, maxZ: minZ + (rows - 1) * step });

export interface PatchData extends TerrainPatch {
  heights: Float32Array;
  /** sRGB, three bytes per point. */
  colors: Uint8Array;
}

export function unpackPatch(patch: TerrainPatch, bytes: Uint8Array): PatchData {
  const count = patch.columns * patch.rows;
  const differences = new Int16Array(bytes.slice(0, count * 2).buffer);
  const heights = new Float32Array(count);
  let height = 0;

  for (let i = 0; i < count; i++) {
    height += differences[i];
    heights[i] = height * TERRAIN_STEP;
  }

  return { ...patch, heights, colors: bytes.slice(count * 2) };
}

/** The ground around and below the tiles, with the mountains on the horizon. */
export class Terrain {
  readonly group = new Group();
  private readonly patches: PatchData[];
  private readonly models: NeighbourhoodModels;

  /** `patches` begins with the finest one; each leaves room for those before it and for the tiles. */
  constructor(patches: PatchData[], tiles: Rectangle[], neighbourhood: Neighbourhood, isSnowy = false) {
    this.patches = patches;
    this.models = new NeighbourhoodModels(neighbourhood, tiles, isSnowy);

    for (const [i, patch] of patches.entries()) {
      const geometry = i === 0 ? createGround(patch, tiles, DIVE.belowTiles, true) : createGround(patch, patches.slice(0, i).map(areaOf), DIVE.belowPatch, false);
      const mesh = new Mesh(geometry, createMapMaterial({ vertexColors: true }, { isDistant: true }));
      mesh.name = patch.file;
      mesh.matrixAutoUpdate = false;
      this.group.add(mesh);
    }

    this.group.add(this.models.group);
  }

  static async load(baseUrl: string, { terrain, tiles, tileSize }: MapManifest, isSnowy: boolean): Promise<Terrain> {
    const download = (file: string) =>
      retry(async () => {
        const response = await fetch(`${baseUrl}/${file}`);

        if (!response.ok) {
          throw new Error(`${file}: ${response.status}`);
        }

        return response;
      });

    const [neighbourhood, ...patches] = await Promise.all([
      download(terrain!.models).then((response) => response.json() as Promise<Neighbourhood>),
      ...terrain!.patches.map(async (patch) => unpackPatch(patch, await unzip((await download(patch.file)).body!))),
    ]);

    const half = tileSize / 2;
    const areas = tiles.map(({ center: { x, z } }) => ({ minX: x - half, maxX: x + half, minZ: z - half, maxZ: z + half }));

    return new Terrain(patches, areas, neighbourhood, isSnowy);
  }

  /** Nobody gets far beyond the tiles, but whoever does finds something solid. */
  addTo(collider: Collider): void {
    collider.addGeometry((this.group.children[0] as Mesh<BufferGeometry>).geometry, new Vector3(), "city");
    this.models.addTo(collider);
  }

  /** Height of the ground without trees and houses, more or less. */
  heightAt(x: number, z: number): number {
    const inside = this.patches.find((patch) => contains(areaOf(patch), x, z));
    const { minX, minZ, step, columns, rows, heights } = inside ?? this.patches[this.patches.length - 1];
    const column = Math.max(0, Math.min(columns - 1.001, (x - minX) / step));
    const row = Math.max(0, Math.min(rows - 1.001, (z - minZ) / step));
    const [left, top] = [Math.floor(column), Math.floor(row)];
    const [u, v] = [column - left, row - top];
    const at = top * columns + left;

    return (heights[at] * (1 - u) + heights[at + 1] * u) * (1 - v) + (heights[at + columns] * (1 - u) + heights[at + columns + 1] * u) * v;
  }

  /** How many metres the ground rises on a metre to the east and to the south, measured over some distance. */
  slopeAt(x: number, z: number, reach = 30): { x: number; z: number } {
    return {
      x: (this.heightAt(x + reach, z) - this.heightAt(x - reach, z)) / (2 * reach),
      z: (this.heightAt(x, z + reach) - this.heightAt(x, z - reach)) / (2 * reach),
    };
  }
}

/** Direction in which the ground looks, as signed bytes; the points around tell, so that light does not show the triangles. */
function normalAt(heights: Float32Array, columns: number, rows: number, step: number, index: number): number[] {
  const [column, row] = [index % columns, Math.floor(index / columns)];
  const [left, right] = [Math.max(0, column - 1), Math.min(columns - 1, column + 1)];
  const [above, below] = [Math.max(0, row - 1), Math.min(rows - 1, row + 1)];
  const east = (heights[row * columns + right] - heights[row * columns + left]) / ((right - left) * step);
  const south = (heights[below * columns + column] - heights[above * columns + column]) / ((below - above) * step);

  return new Vector3(-east, 1, -south).normalize().multiplyScalar(127).toArray().map(Math.round);
}

/** Triangles between all points, those that something finer covers only if it is `whole`, and one more row below its edge. */
function createGround({ minX, minZ, step, columns, rows, heights, colors }: PatchData, covers: Rectangle[], dive: number, whole: boolean): BufferGeometry {
  const positions = new Float32Array(columns * rows * 3);
  const linear = new Uint16Array(columns * rows * 3);
  const normals = new Int8Array(columns * rows * 4);
  /** Points with something finer all around them. */
  const covered = new Uint8Array(columns * rows);
  const indices: number[] = [];

  for (let i = 0; i < columns * rows; i++) {
    const x = minX + (i % columns) * step;
    const z = minZ + Math.floor(i / columns) * step;
    const isCovered = [[-1, -1], [1, -1], [-1, 1], [1, 1]].every(([dx, dz]) => covers.some((cover) => contains(cover, x + (dx * step) / 2, z + (dz * step) / 2)));
    covered[i] = Number(isCovered);
    positions.set([x, heights[i] - (isCovered ? dive : 0), z], i * 3);
    normals.set(normalAt(heights, columns, rows, step, i), i * 4);

    for (let channel = 0; channel < 3; channel++) {
      linear[i * 3 + channel] = SRGB_TO_LINEAR[colors[i * 3 + channel]];
    }
  }

  for (let row = 0; row < rows - 1; row++) {
    for (let column = 0; column < columns - 1; column++) {
      const at = row * columns + column;
      const corners = [at, at + 1, at + columns, at + columns + 1];

      if (!whole && corners.every((corner) => covered[corner])) {
        continue;
      }

      const [a, b, c, d] = corners;
      // Along the shorter diagonal, which follows ridges instead of crossing them.
      const isBent = Math.abs(heights[a] - heights[d]) < Math.abs(heights[b] - heights[c]);
      indices.push(...(isBent ? [a, c, d, a, d, b] : [a, c, b, b, c, d]));
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("color", new BufferAttribute(linear, 3, true));
  geometry.setAttribute("normal", new BufferAttribute(normals, 4, true));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();

  return geometry;
}
