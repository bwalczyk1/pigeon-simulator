import { BufferAttribute, BufferGeometry, SphereGeometry } from "three";
import { paint } from "../engine/paint.ts";
import { PALETTE } from "../pigeon/palette.ts";
import { createHead, createNeck, createTorso, torsoHalfWidth } from "../pigeon/shapes.ts";
import { ball, join, limb } from "../props/parts.ts";
import { type Deformation, TURNS } from "./deform.ts";

const DETAIL = 0.34;

/** What moves together, matching the numbers in the shader. */
const BODY = 0;
const HEAD = 1;
const LEFT_LEG = 2;
const RIGHT_LEG = 3;
const FOLDED_WING = 4;
const LEFT_WING = 5;
const RIGHT_WING = 6;

const NECK = { y: 0.025, z: -0.062 };
const HIP = { y: -0.056, z: 0.012 };
const SHOULDER = { x: 0.045, y: 0.024 };
const WING_LENGTH = 0.3;

function tag(geometry: BufferGeometry, part: number): BufferGeometry {
  const { count } = geometry.attributes.position;
  geometry.setAttribute("part", new BufferAttribute(new Float32Array(count).fill(part), 1));

  return geometry;
}

/** Thin sheet with two dark bars and rounded feathers at the tip. */
function spreadWing(side: -1 | 1): BufferGeometry {
  const columns = 9;
  const rows = 6;
  const positions: number[] = [];
  const indices: number[] = [];

  for (const layer of [0, 1]) {
    for (let i = 0; i <= columns; i++) {
      for (let j = 0; j <= rows; j++) {
        const s = i / columns;
        const c = j / rows;
        const chord = 0.15 * (1 - Math.max(0, s - 0.45) ** 1.6 * 1.7);
        const front = -0.055 - Math.sin(s * Math.PI * 0.75) * 0.03 + s ** 3 * 0.07;
        const thickness = 0.005 * Math.sqrt(4 * c * (1 - c)) * (1 - s ** 4);
        positions.push(side * (SHOULDER.x - 0.01 + s * WING_LENGTH), SHOULDER.y + (layer === 0 ? thickness : -thickness), front + c * chord);
      }
    }
  }

  const at = (layer: number, i: number, j: number) => layer * (columns + 1) * (rows + 1) + i * (rows + 1) + j;

  for (let i = 0; i < columns; i++) {
    for (let j = 0; j < rows; j++) {
      for (const layer of [0, 1]) {
        const [a, b, c, d] = [at(layer, i, j), at(layer, i, j + 1), at(layer, i + 1, j), at(layer, i + 1, j + 1)];
        indices.push(...((layer === 0) === side > 0 ? [a, b, c, b, d, c] : [a, c, b, b, c, d]));
      }
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  return paint(geometry, ({ x, z }) => {
    const share = (Math.abs(x) - SHOULDER.x) / WING_LENGTH;

    if (share > 0.82 || z > 0.075) {
      return PALETTE.wingEdge;
    }

    return share < 0.7 && ((z > 0.005 && z < 0.025) || z > 0.05) ? PALETTE.bar : PALETTE.wing;
  });
}

/** Flat shell lying on the flank. */
function foldedWing(side: -1 | 1): BufferGeometry {
  const geometry = new SphereGeometry(1, 12, 8).scale(0.016, 0.046, 0.128).rotateX(-0.12);
  geometry.translate(side * (torsoHalfWidth(0.01, 0.02) - 0.004), 0.012, 0.055);

  return paint(geometry, ({ z }) => {
    if (z > 0.13) {
      return PALETTE.wingEdge;
    }

    return (z > 0.045 && z < 0.065) || (z > 0.09 && z < 0.11) ? PALETTE.bar : PALETTE.wing;
  });
}

/** Lighter copy of the player's pigeon in one piece, with its front to -z and its feet at y = -0.12. */
export function createBird(): BufferGeometry {
  const legs = ([-1, 1] as const).flatMap((side) => {
    const x = side * 0.036;
    const part = side < 0 ? LEFT_LEG : RIGHT_LEG;

    return [
      tag(limb([x, -0.055, 0.012], [x, -0.115, 0.012], 0.0068, "#f4745c", 5), part),
      tag(ball(0.02, "#f4745c", [x, -0.117, -0.002], [0.8, 0.22, 1.5]), part),
    ];
  });

  const eyes = [-1, 1].flatMap((side) => [
    tag(ball(0.02, "#ffffff", [side * 0.043, 0.134, -0.093], [0.6, 1, 1]), HEAD),
    tag(ball(0.012, "#1d1d28", [side * 0.053, 0.134, -0.1], [0.5, 1, 1]), HEAD),
  ]);

  return join([
    tag(createTorso(DETAIL), BODY),
    tag(paint(new SphereGeometry(1, 10, 6).scale(0.045, 0.007, 0.075).translate(0, 0.024, 0.17), PALETTE.wingEdge), BODY),
    tag(createNeck(DETAIL).translate(0, NECK.y, NECK.z), HEAD),
    tag(createHead(DETAIL).translate(0, NECK.y + 0.095, NECK.z), HEAD),
    ...eyes,
    ...legs,
    tag(foldedWing(-1), FOLDED_WING),
    tag(foldedWing(1), FOLDED_WING),
    tag(spreadWing(-1), LEFT_WING),
    tag(spreadWing(1), RIGHT_WING),
  ]);
}

/** `motion` holds the wing beat, spread wings (0 to 1), pecking (0 to 1) and the position in the stride. */
export const BIRD_DEFORMATION: Deformation = {
  name: "bird",

  declarations: /* glsl */ `
    attribute float part;
    attribute vec4 motion;
    ${TURNS}

    void deform(inout vec3 point, inout vec3 outward) {
      float air = motion.y;

      if (part < 0.5) {
        return;
      }

      if (part < 1.5) {
        point.z -= sin(motion.w * 2.0) * 0.012 * (1.0 - air);
        turnX(point, outward, vec2(${NECK.y}, ${NECK.z}), -motion.z * 1.75 - air * 0.6);
      } else if (part < 3.5) {
        float side = part < 2.5 ? -1.0 : 1.0;
        turnX(point, outward, vec2(${HIP.y}, ${HIP.z}), side * sin(motion.w) * 0.6 * (1.0 - air) - air * 1.35);
      } else if (part < 4.5) {
        // Disappears inside of the body.
        point = mix(point, vec3(0.0, 0.01, 0.03), smoothstep(0.1, 0.5, air));
      } else {
        float side = part < 5.5 ? -1.0 : 1.0;
        vec3 shoulder = vec3(side * ${SHOULDER.x}, ${SHOULDER.y}, 0.0);
        float along = (abs(point.x) - ${SHOULDER.x}) / ${WING_LENGTH};
        turnZ(point, outward, shoulder.xy, side * (sin(motion.x) * 0.85 + 0.15 - cos(motion.x) * 0.55 * along));
        point = mix(shoulder * 0.4, point, smoothstep(0.1, 0.6, air));
      }
    }
  `,
};
