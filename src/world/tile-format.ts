/**
 * Binary tile format shared by the map pipeline and the game.
 *
 * Positions are stored on one global grid, so neighbouring tiles and detail
 * levels round identically. Every tile is relative to its own centre, which is
 * a whole number of metres from the world origin.
 */
export const POSITION_STEP = 1 / 256;

/** The smooth surface of the square is wider than a tile, so its horizontal grid is coarser. */
export const SQUARE_STEPS: PositionSteps = [1 / 64, 1 / 256, 1 / 64];

/** Size of one position unit along x, y and z in metres. */
export type PositionSteps = [x: number, y: number, z: number];

/** x, y, z, padding as int16, followed by u, v as uint16 or r, g, b, a as uint8. */
export const VERTEX_STRIDE = 12;

/** x, y, z, padding as int16. */
export const COLLISION_STRIDE = 8;


/**
 * Atlas charts are only a few texels apart, so the smallest mipmaps would blend
 * unrelated surfaces into noise. Only the first ones are stored.
 */
export const TEXTURE_MIPMAPS = 4;

/** A gzipped file with vertices and indices that were packed by meshopt. */
export interface GeometryInfo {
  file: string;
  vertices: number;
  indices: number;
  /** Size of the encoded vertex data; the encoded indices follow it. */
  vertexBytes: number;
  /** POSITION_STEP along every axis when missing. */
  steps?: PositionSteps;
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
  /** Clean surface of the streets; its texture covers the whole tile. */
  street: { surface: GeometryInfo; texture: string } | null;
  /** Far level with a colour per vertex instead of textures. */
  colored: GeometryInfo;
  collision: GeometryInfo;
}

/** Smooth surface that replaces the scan in the open space of the map. */
export interface SquareInfo {
  center: { x: number; z: number };
  /** Rectangle covered by the texture. */
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  surface: GeometryInfo;
  texture: string;
  /** Direction of the rows of paving slabs in radians from the x axis towards z. */
  pavingAngle: number;
  /** Round ornaments that have no slabs. */
  rosettes: { x: number; z: number; radius: number }[];
  /** Placement of our own models. */
  props: string;
}

/** A tile whose scan is replaced completely, like one with nothing but a beach. */
export type ClearedTile = Pick<TileInfo, "key" | "center"> & { street: NonNullable<TileInfo["street"]> };

/** Where the land ends; the water, its piers and everything on them are models of the game. */
export interface ShoreInfo {
  /** Height of the water. */
  level: number;
  /** The coastline, with the water on its right side. */
  coast: [x: number, z: number][];
  /** `open` are the numbers of the sides without a railing, where one gets onto the pier. */
  piers: { outline: [x: number, z: number][]; deck: number; open?: number[] }[];
}

export interface MapManifest {
  id: string;
  name: string;
  tileSize: number;
  tiles: TileInfo[];
  /** Tiles with a clean surface only. */
  cleared?: ClearedTile[];
  square?: SquareInfo;
  shore?: ShoreInfo;
  /** Placement of our own models, where the map has no square. */
  props?: string;
}
