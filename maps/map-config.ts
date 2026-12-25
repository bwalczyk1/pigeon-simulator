/** Describes one playable map. Everything map-specific lives in such a config. */
export interface MapConfig {
  id: string;
  name: string;
  /** Archive ids of the GUGiK 3D mesh sheets, e.g. "7125_74238_55478". */
  sheets: string[];
  sheetBaseUrl: string;
  /** Side of one sheet in metres. */
  sheetSize: number;
  /** World origin in the source coordinate system (easting, northing, height). */
  origin: { e: number; n: number; h: number };
  /** Area queried for street furniture, WGS84. */
  osmBounds: { south: number; west: number; north: number; east: number };
}
