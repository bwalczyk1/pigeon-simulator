import { BackSide, Color, Fog, Group, Mesh, MeshBasicMaterial, type Scene, ShaderMaterial, SphereGeometry, CircleGeometry, type Vector3 } from "three";
import { SEASON } from "./season.ts";
import { SUN_DIRECTION } from "./sun.ts";

interface Look {
  horizon: string;
  zenith: string;
  ground: string;
  /** Distances in metres at which things begin to fade and are gone. */
  fog: [near: number, far: number];
}

const DAY: Look = { horizon: "#d3e6f2", zenith: "#3f8fdc", ground: "#77756f", fog: [220, 900] };
/** The lights of the city colour the low clouds that the snow falls from. */
const WINTER_EVENING: Look = { horizon: "#4a4a6b", zenith: "#141c3c", ground: "#2b3350", fog: [70, 520] };
/** Cold air is clear, and the sky a little paler than in summer. */
const WINTER_DAY: Look = { ...DAY, horizon: "#dfe9f5", zenith: "#4f95de", ground: "#e6edf5" };
const LOOKS = { day: DAY, evening: WINTER_EVENING, winterDay: WINTER_DAY };
const SKY_RADIUS = 1500;

/** Gradient sky with a sun, haze hiding the end of the map and a ground plane under it. */
export class Sky {
  private readonly group = new Group();
  private readonly material = createSkyMaterial();
  private readonly fog = new Fog(DAY.horizon, ...DAY.fog);
  private readonly ground = new MeshBasicMaterial({ color: DAY.ground });
  private readonly haze: Look["fog"];
  /** Whether the map has mountains around it, which hide the edge of the world, and heights from which one looks down. */
  private readonly isHigh: boolean;

  /** `haze` replaces the distances of the day where one can see further. */
  constructor(scene: Scene, haze = DAY.fog, isHigh = false) {
    this.haze = haze;
    this.isHigh = isHigh;
    scene.fog = this.fog;

    const dome = new Mesh(new SphereGeometry(SKY_RADIUS, 32, 24), this.material);
    dome.renderOrder = -1;
    const ground = new Mesh(new CircleGeometry(SKY_RADIUS, 48).rotateX(-Math.PI / 2), this.ground);
    ground.position.y = -12;
    ground.visible = !isHigh;
    this.group.add(dome, ground);
    scene.add(this.group);
  }

  set look(look: keyof typeof LOOKS) {
    const { horizon, zenith, ground, fog } = LOOKS[look];
    this.material.uniforms.horizon.value.set(horizon);
    this.material.uniforms.zenith.value.set(zenith);
    this.fog.color.set(horizon);
    [this.fog.near, this.fog.far] = look === "evening" ? fog : this.haze;
    this.ground.color.set(ground);
  }

  /** The dome and the ground travel with the viewer, so their edges are never reached. */
  update(viewpoint: Vector3): void {
    this.group.position.set(viewpoint.x, this.isHigh ? viewpoint.y : 0, viewpoint.z);
  }
}

function createSkyMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    fog: false,

    uniforms: {
      horizon: { value: new Color(DAY.horizon) },
      zenith: { value: new Color(DAY.zenith) },
      evening: SEASON.evening,
      sun: { value: SUN_DIRECTION },
      time: SEASON.time,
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
      uniform float evening;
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
        float glow = max(dot(ray, sun), 0.0) * (1.0 - evening);
        color += vec3(1.0, 0.85, 0.6) * pow(glow, 14.0) * 0.14;
        color = mix(color, vec3(1.0, 0.95, 0.78), smoothstep(0.9988, 0.9991, glow));

        vec2 layer = ray.xz / (ray.y + 0.12) * 1.5 + time * 0.004;
        float cover = clouds(layer);
        float shape = smoothstep(0.6, 0.625, cover) * smoothstep(0.03, 0.2, ray.y);
        float shade = smoothstep(0.02, 0.05, cover - clouds(layer + sun.xz * 0.12));
        vec3 cloud = mix(vec3(0.8, 0.87, 0.95), vec3(1.0), shade);
        // In the evening the clouds are lit from below by the city.
        cloud = mix(cloud, mix(vec3(0.045, 0.055, 0.12), vec3(0.15, 0.12, 0.17), smoothstep(0.5, 0.05, ray.y)), evening);
        color = mix(color, cloud, shape * 0.92);

        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
        // Hides the bands of the slow gradient.
        gl_FragColor.rgb += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
      }
    `,
  });
}
