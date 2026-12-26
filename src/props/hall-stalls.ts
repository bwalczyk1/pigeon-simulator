import { type BufferGeometry, Color, TorusGeometry } from "three";
import { paint } from "../engine/paint.ts";
import { ball, box, column, lump, randomFrom, type Vector } from "./parts.ts";

const WOOD = "#8a5a34";
const WOOD_DARK = "#5f3b22";
const WOOD_LIGHT = "#b07d4a";
const GOLD = "#f0bd45";

export const STALL = { width: 2.9, depth: 1.55, height: 2.75, counter: 0.95 };

type Goods = "amber" | "cloth" | "toys" | "boxes";

/** Dark carved stall with its back to the wall at z = 0. */
export function createHallStall(): BufferGeometry[] {
  const { width, depth, height, counter } = STALL;
  const half = width / 2;
  const front = depth - 0.3;

  return [
    box([width, counter, 0.7], WOOD, [0, 0, depth - 0.55]),
    box([width + 0.08, 0.07, 0.84], WOOD_LIGHT, [0, counter, depth - 0.55]),
    ...[-1, 0, 1].map((i) => box([0.78, 0.6, 0.04], WOOD_DARK, [i * 0.92, 0.18, depth - 0.19])),
    box([width, height - 0.2, 0.1], WOOD_DARK, [0, 0, 0.08]),
    ...[-1, 1].map((side) => box([0.12, height, 0.12], WOOD, [side * (half - 0.06), 0, front])),
    ...[-1, 1].map((side) => box([0.1, height, 0.3], WOOD, [side * (half - 0.05), 0, 0.15])),
    box([width + 0.2, 0.12, depth], WOOD, [0, height - 0.12, depth / 2]),
    // Gable with a golden knob.
    column({ bottom: 0.62, top: 0.02, height: 0.42, sides: 4 }, WOOD_LIGHT).scale(1.5, 1, 0.14).translate(0, height, depth - 0.1),
    ball(0.09, GOLD, [0, height + 0.2, depth]),
    ...[1.45, 1.95].map((y) => box([width - 0.2, 0.05, 0.28], WOOD_LIGHT, [0, y, 0.26])),
  ];
}

/** Something typical to buy, lying on the counter and the shelves. */
export function createGoods(kind: Goods): BufferGeometry[] {
  return GOODS[kind](randomFrom(5));
}

const ON_COUNTER = STALL.counter + 0.07;
const spread = (count: number, i: number) => ((i + 0.5) / count - 0.5) * (STALL.width - 0.45);

/** Small round things have to do with few faces, because there are hundreds of them. */
const soft = (radius: number, color: string, at: Vector) => lump(radius, color, at, 1);

const necklace = (color: string) => paint(new TorusGeometry(0.09, 0.028, 4, 9), new Color(color));

const GOODS: Record<Goods, (random: () => number) => BufferGeometry[]> = {
  amber: (random) => [
    ...Array.from({ length: 7 }, (_, i) =>
      necklace(["#f29a2e", "#e07b1f", "#ffc04a"][i % 3]).rotateX(-0.5).translate(spread(7, i), ON_COUNTER + 0.1, 1.05)),
    ...Array.from({ length: 16 }, (_, i) =>
      lump(0.055 + random() * 0.03, ["#f29a2e", "#d96f1a", "#ffc04a"][i % 3], [spread(8, i % 8), i < 8 ? 1.56 : 2.06, 0.28])),
  ],

  cloth: () => [
    ...["#c8414b", "#f3efe2", "#3f7fb5", "#e9b23c", "#5e9b57", "#8e5aa8"].map((color, i) =>
      column({ bottom: 0.1, height: 0.62, sides: 10 }, color).rotateX(Math.PI / 2).translate(spread(6, i), ON_COUNTER + 0.1, 0.68)),
    ...["#e9b23c", "#c8414b", "#5e9b57", "#f3efe2"].map((color, i) => box([0.52, 0.3, 0.2], color, [spread(4, i), 1.5, 0.28])),
    ...["#3f7fb5", "#8e5aa8", "#f3efe2", "#c8414b"].map((color, i) => box([0.52, 0.24, 0.2], color, [spread(4, i), 2, 0.28])),
  ],

  // Little dragons of Wawel.
  toys: () =>
    Array.from({ length: 9 }, (_, i) => {
      const onCounter = i < 5;
      const [x, y, z]: Vector = onCounter ? [spread(5, i), ON_COUNTER, 1.02] : [spread(4, i - 5), 1.5, 0.27];
      const color = i % 2 === 0 ? "#5fae4a" : "#3f9a6b";

      return [
        soft(0.1, color, [x, y + 0.1, z]),
        soft(0.07, color, [x, y + 0.25, z + 0.02]),
        soft(0.045, color, [x, y + 0.235, z + 0.085]),
        soft(0.06, "#f4e3a1", [x, y + 0.1, z + 0.055]),
        ...[0.33, 0.29, 0.2].map((height, k) => column({ bottom: 0.025, top: 0.002, height: 0.06, sides: 4 }, "#d8473f", [x, y + height, z - 0.02 - k * 0.035])),
      ];
    }).flat(),

  boxes: (random) => [
    ...Array.from({ length: 5 }, (_, i) => {
      const size = 0.24 + random() * 0.14;
      const color = ["#a8552f", "#7e3f25", "#c98848"][i % 3];

      return [
        box([size, size * 0.6, size * 0.75], color, [spread(5, i), ON_COUNTER, 1.02]),
        box([size * 0.4, 0.02, size * 0.3], GOLD, [spread(5, i), ON_COUNTER + size * 0.6, 1.02]),
      ];
    }).flat(),
    ...Array.from({ length: 6 }, (_, i) =>
      column({ bottom: 0.09, top: 0.12, height: 0.22, sides: 10 }, ["#e8ddc7", "#3f7fb5", "#c8414b"][i % 3], [spread(6, i), i % 2 ? 1.5 : 2, 0.28])),
  ],
};

export const GOODS_KINDS = Object.keys(GOODS) as Goods[];
