import type { BufferGeometry } from "three";
import { stripedAwning } from "./cafe.ts";
import { ball, box, column, join, lump, randomFrom, ring } from "./parts.ts";
import type { PropModel } from "./prop-model.ts";

const BLOOMS = ["#ff5f7e", "#ffd34f", "#ffffff", "#ff8a3d", "#c86be0", "#ff9ec2", "#e8364f"];
const STEMS = ["#4f9a4a", "#6fb556", "#3f8250"];
const BUCKET = "#5f6d78";
const WOOD = "#a87b52";

/** Bucket with a bunch of flowers in one or two colours. */
function bouquet(random: () => number, x: number, y: number, z: number): BufferGeometry[] {
  const first = BLOOMS[Math.floor(random() * BLOOMS.length)];
  const second = random() < 0.35 ? BLOOMS[Math.floor(random() * BLOOMS.length)] : first;
  const size = 0.9 + random() * 0.35;

  const parts = [
    column({ bottom: 0.09, top: 0.12, height: 0.22, sides: 8 }, BUCKET, [x, y, z]),
    lump(0.15 * size, STEMS[Math.floor(random() * STEMS.length)], [x, y + 0.3, z], 1),
  ];

  for (let i = 0; i < 7; i++) {
    const angle = (i / 6) * Math.PI * 2 + random() * 0.5;
    const distance = i === 6 ? 0 : 0.11 * size;
    const height = i === 6 ? 0.47 : 0.41;

    parts.push(
      lump(0.062 * size, i % 2 ? first : second, [
        x + Math.cos(angle) * distance,
        y + height * size,
        z + Math.sin(angle) * distance,
      ]),
    );
  }

  return parts;
}

/** Stepped rack full of flowers; stands below a yellow umbrella. */
export function createFlowerRack(): PropModel {
  const random = randomFrom(11);
  const parts: BufferGeometry[] = [];
  const steps = [
    { z: 0.72, y: 0, count: 7, width: 2.3 },
    { z: 0.38, y: 0.3, count: 7, width: 2.2 },
    { z: 0.04, y: 0.58, count: 6, width: 2 },
  ];

  for (const { z, y, count, width } of steps) {
    if (y > 0) {
      parts.push(box([width + 0.2, 0.05, 0.36], WOOD, [0, y - 0.05, z]));
      parts.push(box([0.06, y - 0.05, 0.3], WOOD, [-width / 2, 0, z]), box([0.06, y - 0.05, 0.3], WOOD, [width / 2, 0, z]));
    }

    for (let i = 0; i < count; i++) {
      const x = ((i + 0.5) / count - 0.5) * width + (random() - 0.5) * 0.06;
      parts.push(...bouquet(random, x, y, z + (random() - 0.5) * 0.05));
    }
  }

  return {
    geometry: join(parts),
    collision: join([
      box([2.4, 0.4, 0.36], WOOD, [0, 0, 0.72]),
      box([2.4, 0.75, 0.36], WOOD, [0, 0, 0.38]),
      box([2.2, 1.02, 0.36], WOOD, [0, 0, 0.04]),
    ]),
  };
}

/** Low stand with a green canvas roof, flowers along both sides. */
export function createFlowerTent(): PropModel {
  const random = randomFrom(23);
  const parts: BufferGeometry[] = [];
  const width = 2.5;
  const depth = 1.7;
  const eaves = 1.75;
  const rise = 0.42;
  const slope = Math.hypot(depth / 2 + 0.12, rise);
  const tilt = Math.atan2(rise, depth / 2 + 0.12);

  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      parts.push(box([0.06, eaves, 0.06], WOOD, [(end * width) / 2, 0, (side * depth) / 2]));
    }

    const roof = stripedAwning(width + 0.3, slope, 0, 5, ["#2f8f7c", "#3da58f"]);
    parts.push(
      ...roof.map((stripe) =>
        stripe
          .translate(0, 0, slope / 2)
          .rotateX(tilt)
          .translate(0, eaves + rise, 0)
          .rotateY(side > 0 ? 0 : Math.PI),
      ),
    );
    parts.push(box([width, 0.05, 0.4], WOOD, [0, 0.42, side * 0.5]));

    for (let i = 0; i < 6; i++) {
      const x = ((i + 0.5) / 6 - 0.5) * (width - 0.2);
      parts.push(...bouquet(random, x, 0.47, side * 0.5), ...bouquet(random, x + 0.05, 0, side * 0.86));
    }
  }

  const ridge = [box([width + 0.3, rise, 0.1], WOOD, [0, eaves, 0])];

  for (const side of [-1, 1]) {
    ridge.push(
      box([width + 0.3, 0.06, slope], WOOD)
        .translate(0, 0, slope / 2)
        .rotateX(tilt)
        .translate(0, eaves + rise, 0)
        .rotateY(side > 0 ? 0 : Math.PI),
    );
  }

  return {
    geometry: join(parts),
    collision: join([...ridge, box([width, 0.95, 1], WOOD), box([width, 0.4, 2], WOOD)]),
  };
}

const PRETZEL = ["#d9913f", "#c97b30", "#e2a552"];

/** Cart with obwarzanki, the braided rings sold on every corner of Kraków. */
export function createPretzelCart(): PropModel {
  const random = randomFrom(5);
  const blue = "#3f86c9";
  const parts = [
    box([1.5, 0.62, 0.74], blue, [0, 0.26, 0]),
    box([1.56, 0.06, 0.8], "#f4efe4", [0, 0.88, 0]),
    box([1.5, 0.05, 0.7], "#cfe6f2", [0, 1.42, 0]),
    box([1.44, 0.5, 0.03], "#dff1f8", [0, 0.94, -0.33]),
    box([1, 0.26, 0.05], "#f4efe4", [0, 0.44, 0.37]),
    box([0.05, 0.86, 0.05], "#f4efe4", [-0.7, 0.94, 0.3]),
    box([0.05, 0.86, 0.05], "#f4efe4", [0.7, 0.94, 0.3]),
    box([0.05, 0.86, 0.05], "#f4efe4", [-0.7, 0.94, -0.3]),
    box([0.05, 0.86, 0.05], "#f4efe4", [0.7, 0.94, -0.3]),
    ...stripedAwning(1.9, 1.15, 1.8, 7, ["#f4efe4", blue]),
    ...stripedAwning(1.9, 0.04, 1.66, 7, ["#f4efe4", blue]).map((stripe) => stripe.scale(1, 1, 1).translate(0, 0, 0.56)),
  ];

  for (const x of [-0.5, 0.5]) {
    for (const z of [-0.4, 0.4]) {
      parts.push(ring(0.2, 0.045, "#3a3f4a", 16).translate(x, 0.245, z), ball(0.06, "#f4efe4", [x, 0.245, z]));
    }
  }

  // Piles behind the glass.
  for (let pile = 0; pile < 5; pile++) {
    for (let layer = 0; layer < 5; layer++) {
      const tone = PRETZEL[Math.floor(random() * PRETZEL.length)];
      const x = -0.54 + pile * 0.27 + (random() - 0.5) * 0.03;
      parts.push(ring(0.085, 0.03, tone, 12).rotateX(Math.PI / 2).translate(x, 0.975 + layer * 0.055, 0.04));
    }
  }

  // The sign everybody recognises.
  parts.push(
    ring(0.24, 0.075, PRETZEL[0], 20).translate(0, 2.16, 0.1),
    ...Array.from({ length: 12 }, (_, i) => {
      const angle = (i / 12) * Math.PI * 2;

      return lump(0.022, "#fff3d6", [Math.cos(angle) * 0.24, 2.16 + Math.sin(angle) * 0.24, 0.175]);
    }),
  );

  return {
    geometry: join(parts),
    collision: join([box([1.56, 0.94, 0.8], blue), box([1.9, 0.05, 1.15], blue, [0, 1.8, 0]), box([1.5, 0.05, 0.7], blue, [0, 1.42, 0])]),
  };
}
