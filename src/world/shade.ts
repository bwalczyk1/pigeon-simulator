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
