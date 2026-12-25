import { type BufferGeometry, Color, IcosahedronGeometry, MathUtils, Vector3 } from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { paint } from "../engine/paint.ts";
import { column, join, randomFrom } from "./parts.ts";
import type { PropModel } from "./prop-model.ts";

/** Size of the model; instances are scaled to the size of the real tree. */
export const TREE_HEIGHT = 7;
export const TREE_RADIUS = 2.5;

const TRUNK = "#8a6a55";
const LEAVES_LOW = new Color("#4f8a3f");
const LEAVES_HIGH = new Color("#a4d05b");

/** Clouds of leaves: centre and radius. */
const CROWN: [x: number, y: number, z: number, radius: number][] = [
  [0, 4.6, 0, 1.9],
  [1.15, 3.7, 0.4, 1.3],
  [-1.1, 3.8, 0.55, 1.3],
  [0.25, 3.6, -1.15, 1.3],
  [-0.35, 3.5, 1.25, 1.15],
  [0.35, 5.8, 0.1, 1.2],
];

function leaves([x, y, z, radius]: (typeof CROWN)[number], seed: number): BufferGeometry {
  const random = randomFrom(seed);
  const ball = new IcosahedronGeometry(radius, 3);
  ball.deleteAttribute("uv");
  ball.deleteAttribute("normal");
  const geometry = mergeVertices(ball);
  const position = geometry.attributes.position;
  const point = new Vector3();
  const phase = [random() * 9, random() * 9, random() * 9];

  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i);
    const { x: u, y: v, z: w } = point.clone().multiplyScalar(4.2 / radius);
    const bumps = Math.sin(u + phase[0]) * Math.sin(v + phase[1]) * Math.sin(w + phase[2]);
    point.multiplyScalar(1 + bumps * 0.13);
    position.setXYZ(i, point.x + x, point.y + y, point.z + z);
  }

  geometry.computeVertexNormals();

  return paint(geometry, ({ y: height }) => {
    const share = MathUtils.smoothstep(height, 2.6, 6.4);

    // Two flat tones instead of a gradient.
    return LEAVES_LOW.clone().lerp(LEAVES_HIGH, Math.round(share * 3) / 3);
  });
}

export function createTree(): PropModel {
  const [crown, , , , , top] = CROWN;

  return {
    geometry: join([
      column({ bottom: 0.26, top: 0.15, height: 3.6, sides: 8 }, TRUNK),
      ...CROWN.map((cloud, i) => leaves(cloud, i + 1)),
    ]),
    collision: join([
      column({ bottom: 0.2, height: 3, sides: 5 }, TRUNK),
      ...[crown, top, CROWN[1], CROWN[2], CROWN[3], CROWN[4]].map(([x, y, z, radius]) => {
        const ball = new IcosahedronGeometry(radius * 0.95, 1).translate(x, y, z);

        return paint(ball, LEAVES_LOW);
      }),
    ]),
  };
}
