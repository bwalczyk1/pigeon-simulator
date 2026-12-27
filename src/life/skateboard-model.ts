import { type BufferGeometry, Color, ExtrudeGeometry, Shape } from "three";
import { paint } from "../engine/paint.ts";
import { box, column, join } from "../props/parts.ts";

/** Height of the top of the deck above the ground. */
export const DECK_HEIGHT = 0.1;
export const BOARD = { length: 0.66, width: 0.18 };
/** Distance of the axles from the middle. */
export const AXLE = 0.19;

const GRIP = new Color("#2d2f3a");
const WOOD = new Color("#e2564a");
const METAL = "#aab2bd";
const WHEEL = "#f6e9b8";

/** Side view of the deck with raised ends, along z. */
function createDeck(): BufferGeometry {
  const half = BOARD.length / 2;
  const thickness = 0.016;
  const top: [number, number][] = [[-half, 0.045], [-half + 0.09, 0], [half - 0.09, 0], [half, 0.045]];
  const shape = new Shape();
  shape.moveTo(...top[0]);

  for (const [along, height] of top.slice(1)) {
    shape.lineTo(along, height);
  }

  for (const [along, height] of [...top].reverse()) {
    shape.lineTo(along, height - thickness);
  }

  const geometry = new ExtrudeGeometry(shape, { depth: BOARD.width - 0.02, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.004, bevelSegments: 1 })
    .translate(0, DECK_HEIGHT, -(BOARD.width - 0.02) / 2)
    .rotateY(Math.PI / 2);

  geometry.computeVertexNormals();
  const { normal } = geometry.attributes;

  // The upper side has the grip tape.
  const faces = Array.from({ length: normal.count }, (_, i) => normal.getY(i) > 0.5);
  let vertex = 0;

  return paint(geometry, () => (faces[vertex++] ? GRIP : WOOD));
}

/** Skateboard whose nose points to -z, standing on the ground. */
export function createBoard(): BufferGeometry {
  const radius = 0.03;

  const axles = [-AXLE, AXLE].flatMap((z) => [
    box([0.05, 0.04, 0.06], METAL, [0, 0.045, z]),
    box([0.15, 0.014, 0.014], METAL, [0, radius - 0.007, z]),
    ...[-1, 1].map((side) =>
      column({ bottom: radius, height: 0.032, sides: 12 }, WHEEL).rotateZ(Math.PI / 2).translate(side * 0.078 + 0.016, radius, z)),
  ]);

  return join([createDeck(), ...axles]);
}
