import {
  AdditiveBlending,
  Color,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector4,
  type WebGLRenderer,
  WebGLRenderTarget,
} from "three";

import { SEASON } from "./season.ts";

/** Something that shines on its surroundings in the evening. */
export interface LightSource {
  x: number;
  z: number;
  /** Metres to where the light ends. */
  reach: number;
  color: Color;
}

export const LAMP_COLOR = new Color(1, 0.52, 0.17);

/** Pixels along each side of the map; the light is soft, so a few of them are enough. */
const SIZE = 1024;

const material = new ShaderMaterial({
  blending: AdditiveBlending,
  depthTest: false,
  depthWrite: false,
  uniforms: { area: { value: new Vector4() } },

  vertexShader: /* glsl */ `
    uniform vec4 area;
    varying vec2 fromCenter;
    varying vec3 light;

    void main() {
      fromCenter = position.xy;
      light = instanceColor;
      vec4 point = instanceMatrix * vec4(position.x, 0.0, position.y, 1.0);
      gl_Position = vec4((point.xz - area.xy) / area.zw * 2.0 - 1.0, 0.0, 1.0);
    }
  `,

  fragmentShader: /* glsl */ `
    varying vec2 fromCenter;
    varying vec3 light;

    void main() {
      float distant = length(fromCenter);
      float strength = max(0.0, 1.0 - distant);
      gl_FragColor = vec4(light * strength * strength * (0.45 + 0.55 / (1.0 + distant * distant * 14.0)), 1.0);
    }
  `,
});

/** Draws the light of all lamps once into a picture of the map from above, which every material then looks up. */
export function drawLampLights(
  renderer: WebGLRenderer,
  sources: readonly LightSource[],
  { minX, maxX, minZ, maxZ }: { minX: number; maxX: number; minZ: number; maxZ: number },
): void {
  // Nothing to draw, and a shader without any colours.
  if (sources.length === 0) {
    return;
  }

  const target = new WebGLRenderTarget(SIZE, SIZE, { minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
  const discs = new InstancedMesh(new PlaneGeometry(2, 2), material, sources.length);
  discs.frustumCulled = false;
  const matrix = new Matrix4();

  for (const [i, { x, z, reach, color }] of sources.entries()) {
    discs.setMatrixAt(i, matrix.makeScale(reach, 1, reach).setPosition(x, 0, z));
    discs.setColorAt(i, color);
  }

  material.uniforms.area.value.set(minX, minZ, maxX - minX, maxZ - minZ);
  const scene = new Scene();
  scene.add(discs);
  const before = renderer.getClearAlpha();
  const color = renderer.getClearColor(new Color());
  renderer.setClearColor("#000000", 1);
  renderer.setRenderTarget(target);
  renderer.clear();
  // The shader ignores this camera.
  renderer.render(scene, new OrthographicCamera());
  renderer.setRenderTarget(null);
  renderer.setClearColor(color, before);
  discs.dispose();
  SEASON.lampLights.value = target.texture;
  SEASON.lampArea.value.copy(material.uniforms.area.value);
}
