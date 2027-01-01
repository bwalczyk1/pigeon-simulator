import { Group, Vector3 } from "three";
import type { FoodPlace } from "../life/meals.ts";
import type { Landmark } from "../maps/map-plan.ts";
import type { Collider } from "../world/collider.ts";
import type { Place } from "../world/prop-layout.ts";
import type { Shore } from "../world/shore.ts";
import { createKiosk, createLifeguardTower, createParasol, createWickerChair, KIOSK, towelPlace, type Treat } from "./beach-models.ts";
import { randomFrom } from "./parts.ts";
import type { PropModel } from "./prop-model.ts";
import { type Instance, type PropReach, PropSet } from "./prop-set.ts";

/** Booth with food on ground of the height `y`; `yaw` turns its open side, which looks to +z. */
export interface KioskPlace extends Place {
  yaw: number;
  treat: Treat;
}

/** Something to lie on, longer along z before it is turned; the place is the middle of its upper side. */
export interface Towel extends Place {
  yaw: number;
}

/** Part of the beach where things stand: distances from the coastline, and the room between them. */
const SAND = { nearest: 9, farthest: 48, spacing: 7.5, most: 95 };
const STEEPEST = 0.96;
const TOWERS = { offshore: -8, spacing: 170 };

const PARASOLS: [string, string][] = [["#e4574c", "#fbf8f0"], ["#3f8fd2", "#ffe27a"], ["#f2b632", "#58a55c"], ["#ef8fae", "#7cc3d2"], ["#45b5aa", "#fff3dc"]];
const CUSHIONS = ["#3f8fd2", "#e4574c"];

class Items extends PropSet {
  constructor(sets: [PropModel, Instance[]][]) {
    super();

    for (const [model, instances] of sets.filter(([, list]) => list.length > 0)) {
      this.add(model, instances);
    }
  }
}

/** Everything that stands on the sand in summer, and the booths. Placed as soon as the ground is known. */
export class Beach implements Landmark {
  readonly group = new Group();
  readonly towels: Towel[] = [];
  private readonly shore: Shore;
  private readonly kiosks: readonly KioskPlace[];
  /** Where nothing else may stand. */
  private readonly isFree: (x: number, z: number) => boolean;
  private items: Items | null = null;
  private resting: Place[] = [];

  constructor(shore: Shore, kiosks: readonly KioskPlace[], isFree: (x: number, z: number) => boolean) {
    this.shore = shore;
    this.kiosks = kiosks;
    this.isFree = isFree;
  }

  update(viewpoint: Vector3, reach: PropReach): void {
    this.items?.update(viewpoint, reach);
  }

  addTo(collider: Collider): void {
    const random = randomFrom(17);
    const sets: [PropModel, Instance[]][] = [];
    const spots = this.findSpots(collider, random);
    this.resting = spots;
    // Every third place has a wicker chair.
    const parasols = spots.filter((_, i) => i % 3 !== 0);
    const chairs = spots.filter((_, i) => i % 3 === 0);

    for (const [i, colors] of PARASOLS.entries()) {
      const instances = parasols.filter((_, k) => k % PARASOLS.length === i).map((at) => ({ at, yaw: random() * Math.PI * 2 }));
      const { x, y, z, yaw: turn } = towelPlace(i + 2);
      sets.push([createParasol(i + 2, colors), instances]);

      for (const { at, yaw } of instances) {
        const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
        this.towels.push({ x: at.x + x * cos + z * sin, y: at.y + y, z: at.z + z * cos - x * sin, yaw: yaw + turn });
      }
    }

    for (const [i, color] of CUSHIONS.entries()) {
      // Turned towards the sun, like everybody on a beach.
      sets.push([createWickerChair(color), chairs.filter((_, k) => k % CUSHIONS.length === i).map((at) => ({ at, yaw: (random() - 0.5) * 0.9 }))]);
    }

    for (const treat of ["waffle", "iceCream", "fries"] as const) {
      const instances = this.kiosks
        .filter((kiosk) => kiosk.treat === treat)
        .flatMap(({ x, z, yaw }) => {
          const ground = groundAt(collider, x, z);

          return ground ? [{ at: ground, yaw }] : [];
        });

      sets.push([createKiosk(treat), instances]);
    }

    sets.push([createLifeguardTower(), this.findTowers(collider)]);
    this.items = new Items(sets);
    this.group.add(this.items.group);
    this.items.addTo(collider);
  }

  /** What a dropping has hit at a place. */
  targetAt(x: number, z: number): "kiosk" | "parasol" | null {
    if (this.kiosks.some((kiosk) => Math.hypot(kiosk.x - x, kiosk.z - z) < KIOSK.width * 0.8)) {
      return "kiosk";
    }

    return this.resting.some((spot) => Math.hypot(spot.x - x, spot.z - z) < 1.9) ? "parasol" : null;
  }

  private findSpots(collider: Collider, random: () => number): Place[] {
    const { coast } = this.shore.info;
    const [xs, zs] = [0, 1].map((axis) => coast.map((point) => point[axis]).filter((value) => Math.abs(value) < 520));
    const area = { minX: Math.min(...xs) - SAND.farthest, maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
    const spots: Place[] = [];

    for (let i = 0; i < 2600 && spots.length < SAND.most; i++) {
      const x = area.minX + random() * (area.maxX - area.minX);
      const z = area.minZ + random() * (area.maxZ - area.minZ);
      const inland = -this.shore.offshoreAt(x, z);

      if (inland < SAND.nearest || inland > SAND.farthest || !this.isFree(x, z) || spots.some((other) => Math.hypot(other.x - x, other.z - z) < SAND.spacing)) {
        continue;
      }

      const ground = groundAt(collider, x, z);
      // On the promenade behind the beach nobody puts up a parasol.
      const isSand = ground !== null && ground.y - this.shore.level < 0.55 + inland * 0.055;

      if (isSand) {
        spots.push(ground);
      }
    }

    return spots;
  }

  /** Lifeguards sit close to the water and look at it. */
  private findTowers(collider: Collider): Instance[] {
    const { coast } = this.shore.info;
    const towers: Instance[] = [];
    let walked = TOWERS.spacing * 0.6;

    for (const [i, [bx, bz]] of coast.slice(1).entries()) {
      const [ax, az] = coast[i];
      const length = Math.hypot(bx - ax, bz - az);
      const [dx, dz] = [(bx - ax) / (length || 1), (bz - az) / (length || 1)];

      for (let along = TOWERS.spacing - (walked % TOWERS.spacing); along < length; along += TOWERS.spacing) {
        const [x, z] = [ax + dx * along - dz * TOWERS.offshore, az + dz * along + dx * TOWERS.offshore];
        const ground = groundAt(collider, x, z);

        if (ground && this.isFree(x, z)) {
          towers.push({ at: ground, yaw: Math.atan2(-dz, dx) });
        }
      }

      walked += length;
    }

    return towers;
  }
}

/** Food that falls down in front of a booth. */
export const kioskFood = (kiosks: readonly KioskPlace[]): FoodPlace[] =>
  kiosks.map(({ x, y, z, yaw, treat }) => ({ at: { x: x + Math.sin(yaw) * 2.4, y, z: z + Math.cos(yaw) * 2.4 }, nearest: 0.3, farthest: 1.6, kind: treat }));

function groundAt(collider: Collider, x: number, z: number): Place | null {
  const hit = collider.raycast(new Vector3(x, 60, z), new Vector3(0, -1, 0), 100);

  return hit?.kind === "ground" && hit.normal.y > STEEPEST ? { x, y: hit.point.y, z } : null;
}
