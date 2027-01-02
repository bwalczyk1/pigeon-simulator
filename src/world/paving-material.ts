import { DataTexture, MeshBasicMaterial, RedFormat, type Texture, Vector4 } from "three";
import { LOOK_FRAGMENT, LOOK_UNIFORMS, lookUniforms } from "./map-material.ts";
import { SEASON_FUNCTIONS, seasonUniforms } from "./season.ts";
import { SHADE_FUNCTION } from "./shade.ts";
import type { SquareInfo } from "./tile-format.ts";

const JOINT = 0.011;

/**
 * Paving with its real pattern from the photographs. These show 5 cm per pixel, which is coarse for a pigeon on the
 * ground, so the joints between the slabs are drawn on top. `shadows` marks the shade of our own models.
 */
export const NO_SHADOWS = new DataTexture(new Uint8Array(1), 1, 1, RedFormat);
NO_SHADOWS.needsUpdate = true;

export interface PavingLook {
  bounds: SquareInfo["bounds"];
  /** Direction of the rows of slabs. */
  angle: number;
  slab: [length: number, width: number];
  rosette?: SquareInfo["rosettes"][number];
  /** Below a roof, where only a little snow is carried in. */
  isSheltered?: boolean;
}

/** Slabs of the main square and the smaller stones of the streets around it. */
export const SQUARE_SLAB: PavingLook["slab"] = [0.96, 0.48];
export const STREET_SLAB: PavingLook["slab"] = [0.4, 0.2];
/** No slabs at all, but fine grains. */
export const GRAINS: PavingLook["slab"] = [0, 0];

export function createPavingMaterial(
  { bounds, angle, slab, rosette, isSheltered = false }: PavingLook,
  map: Texture,
  shadows: { value: Texture },
): MeshBasicMaterial {
  const material = new MeshBasicMaterial({ map, toneMapped: false });
  const { minX, maxX, minZ, maxZ } = bounds;

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, lookUniforms(), seasonUniforms(), {
      shadows,
      area: { value: new Vector4(minX, minZ, maxX - minX, maxZ - minZ) },
      paving: { value: new Vector4(Math.cos(angle), Math.sin(angle), ...slab) },
      rosette: { value: rosette ? new Vector4(rosette.x, rosette.z, rosette.radius) : new Vector4() },
      openSky: { value: isSheltered ? 0.15 : 1 },
    });

    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 place;\nvarying float placeHeight;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvec4 paved = modelMatrix * vec4(transformed, 1.0);\nplace = paved.xz;\nplaceHeight = paved.y;");

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `
          #include <common>
          ${LOOK_UNIFORMS}
          ${SHADE_FUNCTION}
          ${SEASON_FUNCTIONS}
          varying float placeHeight;
          uniform sampler2D shadows;
          uniform vec4 area;
          uniform vec4 paving;
          uniform vec4 rosette;
          uniform float openSky;
          varying vec2 place;

          float slabTint(vec2 cell) {
            return fract(sin(dot(cell, vec2(41.3, 289.1))) * 45758.5453) - 0.5;
          }

          /** Brightness of the slab at a position: joints are dark, neighbours differ a little. */
          float slabs(vec2 position) {
            if (paving.z == 0.0) {
              float coarse = length(fwidth(position));
              float grains = seasonNoise(position * 55.0) * (1.0 - smoothstep(0.003, 0.012, coarse)) * 0.16;
              float lumps = (seasonNoise(position * 9.0) - 0.5) * (1.0 - smoothstep(0.02, 0.07, coarse)) * 0.12;

              return 0.96 + grains + lumps;
            }

            vec2 along = vec2(dot(position, paving.xy), dot(position, vec2(-paving.y, paving.x)));
            float footprint = max(length(dFdx(along)), length(dFdy(along)));
            float row = floor(along.y / paving.w);
            along.x += mod(row, 2.0) * paving.z * 0.5;
            vec2 cell = vec2(floor(along.x / paving.z), row);
            vec2 inside = along - cell * paving.zw;
            vec2 border = min(inside, paving.zw - inside);
            float width = ${JOINT} + footprint * 0.5;
            float joint = (1.0 - smoothstep(width * 0.6, width * 1.4, min(border.x, border.y))) * ${JOINT} / width;
            float near = 1.0 - smoothstep(0.02, 0.07, footprint);

            return 1.0 + (slabTint(cell) * 0.13 - joint * 0.5) * near;
          }
        `,
      )
      .replace(
        "#include <color_fragment>",
        /* glsl */ `
          #include <color_fragment>
          float ornament = smoothstep(rosette.z - 0.1, rosette.z + 0.1, distance(place, rosette.xy));
          diffuseColor.rgb *= mix(1.0, slabs(place), ornament);
          float shadow = smoothstep(0.35, 0.65, texture2D(shadows, (place - area.xy) / area.zw).r);
          diffuseColor.rgb = mix(diffuseColor.rgb, inShade(diffuseColor.rgb), shadow * (1.0 - evening));
          ${LOOK_FRAGMENT}

          if (winter > 0.5) {
            vec3 pavedPlace = vec3(place.x, placeHeight, place.y);
            // Trodden down in places, with small lumps close by.
            float drifts = seasonNoise(place * 0.13) * 0.6 + seasonNoise(place * 0.47 + 9.0) * 0.4;
            float lumps = seasonNoise(place * 5.0) * 0.6 + seasonNoise(place * 13.0) * 0.4;
            float near = 1.0 - smoothstep(0.004, 0.05, length(fwidth(place)));
            float snow = smoothstep(0.24, 0.56, drifts + (lumps - 0.5) * 0.22 * near);
            float cover = (0.28 + snow * 0.68) * openSky;
            vec3 rising = normalize(cross(dFdx(pavedPlace), dFdy(pavedPlace)));

            vec3 paved = evening > 0.5
              ? onWinterEvening(diffuseColor.rgb * 0.8, vec3(place.x, placeHeight, place.y), cover)
              : onWinterDay(diffuseColor.rgb, rising, (0.5 + snow * 0.48) * openSky);

            diffuseColor.rgb = paved * (1.0 - (0.5 - lumps) * 0.16 * near * snow);
          }
        `,
      );
  };

  material.customProgramCacheKey = () => "paving";

  return material;
}
