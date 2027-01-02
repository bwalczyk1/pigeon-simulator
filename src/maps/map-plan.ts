import type { Object3D, Vector3 } from "three";
import type { CourseSpot } from "../life/courses.ts";
import type { FunicularPlan } from "../life/funicular.ts";
import type { FoodPlace, MealKind } from "../life/meals.ts";
import type { PersonKind } from "../life/person-model.ts";
import type { PhotoPlan } from "../life/photo-corner.ts";
import type { PistePlan } from "../life/piste-bed.ts";
import type { RacePlan } from "../life/race.ts";
import type { Target } from "../life/score.ts";
import type { FlightArea } from "../pigeon/pigeon-body.ts";
import type { Species } from "../pigeon/species.ts";
import type { Instance, PropReach } from "../props/prop-set.ts";
import type { PropModel } from "../props/prop-model.ts";
import type { Collider } from "../world/collider.ts";
import type { LightSource } from "../world/lamp-lights.ts";
import type { Opening } from "../world/opening.ts";
import type { Car } from "../world/prop-layout.ts";
import type { Shore } from "../world/shore.ts";
import type { WindPlan } from "../world/slope-wind.ts";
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
  update?(viewpoint: Vector3, reach: PropReach): void;
  /** What of it was hit from above at a place, if that is worth points. */
  targetAt?(x: number, z: number): Target | null;
}

/** Who and what can only be met on some maps. */
export type Attraction = "bugler" | "procession" | "carriages" | "skateboard" | "surfboard" | "sharks" | "cornSeller" | "bathers" | "christmasMarket";

/** What would be out of place on any other map. */
export interface LocalWords {
  /** Where the player is, as in "3000 points in Kraków". */
  place: string;
  /** On a postcard. */
  greeting: string;
  /** For somebody who was hit. */
  souvenir: string;
  /** For flying through all rings of a course. */
  champion: string;
  /** How the files of photographs begin. */
  fileName: string;
  /** Explains where the wind carries the bird, if it does. */
  wind?: string;
}

/** What the game has to know about a map besides the files that the map tools made. */
export interface MapPlan {
  /** Name of its directory. */
  id: string;
  icon: string;
  /** Short name for the choice in the menu. */
  title: string;
  /** Points of one timed round on another map that open this one; open from the start when missing. */
  unlock?: { map: string; points: number };
  words: LocalWords;
  /** Who the player is, and the birds around. */
  species: Species;
  start: { position: Vector3; yaw: number };
  /** Collision tiles needed before the bird can be let loose, the nearest ones first; the rest keeps loading. */
  tilesToStart: number;
  /** Everything the scan closed although one can go through it. */
  openings: readonly Opening[];
  attractions: readonly Attraction[];
  /** Who walks around; the more often somebody is named, the more there are. */
  people: readonly PersonKind[];
  /** The day of the photographs, a choice between that and the evening before Christmas, or snow all the time. */
  season: "day" | "choice" | "winter";
  courses: readonly CourseSpot[][];
  /** A race against other birds. */
  race?: RacePlan;
  funicular?: FunicularPlan;
  /** A way down for a snowboard that lies at its top. */
  piste?: PistePlan;
  /** Where the White Bear poses for photographs. */
  photos?: PhotoPlan;
  /** Where the bird can fly, if that is more than the tiles. */
  area?: FlightArea;
  /** Distances in metres at which things begin to fade and are gone, where one can see further than in a city. */
  haze?: [near: number, far: number];
  /** Blows over the mountains and rises along their slopes. */
  wind?: WindPlan;
  /** Where people gather, like booths. */
  meetingPoints: readonly { x: number; z: number }[];
  /** Places with food besides those that every map has. */
  food: readonly FoodPlace[];
  /** What people drop at a place. */
  litterAt(x: number, z: number): MealKind;
  /** Brightness of the photographs, which were not all taken in the same light. */
  exposure: number;
  /** Pattern drawn on the ground where the photographs are too coarse: slabs, or grains of sand. */
  paving: "slabs" | "grains";
  /** `shore` is null where there is no sea. */
  createLandmarks(manifest: MapManifest, shore: Shore | null): Landmark[];
  /** Our own models that repair what the map tools got wrong, and the cars among them that are none. */
  createRepairs(): { model: PropModel; at: Instance["at"]; yaw: number }[];
  isRealCar(car: Pick<Car, "x" | "z">): boolean;
}
