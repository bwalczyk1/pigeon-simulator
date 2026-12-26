import { BufferAttribute, BufferGeometry, Points, ShaderMaterial, Vector2, type Vector3, Vector4 } from "three";
import { SEASON_FUNCTIONS, seasonUniforms } from "./season.ts";

/** Metres of the box around the viewer in which flakes fall. */
const BOX = { width: 34, height: 24 };
export const MOST_FLAKES = 6000;

/** Snowflakes around the viewer. All of them move in the vertex shader. */
export class Snowfall {
  readonly points: Points<BufferGeometry, ShaderMaterial>;

  constructor() {
    const seeds = Float32Array.from({ length: MOST_FLAKES * 4 }, () => Math.random());
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(MOST_FLAKES * 3), 3));
    geometry.setAttribute("seed", new BufferAttribute(seeds, 4));

    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { ...seasonUniforms(), viewpoint: { value: null }, scale: { value: 800 }, hall: { value: new Vector4() }, turn: { value: new Vector2(1, 0) } },

      vertexShader: /* glsl */ `
        attribute vec4 seed;
        uniform vec3 viewpoint;
        uniform float scale;
        /** Rectangle that no snow falls into: its middle and half its size. */
        uniform vec4 hall;
        uniform vec2 turn;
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

          vec2 across = place.xz - hall.xy;
          vec2 local = abs(vec2(dot(across, turn), dot(across, vec2(-turn.y, turn.x))));
          bool isIndoors = all(lessThan(local, hall.zw)) && place.y < 12.0;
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

          gl_FragColor = vec4(min(vec3(1.0), vec3(0.42, 0.5, 0.72) + lampLight(place) * 0.8), alpha * 0.9);
          #include <colorspace_fragment>
        }
      `,
    });

    this.points = new Points(geometry, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  /** Keeps the snow out of a building: its middle, its size and the direction of its first side. */
  keepOut({ x, z, width, length, angle }: { x: number; z: number; width: number; length: number; angle: number }): void {
    const { hall, turn } = this.points.material.uniforms;
    hall.value.set(x, z, width / 2, length / 2);
    turn.value.set(Math.cos(angle), Math.sin(angle));
  }

  /** `count` flakes around the viewer; `scale` is the height of the picture in pixels. */
  update(viewpoint: Vector3, count: number, scale: number): void {
    this.points.geometry.setDrawRange(0, Math.min(MOST_FLAKES, count));
    this.points.material.uniforms.viewpoint.value = viewpoint;
    this.points.material.uniforms.scale.value = scale;
  }
}
