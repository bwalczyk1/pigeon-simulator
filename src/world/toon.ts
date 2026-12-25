import { BackSide, Color, DataTexture, MeshToonMaterial, NearestFilter, RedFormat, ShaderMaterial, UniformsLib, UniformsUtils } from "three";

const TONES = [130, 200, 255];

const gradientMap = new DataTexture(Uint8Array.from(TONES), TONES.length, 1, RedFormat);
gradientMap.minFilter = NearestFilter;
gradientMap.magFilter = NearestFilter;
gradientMap.needsUpdate = true;

/** Three-tone shading with colours taken from the vertices. */
export function createToonMaterial(): MeshToonMaterial {
  return new MeshToonMaterial({ vertexColors: true, gradientMap, toneMapped: false });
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
