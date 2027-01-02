import { BufferAttribute, BufferGeometry, Points, ShaderMaterial, type Vector3, Vector4 } from "three";
import { SEASON_FUNCTIONS, seasonUniforms } from "./season.ts";

/** Metres of the box around the viewer in which flakes fall. */
const BOX = { width: 34, height: 24 };
export const MOST_FLAKES = 6000;

/** Place that no snow falls into: its middle, its size, the direction of its first side and the height of its roof. */
export interface Roofed {
  x: number;
  z: number;
  width: number;
  length: number;
  angle: number;
  height: number;
}

/** Snowflakes around the viewer. All of them move in the vertex shader. */
export class Snowfall {
  readonly points: Points<BufferGeometry, ShaderMaterial>;

  constructor(buildings: readonly Roofed[]) {
    // A shader needs at least one, which may be nowhere.
    const roofs = buildings.length > 0 ? buildings : [{ x: 0, z: 0, width: 0, length: 0, angle: 0, height: -1000 }];
    const seeds = Float32Array.from({ length: MOST_FLAKES * 4 }, () => Math.random());
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(MOST_FLAKES * 3), 3));
    geometry.setAttribute("seed", new BufferAttribute(seeds, 4));

    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,

      uniforms: {
        ...seasonUniforms(),
        viewpoint: { value: null },
        scale: { value: 800 },
        roofs: { value: roofs.map(({ x, z, width, length }) => new Vector4(x, z, width / 2, length / 2)) },
        turns: { value: roofs.map(({ angle, height }) => new Vector4(Math.cos(angle), Math.sin(angle), height, 0)) },
      },

      vertexShader: /* glsl */ `
        attribute vec4 seed;
        uniform vec3 viewpoint;
        uniform float scale;
        /** Rectangles that no snow falls into: their middles and half their sizes. */
        uniform vec4 roofs[${roofs.length}];
        uniform vec4 turns[${roofs.length}];
        varying float shown;
        varying vec3 place;
        ${SEASON_FUNCTIONS}

        void main() {
          vec3 box = vec3(${BOX.width.toFixed(1)}, ${BOX.height.toFixed(1)}, ${BOX.width.toFixed(1)});
          float speed = 1.1 + seed.w * 1.1;
          vec3 drift = vec3(0.7, -speed, 0.35) * seasonTime;
          drift.xz += vec2(sin(seasonTime * 0.9 + seed.x * 40.0), cos(seasonTime * 0.7 + seed.y * 40.0)) * 0.45;
          // The box wraps around, so the flakes stay in their places when the viewer moves.
          vec3 inside = mod(seed.xyz * box + drift - viewpoint, box) - box * 0.5;
          place = viewpoint + inside;
          vec4 seen = viewMatrix * vec4(place, 1.0);
          gl_Position = projectionMatrix * seen;
          float size = 0.03 + seed.w * 0.04;
          gl_PointSize = clamp(size * scale / max(0.3, -seen.z), 1.5, 26.0);

          bool isIndoors = false;

          for (int i = 0; i < ${roofs.length}; i++) {
            vec2 across = place.xz - roofs[i].xy;
            vec2 turn = turns[i].xy;
            vec2 local = abs(vec2(dot(across, turn), dot(across, vec2(-turn.y, turn.x))));
            isIndoors = isIndoors || (all(lessThan(local, roofs[i].zw)) && place.y < turns[i].z);
          }

          float distant = length(inside) / (box.x * 0.5);
          shown = isIndoors ? 0.0 : smoothstep(1.0, 0.65, distant) * smoothstep(0.4, 1.1, -seen.z);
        }
      `,

      fragmentShader: /* glsl */ `
        varying float shown;
        varying vec3 place;
        ${SEASON_FUNCTIONS}

        void main() {
          float distant = length(gl_PointCoord - 0.5) * 2.0;
          float alpha = smoothstep(1.0, 0.45, distant) * shown;

          if (alpha < 0.02) {
            discard;
          }

          gl_FragColor = vec4(evening > 0.5 ? min(vec3(1.0), vec3(0.42, 0.5, 0.72) + lampLight(place) * 0.8) : vec3(0.97, 0.98, 1.0), alpha * 0.9);
          #include <colorspace_fragment>
        }
      `,
    });

    this.points = new Points(geometry, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  /** `count` flakes around the viewer; `scale` is the height of the picture in pixels. */
  update(viewpoint: Vector3, count: number, scale: number): void {
    this.points.geometry.setDrawRange(0, Math.min(MOST_FLAKES, count));
    this.points.material.uniforms.viewpoint.value = viewpoint;
    this.points.material.uniforms.scale.value = scale;
  }
}
