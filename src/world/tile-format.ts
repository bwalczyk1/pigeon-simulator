/**
 * Binary tile format shared by the map pipeline and the game.
 *
 * Positions are stored on one global grid, so neighbouring tiles and detail
 * levels round identically. Every tile is relative to its own centre, which is
 * a whole number of metres from the world origin. The numbers reach 128 m in
 * every direction.
 */
export const POSITION_STEP = 1 / 256;

/** The smooth surface of the square is wider than a tile, so its horizontal grid is coarser. */
export const SQUARE_STEPS: PositionSteps = [1 / 64, 1 / 256, 1 / 64];

/** Size of one position unit along x, y and z in metres. */
export type PositionSteps = [x: number, y: number, z: number];

/** x, y, z, padding as int16, followed by u, v as uint16 or r, g, b, a as uint8. */
export const VERTEX_STRIDE = 12;

/** The two parts of such a vertex, which are also stored on their own. */
export const POSITION_STRIDE = 8;
export const UV_STRIDE = 4;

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

/**
 * What a level of detail adds to the level below it: vertices and its own triangles, in one gzipped file. Vertices on the
 * edge of a piece of the photograph have the same position but different uvs, so every position is stored once.
 */
export interface LayerInfo {
  file: string;
  /** Number of vertices in this file, and of different positions among them. */
  vertices: number;
  positions: number;
  /** Number of vertices that come from the layer below, always its first ones. */
  shared: number;
  indices: number;
  /**
   * Sizes of the encoded parts in the order of the file. References tell for every vertex how many positions back its
   * own is, 0 stands for the next new one. If vertices are shared, one bit per vertex of the level follows, which is set
   * when the next vertex comes from the layer below.
   */
  streams: [positions: number, uvs: number, references: number, indices: number];
}

export interface TexturedLevel {
  /** The layer of the half level; the finest level has a second one. */
  layers: LayerInfo[];
  /** Triangles that show the same picture. Its files work like the layers. */
  groups: { start: number; count: number; texture: string[] }[];
}

/** Middle of a tile in world space; without `y` its heights are those of the world. */
export interface TileCenter {
  x: number;
  y?: number;
  z: number;
}

export interface TileInfo {
  key: string;
  center: TileCenter;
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

/** Heights of the ground around the tiles are stored in steps of this many metres. */
export const TERRAIN_STEP = 0.1;

/**
 * Points of the ground on a regular lattice, row by row, the first one at the smallest x and z. The gzipped file holds a
 * signed 16-bit number for every point, the difference from the height before, and then three sRGB bytes for each.
 */
export interface TerrainPatch {
  file: string;
  minX: number;
  minZ: number;
  step: number;
  columns: number;
  rows: number;
}

/** What surrounds the tiles, and the rough shape of the ground below them. */
export interface TerrainInfo {
  /** The finest one first, which covers the tiles as well. */
  patches: TerrainPatch[];
  /** File with a Neighbourhood. */
  models: string;
}

/** Where simple models stand on the ground around the tiles. */
export interface Neighbourhood {
  /** Middle on the ground, direction of the ridge as in three.js, length along it, width, and height of the walls. */
  houses: number[][];
  /** Foot and height. */
  trees: number[][];
}

export interface MapManifest {
  id: string;
  name: string;
  /** Direction to the sun in the photographs, if it is not the one of Kraków. */
  sun?: [x: number, y: number, z: number];
  tileSize: number;
  tiles: TileInfo[];
  /** Tiles with a clean surface only. */
  cleared?: ClearedTile[];
  square?: SquareInfo;
  shore?: ShoreInfo;
  terrain?: TerrainInfo;
  /** Placement of our own models, where the map has no square. */
  props?: string;
}
