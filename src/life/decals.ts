import {
  type Blending,
  CircleGeometry,
  Color,
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MultiplyBlending,
  NormalBlending,
  Quaternion,
  Vector3,
} from "three";
import { SEASON_FUNCTIONS, seasonUniforms } from "../world/season.ts";

const UP = new Vector3(0, 1, 0);

/** Drawn after the map and before everything that stands on it. */
const RENDER_ORDER = 1;

/** Looks of the disc; `fromCenter` goes from -1 to 1 and `shape` starts as the distance to the centre. */
const STYLES = {
  /** Soft shadow. */
  shadow: { blending: MultiplyBlending, code: "diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), smoothstep(0.55, 1.0, shape));" },

  /** Dropping with an uneven edge. */
  splat: {
    blending: NormalBlending,
    code: /* glsl */ `
      float angle = atan(fromCenter.y, fromCenter.x);
      float edge = 0.62 + 0.13 * sin(angle * 3.0 + seed) + 0.08 * sin(angle * 4.0 - seed * 2.3) + 0.07 * sin(angle * 7.0 + seed * 5.1);

      if (shape > edge) {
        discard;
      }

      diffuseColor.rgb = mix(vec3(0.42, 0.45, 0.33), diffuseColor.rgb, smoothstep(0.12, 0.24, length(fromCenter - vec2(0.1))));

      if (evening > 0.5) {
        diffuseColor.rgb *= EVENING * 1.3 + lampLight(decalPlace);
      }
    `,
  },

  /** Ring that marks something. */
  ring: {
    blending: NormalBlending,
    code: /* glsl */ `
      diffuseColor.a *= smoothstep(0.62, 0.7, shape) * (1.0 - smoothstep(0.9, 1.0, shape)) + 0.18 * (1.0 - smoothstep(0.6, 0.7, shape));
    `,
  },
} satisfies Record<string, { blending: Blending; code: string }>;

export interface Decal {
  position: Vector3;
  normal?: Vector3;
  radius: number;
  color?: Color;
  turn?: number;
}

/** Flat discs lying on the ground, on roofs or on walls. */
export class Decals {
  readonly mesh: InstancedMesh<CircleGeometry, MeshBasicMaterial>;
  private readonly matrix = new Matrix4();
  private readonly rotation = new Quaternion();
  private readonly turn = new Quaternion();

  constructor(style: keyof typeof STYLES, capacity: number) {
    const { blending, code } = STYLES[style];

    const material = new MeshBasicMaterial({
      // Shadows are not marked as transparent, because those are drawn last and must come before what casts them.
      transparent: style === "ring",
      blending,
      premultipliedAlpha: blending === MultiplyBlending,
      depthWrite: false,
      toneMapped: false,
      fog: blending !== MultiplyBlending,
    });

    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, seasonUniforms());

      // The drawn surface may lie a few centimetres above the one used for collisions.
      // Only the depth moves towards the camera, so the disc stays in its place on the screen.
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec2 fromCenter;\nvarying float seed;\nvarying vec3 decalPlace;")
        .replace(
          "#include <project_vertex>",
          /* glsl */ `
            #include <project_vertex>
            fromCenter = uv * 2.0 - 1.0;
            seed = dot(instanceMatrix[3].xz, vec2(3.7, 5.3));
            decalPlace = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
            float decalDistance = length(mvPosition.xyz);
            vec4 nearer = projectionMatrix * vec4(mvPosition.xyz * max(0.5, 1.0 - 0.2 / decalDistance), 1.0);
            gl_Position.z = nearer.z / nearer.w * gl_Position.w;
          `,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>\n${SEASON_FUNCTIONS}\nvarying vec2 fromCenter;\nvarying float seed;\nvarying vec3 decalPlace;`)
        .replace("#include <color_fragment>", `#include <color_fragment>\nfloat shape = length(fromCenter);\n${code}`);
    };

    material.customProgramCacheKey = () => `decal-${style}`;
    this.mesh = new InstancedMesh(new CircleGeometry(1, 28).rotateX(-Math.PI / 2), material, capacity);
    this.mesh.renderOrder = RENDER_ORDER;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.setColorAt(0, new Color());
  }

  set(index: number, { position, normal = UP, radius, color, turn = 0 }: Decal): void {
    this.rotation.setFromUnitVectors(UP, normal).multiply(this.turn.setFromAxisAngle(UP, turn));
    this.matrix.compose(position, this.rotation, new Vector3(radius, 1, radius));
    this.mesh.setMatrixAt(index, this.matrix);
    this.mesh.instanceMatrix.needsUpdate = true;

    if (color) {
      this.mesh.setColorAt(index, color);
      this.mesh.instanceColor!.needsUpdate = true;
    }
  }

  set count(count: number) {
    this.mesh.count = count;
    this.mesh.visible = count > 0;
  }
}
