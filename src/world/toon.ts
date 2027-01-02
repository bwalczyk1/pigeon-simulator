import {
  BackSide,
  Color,
  DataTexture,
  MeshToonMaterial,
  NearestFilter,
  RedFormat,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  type WebGLProgramParametersWithUniforms,
} from "three";
import { FIR, IS_GLOWING, SEASON_FUNCTIONS, seasonUniforms, type SnowCover } from "./season.ts";

const TONES = [130, 200, 255];

const gradientMap = new DataTexture(Uint8Array.from(TONES), TONES.length, 1, RedFormat);
gradientMap.minFilter = NearestFilter;
gradientMap.magFilter = NearestFilter;
gradientMap.needsUpdate = true;

const SNOW_FRAGMENTS: Record<SnowCover, string> = {
  none: "",

  tops: /* glsl */ `
    diffuseColor.rgb = mix(diffuseColor.rgb, SNOW, smoothstep(0.45, 0.6, up + ragged * 0.35) * (1.0 - seasonGlow));
  `,

  roofs: /* glsl */ `
    diffuseColor.rgb = mix(diffuseColor.rgb, SNOW, smoothstep(0.45, 0.6, up + ragged * 0.35) * (1.0 - seasonGlow) * step(2.15, seasonHeight));
  `,

  trees: /* glsl */ `
    float isLeaf = step(diffuseColor.r * 0.9, diffuseColor.g);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.085, 0.09), isLeaf);
    diffuseColor.rgb = mix(diffuseColor.rgb, SNOW, smoothstep(-0.12, 0.3, up + ragged * 0.9) * isLeaf);
  `,

  // The same share of every layer, no matter how steep it is, so that the lights stand out from dark green.
  fir: /* glsl */ `
    float isLeaf = step(diffuseColor.r, diffuseColor.g * 0.8) * (1.0 - seasonGlow);
    float layer = fract((seasonHeight - ${FIR.bottom.toFixed(3)}) / ${FIR.layer.toFixed(3)});
    float tips = 0.2 + ragged * 0.34;
    float snow = 1.0 - smoothstep(tips - 0.04, tips + 0.04, layer);
    snow = max(snow, smoothstep(0.8, 0.86, seasonNoise(seasonPlace.xz * 5.0 + seasonPlace.y * 4.0)) * 0.75);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.55, isLeaf);
    diffuseColor.rgb = mix(diffuseColor.rgb, SNOW * 0.92, snow * step(-0.5, up) * isLeaf);
    diffuseColor.rgb = mix(diffuseColor.rgb, SNOW, smoothstep(0.45, 0.6, up + ragged * 0.35) * (1.0 - isLeaf) * (1.0 - seasonGlow));
  `,
};

/** Adds the winter to a toon material: snow lies on what stays outside, and in the evening lamps shine on it and lanterns glow. */
export function addSeason(shader: WebGLProgramParametersWithUniforms, snow: SnowCover, ownLight = 0): void {
  Object.assign(shader.uniforms, seasonUniforms());

  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying vec3 seasonPlace;\nvarying float seasonGlow;\nvarying float seasonHeight;")
    .replace(
      "#include <project_vertex>",
      /* glsl */ `
        #include <project_vertex>
        vec4 seasonPoint = vec4(transformed, 1.0);

        #ifdef USE_INSTANCING
          seasonPoint = instanceMatrix * seasonPoint;
        #endif

        seasonPlace = (modelMatrix * seasonPoint).xyz;
        seasonGlow = ${IS_GLOWING};
        seasonHeight = transformed.y;
      `,
    );

  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>\n${SEASON_FUNCTIONS}\nvarying vec3 seasonPlace;\nvarying float seasonGlow;\nvarying float seasonHeight;`)
    .replace(
      "#include <normal_fragment_begin>",
      /* glsl */ `
        #include <normal_fragment_begin>

        if (winter > 0.5) {
          float up = inverseTransformDirection(normal, viewMatrix).y;
          float ragged = seasonNoise(seasonPlace.xz * 2.3) - 0.5;
          ${SNOW_FRAGMENTS[snow]}
        }
      `,
    )
    .replace(
      "#include <opaque_fragment>",
      /* glsl */ `
        if (evening > 0.5) {
          outgoingLight += diffuseColor.rgb * (lampLight(seasonPlace) * 0.8 + ${ownLight.toFixed(2)});
          outgoingLight = mix(outgoingLight, vec3(1.0, 0.8, 0.42) * 1.1, seasonGlow);
        }

        #include <opaque_fragment>
      `,
    );
}

/**
 * Three-tone shading with colours taken from the vertices. In winter snow stays on things that are always outside;
 * `ownLight` keeps something easy to see in the evening.
 */
export function createToonMaterial(snow: SnowCover = "none", ownLight = 0): MeshToonMaterial {
  const material = new MeshToonMaterial({ vertexColors: true, gradientMap, toneMapped: false });
  material.onBeforeCompile = (shader) => addSeason(shader, snow, ownLight);
  material.customProgramCacheKey = () => `toon-${snow}-${ownLight}`;

  return material;
}

/** Draws the back of a slightly inflated copy, which leaves a contour around the silhouette. */
export function createOutlineMaterial(color = "#2b2f42", width = 0.0016): ShaderMaterial {
  return new ShaderMaterial({
    side: BackSide,
    fog: true,
    uniforms: UniformsUtils.merge([UniformsLib.fog, { color: { value: new Color(color) }, width: { value: width } }]),

    vertexShader: /* glsl */ `
      uniform float width;
      #include <common>
      #include <fog_pars_vertex>

      void main() {
        vec4 placed = vec4(position, 1.0);
        vec3 outward = normal;

        #ifdef USE_INSTANCING
          placed = instanceMatrix * placed;
          outward = mat3(instanceMatrix) * outward;
        #endif

        vec4 mvPosition = modelViewMatrix * placed;
        // Growing with distance keeps the line about equally thick on screen.
        mvPosition.xyz += normalize(normalMatrix * outward) * width * clamp(-mvPosition.z, 0.4, 25.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,

    fragmentShader: /* glsl */ `
      uniform vec3 color;
      #include <common>
      #include <fog_pars_fragment>

      void main() {
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
}
