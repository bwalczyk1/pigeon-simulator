import { Group, type Vector3 } from "three";
import type { Landmark } from "../maps/map-plan.ts";
import type { Collider } from "../world/collider.ts";
import type { Place, Turned } from "../world/prop-layout.ts";
import { ball, box, column, join, limb, ring, turnedShape } from "./parts.ts";
import type { PropModel } from "./prop-model.ts";
import { type PropReach, PropSet } from "./prop-set.ts";

const WHITE = "#fbf8f0";
const PLANK = "#d9a566";
const PLANK_DARK = "#b9834a";
const SEA = "#2f6fa8";
const RED = "#e4574c";
const INK = "#2f2c3a";
const SILVER = "#aeb7c3";
const SHINE = "#d5dce4";
const BUNTING = [RED, "#f2b632", "#3f8fd2", "#58a55c", WHITE];

/** Where the artists of a town are, on the ground, and where they look. */
export interface TownPlan {
  /** Plays the accordion in the street. */
  musician: Turned;
  /** Stands on a pedestal. */
  statue: Turned;
  /** The middle of the stage for concerts. */
  stage: Turned;
}

/** Wooden stage that looks to -z, and the screen on it behind which the artists wait, to the left of them. */
export const PODIUM = { width: 8, depth: 3.4, height: 0.9 };
export const SCREEN = { right: -2.95, ahead: -0.35, width: 1.7, height: 2.15 };
/** What the statue stands on. */
export const PEDESTAL = { radius: 0.62, height: 0.75 };

/** A place to the right of and ahead of somebody. */
export function placeBeside({ x, y, z, yaw }: Turned, right: number, ahead: number): Place {
  const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];

  return { x: x + right * cos - ahead * sin, y, z: z - ahead * cos - right * sin };
}

function createPodium(): PropModel {
  const { width, depth, height } = PODIUM;
  const front = -depth / 2;
  const planks = 16;
  const sunk = 0.3;
  const posts = [-1, 1].map((side) => side * (width / 2 - 0.15));
  const top = 3.75;
  const flags = 17;

  const speaker = (x: number) => [
    box([0.62, 0.95, 0.5], INK, [x, height, front + 0.42]),
    ...[[0.26, 0.17], [0.68, 0.12]].map(([y, radius]) => column({ bottom: radius, height: 0.03, sides: 16 }, "#6d6a7c").rotateX(-Math.PI / 2).translate(x, height + y, front + 0.17)),
  ];

  const screenAt = (part: ReturnType<typeof box>) => part.translate(SCREEN.right, height, -SCREEN.ahead);

  const screen = [
    ...Array.from({ length: 7 }, (_, i) => box([SCREEN.width / 7, SCREEN.height, 0.06], i % 2 === 0 ? SEA : WHITE, [((i + 0.5) / 7 - 0.5) * SCREEN.width, 0.05, 0])),
    box([SCREEN.width + 0.12, 0.09, 0.12], PLANK_DARK, [0, SCREEN.height + 0.05, 0]),
    ...[-1, 1].map((side) => box([0.09, SCREEN.height + 0.14, 0.12], PLANK_DARK, [side * (SCREEN.width / 2 + 0.03), 0, 0])),
  ].map(screenAt);

  const line = (share: number): [number, number, number] => [posts[0] + (posts[1] - posts[0]) * share, top - 0.48 * 4 * share * (1 - share), front + 0.15];

  const bunting = Array.from({ length: flags }, (_, i) => {
    const [x, y, z] = line((i + 0.5) / flags);

    return [
      limb(line(i / flags), line((i + 1) / flags), 0.012, INK, 4),
      column({ bottom: 0.008, top: 0.15, height: 0.3, sides: 3 }, BUNTING[i % BUNTING.length]).scale(1, 1, 0.12).translate(x, y - 0.31, z),
    ];
  }).flat();

  return {
    geometry: join([
      box([width, height + sunk - 0.09, depth], WHITE, [0, -sunk, 0]),
      ...Array.from({ length: planks }, (_, i) => box([width / planks - 0.015, 0.09, depth + 0.16], i % 2 === 0 ? PLANK : "#d09a5a", [((i + 0.5) / planks - 0.5) * width, height - 0.09, -0.05])),
      // Waves along the front.
      ...[0.2, 0.44].flatMap((y, row) =>
        Array.from({ length: 13 }, (_, i) => ring(0.2, 0.035, row === 0 ? SEA : "#7cc3d2", 14).scale(1.5, 1, 0.7).translate((i - 6) * 0.6, y - 0.1, front - 0.005))),
      box([width, 0.12, 0.05], SEA, [0, -0.02, front - 0.03]),
      ...speaker(-width / 2 + 0.5),
      ...speaker(width / 2 - 0.5),
      ...screen,
      ...posts.map((x) => limb([x, height - 0.1, front + 0.15], [x, top, front + 0.15], 0.045, WHITE, 8)),
      ...posts.map((x) => ball(0.085, "#f2b632", [x, top + 0.07, front + 0.15])),
      ...bunting,
      // Footlights.
      ...Array.from({ length: 9 }, (_, i) => ball(0.065, "#ffe27a", [(i - 4) * 0.68, height + 0.03, front + 0.02])),
    ]),
    collision: join([
      box([width, height + sunk, depth + 0.1], WHITE, [0, -sunk, -0.05]),
      ...[-1, 1].map((side) => box([0.62, 0.95, 0.5], WHITE, [side * (width / 2 - 0.5), height, front + 0.42])),
      screenAt(box([SCREEN.width, SCREEN.height + 0.14, 0.12], WHITE)),
      ...posts.map((x) => limb([x, height, front + 0.15], [x, top, front + 0.15], 0.05, WHITE, 4)),
    ]),
  };
}

/** Round pedestal, painted silver like the one who stands on it, with a hat for coins in front. */
function createPedestal(): PropModel {
  const { radius, height } = PEDESTAL;
  const coins = Array.from({ length: 7 }, (_, i) => column({ bottom: 0.035, height: 0.012, sides: 10 }, i % 3 === 0 ? SHINE : "#f0b93a", [Math.cos(i * 2.4) * 0.07, 0.1 + (i % 3) * 0.008, -1.15 + Math.sin(i * 2.4) * 0.07]));

  return {
    geometry: join([
      turnedShape([[radius, -0.2], [radius, 0.13], [radius - 0.1, 0.17], [radius - 0.13, 0.25], [radius - 0.14, height - 0.2], [radius - 0.06, height - 0.11], [radius - 0.04, height], [0.01, height]], SILVER, 24),
      ring(radius - 0.06, 0.035, SHINE, 26).rotateX(Math.PI / 2).translate(0, 0.16, 0),
      ring(radius - 0.05, 0.03, SHINE, 26).rotateX(Math.PI / 2).translate(0, height - 0.08, 0),
      // A fish as a coat of arms.
      ball(0.13, SHINE, [0, 0.42, -radius + 0.14], [1.3, 0.75, 0.3]),
      column({ bottom: 0.11, top: 0.01, height: 0.14, sides: 3 }, SHINE).rotateZ(-Math.PI / 2).scale(1, 1, 0.3).translate(0.1, 0.42, -radius + 0.14),
      column({ bottom: 0.25, height: 0.02, sides: 18 }, INK, [0, 0.005, -1.15]),
      turnedShape([[0.15, 0.02], [0.16, 0.16], [0.13, 0.16], [0.12, 0.06], [0.01, 0.06]], INK, 16).translate(0, 0, -1.15),
      ...coins,
    ]),
    collision: column({ bottom: radius, top: radius - 0.04, height: height + 0.2, sides: 12 }, SILVER, [0, -0.2, 0]),
  };
}

/** Open case of an accordion, with a few coins in it. */
function createCase(): PropModel {
  const lid = [box([0.74, 0.05, 0.5], INK, [0, 0, -0.25]), box([0.64, 0.02, 0.4], "#a8323c", [0, 0.05, -0.25])].map((part) => part.rotateX(1.15).translate(0, 0.12, -0.22));

  return {
    geometry: join([
      box([0.74, 0.05, 0.5], INK),
      ...[-1, 1].flatMap((side) => [box([0.05, 0.15, 0.5], INK, [side * 0.345, 0, 0]), box([0.74, 0.15, 0.05], INK, [0, 0, side * 0.225])]),
      box([0.64, 0.02, 0.4], "#c9404b", [0, 0.05, 0]),
      ...lid,
      ...Array.from({ length: 11 }, (_, i) => column({ bottom: 0.03, height: 0.012, sides: 9 }, i % 3 === 0 ? SHINE : "#f0b93a", [Math.cos(i * 2.4) * 0.025 * i, 0.07 + (i % 2) * 0.008, Math.sin(i * 2.4) * 0.015 * i])),
    ]),
    collision: box([0.74, 0.16, 0.5], INK),
  };
}

class Items extends PropSet {
  constructor({ musician, statue, stage }: TownPlan) {
    super();
    this.add(createPodium(), [{ at: stage, yaw: stage.yaw }]);
    this.add(createPedestal(), [{ at: statue, yaw: statue.yaw }]);
    this.add(createCase(), [{ at: placeBeside(musician, 0.5, 1), yaw: musician.yaw + Math.PI + 0.25 }]);
  }
}

/** What the artists of a town stand on and collect their money in. */
export class TownProps implements Landmark {
  private readonly items: Items;

  constructor(plan: TownPlan) {
    this.items = new Items(plan);
  }

  get group(): Group {
    return this.items.group;
  }

  addTo(collider: Collider): void {
    this.items.addTo(collider);
  }

  update(viewpoint: Vector3, reach: PropReach): void {
    this.items.update(viewpoint, reach);
  }
}
