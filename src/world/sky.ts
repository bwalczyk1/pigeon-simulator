import { BackSide, Color, Fog, Group, Mesh, MeshBasicMaterial, type Scene, ShaderMaterial, SphereGeometry, CircleGeometry, Vector3 } from "three";

/** Matches the shadows baked into the aerial photographs (early October, around noon). */
export const SUN_DIRECTION = new Vector3(-0.35, 0.62, 0.7).normalize();

const HORIZON = new Color("#c9d6e2");
const ZENITH = new Color("#4d82bd");
const SKY_RADIUS = 1500;

/** Gradient sky with a sun, haze hiding the end of the map and a ground plane under it. */
export class Sky {
  private readonly group = new Group();

  constructor(scene: Scene) {
    scene.fog = new Fog(HORIZON, 220, 900);

    const dome = new Mesh(
      new SphereGeometry(SKY_RADIUS, 32, 24),
      new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        fog: false,

        uniforms: {
          horizon: { value: HORIZON },
          zenith: { value: ZENITH },
          sun: { value: SUN_DIRECTION },
        },

        vertexShader: /* glsl */ `
          varying vec3 direction;

          void main() {
            direction = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,

        fragmentShader: /* glsl */ `
          uniform vec3 horizon;
          uniform vec3 zenith;
          uniform vec3 sun;
          varying vec3 direction;

          void main() {
            vec3 ray = normalize(direction);
            vec3 color = mix(horizon, zenith, pow(clamp(ray.y, 0.0, 1.0), 0.55));
            float glow = max(dot(ray, sun), 0.0);
            color += vec3(1.0, 0.9, 0.7) * (pow(glow, 12.0) * 0.12 + smoothstep(0.9994, 0.9998, glow));
            gl_FragColor = vec4(color, 1.0);
            #include <colorspace_fragment>
          }
        `,
      }),
    );

    dome.renderOrder = -1;
    const ground = new Mesh(new CircleGeometry(SKY_RADIUS, 48).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: "#77756f" }));
    ground.position.y = -12;
    this.group.add(dome, ground);
    scene.add(this.group);
  }

  /** The dome and the ground travel with the viewer, so their edges are never reached. */
  update(viewpoint: Vector3): void {
    this.group.position.set(viewpoint.x, 0, viewpoint.z);
  }
}
