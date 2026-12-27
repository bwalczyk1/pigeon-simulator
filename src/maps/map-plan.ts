import type { Object3D, Vector3 } from "three";
import type { CourseSpot } from "../life/courses.ts";
import type { FoodPlace, MealKind } from "../life/meals.ts";
import type { Species } from "../pigeon/species.ts";
import type { Instance } from "../props/prop-set.ts";
import type { PropModel } from "../props/prop-model.ts";
import type { Collider } from "../world/collider.ts";
import type { LightSource } from "../world/lamp-lights.ts";
import type { Opening } from "../world/opening.ts";
import type { Car } from "../world/prop-layout.ts";
import type { Roofed } from "../world/snowfall.ts";
import type { MapManifest } from "../world/tile-format.ts";

/** A building or something else of our own that belongs to one map. */
export interface Landmark {
  readonly group: Object3D;
  /** Where no snow falls. */
  readonly roofs?: readonly Roofed[];
  /** What lights up the ground in the evening. */
  readonly lights?: readonly LightSource[];
  addTo(collider: Collider): void;
  /** `share` of the usual distances, for devices that draw less. */
  update?(viewpoint: Vector3, share: number): void;
}

/** Who and what can only be met on some maps. */
export type Attraction = "bugler" | "procession" | "carriages" | "skateboard" | "christmasMarket";

/** What the game has to know about a map besides the files that the map tools made. */
export interface MapPlan {
  /** Name of its directory. */
  id: string;
  icon: string;
  /** Short name for the choice in the menu. */
  title: string;
  /** Who the player is, and the birds around. */
  species: Species;
  start: { position: Vector3; yaw: number };
  /** Everything the scan closed although one can go through it. */
  openings: readonly Opening[];
  attractions: readonly Attraction[];
  /** Whether the player can choose a winter evening. */
  hasWinter: boolean;
  courses: readonly CourseSpot[][];
  /** Places with food besides those that every map has. */
  food: readonly FoodPlace[];
  /** What people drop at a place. */
  litterAt(x: number, z: number): MealKind;
  createLandmarks(manifest: MapManifest): Landmark[];
  /** Our own models that repair what the map tools got wrong, and the cars among them that are none. */
  createRepairs(): { model: PropModel; at: Instance["at"]; yaw: number }[];
  isRealCar(car: Pick<Car, "x" | "z">): boolean;
}
