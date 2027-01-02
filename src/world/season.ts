import { Color, DataTexture, type Texture, Vector4 } from "three";
import { SUN_DIRECTION } from "./sun.ts";

/** What lanterns are glazed with. In the evening everything painted in this colour shines. */
export const LANTERN_GLASS = "#fff1c4";

const DARKNESS = new DataTexture(new Uint8Array(4), 1, 1);
DARKNESS.needsUpdate = true;

/** Shared by all materials, so that a winter evening can be switched on and off while the game runs. */
export const SEASON = {
  /** 1 when there is snow, 0 on the day of the photographs. */
  winter: { value: 0 },
  /** 1 on the evening before Christmas, which is always a winter evening. */
  evening: { value: 0 },
  /** Light of lamps seen from above, with the part of the map that the picture covers. */
  lampLights: { value: DARKNESS as Texture },
  lampArea: { value: new Vector4(0, 0, 1, 1) },
  /** Seconds, for lights that twinkle. */
  time: { value: 0 },
};

export const isWinter = (): boolean => SEASON.winter.value > 0;
export const isEvening = (): boolean => SEASON.evening.value > 0;

export const seasonUniforms = () => ({
  winter: SEASON.winter,
  evening: SEASON.evening,
  sunward: { value: SUN_DIRECTION },
  lampLights: SEASON.lampLights,
  lampArea: SEASON.lampArea,
  seasonTime: SEASON.time,
});

const vector = (color: string) => `vec3(${new Color(color).toArray().map((part) => part.toFixed(4)).join(", ")})`;

/**
 * Where snow lies: nowhere, on everything that looks up, on roofs only (what is lower stands below them), or on trees,
 * where it reaches further down and what is left of the leaves is dark. On a fir it lies on the tips of the branches.
 */
export type SnowCover = "none" | "tops" | "roofs" | "trees" | "fir";

/** Layers of branches of the Christmas tree: the lowest one, and the metres from one to the next. */
export const FIR = { bottom: 1, layer: 1.378 };

/** Buildings that are lit up in the evening: the ends of a line through them, the reach of the light and its strength. */
const FLOODLIT: [fromX: number, fromZ: number, toX: number, toZ: number, reach: number, strength: number][] = [
  // Cloth Hall, Town Hall Tower, St. Mary's Basilica and St. Adalbert's Church.
  [18.5, -53.5, -25, 26.5, 21, 1.1],
  [-70.6, 10.4, -70.6, 10.4, 12, 1.8],
  [112, -8, 165, -6, 24, 0.85],
  [23.6, 77, 23.6, 77, 13, 0.85],
];

const floodlights = FLOODLIT.map(([ax, az, bx, bz, reach, strength]) => {
  const line = [ax, az, bx, bz].map((value) => value.toFixed(1)).join(", ");

  return `light += floodlight(place, vec4(${line}), ${reach.toFixed(1)}) * ${strength.toFixed(2)};`;
}).join("\n");

/** Functions for the evening and the snow; places are those of the world, colours linear. */
export const SEASON_FUNCTIONS = /* glsl */ `
  uniform float winter;
  uniform float evening;
  uniform vec3 sunward;
  uniform sampler2D lampLights;
  uniform vec4 lampArea;
  uniform float seasonTime;

  float seasonHash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float seasonNoise(vec2 p) {
    vec2 cell = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);

    return mix(
      mix(seasonHash(cell), seasonHash(cell + vec2(1.0, 0.0)), f.x),
      mix(seasonHash(cell + vec2(0.0, 1.0)), seasonHash(cell + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  /** Warm at the foot of a building and fading upwards. */
  float floodlight(vec3 place, vec4 line, float reach) {
    vec2 along = line.zw - line.xy;
    float share = clamp(dot(place.xz - line.xy, along) / max(dot(along, along), 1.0), 0.0, 1.0);
    float distant = distance(place.xz, line.xy + along * share);

    return smoothstep(reach + 5.0, reach - 6.0, distant) * smoothstep(1.0, 4.5, place.y) * (0.3 + 0.7 * exp(-max(0.0, place.y - 4.0) * 0.035));
  }

  /** Light of lamps and floodlights at a place. */
  vec3 lampLight(vec3 place) {
    // The ground is not level, so everything up to a few metres above the square counts as close to a lamp.
    vec3 light = texture2D(lampLights, (place.xz - lampArea.xy) / lampArea.zw).rgb * 1.75 * exp(-max(0.0, place.y - 3.6) * 0.2);
    ${floodlights.replaceAll("light +=", "light += vec3(1.0, 0.53, 0.17) *")}

    return light;
  }

  /** Photographed daylight without its strong shadows, as a surface that lamps can shine on. */
  vec3 withoutSun(vec3 color) {
    float luma = max(dot(color, vec3(0.2126, 0.7152, 0.0722)), 1e-3);

    return mix(vec3(1.0), color / luma, 0.8) * pow(luma, 0.42) * 0.52;
  }

  const vec3 SNOW = vec3(0.8, 0.87, 1.0);
  const vec3 EVENING = vec3(0.115, 0.17, 0.36);

  /** The colour of a photographed surface on a winter evening; \`snow\` is the share that is covered. */
  vec3 onWinterEvening(vec3 color, vec3 place, float snow) {
    return mix(withoutSun(color), SNOW, snow) * (EVENING + lampLight(place));
  }

  const vec3 SUNLIT_SNOW = vec3(0.95, 0.94, 0.92);
  const vec3 SHADED_SNOW = vec3(0.36, 0.49, 0.76);

  /**
   * The same by day. The photograph tells where the sun shines, and the direction that the surface faces shapes drifts
   * and slopes, which would be nothing but white otherwise.
   */
  vec3 onWinterDay(vec3 color, vec3 outward, float snow) {
    float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
    float sunlit = smoothstep(0.05, 1.0, dot(outward, sunward)) * (0.4 + 0.6 * smoothstep(0.02, 0.1, luma));
    // Without its green, everything that the snow has left looks frozen.
    vec3 frozen = mix(color, vec3(luma) * vec3(0.94, 0.99, 1.08), 0.45);

    return mix(frozen, mix(SHADED_SNOW, SUNLIT_SNOW, sunlit), snow);
  }
`;

export const IS_GLOWING = /* glsl */ `step(distance(color.rgb, ${vector(LANTERN_GLASS)}), 0.03)`;
