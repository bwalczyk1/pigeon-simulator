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
  vec3 photographed = diffuseColor.rgb;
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
 * Snow by day on a map that always has it, whose surfaces know where they look on the whole: it lies on roofs, ledges and
 * the ground, and not on every triangle of a wall that happens to lean back.
 */
const SOFT_WINTER_FRAGMENT = /* glsl */ `
  if (winter > 0.5) {
    vec3 outward = normalize(mapNormal);
    float greenness = (photographed.g - max(photographed.r, photographed.b)) / max(mapLuma, 1e-3);
    // Dark green are trees, whose branches carry snow on all sides; light green is a meadow below it.
    float isLeaf = smoothstep(0.08, 0.22, greenness) * smoothstep(0.24, 0.13, mapLuma);
    float ragged = seasonNoise(mapPlace.xz * 0.9 + mapPlace.y * 0.5) * 0.65 + seasonNoise(mapPlace.xz * 2.7 - mapPlace.y * 1.3) * 0.35 - 0.5;
    float snow = smoothstep(0.44, 0.64, outward.y + ragged * 0.16) * 0.97;
    float tufts = seasonNoise(vec2(mapPlace.x + mapPlace.y * 0.37, mapPlace.z - mapPlace.y * 0.61) * 1.3) * 0.6
      + seasonNoise(vec2(mapPlace.z + mapPlace.y * 0.93, mapPlace.x + mapPlace.y * 0.71) * 3.1) * 0.4;
    float branches = smoothstep(0.28, 0.88, outward.y * 0.72 + tufts * 0.62) * 0.94;
    vec3 needles = mix(diffuseColor.rgb, vec3(0.05, 0.085, 0.075) * (0.6 + 4.0 * mapLuma), 0.65 * isLeaf);
    diffuseColor.rgb = onWinterDay(needles, outward, mix(snow, branches, isLeaf));
  }
`;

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

/**
 * Mountains far away by day, without anything small that would flicker there. Their colours tell what the snow covers:
 * forests stay dark, and it finds no hold on steep grey rock.
 */
const DISTANT_WINTER_FRAGMENT = /* glsl */ `
  if (winter > 0.5) {
    vec3 outward = normalize(mapNormal);
    float greenness = (photographed.g - max(photographed.r, photographed.b)) / max(mapLuma, 1e-3);
    float isGreen = smoothstep(0.05, 0.14, greenness);
    float isForest = isGreen * smoothstep(0.17, 0.09, mapLuma);
    float along = mapPlace.x * 0.92 - mapPlace.z * 0.39;
    // Broken up by ledges, and by gullies and ribs that run down.
    float broken = seasonNoise(vec2(along * 0.008 + mapPlace.y * 0.004, mapPlace.y * 0.017 - along * 0.003)) * 0.45
      + seasonNoise(vec2(along * 0.031, mapPlace.y * 0.006 + along * 0.002)) * 0.35
      + seasonNoise(vec2(along * 0.05 + mapPlace.y * 0.03, mapPlace.y * 0.06 - along * 0.02)) * 0.2;
    float ledges = smoothstep(0.5, 0.62, outward.y + (broken - 0.5) * 0.8);
    float clearings = smoothstep(0.45, 0.85, seasonNoise(mapPlace.xz * 0.017) * 0.55 + seasonNoise(mapPlace.zx * 0.041) * 0.45);
    float snow = mix(ledges * 0.97, mix(0.97, 0.1 + clearings * 0.45, isForest), isGreen);
    vec3 rock = vec3(mapLuma) * vec3(0.9, 0.97, 1.12) * (0.72 + 0.85 * broken);
    vec3 bare = mix(mix(rock, diffuseColor.rgb, isGreen), vec3(0.03, 0.075, 0.07), isForest * 0.9);
    // Slopes in the shade would look flat otherwise.
    float relief = mix(0.84, 1.05, smoothstep(-0.75, 0.55, dot(outward, sunward)));
    diffuseColor.rgb = onWinterDay(bare, outward, snow) * relief;
  }
`;

const SHELTERED_WINTER_FRAGMENT = /* glsl */ `
  if (evening > 0.5) {
    diffuseColor.rgb = onWinterEvening(diffuseColor.rgb, mapPlace, 0.0);
  }
`;

interface MapOptions {
  /** Where nothing is drawn. */
  openings?: Openings | null;
  /** Snow does not get below a roof. */
  isSheltered?: boolean;
  /** Mountains, whose geometry has normals. */
  isDistant?: boolean;
  /** The geometry has normals, too, see softNormals. */
  isSoft?: boolean;
}

/**
 * The photographs already contain sunlight and shadows, so the map is unlit.
 * Colours are pushed towards a bright, cartoon-like palette.
 */
export function createMapMaterial(
  parameters: MeshBasicMaterialParameters,
  { openings = null, isSheltered = false, isDistant = false, isSoft = false }: MapOptions = {},
): MeshBasicMaterial {
  const material = new MeshBasicMaterial({ toneMapped: false, ...parameters });

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, lookUniforms(), seasonUniforms());
    const winter = isSheltered ? SHELTERED_WINTER_FRAGMENT : isDistant ? DISTANT_WINTER_FRAGMENT : isSoft ? SOFT_WINTER_FRAGMENT : WINTER_FRAGMENT;

    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 mapPlace;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nmapPlace = (modelMatrix * vec4(transformed, 1.0)).xyz;");

    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${LOOK_UNIFORMS}\n${SEASON_FUNCTIONS}\nvarying vec3 mapPlace;`)
      .replace("#include <color_fragment>", `#include <color_fragment>\n${LOOK_FRAGMENT}\n${winter}`);

    if (isSoft || isDistant) {
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 mapNormal;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nmapNormal = normal;");

      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 mapNormal;");
    }

    if (openings) {
      Object.assign(shader.uniforms, openings.uniforms());

      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>\n${OPENING_UNIFORMS}`)
        .replace("#include <map_fragment>", `${OPENING_FRAGMENT}\n#include <map_fragment>`);
    }
  };

  // Discarding costs graphics cards of phones a lot, so only the tiles that need it do it.
  material.customProgramCacheKey = () => ["map", openings && "with-openings", isSheltered && "sheltered", isDistant && "distant", isSoft && "soft"].filter(Boolean).join("-");

  return material;
}
