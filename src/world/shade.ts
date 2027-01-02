import { Color } from "three";
import { isEvening } from "./season.ts";

/** Colour of our own models in the shade of buildings, matching the shaded walls in the photographs. */
export const SHADE = new Color(0.34, 0.4, 0.54);

const SUNLIGHT = new Color("#ffffff");

/** Light on something that is on its way between the shade (0) and the sun (1). In the evening there is neither. */
export function daylight(sunny: number, target = new Color()): Color {
  return isEvening() ? target.copy(SUNLIGHT) : target.copy(SHADE).lerp(SUNLIGHT, sunny);
}

/**
 * Turns photographed sunlit paving into what the same photographs show in the shade. Anything that is already
 * dark stays, so our shadows merge with the photographed ones instead of darkening them twice. Linear colours.
 */
export const SHADE_FUNCTION = /* glsl */ `
  vec3 inShade(vec3 color) {
    float light = dot(color, vec3(0.2126, 0.7152, 0.0722));

    return mix(color, color * vec3(0.13, 0.19, 0.32), smoothstep(0.1, 0.26, light));
  }
`;
