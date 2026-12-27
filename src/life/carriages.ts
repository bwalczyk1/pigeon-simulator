import { CatmullRomCurve3, Color, Group, MathUtils, Vector3 } from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import type { Collider, MovingPart } from "../world/collider.ts";
import { daylight } from "../world/shade.ts";
import { ActorMesh, type ActorLook } from "./actor-mesh.ts";
import {
  CARRIAGE_DEFORMATION,
  createCarriage,
  createCarriageCollision,
  createHorses,
  createHorsesCollision,
  HORSES_DEFORMATION,
} from "./carriage-model.ts";
import type { Ground } from "./ground.ts";
import type { Person } from "./person.ts";

/**
 * Way around the Main Square between the Cloth Hall and the café tables, as metres along and across the hall,
 * counted from its middle. Found by looking for the widest free path between everything that stands there.
 */
const ROUTE: [x: number, z: number][] = [
  [-54, -79], [-20, -79], [20, -79], [62, -79], [72, -73], [75, -63], [79, -52], [84, -42], [82, -30], [77, -23], [74.5, -17],
  [73.5, -8], [73.5, 0], [74, 7], [76, 14], [74, 24], [72, 36], [67, 48], [56, 56], [43, 63], [25, 70], [4, 76], [-14, 82], [-32, 84],
  [-52, 84], [-70, 83], [-81, 75], [-84, 60], [-82, 42], [-80, 24], [-76, 8], [-76, -12], [-76, -32], [-75, -50], [-72, -65],
  [-65, -75],
];
const CENTER = { x: -3.2, z: -13.6 };
const ANGLE = 0.495;

const SPEED = 2.3;
/** From the middle of the carriage to the middle of the horses. */
const SHAFT = 3.45;
/** Metres to keep between two carriages. */
const GAP = 11;
/** Metres in front of the horses in which people are asked to step aside, and in which the driver stops for them. */
const NOTICE = { ahead: 7, stop: 2.4, side: 1.5 };
/** Nobody waits longer than this for somebody who does not move. */
const PATIENCE = 5;
/** Metres between two sounds of the hooves. */
const STRIDE = 0.62;

const LOOKS: { paint: string; trim: string; coat: string; mane: string }[] = [
  { paint: "#fbf6ea", trim: "#e9b63f", coat: "#f1ece4", mane: "#cfc8c0" },
  { paint: "#2f2c37", trim: "#e9b63f", coat: "#7a4a2b", mane: "#2c201c" },
  { paint: "#fbf6ea", trim: "#b8323a", coat: "#a5a3a8", mane: "#5c5a63" },
  { paint: "#7c2430", trim: "#f0d79a", coat: "#3b2a26", mane: "#1f1a1b" },
];

interface Half {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export class Carriage {
  readonly look: (typeof LOOKS)[number];
  readonly body: Half = { x: 0, y: 0, z: 0, yaw: 0 };
  readonly horses: Half = { x: 0, y: 0, z: 0, yaw: 0 };
  /** Metres along the route. */
  way: number;
  speed = 0;
  /** Seconds spent waiting for somebody. */
  waiting = 0;
  /** 0 in the shade to 1 in the sun. */
  light = 1;

  constructor(look: (typeof LOOKS)[number], way: number) {
    this.look = look;
    this.way = way;
  }
}

type HalfOf = "body" | "horses";

/** Somebody in the way who can be asked to step aside. */
type Obstacle = Pick<Person, "x" | "z" | "stepAside">;

const lookOf = (half: HalfOf): ActorLook<Drawn> => ({
  deformation: half === "body" ? CARRIAGE_DEFORMATION : HORSES_DEFORMATION,

  tints: {
    first: ({ carriage: { look } }) => new Color(half === "body" ? look.paint : look.coat),
    second: ({ carriage: { look } }) => new Color(half === "body" ? look.trim : look.mane),
  },

  pose({ carriage }, matrix, motion, light) {
    const { x, y, z, yaw } = carriage[half];
    matrix.makeRotationY(yaw).setPosition(x, y, z);
    motion.set(carriage.way, carriage.speed / SPEED, 0, 0);
    daylight(carriage.light, light);
  },
});

/** One half of a carriage, for the mesh that draws all of them. */
class Drawn {
  readonly carriage: Carriage;
  private readonly half: HalfOf;

  constructor(carriage: Carriage, half: HalfOf) {
    this.carriage = carriage;
    this.half = half;
  }

  get x(): number {
    return this.carriage[this.half].x;
  }

  get z(): number {
    return this.carriage[this.half].z;
  }
}

/** The route in the coordinates of the map. */
export function createRoute(): CatmullRomCurve3 {
  const [sin, cos] = [Math.sin(ANGLE), Math.cos(ANGLE)];
  const points = ROUTE.map(([x, z]) => new Vector3(CENTER.x + x * cos - z * sin, 0, CENTER.z + x * sin + z * cos));
  const curve = new CatmullRomCurve3(points, true, "centripetal");
  curve.arcLengthDivisions = 1200;

  return curve;
}

/** Horse-drawn carriages on their way around the square. The pigeon can sit down on them and ride along. */
export class Carriages {
  readonly group = new Group();
  readonly items: Carriage[];
  readonly length: number;
  readonly route = createRoute();
  /** Height of the paving and sunlight for every metre of the route. */
  private readonly floor: { y: number; sunny: boolean }[];
  private readonly parts: Record<HalfOf, MovingPart>[];
  private readonly drawn: Record<HalfOf, Drawn[]>;
  private readonly meshes: Record<HalfOf, ActorMesh<Drawn>>;
  private readonly ground: Ground;
  /** Seconds until somebody can be asked again. */
  private readonly asked = new WeakMap<Obstacle, number>();
  private time = 0;

  constructor(collider: Collider, ground: Ground) {
    this.ground = ground;
    this.length = this.route.getLength();
    this.items = LOOKS.map((look, i) => new Carriage(look, (i / LOOKS.length) * this.length));
    let last = { y: 1.5, sunny: true };

    // Before the carriages are there, or they would be found instead of the paving.
    this.floor = Array.from({ length: Math.ceil(this.length) }, (_, i) => {
      const { x, z } = this.at(i);
      const spot = ground.openAir(x, z);
      last = spot ? { y: spot.y, sunny: spot.sunny } : last;

      return last;
    });

    const [body, horses] = [createCarriageCollision(), createHorsesCollision()].map((geometry) => {
      geometry.deleteAttribute("color");
      geometry.deleteAttribute("normal");

      return mergeVertices(geometry);
    });

    this.parts = this.items.map(() => ({
      body: collider.addMoving(body.clone(), "carriage"),
      horses: collider.addMoving(horses.clone(), "carriage"),
    }));

    this.meshes = {
      body: new ActorMesh(createCarriage(), lookOf("body"), LOOKS.length),
      horses: new ActorMesh(createHorses(), lookOf("horses"), LOOKS.length),
    };

    this.drawn = {
      body: this.items.map((carriage) => new Drawn(carriage, "body")),
      horses: this.items.map((carriage) => new Drawn(carriage, "horses")),
    };

    this.group.add(this.meshes.body.group, this.meshes.horses.group);
    this.items.forEach((carriage, i) => this.place(carriage, i));
  }

  /** Returns the places where hooves can be heard. */
  step(people: readonly Obstacle[], dt: number): Vector3[] {
    this.time += dt;
    const sounds: Vector3[] = [];

    for (const [i, carriage] of this.items.entries()) {
      const next = this.items[(i + 1) % this.items.length];
      const gap = MathUtils.euclideanModulo(next.way - carriage.way, this.length);
      const isBlocked = this.isBlocked(carriage, people);
      carriage.waiting = isBlocked ? carriage.waiting + dt : 0;
      const wanted = gap < GAP || (isBlocked && carriage.waiting < PATIENCE) ? 0 : SPEED;
      carriage.speed = MathUtils.damp(carriage.speed, wanted, wanted === 0 ? 5 : 1.5, dt);
      const before = Math.floor(carriage.way / STRIDE);
      carriage.way = MathUtils.euclideanModulo(carriage.way + carriage.speed * dt, this.length);
      this.place(carriage, i);

      if (carriage.speed > 0.3 && Math.floor(carriage.way / STRIDE) !== before) {
        const { x, y, z } = carriage.horses;
        sounds.push(new Vector3(x, y, z));
      }
    }

    return sounds;
  }

  render(viewpoint: Vector3, contourDistance: number): void {
    for (const half of ["body", "horses"] as const) {
      this.meshes[half].update(this.drawn[half], viewpoint, contourDistance);
    }
  }

  /** Asks people in front of the horses to step aside; tells whether somebody is still in the way. */
  private isBlocked({ horses }: Carriage, people: readonly Obstacle[]): boolean {
    const [sin, cos] = [Math.sin(horses.yaw), Math.cos(horses.yaw)];
    let isBlocked = false;

    for (const person of people) {
      const dx = person.x - horses.x;
      const dz = person.z - horses.z;
      const ahead = -dx * sin - dz * cos - 1.3;
      const side = dx * cos - dz * sin;

      if (ahead < -1 || ahead > NOTICE.ahead || Math.abs(side) > NOTICE.side) {
        continue;
      }

      isBlocked ||= ahead < NOTICE.stop;

      if ((this.asked.get(person) ?? 0) <= this.time) {
        this.asked.set(person, this.time + 1.5);
        const direction = side < 0 ? -1 : 1;

        // To the nearer side, or to the other one if something stands there.
        void (person.stepAside(this.ground, cos * direction, -sin * direction) || person.stepAside(this.ground, -cos * direction, sin * direction));
      }
    }

    return isBlocked;
  }

  private at(way: number): Vector3 {
    return this.route.getPointAt(MathUtils.euclideanModulo(way, this.length) / this.length);
  }

  private floorAt(way: number): { y: number; sunny: boolean } {
    const place = MathUtils.euclideanModulo(way, this.length);
    const from = this.floor[Math.floor(place) % this.floor.length];
    const to = this.floor[(Math.floor(place) + 1) % this.floor.length];

    return { y: MathUtils.lerp(from.y, to.y, place % 1), sunny: from.sunny };
  }

  private place(carriage: Carriage, index: number): void {
    const { body, horses, way } = carriage;
    const [behind, middle, hitch, front] = [way - 0.9, way, way + SHAFT, way + SHAFT + 0.7].map((distance) => this.at(distance));

    // Each half looks along its own piece of the route, so the carriage bends in curves.
    for (const [half, at, from, to, distance] of [[body, middle, behind, hitch, way], [horses, hitch, middle, front, way + SHAFT]] as const) {
      half.x = at.x;
      half.z = at.z;
      half.y = this.floorAt(distance).y;
      half.yaw = Math.atan2(from.x - to.x, from.z - to.z);
    }

    carriage.light = MathUtils.lerp(carriage.light, Number(this.floorAt(way).sunny), 0.05);
    this.parts[index].body.place(body.x, body.y, body.z, body.yaw);
    this.parts[index].horses.place(horses.x, horses.y, horses.z, horses.yaw);
  }
}
