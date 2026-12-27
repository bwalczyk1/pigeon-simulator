import { CircleGeometry, Color, Mesh, MeshBasicMaterial, MultiplyBlending, Vector3 } from "three";
import type { SurfaceHit } from "../world/collider.ts";

const UP = new Vector3(0, 1, 0);
const LIGHT = new Color("#ffffff");
const DARK = new Color("#8d92b0");

/** Wider than the standing bird, otherwise its body would hide the shadow. */
const RADIUS = 0.17;

/** Drawn after the map and before everything that stands on it. */
const RENDER_ORDER = 1;

/** A disc below the pigeon, which also helps to judge the height. */
export class BlobShadow {
  static readonly RANGE = 40;
  readonly object: Mesh<CircleGeometry, MeshBasicMaterial>;

  /** `size` of the bird compared with the pigeon. */
  constructor(size = 1) {
    const material = new MeshBasicMaterial({
      // Not marked as transparent, because those are drawn last and the shadow must come before the pigeon.
      blending: MultiplyBlending,
      premultipliedAlpha: true,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    });

    material.onBeforeCompile = (shader) => {
      // The drawn surface may lie a few centimetres above the one used for collisions.
      // Only the depth moves towards the camera, so the disc stays in its place on the screen.
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec2 fromCenter;")
        .replace(
          "#include <project_vertex>",
          /* glsl */ `
            #include <project_vertex>
            fromCenter = uv * 2.0 - 1.0;
            float shadowDistance = length(mvPosition.xyz);
            vec4 nearer = projectionMatrix * vec4(mvPosition.xyz * max(0.5, 1.0 - 0.2 / shadowDistance), 1.0);
            gl_Position.z = nearer.z / nearer.w * gl_Position.w;
          `,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec2 fromCenter;")
        .replace(
          "#include <color_fragment>",
          /* glsl */ `
            #include <color_fragment>
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), smoothstep(0.55, 1.0, length(fromCenter)));
          `,
        );
    };

    this.object = new Mesh(new CircleGeometry(RADIUS * size, 40).rotateX(-Math.PI / 2), material);
    this.object.renderOrder = RENDER_ORDER;
  }

  /** Puts all parts of a model on top of the shadow. */
  static drawAbove(model: { traverse(callback: (part: { renderOrder: number }) => void): void }): void {
    model.traverse((part) => {
      part.renderOrder = RENDER_ORDER + 1;
    });
  }

  /** `height` is the free space between the pigeon and the ground. */
  update(ground: SurfaceHit | null, height: number): void {
    this.object.visible = ground !== null;

    if (!ground) {
      return;
    }

    this.object.position.copy(ground.point);
    this.object.quaternion.setFromUnitVectors(UP, ground.normal);
    this.object.scale.setScalar(1 + Math.min(height, 1) * 0.5 + height * 0.05);
    this.object.material.color.lerpColors(LIGHT, DARK, (1 - height / BlobShadow.RANGE) ** 2);
  }
}
