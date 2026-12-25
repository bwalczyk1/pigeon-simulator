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
  square?: SquareConfig;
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
