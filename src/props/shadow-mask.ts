import {
  type BufferGeometry,
  DoubleSide,
  LinearFilter,
  type Material,
  type Mesh,
  OrthographicCamera,
  RedFormat,
  Scene,
  ShaderMaterial,
  type Texture,
  Vector4,
  type WebGLRenderer,
  WebGLRenderTarget,
} from "three";
import { SUN_DIRECTION } from "../world/sun.ts";
import type { SquareInfo } from "../world/tile-format.ts";

/** Half of it on graphics cards with little memory. */
const SIZE = 4096;

/** Presses models flat on the ground along the light, each at the height of its own origin. */
const material = new ShaderMaterial({
  side: DoubleSide,
  depthTest: false,
  depthWrite: false,
  uniforms: { area: { value: new Vector4() }, sun: { value: SUN_DIRECTION } },

  vertexShader: /* glsl */ `
    uniform vec4 area;
    uniform vec3 sun;

    void main() {
      vec4 point = vec4(position, 1.0);
      vec4 foot = vec4(0.0, 0.0, 0.0, 1.0);

      #ifdef USE_INSTANCING
        point = instanceMatrix * point;
        foot = instanceMatrix * foot;
      #endif

      point = modelMatrix * point;
      foot = modelMatrix * foot;
      vec2 fallen = point.xz - sun.xz / sun.y * max(0.0, point.y - foot.y);
      gl_Position = vec4((fallen - area.xy) / area.zw * 2.0 - 1.0, 0.0, 1.0);
    }
  `,

  fragmentShader: /* glsl */ `
    void main() {
      gl_FragColor = vec4(1.0);
    }
  `,
});

/**
 * Draws the shadows of models that never move once into a picture of the ground, where 1 means shade.
 * This costs nothing while playing, unlike shadow maps that follow the camera.
 */
export function drawShadowMask(
  renderer: WebGLRenderer,
  meshes: Mesh<BufferGeometry, Material | Material[]>[],
  { bounds: { minX, maxX, minZ, maxZ } }: SquareInfo,
): Texture {
  const options = { format: RedFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false } as const;
  const size = renderer.capabilities.maxTextureSize > SIZE ? SIZE : SIZE / 2;
  const smooth = new WebGLRenderTarget(size, size, { ...options, samples: 4 });
  const mask = new WebGLRenderTarget(size, size, options);

  const scene = new Scene();
  scene.overrideMaterial = material;
  material.uniforms.area.value.set(minX, minZ, maxX - minX, maxZ - minZ);

  const before = meshes.map(({ parent, visible }) => ({ parent, visible }));
  scene.add(...meshes);

  // Those far from the camera may be hidden already, but their shadows are drawn only now.
  for (const mesh of meshes) {
    mesh.visible = true;
  }

  scene.updateMatrixWorld();

  // The shader ignores this camera; it only has to see everything.
  const camera = new OrthographicCamera(-1000, 1000, 1000, -1000, -1000, 1000);
  renderer.setRenderTarget(smooth);
  renderer.clear();
  renderer.render(scene, camera);
  renderer.setRenderTarget(null);

  // The smooth edges need four times the memory while drawing only.
  renderer.initRenderTarget(mask);
  renderer.copyTextureToTexture(smooth.texture, mask.texture);
  smooth.dispose();

  for (const [i, mesh] of meshes.entries()) {
    before[i].parent?.add(mesh);
    mesh.visible = before[i].visible;
  }

  return mask.texture;
}
