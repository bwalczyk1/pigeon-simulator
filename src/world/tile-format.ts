/**
 * Binary tile format shared by the map pipeline and the game.
 *
 * Positions are stored on one global grid, so neighbouring tiles and detail
 * levels round identically. Every tile is relative to its own centre, which is
 * a whole number of metres from the world origin.
 */
export const POSITION_STEP = 1 / 256;

/** x, y, z, padding as int16, followed by u, v as uint16 or r, g, b, a as uint8. */
export const VERTEX_STRIDE = 12;

/** x, y, z, padding as int16. */
export const COLLISION_STRIDE = 8;

/**
 * Atlas charts are only a few texels apart, so the smallest mipmaps would blend
 * unrelated surfaces into noise. Only the first ones are stored.
 */
export const TEXTURE_MIPMAPS = 4;

export interface GeometryInfo {
  file: string;
  vertices: number;
  indices: number;
  /** Size of the encoded vertex data; the encoded indices follow it. */
  vertexBytes: number;
}

export interface TexturedLevel extends GeometryInfo {
  groups: { start: number; count: number; texture: string }[];
}

export interface TileInfo {
  key: string;
  /** Tile centre in world space. */
  center: { x: number; z: number };
  minY: number;
  maxY: number;
  /** From the most detailed one down. */
  textured: TexturedLevel[];
  /** Far level with a colour per vertex instead of textures. */
  colored: GeometryInfo;
  collision: GeometryInfo;
}

export interface MapManifest {
  id: string;
  name: string;
  tileSize: number;
  tiles: TileInfo[];
}
