import { ConeGeometry, Color } from "three";
import { paint } from "../engine/paint.ts";
import { box, facet, join } from "./parts.ts";
import type { PropModel } from "./prop-model.ts";

const STONE = "#c4beb4";
const FRAME = "#dfe7ea";
const GLASS = new Color("#7fc4cf");
const GLASS_LIGHT = new Color("#a9dfe3");

/** Square basin with the glass pyramid that lights the museum below the market. */
export function createFountain(size: number): PropModel {
  const rim = 1.1;
  const half = size / 2;
  const pyramid = size * 0.38;
  const height = 1.75;
  const base = 0.3;

  const side = (length: number, x: number, z: number, turned: boolean) =>
    box(turned ? [rim, 0.38, length] : [length, 0.38, rim], STONE, [x, 0, z]);

  const glass = paint(
    facet(new ConeGeometry((pyramid / 2) * Math.SQRT2, height, 4).rotateY(Math.PI / 4).translate(0, base + height / 2, 0)),
    ({ x, z }) => (Math.abs(x) > Math.abs(z) ? GLASS : GLASS_LIGHT),
  );

  const bars = [];

  for (let i = 0; i < 4; i++) {
    const length = Math.hypot((pyramid / 2) * Math.SQRT2, height);
    const lean = Math.atan2((pyramid / 2) * Math.SQRT2, height);

    bars.push(
      box([0.07, length, 0.07], FRAME)
        .rotateZ(lean)
        .translate((pyramid / 2) * Math.SQRT2, base, 0)
        .rotateY((i * Math.PI) / 2 + Math.PI / 4),
      box([pyramid, 0.09, 0.09], FRAME, [0, base, pyramid / 2]).rotateY((i * Math.PI) / 2),
    );
  }

  const rims = [
    side(size, 0, half - rim / 2, false),
    side(size, 0, rim / 2 - half, false),
    side(size - rim * 2, half - rim / 2, 0, true),
    side(size - rim * 2, rim / 2 - half, 0, true),
  ];

  const inner = size - rim * 2;

  return {
    geometry: join([
      ...rims,
      box([inner, 0.2, inner], "#4fa3bd"),
      box([pyramid + 1.6, 0.27, pyramid + 1.6], "#6fbccd"),
      box([pyramid + 0.5, 0.33, pyramid + 0.5], STONE),
      glass,
      ...bars,
    ]),
    collision: join([
      ...rims,
      box([inner, 0.2, inner], STONE),
      box([pyramid + 0.5, 0.33, pyramid + 0.5], STONE),
      paint(
        new ConeGeometry((pyramid / 2) * Math.SQRT2, height, 4).rotateY(Math.PI / 4).translate(0, base + height / 2, 0),
        GLASS,
      ),
    ]),
  };
}
