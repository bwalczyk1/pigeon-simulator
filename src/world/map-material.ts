import { MeshBasicMaterial, type MeshBasicMaterialParameters } from "three";

/** Shared by all map materials, so the look can be tuned live. */
export const MAP_LOOK = {
  /** Applied in full to sunlit surfaces only: photographed shadows are already strongly blue. */
  saturation: { value: 1.32 },
  /** Brightens shadows more than lights; 1 leaves them as photographed. */
  shadowLift: { value: 0.8 },
  exposure: { value: 1.04 },
};

/** GLSL giving `diffuseColor` the look of the map; needs LOOK_UNIFORMS. */
export const LOOK_FRAGMENT = /* glsl */ `
  float mapLuma = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  float mapLifted = mapExposure * pow(max(mapLuma, 1e-4), mapShadowLift);
  float mapLit = smoothstep(0.03, 0.22, mapLuma);
  vec3 mapHue = mix(vec3(1.0), diffuseColor.rgb / max(mapLuma, 1e-4), mix(0.72, mapSaturation, mapLit));
  mapHue *= mix(vec3(1.05, 1.0, 0.95), vec3(1.0), mapLit);
  diffuseColor.rgb = max(mapHue, 0.0) * mapLifted;
`;

export const LOOK_UNIFORMS = /* glsl */ `
  uniform float mapSaturation;
  uniform float mapShadowLift;
  uniform float mapExposure;
`;

export const lookUniforms = () => ({
  mapSaturation: MAP_LOOK.saturation,
  mapShadowLift: MAP_LOOK.shadowLift,
  mapExposure: MAP_LOOK.exposure,
});

/**
 * The photographs already contain sunlight and shadows, so the map is unlit.
 * Colours are pushed towards a bright, cartoon-like palette.
 */
export function createMapMaterial(parameters: MeshBasicMaterialParameters): MeshBasicMaterial {
  const material = new MeshBasicMaterial({ toneMapped: false, ...parameters });

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, lookUniforms());

    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${LOOK_UNIFORMS}`)
      .replace("#include <color_fragment>", `#include <color_fragment>\n${LOOK_FRAGMENT}`);
  };

  material.customProgramCacheKey = () => "map";

  return material;
}
