import { Color, Group, type InstancedMesh, Mesh } from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import type { Collider, MovingPart, Part } from "../world/collider.ts";
import { LAMP_COLOR, type LightSource } from "../world/lamp-lights.ts";
import type { Place, PropLayout } from "../world/prop-layout.ts";
import { LANTERN_GLASS } from "../world/season.ts";
import { createToonMaterial } from "../world/toon.ts";
import {
  createCarouselHorses,
  createCarouselRoof,
  createChristmasTree,
  createLightAngel,
  createNativity,
  createStall,
  STALL,
  WARES,
} from "./market-models.ts";
import { join, lump, randomFrom } from "./parts.ts";
import { type Instance, PropSet } from "./prop-set.ts";

/**
 * Places in metres across and along the Cloth Hall, counted from its middle. The stalls stand where they do every year:
 * west of the Cloth Hall, on the side of the Town Hall Tower. The carousel and the nativity scene are next to the tower,
 * two angels of light welcome those who come from Szewska street, and the tree is on the other side near St. Mary's.
 */
const CENTER = { x: -3.2, z: -13.6 };
const ANGLE = 0.495;

/** Rows of stalls along the hall: distance across it and the side they are open to. */
const ROWS: [across: number, faces: -1 | 1][] = [[-66.5, 1], [-57.2, -1], [-54.6, 1], [-45.3, -1], [-42.7, 1], [-33.4, -1]];
const ROW = { from: -60, to: 27, step: 4 };
/** Ways across the rows, the middle one leading to the gate of the Cloth Hall. */
const CROSSINGS = [-31, -0.8];
const CROSSING_WIDTH = 6;
const CAROUSEL_AT: [number, number] = [-61, 35.5];
const NATIVITY_AT: [number, number] = [-35, 35];
const TREE_AT: [number, number] = [66, -18];
const ANGELS: [number, number][] = [[-70.8, -4.6], [-70.8, 3]];

/** Seconds that one turn of the carousel takes. */
const TURN_TIME = 16;
/** Room that stalls keep from lamps, benches and the like. */
const ELBOW_ROOM = 2.9;

const AISLE_LIGHT = new Color(1, 0.55, 0.2).multiplyScalar(0.62);

function onMap([across, along]: [number, number]): { x: number; z: number } {
  const [sin, cos] = [Math.sin(ANGLE), Math.cos(ANGLE)];

  return { x: CENTER.x + across * cos - along * sin, z: CENTER.z + across * sin + along * cos };
}

interface Stand extends Place {
  yaw: number;
}

/** Turning a model so that its z axis points across the hall. */
const facing = (side: number) => (side > 0 ? Math.PI / 2 : -Math.PI / 2) - ANGLE;

/** The Christmas market on the Main Square, with everything that belongs to it. */
export class ChristmasMarket extends PropSet {
  readonly lights: LightSource[];
  readonly stalls: Stand[];
  readonly tree: Place;
  private readonly carousel = new Group();
  private readonly carouselAt: Place;
  private turning: MovingPart | null = null;
  private solids: Part[] = [];
  private yaw = 0;

  /** `heightAt` tells how high the paving is. */
  constructor({ lamps, benches, bins, bollards, planters }: PropLayout, heightAt: (x: number, z: number) => number) {
    super();
    const random = randomFrom(21);
    const obstacles = [...lamps, ...benches, ...bins, ...bollards, ...planters];

    const stand = (at: [number, number], yaw: number): Stand => {
      const { x, z } = onMap(at);

      return { x, y: heightAt(x, z), z, yaw };
    };

    this.stalls = ROWS.flatMap(([across, side]) => {
      const count = Math.floor((ROW.to - ROW.from) / ROW.step);

      return Array.from({ length: count }, (_, i) => ROW.from + (i + 0.5) * ROW.step)
        .filter((along) => CROSSINGS.every((crossing) => Math.abs(along - crossing) > (CROSSING_WIDTH + STALL.width) / 2))
        .map((along) => stand([across, along + (random() - 0.5) * 0.3], facing(side)))
        .filter(({ x, z }) => obstacles.every((other) => Math.hypot(other.x - x, other.z - z) > ELBOW_ROOM));
    });

    for (const [i, wares] of WARES.entries()) {
      this.add(createStall(wares, i + 3), this.stalls.filter((_, k) => k % WARES.length === i).map((at): Instance => ({ at, yaw: at.yaw })), "prop", "roofs");
    }

    this.tree = stand(TREE_AT, 0);
    const nativity = stand(NATIVITY_AT, Math.PI - ANGLE);
    const angels = ANGELS.map((at) => stand(at, facing(-1)));
    this.carouselAt = stand(CAROUSEL_AT, 0);
    this.add(createChristmasTree(), [{ at: this.tree }], "prop", "fir");
    this.add(createNativity(), [{ at: nativity, yaw: nativity.yaw }], "prop", "roofs");
    this.add(createLightAngel(), angels.map((at) => ({ at, yaw: at.yaw })));
    this.add(createCarouselRoof(), [{ at: this.carouselAt }], "prop", "roofs");
    this.carousel.add(new Mesh(mergeVertices(createCarouselHorses().geometry, 1e-4), createToonMaterial()));
    this.carousel.position.set(this.carouselAt.x, this.carouselAt.y, this.carouselAt.z);
    this.group.add(this.carousel, this.createChains(stand));

    this.lights = [
      ...this.stalls.map(({ x, z, yaw }) => ({ x: x + Math.sin(yaw) * 1.9, z: z + Math.cos(yaw) * 1.9, reach: 7, color: AISLE_LIGHT })),
      { ...this.tree, reach: 19, color: LAMP_COLOR },
      { ...this.carouselAt, reach: 12, color: LAMP_COLOR },
      { ...nativity, reach: 10, color: LAMP_COLOR },
      ...angels.map(({ x, z }) => ({ x, z, reach: 8, color: LAMP_COLOR })),
    ];
  }

  override get meshes(): InstancedMesh[] {
    // There is no sun that could cast shadows.
    return [];
  }

  override addTo(collider: Collider): Part[] {
    const { collision } = createCarouselHorses();
    collision.deleteAttribute("color");
    collision.deleteAttribute("normal");
    this.turning = collider.addMoving(mergeVertices(collision), "prop");
    this.solids = super.addTo(collider);

    return this.solids;
  }

  /** The market is there in winter only. */
  set open(isOpen: boolean) {
    this.group.visible = isOpen;

    for (const part of this.solids) {
      part.isSolid = isOpen;
    }

    // Far below the ground nobody runs into it.
    this.turning?.place(this.carouselAt.x, isOpen ? this.carouselAt.y : -1000, this.carouselAt.z, this.yaw);
  }

  /** In front of some counters, where something falls down now and then. */
  get food(): Place[] {
    return this.stalls.filter((_, i) => i % 9 === 4).map(({ x, y, z, yaw }) => ({ x: x + Math.sin(yaw) * 2.8, y, z: z + Math.cos(yaw) * 2.8 }));
  }

  /** What stands at a place: a stall, the tree or nothing that would be worth points. */
  at(x: number, z: number): "stall" | "christmasTree" | null {
    if (!this.group.visible) {
      return null;
    }

    if (Math.hypot(x - this.tree.x, z - this.tree.z) < 3.8) {
      return "christmasTree";
    }

    return this.stalls.some((stall) => Math.hypot(x - stall.x, z - stall.z) < 2) ? "stall" : null;
  }

  /** Turns the carousel. */
  step(dt: number): void {
    if (this.group.visible) {
      this.yaw = (this.yaw + (dt / TURN_TIME) * Math.PI * 2) % (Math.PI * 2);
      this.carousel.rotation.y = this.yaw;
      this.turning?.place(this.carouselAt.x, this.carouselAt.y, this.carouselAt.z, this.yaw);
    }
  }

  /** Strings of lights over the aisles between the rows. */
  private createChains(stand: (at: [number, number], yaw: number) => Stand): Mesh {
    const bulbs = ROWS.slice(1).flatMap(([across, side], row) => {
      const [before, sideBefore] = ROWS[row];

      if (side !== -1 || sideBefore !== 1) {
        return [];
      }

      const count = Math.floor((ROW.to - ROW.from) / (ROW.step * 2));

      return Array.from({ length: count }, (_, i) => ROW.from + ROW.step + i * ROW.step * 2).flatMap((along) =>
        Array.from({ length: 15 }, (_, k) => {
          const share = k / 14;
          const { x, y, z } = stand([before + 1.4 + (across - before - 2.8) * share, along], 0);

          return lump(0.045, LANTERN_GLASS, [x, y + STALL.eaves + 0.95 - Math.sin(share * Math.PI) * 0.75, z]);
        }),
      );
    });

    return new Mesh(join(bulbs), createToonMaterial());
  }
}

