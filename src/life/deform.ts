import type { Material, WebGLProgramParametersWithUniforms } from "three";
import { SEASON } from "../world/season.ts";
import { addSeason, createOutlineMaterial, createToonMaterial } from "../world/toon.ts";

/** Vertex shader code that moves the limbs of instanced models, so that thousands of vertices cost no script time. */
export interface Deformation {
  /** Unique, because three.js reuses programs by it. */
  name: string;
  /** Has to declare `void deform(inout vec3 point, inout vec3 outward)`; may use `winter`, 1 on a winter evening. */
  declarations: string;
  /** May change `vColor.rgb`; contours have no colours. */
  colorDeclarations?: string;
  color?: string;
  fragmentDeclarations?: string;
  /** May change `diffuseColor.rgb`. */
  fragmentColor?: string;
}

/** Turns around an axis parallel to x or z; positive angles around x lift what points forwards (-z). */
export const TURNS = /* glsl */ `
  void turnX(inout vec3 point, inout vec3 outward, vec2 pivot, float angle) {
    float s = sin(angle);
    float c = cos(angle);
    mat2 turn = mat2(c, s, -s, c);
    point.yz = turn * (point.yz - pivot) + pivot;
    outward.yz = turn * outward.yz;
  }

  void turnZ(inout vec3 point, inout vec3 outward, vec2 pivot, float angle) {
    float s = sin(angle);
    float c = cos(angle);
    mat2 turn = mat2(c, s, -s, c);
    point.xy = turn * (point.xy - pivot) + pivot;
    outward.xy = turn * outward.xy;
  }
`;

/** The usual toon and contour materials with moving limbs. */
export function createDeformedMaterials(deformation: Deformation, contour = 0.0013): { toon: Material; outline: Material } {
  const { name, declarations, colorDeclarations = "", color = "" } = deformation;
  const { fragmentDeclarations = "", fragmentColor = "" } = deformation;
  const toon = createToonMaterial();
  const outline = createOutlineMaterial("#2b2f42", contour);

  toon.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    addSeason(shader, "none");

    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nuniform float winter;\n${declarations}\n${colorDeclarations}`)
      .replace(
        "#include <beginnormal_vertex>",
        /* glsl */ `
          vec3 deformedPoint = position;
          vec3 objectNormal = normal;
          deform(deformedPoint, objectNormal);
        `,
      )
      .replace("#include <begin_vertex>", "vec3 transformed = deformedPoint;")
      .replace("#include <color_vertex>", `#include <color_vertex>\n${color}`);

    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${fragmentDeclarations}`)
      .replace("#include <color_fragment>", `#include <color_fragment>\n${fragmentColor}`);
  };

  toon.customProgramCacheKey = () => name;

  outline.uniforms.winter = SEASON.winter;

  outline.vertexShader = outline.vertexShader
    .replace("#include <common>", `#include <common>\nuniform float winter;\n${declarations}`)
    .replace("vec3 outward = normal;", "vec3 outward = normal;\ndeform(placed.xyz, outward);");

  return { toon, outline };
}
