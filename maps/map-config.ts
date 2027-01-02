import type { PistePlan } from "../src/life/piste-bed.ts";
import type { ShoreInfo } from "../src/world/tile-format.ts";

/** PL-2000 has four zones of its own. */
export type CoordinateSystem = "PL-1992" | `PL-2000/${5 | 6 | 7 | 8}`;

/** Describes one playable map. Everything map-specific lives in such a config. */
export interface MapConfig {
  id: string;
  name: string;
  /** Archive ids of the GUGiK 3D mesh sheets, e.g. "7125_74238_55478". */
  sheets: string[];
  sheetBaseUrl: string;
  grid: SheetGrid;
  /** The one that the sheets use. */
  system: CoordinateSystem;
  /** World origin in the source coordinate system (easting, northing, height). */
  origin: { e: number; n: number; h: number };
  /** Direction to the sun in the photographs, if it is not the one of Kraków. */
  sun?: [x: number, y: number, z: number];
  /** Area queried for street furniture, WGS84. */
  osmBounds: { south: number; west: number; north: number; east: number };
  square?: SquareConfig;
  sea?: SeaConfig;
  /** Whether cars are parked in streets for pedestrians, too. */
  carsAmongPedestrians: boolean;
  /** Outlines within which nothing is a parked car, although hedges and walls there have the size of one. */
  carFree?: [x: number, z: number][][];
  detail: DetailConfig;
  /** Sheets with little to see from close by, like a forest, which need not take much space. */
  lean?: LeanConfig;
  slopes?: SlopesConfig;
  railway?: RailwayConfig;
  /** A groomed slope that the game lays on a meadow; nothing may stand there. */
  piste?: Pick<PistePlan, "way">;
  /** What can be seen beyond the sheets, if that is more than haze. */
  surroundings?: SurroundingsConfig;
}

/** Official heights of the ground, one for every 100 metres, as lines of easting, northing and height. */
export interface HeightsConfig {
  /** ZIP file in data/raw with a single text file, and where it comes from. */
  archive: string;
  url: string;
}

/** Ground without a scan. All places are in the coordinates of the sheets, with their heights above the sea. */
export interface SurroundingsConfig {
  heights: HeightsConfig;
  /** Tops between the measured places. */
  peaks: [e: number, n: number, height: number][];
  /** Ridges where nothing was measured. */
  lines: [e: number, n: number, height: number][][];
  /** Rectangle in game space. */
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  /** A mountain that has to be recognised, within a rectangle in game space, and its sharp ridge. */
  landmark: { minX: number; maxX: number; minZ: number; maxZ: number; ridge: [e: number, n: number, height: number][] };
}

export interface LeanConfig {
  /** Columns and rows of the sheets. */
  sheets: string[];
  detail: DetailConfig;
  /** Width and height of the photographs compared with the source. */
  pictures: number;
}

/** A railway whose cars are models of the game; nothing may hang above its track. */
export interface RailwayConfig {
  /** OpenStreetMap ways. */
  ways: number[];
  /** Metres to each side of the middle of the track and above the rails that have to be free. */
  halfWidth: number;
  height: number;
}

/**
 * For a map in the mountains, whose streets go up and down. Each sheet is cleaned on its own instead of the whole map at
 * once, which would need too much memory.
 */
export interface SlopesConfig {
  /** Metres around a sheet that are looked at as well, so that the streets of neighbours fit together. */
  margin: number;
}

/** How far triangles are joined: down to a share of them, unless that would move the surface by more metres than allowed. */
export interface Simplification {
  share: number;
  maxError: number;
  /**
   * Keeps the photograph where it was as well: a shift of it by its whole width counts like this many metres. Without
   * it, only the shape counts.
   */
  pictureWeight?: number;
}

/** Sheets that are made of more triangles need more simplification. */
export interface DetailConfig {
  textured: [near: Simplification, half: Simplification];
  colored: Simplification;
  collision: Simplification;
}

/**
 * How the sheets lie next to each other. The ids of all sheets contain a column and a row; the south-western corner of a
 * sheet is that many steps away from the start.
 */
export interface SheetGrid {
  start: { e: number; n: number };
  step: { e: number; n: number };
  /** Sides of one sheet in metres. */
  size: { e: number; n: number };
  /** Metres by which a sheet may stick out of its place. */
  overhang: number;
}

/** Water, whose scanned waves are cut out. What rises from it far from the beach, like a harbour, stays as scanned. */
export interface SeaConfig {
  /** Height of its surface in game space, a little above the scanned one. */
  level: number;
  /** OpenStreetMap ways with the coastline, one after the other, with the water on their right side. */
  coast: number[];
  /** Points far out at sea that close the coastline to an outline, from its end back to its beginning. */
  offshore: [x: number, z: number][];
  /** Outlines on the water within which boats and walls stay as scanned; elsewhere there is only water. */
  harbours: [x: number, z: number][][];
  /** Outlines of piers that the game builds anew, with the height of their planks. They are cut out completely. */
  piers: ShoreInfo["piers"];
  /** Places on the beach with something tall and thin, like a flagpole, that the scan has melted; cut out as well. */
  scrap: [x: number, z: number, radius: number][];
}

/** Open space whose scanned clutter is cut out and replaced by a smooth surface and our own models. */
export interface SquareConfig {
  /** Rectangle around it in game space; sides are whole metres. */
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  /** OpenStreetMap ways enclosing the open space. */
  outlines: number[];
  /** Outlines around buildings within the space; these stay as scanned. */
  keep: [x: number, z: number][][];
  /** Where the statue in the middle of the first rosette looks, in radians from the x axis towards z. */
  monumentFacing: number;
  /** OpenStreetMap way around the fountain. */
  fountain: number;
  /** Read off the photographs, because these are too small to be told apart automatically. */
  pretzelCarts: [x: number, z: number][];
  flowerTents: [x: number, z: number][];
  /** Direction of the rows of paving slabs in radians from the x axis towards z. */
  pavingAngle: number;
  /** Round ornaments in the paving that look the same after a quarter turn, so one part can repair another. */
  rosettes: { x: number; z: number; radius: number }[];
}
