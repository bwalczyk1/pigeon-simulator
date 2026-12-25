import { BackSide, Color, Fog, Group, Mesh, MeshBasicMaterial, type Scene, ShaderMaterial, SphereGeometry, CircleGeometry, Vector3 } from "three";

/** Measured from the shadow of the Town Hall Tower in the photographs: noon in early October. */
export const SUN_DIRECTION = new Vector3(0.145, 0.72, 0.99).normalize();

const HORIZON = new Color("#d3e6f2");
const ZENITH = new Color("#3f8fdc");
const SKY_RADIUS = 1500;

/** Gradient sky with a sun, haze hiding the end of the map and a ground plane under it. */
export class Sky {
  private readonly group = new Group();
  private readonly material = createSkyMaterial();

  constructor(scene: Scene) {
    scene.fog = new Fog(HORIZON, 220, 900);

    const dome = new Mesh(new SphereGeometry(SKY_RADIUS, 32, 24), this.material);
    dome.renderOrder = -1;
    const ground = new Mesh(new CircleGeometry(SKY_RADIUS, 48).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: "#77756f" }));
    ground.position.y = -12;
    this.group.add(dome, ground);
    scene.add(this.group);
  }

  /** The dome and the ground travel with the viewer, so their edges are never reached. */
  update(viewpoint: Vector3): void {
    this.group.position.set(viewpoint.x, 0, viewpoint.z);
    this.material.uniforms.time.value = performance.now() / 1000;
  }
}

function createSkyMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    fog: false,

    uniforms: {
      horizon: { value: HORIZON },
      zenith: { value: ZENITH },
      sun: { value: SUN_DIRECTION },
      time: { value: 0 },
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
      uniform float time;
      varying vec3 direction;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      float noise(vec2 p) {
        vec2 cell = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);

        return mix(
          mix(hash(cell), hash(cell + vec2(1.0, 0.0)), f.x),
          mix(hash(cell + vec2(0.0, 1.0)), hash(cell + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      /** Puffy shapes with a hard edge, projected on a flat layer above the city. */
      float clouds(vec2 p) {
        return noise(p) * 0.58 + noise(p * 2.3 + 7.0) * 0.27 + noise(p * 5.1 + 3.0) * 0.15;
      }

      void main() {
        vec3 ray = normalize(direction);
        vec3 color = mix(horizon, zenith, pow(clamp(ray.y, 0.0, 1.0), 0.6));
        float glow = max(dot(ray, sun), 0.0);
        color += vec3(1.0, 0.85, 0.6) * pow(glow, 14.0) * 0.14;
        color = mix(color, vec3(1.0, 0.95, 0.78), smoothstep(0.9988, 0.9991, glow));

        vec2 layer = ray.xz / (ray.y + 0.12) * 1.5 + time * 0.004;
        float cover = clouds(layer);
        float shape = smoothstep(0.6, 0.625, cover) * smoothstep(0.03, 0.2, ray.y);
        float shade = smoothstep(0.02, 0.05, cover - clouds(layer + sun.xz * 0.12));
        color = mix(color, mix(vec3(0.8, 0.87, 0.95), vec3(1.0), shade), shape * 0.92);

        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
        // Hides the bands of the slow gradient.
        gl_FragColor.rgb += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
      }
    `,
  });
}
