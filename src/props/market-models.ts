import { BufferAttribute, BufferGeometry, Color } from "three";
import { paint } from "../engine/paint.ts";
import { FIR, LANTERN_GLASS } from "../world/season.ts";
import { ball, box, column, hull, join, limb, lump, randomFrom, ring, turnedShape, type Vector } from "./parts.ts";
import type { PropModel } from "./prop-model.ts";

const WOOD = "#9a6a40";
const WOOD_DARK = "#6d4526";
const WOOD_LIGHT = "#bd8a57";
const SPRUCE = "#2f5d43";
const GOLD = "#f0bd45";
const RED = "#c8323a";
const WHITE = "#f8f6f0";
const BLUE = "#3f6fb5";
const SKIN = "#f2c49f";

export const STALL = { width: 3.3, depth: 2.3, eaves: 2.35, ridge: 3.35 };

/** Bulb of a string of lights. */
const bulb = (at: Vector, size = 0.05) => lump(size, LANTERN_GLASS, at);

/** What the stalls of the market in Kraków are known for. */
export type Wares = "baubles" | "gingerbread" | "food" | "toys";

export const WARES: Wares[] = ["baubles", "food", "gingerbread", "toys"];

const spread = (count: number, i: number, width = STALL.width - 0.8) => ((i + 0.5) / count - 0.5) * width;
const COUNTER = 1.02;
const FRONT = STALL.depth / 2;

const GOODS: Record<Wares, (random: () => number) => BufferGeometry[]> = {
  baubles: (random) => [
    ...Array.from({ length: 9 }, (_, i) => ball(0.09 + random() * 0.03, [RED, GOLD, BLUE, "#4f9a5f", "#a857b0"][i % 5], [spread(9, i), COUNTER + 0.1, FRONT - 0.12])),
    ...Array.from({ length: 8 }, (_, i) => ball(0.08, [GOLD, RED, "#dfe6f2", BLUE][i % 4], [spread(8, i), 1.98 - random() * 0.16, FRONT - 0.2])),
  ],

  gingerbread: () => [
    ...Array.from({ length: 6 }, (_, i) => {
      const [x, y, z]: Vector = [spread(6, i), 1.86, FRONT - 0.2];

      return [
        // A heart out of three pieces, with icing.
        ball(0.075, "#8a4f2a", [x - 0.05, y + 0.05, z], [1, 1, 0.4]),
        ball(0.075, "#8a4f2a", [x + 0.05, y + 0.05, z], [1, 1, 0.4]),
        column({ bottom: 0.004, top: 0.115, height: 0.14, sides: 4 }, "#8a4f2a").scale(1, 1, 0.3).translate(x, y - 0.11, z),
        ball(0.03, i % 2 === 0 ? WHITE : RED, [x, y + 0.02, z + 0.03], [1, 1, 0.5]),
      ];
    }).flat(),
    ...Array.from({ length: 5 }, (_, i) => box([0.34, 0.12, 0.26], ["#a8602f", "#8a4f2a", "#c98848"][i % 3], [spread(5, i), COUNTER, FRONT - 0.14])),
  ],

  food: () => [
    // Pot with hot wine, mugs, smoked cheese and sausages.
    turnedShape([[0.01, 0], [0.2, 0.02], [0.24, 0.12], [0.24, 0.3], [0.27, 0.31], [0.27, 0.34], [0.01, 0.34]], "#b5552d", 12).translate(-0.85, COUNTER, FRONT - 0.3),
    ball(0.22, "#7c1f2b", [-0.85, COUNTER + 0.3, FRONT - 0.3], [1, 0.2, 1]),
    ...Array.from({ length: 4 }, (_, i) => column({ bottom: 0.05, height: 0.12, sides: 8 }, i % 2 === 0 ? RED : WHITE, [-0.42 + i * 0.15, COUNTER, FRONT - 0.1])),
    ...Array.from({ length: 5 }, (_, i) => ball(0.075, "#d9a24a", [0.42 + (i % 3) * 0.17, COUNTER + 0.06, FRONT - 0.12 - Math.floor(i / 3) * 0.16], [1.5, 0.8, 0.8])),
    ...Array.from({ length: 5 }, (_, i) => limb([0.2 + i * 0.2, 1.98, FRONT - 0.22], [0.24 + i * 0.2, 1.72, FRONT - 0.22], 0.035, "#9b4a2c", 6)),
  ],

  toys: (random) => [
    // Angels and wooden dolls.
    ...Array.from({ length: 6 }, (_, i) => {
      const [x, y, z]: Vector = [spread(6, i), COUNTER, FRONT - 0.13];
      const color = [WHITE, RED, "#dfe6f2", GOLD, BLUE, "#4f9a5f"][i];

      return [
        column({ bottom: 0.09, top: 0.02, height: 0.2, sides: 7 }, color, [x, y, z]),
        ball(0.05, SKIN, [x, y + 0.24, z]),
        ball(0.07, i % 2 === 0 ? GOLD : WHITE, [x, y + 0.15, z - 0.05], [1.5, 0.8, 0.25]),
      ];
    }).flat(),
    ...Array.from({ length: 7 }, (_, i) => limb([spread(7, i), 1.98, FRONT - 0.2], [spread(7, i), 1.8 - random() * 0.1, FRONT - 0.2], 0.028, [RED, WHITE, GOLD][i % 3], 5)),
  ],
};

/** Somebody behind the counter with a woolly hat. */
function seller(x: number, coat: string, hat: string): BufferGeometry[] {
  return [
    turnedShape([[0.01, 0.75], [0.22, 0.76], [0.23, 1.02], [0.2, 1.28], [0.1, 1.4], [0.01, 1.41]], coat, 10).scale(1, 1, 0.78).translate(x, 0, -0.1),
    ball(0.19, SKIN, [x, 1.6, -0.1]),
    ...[-1, 1].map((side) => ball(0.026, "#2a2733", [x + side * 0.07, 1.61, 0.075], [0.75, 1.25, 0.45])),
    ball(0.2, hat, [x, 1.68, -0.115], [1, 0.85, 1]),
    ball(0.055, WHITE, [x, 1.88, -0.115]),
  ];
}

/** Wooden hut with a pitched roof, open towards z, with fir branches and lights along the eaves. */
export function createStall(wares: Wares, seed: number): PropModel {
  const random = randomFrom(seed);
  const { width, depth, eaves, ridge } = STALL;
  const half = width / 2;
  const back = -depth / 2;

  // The gable is drawn with z to the right and stretched along the width.
  const roof = (color: string, thickness: number, reach: number, top: number) =>
    hull([[-depth / 2 - reach, eaves - 0.12], [0, ridge - 0.02 + top], [depth / 2 + reach + 0.12, eaves - 0.16], [depth / 2 + reach + 0.12, eaves - 0.16 + thickness], [0, ridge + thickness + top], [-depth / 2 - reach, eaves - 0.12 + thickness]], width + 0.5, 0.02, color).rotateY(-Math.PI / 2);

  const garland = Array.from({ length: 13 }, (_, i) => {
    const x = spread(13, i, width + 0.3);

    return lump(0.12 + random() * 0.03, SPRUCE, [x, eaves - 0.16 - Math.sin(((i % 4) / 3) * Math.PI) * 0.07, FRONT + 0.27]);
  });

  return {
    geometry: join([
      // Walls of boards; the back one shines, because it is warm and bright inside.
      box([width, eaves - 0.1, 0.09], WOOD, [0, 0, back + 0.05]),
      box([width - 0.5, 0.86, 0.03], LANTERN_GLASS, [0, COUNTER + 0.12, back + 0.12]),
      ...[-1, 1].map((side) => box([0.09, eaves - 0.1, depth - 0.1], WOOD, [side * (half - 0.05), 0, 0])),
      box([width, COUNTER - 0.06, 0.09], WOOD, [0, 0, FRONT - 0.36]),
      ...Array.from({ length: 5 }, (_, i) => box([0.04, COUNTER - 0.1, 0.03], WOOD_DARK, [spread(5, i, width), 0, FRONT - 0.31])),
      box([width + 0.06, 0.07, 0.5], WOOD_LIGHT, [0, COUNTER - 0.07, FRONT - 0.18]),
      ...[-1, 1].map((side) => box([0.11, eaves, 0.11], WOOD_DARK, [side * (half - 0.05), 0, FRONT - 0.05])),
      roof(WOOD_DARK, 0.09, 0.2, 0),
      // Board with a name above the counter.
      box([1.5, 0.3, 0.05], WOOD_LIGHT, [0, eaves - 0.02, FRONT + 0.36]),
      ...garland,
      ...Array.from({ length: 12 }, (_, i) => bulb([spread(12, i, width + 0.3), eaves - 0.3 - Math.sin(((i % 3) / 2) * Math.PI) * 0.05, FRONT + 0.36])),
      ...GOODS[wares](random),
      ...seller(-0.35 + random() * 0.7, [RED, BLUE, "#4f7a4a", "#7a4f8a"][seed % 4], [WHITE, RED, GOLD, BLUE][(seed + 1) % 4]),
    ]),

    collision: join([
      box([width, eaves, 0.12], WOOD, [0, 0, back + 0.06]),
      ...[-1, 1].map((side) => box([0.12, eaves, depth], WOOD, [side * (half - 0.06), 0, 0])),
      box([width, COUNTER, 0.62], WOOD, [0, 0, FRONT - 0.2]),
      roof(WOOD, 0.1, 0.2, 0),
    ]),
  };
}

const TREE_HEIGHT = 15;

/** Metres from the trunk of the Christmas tree to the tips of its branches. */
const radiusAt = (height: number) => 3.35 * (1 - (height - 1) / (TREE_HEIGHT - 1.2)) ** 0.9;

/** Lowest edges of the layers of branches, from the bottom to the top. */
export const TREE_EDGES = Array.from({ length: 9 }, (_, i) => {
  const height = FIR.bottom + i * FIR.layer;

  return { height, radius: radiusAt(height) };
});

/** The Christmas tree of the city, 15 m tall, with warm lights and a white star. */
export function createChristmasTree(): PropModel {
  const random = randomFrom(12);

  // Every layer is a cone that ends inside of the next one.
  const NARROW = 0.28;
  const coneHeight = (tier: number) => 2.7 - tier * 0.12;

  const branches = TREE_EDGES.map(({ height, radius }, i) =>
    column({ bottom: radius, top: radius * NARROW, height: coneHeight(i), sides: 14 }, i % 2 === 0 ? "#2c5a40" : "#346a4a", [0, height, 0]).rotateY(i * 0.4));

  const lights = Array.from({ length: 330 }, (_, i) => {
    let height = 1.15 + ((i + random()) / 330) ** 1.25 * (TREE_HEIGHT - 2.6);
    const angle = i * 2.39996;
    // On the sloping side of the tier that reaches out the furthest here, above the snow on its tips.
    const tier = Math.min(TREE_EDGES.length - 1, Math.floor((height - FIR.bottom) / FIR.layer));
    const within = 0.3 + 0.62 * (((height - FIR.bottom) % FIR.layer) / FIR.layer);
    height = FIR.bottom + (tier + within) * FIR.layer;
    const slope = ((1 - NARROW) * FIR.layer) / coneHeight(tier);
    const radius = TREE_EDGES[tier].radius * (1 - within * slope) + 0.04;

    return bulb([Math.cos(angle) * radius, height, Math.sin(angle) * radius], 0.065 + random() * 0.03);
  });

  const star = Array.from({ length: 5 }, (_, i) =>
    column({ bottom: 0.2, top: 0.01, height: 0.62, sides: 4 }, LANTERN_GLASS).scale(1, 1, 0.45).rotateZ((i / 5) * Math.PI * 2).translate(0, TREE_HEIGHT - 0.25, 0));

  return {
    geometry: join([
      column({ bottom: 0.28, height: 1.4, sides: 9 }, "#6b4a33"),
      ...branches,
      ...lights,
      ...star,
      // Low fence around the foot.
      ...Array.from({ length: 12 }, (_, i) => box([1.86, 0.5, 0.08], i % 2 === 0 ? WOOD : WOOD_DARK, [0, 0, 3.55]).rotateY((i / 12) * Math.PI * 2)),
    ]),

    silhouette: join([...branches.map((part) => part.clone()), column({ bottom: 0.28, height: 1.4, sides: 9 }, WHITE)]),

    collision: join([
      column({ bottom: 0.3, height: 1.2, sides: 6 }, WOOD),
      ...branches.map((part) => part.clone()),
      ...Array.from({ length: 12 }, (_, i) => box([1.86, 0.5, 0.08], WOOD, [0, 0, 3.55]).rotateY((i / 12) * Math.PI * 2)),
      column({ bottom: 0.3, height: 1.2, sides: 6 }, WOOD, [0, TREE_HEIGHT - 1.1, 0]),
    ]),
  };
}

export const CAROUSEL = { radius: 3.7, height: 4.6 };

/** The turning part of the Venetian carousel: platform, horses and poles. */
export function createCarouselHorses(): { geometry: BufferGeometry; collision: BufferGeometry } {
  const { radius } = CAROUSEL;

  const horse = (angle: number, distance: number, coat: string, saddle: string, lift: number): BufferGeometry[] =>
    [
      ball(0.21, coat, [0, 1.02 + lift, 0], [0.8, 0.85, 1.75]),
      limb([0, 1.1 + lift, -0.28], [0, 1.46 + lift, -0.5], 0.1, coat, 7),
      ball(0.12, coat, [0, 1.5 + lift, -0.6], [0.7, 0.8, 1.5]),
      limb([0, 1.12 + lift, 0.34], [0, 0.86 + lift, 0.54], 0.045, GOLD, 5),
      box([0.36, 0.09, 0.32], saddle, [0, 1.17 + lift, 0.02]),
      ...[-0.1, 0.1].flatMap((x) => [
        limb([x, 0.92 + lift, -0.26], [x, 0.62 + lift, -0.44], 0.045, coat, 5),
        limb([x, 0.92 + lift, 0.26], [x, 0.6 + lift, 0.42], 0.045, coat, 5),
      ]),
      column({ bottom: 0.03, height: CAROUSEL.height - 1.2, sides: 6 }, GOLD, [0, 0.4, 0]),
    ].map((part) => part.translate(distance, 0, 0).rotateY(angle));

  const horses = Array.from({ length: 8 }, (_, i) =>
    horse((i / 8) * Math.PI * 2, 2.75, [WHITE, "#8a5a3a", "#cfd3da", "#4a3a34"][i % 4], [RED, BLUE, GOLD, "#4f9a5f"][i % 4], i % 2 === 0 ? 0.14 : -0.04)).flat();

  const inner = Array.from({ length: 5 }, (_, i) =>
    horse((i / 5) * Math.PI * 2 + 0.3, 1.6, [WHITE, "#cfd3da", "#8a5a3a"][i % 3], [GOLD, RED, BLUE][i % 3], i % 2 === 0 ? -0.02 : 0.12)).flat();

  return {
    geometry: join([
      column({ bottom: radius, height: 0.16, sides: 24 }, WOOD_LIGHT, [0, 0.24, 0]),
      column({ bottom: 0.75, height: CAROUSEL.height - 1.2, sides: 10 }, "#e9d9b8", [0, 0.4, 0]),
      ...Array.from({ length: 10 }, (_, i) => box([0.3, 1.5, 0.04], i % 2 === 0 ? RED : GOLD, [0, 1, 0.76]).rotateY((i / 10) * Math.PI * 2)),
      ...horses,
      ...inner,
    ]),

    collision: join([
      column({ bottom: radius, height: 0.4, sides: 16 }, WOOD),
      column({ bottom: 0.75, height: CAROUSEL.height - 1, sides: 8 }, WOOD),
      ...Array.from({ length: 8 }, (_, i) => box([0.32, 0.5, 0.9], WOOD, [2.75, 0.78, 0]).rotateY((i / 8) * Math.PI * 2)),
    ]),
  };
}

/** Tent roof in red and white. */
function stripedCone(radius: number, height: number, stripes: number): BufferGeometry {
  const at = (i: number): Vector => [Math.cos((i / stripes) * Math.PI * 2) * radius, 0, Math.sin((i / stripes) * Math.PI * 2) * radius];

  return join(
    Array.from({ length: stripes }, (_, i) => {
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new BufferAttribute(new Float32Array([0, height, 0, ...at(i + 1), ...at(i)]), 3));
      geometry.computeVertexNormals();

      return paint(geometry, new Color(i % 2 === 0 ? RED : WHITE));
    }),
  );
}

/** What stands still: the step around the platform and the striped roof with its lights. */
export function createCarouselRoof(): PropModel {
  const { radius, height } = CAROUSEL;
  const stripes = 16;

  return {
    geometry: join([
      column({ bottom: radius + 0.35, height: 0.24, sides: 24 }, WOOD_DARK),
      stripedCone(radius + 0.18, 1.35, stripes).translate(0, height - 0.05, 0),
      column({ bottom: radius + 0.18, height: 0.42, sides: stripes }, WHITE, [0, height - 0.42, 0]),
      ...Array.from({ length: stripes }, (_, i) => box([0.7, 0.3, 0.05], i % 2 === 0 ? GOLD : BLUE, [0, height - 0.36, radius + 0.17]).rotateY((i / stripes) * Math.PI * 2)),
      ...Array.from({ length: 32 }, (_, i) => bulb([Math.sin((i / 32) * Math.PI * 2) * (radius + 0.26), height - 0.46, Math.cos((i / 32) * Math.PI * 2) * (radius + 0.26)], 0.065)),
      ball(0.22, GOLD, [0, height + 1.35, 0]),
      // Poles from the ground, or the roof would float.
      ...Array.from({ length: 8 }, (_, i) => column({ bottom: 0.05, height: height - 0.3, sides: 6 }, GOLD, [0, 0, radius + 0.2]).rotateY((i / 8) * Math.PI * 2)),
    ]),

    collision: join([
      column({ bottom: radius + 0.35, height: 0.24, sides: 16 }, WOOD),
      column({ bottom: radius + 0.18, top: 0.25, height: 1.55, sides: 12 }, WOOD, [0, height - 0.4, 0]),
      ...Array.from({ length: 8 }, (_, i) => column({ bottom: 0.06, height: height - 0.3, sides: 4 }, WOOD, [0, 0, radius + 0.2]).rotateY((i / 8) * Math.PI * 2)),
    ]),
  };
}

/** Wooden nativity scene with carved figures, open towards z. */
export function createNativity(): PropModel {
  const figure = (x: number, z: number, height: number, robe: string, veil: string): BufferGeometry[] => [
    column({ bottom: 0.3 * height, top: 0.13 * height, height: height * 0.78, sides: 9 }, robe, [x, 0.3, z]),
    ball(0.13 * height, SKIN, [x, 0.3 + height * 0.87, z]),
    ball(0.145 * height, veil, [x, 0.3 + height * 0.9, z - 0.035], [1, 1, 0.95]),
  ];

  const sheep = (x: number, z: number): BufferGeometry[] => [
    ball(0.24, WHITE, [x, 0.6, z], [1.35, 0.9, 0.85]),
    ball(0.11, "#5a4a42", [x + 0.33, 0.7, z]),
    ...[-0.16, 0.16].map((dx) => limb([x + dx, 0.5, z], [x + dx, 0.32, z], 0.035, "#5a4a42", 5)),
  ];

  const roof = (color: string) => hull([[-1.9, 2.75], [0, 4.1], [1.9, 2.75], [1.9, 2.9], [0, 4.28], [-1.9, 2.9]], 3, 0.02, color);

  return {
    geometry: join([
      box([5, 0.3, 3.2], WOOD_DARK),
      box([4.4, 2.5, 0.12], WOOD, [0, 0.3, -1.3]),
      box([4, 1.5, 0.04], LANTERN_GLASS, [0, 0.7, -1.22]),
      ...[-1, 1].flatMap((side) => [limb([side * 2, 0.3, -1.2], [side * 2, 2.8, -1.2], 0.11, WOOD_DARK, 7), limb([side * 2, 0.3, 1.1], [side * 2, 2.8, 1.1], 0.11, WOOD_DARK, 7)]),
      roof(WOOD),
      ...figure(-0.75, -0.1, 1.45, BLUE, WHITE),
      ...figure(0.75, -0.15, 1.6, "#8a5a34", "#5b3a22"),
      ...figure(-1.65, 0.45, 1.4, RED, GOLD),
      ...figure(1.6, 0.4, 1.45, "#7a4f8a", GOLD),
      // Manger with the child.
      box([0.75, 0.3, 0.42], WOOD_LIGHT, [0, 0.42, 0.25]),
      ball(0.2, GOLD, [0, 0.75, 0.25], [1.7, 0.5, 0.9]),
      ball(0.1, SKIN, [0.13, 0.86, 0.25]),
      ball(0.13, WHITE, [-0.08, 0.83, 0.25], [1.5, 0.8, 0.9]),
      ...sheep(-0.9, 0.95),
      ...sheep(0.7, 1.05),
      ...Array.from({ length: 14 }, (_, i) => bulb([spread(14, i, 3.6), 2.72 + (1 - Math.abs(spread(14, i, 2))) * 1.32, 1.55], 0.055)),
      // Star with a tail.
      ...Array.from({ length: 6 }, (_, i) => column({ bottom: 0.11, top: 0.01, height: 0.42, sides: 4 }, LANTERN_GLASS).scale(1, 1, 0.4).rotateZ((i / 6) * Math.PI * 2).translate(0, 4.65, 1.4)),
      ...[0, 1, 2].map((i) => limb([0.25 + i * 0.05, 4.75 + i * 0.1, 1.4], [1.1 - i * 0.12, 5.05 + i * 0.12, 1.4], 0.03, LANTERN_GLASS, 5)),
    ]),

    collision: join([
      box([5, 0.3, 3.2], WOOD),
      box([4.4, 2.5, 0.12], WOOD, [0, 0.3, -1.3]),
      roof(WOOD),
      box([3.8, 1.3, 0.6], WOOD, [0, 0.3, -0.1]),
      ...[-1, 1].map((side) => column({ bottom: 0.12, height: 2.6, sides: 5 }, WOOD, [side * 2, 0.3, 1.1])),
    ]),
  };
}

/** Angel made of lights with a trumpet, looking at z. */
export function createLightAngel(): PropModel {
  const outline = (points: Vector[]) => points.slice(1).map((point, i) => limb(points[i], point, 0.045, LANTERN_GLASS, 5));
  const wing = (side: number) => outline([[side * 0.25, 2.5, -0.1], [side * 0.9, 3.35, -0.25], [side * 1.35, 3.1, -0.3], [side * 1.25, 2.4, -0.28], [side * 0.8, 1.75, -0.2], [side * 0.28, 2.05, -0.1]]);

  return {
    geometry: join([
      column({ bottom: 1.05, height: 0.12, sides: 12 }, WHITE),
      ...Array.from({ length: 9 }, (_, i) => {
        const angle = (i / 9) * Math.PI * 2;

        return limb([Math.cos(angle) * 0.85, 0.12, Math.sin(angle) * 0.85], [Math.cos(angle) * 0.2, 2.55, Math.sin(angle) * 0.2], 0.035, LANTERN_GLASS, 5);
      }),
      ...[0.9, 1.7].map((height) => ring(0.86 - height * 0.26, 0.03, LANTERN_GLASS, 18).rotateX(Math.PI / 2).translate(0, height, 0)),
      ball(0.24, LANTERN_GLASS, [0, 2.95, 0]),
      ring(0.28, 0.03, GOLD, 16).rotateX(Math.PI / 2 - 0.25).translate(0, 3.32, -0.03),
      ...wing(-1),
      ...wing(1),
      limb([0.1, 2.75, 0.2], [0.2, 2.95, 1.05], 0.035, GOLD, 6),
      column({ bottom: 0.04, top: 0.15, height: 0.22, sides: 9 }, GOLD).rotateX(1.35).translate(0.2, 2.95, 1.02),
    ]),
    collision: join([column({ bottom: 0.95, top: 0.25, height: 3.2, sides: 7 }, WHITE), box([2.4, 0.9, 0.12], WHITE, [0, 2.3, -0.22])]),
  };
}
