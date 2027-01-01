import { Color, Group, MathUtils, type Vector3 } from "three";
import { PIGEON, type Species } from "../pigeon/species.ts";
import { daylight } from "../world/shade.ts";
import { ActorMesh, type ActorLook } from "./actor-mesh.ts";
import { Bird } from "./bird.ts";
import { birdDeformation, createBird } from "./bird-model.ts";
import type { Ground, Spot } from "./ground.ts";
import type { Meals } from "./meals.ts";

const GROUP_SIZE = 8;
/** Groups live around the player and turn up again when they were left behind. */
const REACH = 95;
const ARRIVAL = 30;
const SPREAD = 2.6;
/** Metres above the ground at which nothing may stand between two places. */
const CLEAR_HEIGHT = 5;
const PERSON_DISTANCE = 0.75;
/** Steps between looking out for people. */
const LOOKOUT = 12;

/** Young gulls are brown. */
const TINTS: Record<Species["id"], Color[]> = {
  pigeon: ["#ffffff", "#ffffff", "#d6dae6", "#b9bccb", "#e6cdbb", "#a5a9b8", "#ffffff", "#c9d8d2"].map((tint) => new Color(tint)),
  gull: ["#ffffff", "#ffffff", "#ffffff", "#f2f2f2", "#ffffff", "#c4b19c"].map((tint) => new Color(tint)),
  raven: ["#ffffff", "#ffffff", "#e4e4ee", "#f4efe6"].map((tint) => new Color(tint)),
};

/** Something that may scare the birds. */
export interface Threat {
  position: { x: number; y: number; z: number };
  /** Distance from which birds take off. */
  radius: number;
}

class Member extends Bird {
  readonly tint: Color;

  constructor(random: () => number, { id, size }: Species) {
    super(random, size);
    this.tint = TINTS[id][Math.floor(random() * TINTS[id].length)];
  }
}

const LOOK: Omit<ActorLook<Member>, "deformation"> = {
  tints: {},

  pose(bird, matrix, motion, light) {
    // Filled in by the flock, which knows the time between two steps.
    matrix.copy(bird.matrix);
    motion.set(bird.beat, bird.air, bird.peck, bird.stride);
    daylight(bird.light, light).multiply(bird.tint);
  },
};

interface Company {
  home: Spot;
  birds: Member[];
}

/** Groups of birds that peck around, compete for food and scatter when somebody rushes in. */
export class Flock {
  readonly group = new Group();
  readonly companies: Company[] = [];
  private readonly mesh: ActorMesh<Member>;
  private readonly ground: Ground;
  private readonly species: Species;
  private readonly random: () => number;
  private clock = 0;

  constructor(ground: Ground, capacity: number, species: Species = PIGEON, random: () => number = Math.random) {
    this.ground = ground;
    this.species = species;
    this.random = random;
    this.mesh = new ActorMesh(createBird(species.look), { ...LOOK, deformation: birdDeformation(species.look) }, capacity);
    this.group.add(this.mesh.group);
  }

  get birds(): Member[] {
    return this.companies.flatMap(({ birds }) => birds);
  }

  /**
   * Returns the birds that took off right now.
   * `threats` scare birds, while they only step aside for `people`.
   */
  step(
    center: { x: number; z: number },
    wanted: number,
    meals: Meals | null,
    threats: Threat[],
    people: readonly { x: number; z: number }[],
    dt: number,
  ): Member[] {
    this.populate(center, Math.floor(wanted / GROUP_SIZE), meals);
    const lookingOut = this.clock++ % LOOKOUT === 0;
    const leaving: Member[] = [];

    for (const company of this.companies) {
      const scared = company.birds.some(
        (bird) =>
          !bird.isFlying &&
          threats.some(({ position, radius }) => Math.hypot(bird.x - position.x, bird.position.y - position.y, bird.z - position.z) < radius),
      );

      if (scared) {
        this.scatter(company, meals);
      }

      for (const bird of company.birds) {
        const wasAirborne = bird.isAirborne;

        if (lookingOut && !bird.isFlying) {
          const person = people.find(({ x, z }) => Math.hypot(x - bird.x, z - bird.z) < PERSON_DISTANCE);

          if (person) {
            bird.avoid(this.ground, person.x, person.z);
          }
        }

        bird.step(this.ground, meals, dt);

        if (bird.isAirborne && !wasAirborne) {
          leaving.push(bird);
        }
      }
    }

    return leaving;
  }

  /** Brings all groups to the player at once, before anybody gets to see them. */
  gather(center: { x: number; z: number }, wanted: number, meals: Meals | null): void {
    for (let i = 0; i < 20; i++) {
      this.populate(center, Math.floor(wanted / GROUP_SIZE), meals);
    }
  }

  update(viewpoint: Vector3, alpha: number, contourDistance: number): void {
    const { birds } = this;

    for (const bird of birds) {
      bird.updateMatrix(alpha);
    }

    this.mesh.update(birds, viewpoint, contourDistance);
  }

  /** The whole group flies to another place, one bird after the other. */
  private scatter(company: Company, meals: Meals | null): void {
    const home = this.findHome(company.home, 12, 45, meals, true) ?? company.home;
    company.home = home;

    for (const bird of company.birds) {
      if (!bird.isFlying) {
        bird.flyTo(this.around(home), home, this.random() * 0.45);
      }
    }
  }

  private populate(center: { x: number; z: number }, wanted: number, meals: Meals | null): void {
    this.companies.length = Math.min(this.companies.length, wanted);

    const isFar = ({ x, z }: { x: number; z: number }) => Math.hypot(x - center.x, z - center.z) > REACH + 15;

    for (const company of this.companies) {
      // Birds that were scared again before all of them had landed may be far from their new home, and close to the player.
      if (isFar(company.home) && company.birds.every(isFar)) {
        this.arrive(company, center, meals);

        // One group per step is enough work.
        return;
      }
    }

    if (this.companies.length < wanted) {
      const company = { home: { x: 0, y: 0, z: 0, sunny: true }, birds: Array.from({ length: GROUP_SIZE }, () => new Member(this.random, this.species)) };

      // At the start of the flight nobody notices groups appearing near by.
      if (this.arrive(company, center, meals)) {
        this.companies.push(company);
      }
    }
  }

  private arrive(company: Company, center: { x: number; z: number }, meals: Meals | null): boolean {
    const home = this.findHome({ ...center, y: 0, sunny: true }, ARRIVAL, REACH, meals, false);

    if (!home) {
      return false;
    }

    company.home = home;

    for (const bird of company.birds) {
      bird.place(this.around(home), home);
    }

    return true;
  }

  /** An open place in a ring around a point, preferably one with food. */
  private findHome(from: Spot, nearest: number, farthest: number, meals: Meals | null, inSight: boolean): Spot | null {
    for (let attempt = 0; attempt < 8; attempt++) {
      const food = meals && attempt < 3 ? meals.items[Math.floor(this.random() * meals.items.length)] : undefined;
      const angle = this.random() * Math.PI * 2;
      const distance = Math.sqrt(MathUtils.lerp(nearest ** 2, farthest ** 2, this.random()));
      const [x, z] = food ? [food.x + 0.8, food.z + 0.8] : [from.x + Math.cos(angle) * distance, from.z + Math.sin(angle) * distance];
      const away = Math.hypot(x - from.x, z - from.z);

      if (away < nearest || away > farthest) {
        continue;
      }

      const spot = this.ground.openAir(x, z);

      if (spot && (!inSight || this.ground.isOpen(from, spot, CLEAR_HEIGHT))) {
        return spot;
      }
    }

    return null;
  }

  private around(home: Spot): Spot {
    for (let attempt = 0; attempt < 5; attempt++) {
      const angle = this.random() * Math.PI * 2;
      const distance = Math.sqrt(this.random()) * SPREAD;
      const way = this.ground.way(home, home.x + Math.cos(angle) * distance, home.z + Math.sin(angle) * distance);

      if (way) {
        return way.at(-1)!;
      }
    }

    return home;
  }
}
