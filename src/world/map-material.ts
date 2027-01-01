import { MeshBasicMaterial, type MeshBasicMaterialParameters } from "three";
import { OPENING_FRAGMENT, OPENING_UNIFORMS, type Openings } from "./opening.ts";
import { SEASON_FUNCTIONS, seasonUniforms } from "./season.ts";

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

/** Snow lies on whatever looks up, with ragged edges. */
const WINTER_FRAGMENT = /* glsl */ `
  if (winter > 0.5) {
    vec3 outward = normalize(cross(dFdx(mapPlace), dFdy(mapPlace)));
    float ragged = seasonNoise(mapPlace.xz * 0.9 + mapPlace.y * 0.5) - 0.5;
    // Close to the ground the scan is full of splinters that lie below arches and awnings.
    float splinters = 0.24 * smoothstep(9.0, 6.0, mapPlace.y);
    float snow = smoothstep(0.42, 0.68, abs(outward.y) - splinters + ragged * 0.4) * 0.94;
    diffuseColor.rgb = onWinterEvening(diffuseColor.rgb, mapPlace, snow);
  }
`;

const SHELTERED_WINTER_FRAGMENT = /* glsl */ `
  if (winter > 0.5) {
    diffuseColor.rgb = onWinterEvening(diffuseColor.rgb, mapPlace, 0.0);
  }
`;

interface MapOptions {
  /** Where nothing is drawn. */
  openings?: Openings | null;
  /** Snow does not get below a roof. */
  isSheltered?: boolean;
  /** Every triangle has one colour, as befits mountains on the horizon of a cartoon. */
  isFaceted?: boolean;
}

/**
 * The photographs already contain sunlight and shadows, so the map is unlit.
 * Colours are pushed towards a bright, cartoon-like palette.
 */
export function createMapMaterial(
  parameters: MeshBasicMaterialParameters,
  { openings = null, isSheltered = false, isFaceted = false }: MapOptions = {},
): MeshBasicMaterial {
  const material = new MeshBasicMaterial({ toneMapped: false, ...parameters });

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, lookUniforms(), seasonUniforms());

    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 mapPlace;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nmapPlace = (modelMatrix * vec4(transformed, 1.0)).xyz;");

    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${LOOK_UNIFORMS}\n${SEASON_FUNCTIONS}\nvarying vec3 mapPlace;`)
      .replace("#include <color_fragment>", `#include <color_fragment>\n${LOOK_FRAGMENT}\n${isSheltered ? SHELTERED_WINTER_FRAGMENT : WINTER_FRAGMENT}`);

    if (isFaceted) {
      shader.vertexShader = shader.vertexShader.replace("#include <color_pars_vertex>", "flat varying vec4 vColor;");
      shader.fragmentShader = shader.fragmentShader.replace("#include <color_pars_fragment>", "flat varying vec4 vColor;");
    }

    if (openings) {
      Object.assign(shader.uniforms, openings.uniforms());

      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>\n${OPENING_UNIFORMS}`)
        .replace("#include <map_fragment>", `${OPENING_FRAGMENT}\n#include <map_fragment>`);
    }
  };

  // Discarding costs graphics cards of phones a lot, so only the tiles that need it do it.
  material.customProgramCacheKey = () => ["map", openings && "with-openings", isSheltered && "sheltered", isFaceted && "faceted"].filter(Boolean).join("-");

  return material;
}
