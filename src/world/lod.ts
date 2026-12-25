import type { TileInfo } from "./tile-format.ts";

export interface LodSettings {
  /** Tiles closer than distances[n] metres use textured level n; anything farther is coloured. May change any time. */
  distances: number[];
  /** Extra distance before a tile falls back to a coarser level, so that it does not flicker. */
  hysteresis: number;
}

/** Level number of the coloured far geometry; textured levels are 0, 1, ... */
export function farLevel(settings: LodSettings): number {
  return settings.distances.length;
}

export function distanceToTile(tile: TileInfo, size: number, point: { x: number; y: number; z: number }): number {
  const half = size / 2;
  const dx = Math.max(0, Math.abs(point.x - tile.center.x) - half);
  const dz = Math.max(0, Math.abs(point.z - tile.center.z) - half);
  const dy = Math.max(0, tile.minY - point.y, point.y - tile.maxY);

  return Math.hypot(dx, dy, dz);
}

export function chooseLevel(distance: number, current: number, settings: LodSettings): number {
  for (const [level, limit] of settings.distances.entries()) {
    if (distance < limit + (current <= level ? settings.hysteresis : 0)) {
      return level;
    }
  }

  return farLevel(settings);
}
