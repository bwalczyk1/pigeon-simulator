/** Where our own models stand; written by the map pipeline, read by the game. Game space, metres and radians. */
export interface PropLayout {
  lamps: Place[];
  /** Stone benches; `length` along the x axis of the bench. */
  benches: (Turned & { length: number })[];
  trees: (Place & { height: number; radius: number })[];
  /** Square tubs with a tree or a bush in the middle. */
  planters: (Turned & { height: number; radius: number })[];
  cafeUmbrellas: Umbrella[];
  flowerUmbrellas: Umbrella[];
  flowerTents: Turned[];
  pretzelCarts: Turned[];
  cars: Car[];
  /** Simple lanterns outside of the square. */
  streetLamps: Place[];
  bins: Place[];
  bollards: Place[];
  walls: { points: [x: number, z: number][]; y: number; height: number }[];
  /** Faces its local z axis. */
  monument: Turned | null;
  fountain: (Turned & { size: number }) | null;
}

export interface Place {
  x: number;
  /** Height of the ground. */
  y: number;
  z: number;
}

export interface Turned extends Place {
  /** Rotation around the vertical axis as in three.js. */
  yaw: number;
}

export interface Umbrella extends Turned {
  height: number;
  radius: number;
}

export interface Car extends Turned {
  kind: "car" | "van";
  length: number;
  /** Paint as a hexadecimal sRGB colour. */
  color: string;
}
