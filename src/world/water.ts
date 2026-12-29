import {
  BufferAttribute,
  BufferGeometry,
  ClampToEdgeWrapping,
  Color,
  DataTexture,
  DataUtils,
  Group,
  HalfFloatType,
  LinearFilter,
  Mesh,
  PlaneGeometry,
  RedFormat,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  Vector4,
} from "three";
import type { Collider } from "./collider.ts";
import { SEASON } from "./season.ts";
import { type Shore, SWELL, SWELL_FUNCTION } from "./shore.ts";
import { SUN_DIRECTION } from "./sun.ts";

/** Metres of the sea around the middle of the map, and of the part whose distance from the coast is known exactly. */
const SEA = 3600;
const KNOWN = 1700;
const CELLS = 400;
/** Side of the triangles that follow the waves, and how far out they reach. */
const STEP = 1.9;
const ROLLING = SWELL.to + 6;
/** Land is drawn from here on, where no waves get to. */
const INLAND = -2.5;
/** The water runs up the sand a little. */
const ASHORE = 5;

/** Metres from the coastline around the map, for the shader. */
function createDistances(shore: Shore, middle: { x: number; z: number }): { texture: DataTexture; area: Vector4 } {
  const data = new Uint16Array(CELLS * CELLS);
  const corner = { x: middle.x - KNOWN / 2, z: middle.z - KNOWN / 2 };

  for (let row = 0; row < CELLS; row++) {
    for (let column = 0; column < CELLS; column++) {
      const x = corner.x + ((column + 0.5) / CELLS) * KNOWN;
      const z = corner.z + ((row + 0.5) / CELLS) * KNOWN;
      data[row * CELLS + column] = DataUtils.toHalfFloat(shore.offshoreAt(x, z));
    }
  }

  const texture = new DataTexture(data, CELLS, CELLS, RedFormat, HalfFloatType);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.wrapS = ClampToEdgeWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.needsUpdate = true;

  return { texture, area: new Vector4(corner.x, corner.z, KNOWN, KNOWN) };
}

/** Fine grid along the coast that can follow the waves. */
function createSurf(shore: Shore, middle: { x: number; z: number }): BufferGeometry {
  const count = Math.floor(KNOWN / STEP);
  const from = { x: middle.x - KNOWN / 2, z: middle.z - KNOWN / 2 };
  const known = new Map<number, number>();
  const positions: number[] = [];
  const indices: number[] = [];
  const block = 8;

  const vertex = (column: number, row: number) => {
    const key = row * (count + 1) + column;
    let index = known.get(key);

    if (index === undefined) {
      index = positions.length / 3;
      positions.push(from.x + column * STEP, 0, from.z + row * STEP);
      known.set(key, index);
    }

    return index;
  };

  for (let blockRow = 0; blockRow < count; blockRow += block) {
    for (let blockColumn = 0; blockColumn < count; blockColumn += block) {
      const half = (block * STEP) / 2;
      const distance = shore.offshoreAt(from.x + blockColumn * STEP + half, from.z + blockRow * STEP + half);

      // Whole blocks are left out at once, because every distance is work.
      if (distance < -ASHORE - half * 1.5 || distance > ROLLING + half * 1.5) {
        continue;
      }

      for (let row = blockRow; row < Math.min(count, blockRow + block); row++) {
        for (let column = blockColumn; column < Math.min(count, blockColumn + block); column++) {
          const [a, b, c, d] = [vertex(column, row), vertex(column, row + 1), vertex(column + 1, row), vertex(column + 1, row + 1)];
          indices.push(a, b, c, c, b, d);
        }
      }
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setIndex(indices);

  return geometry;
}

function createMaterial(distances: DataTexture, area: Vector4, isSurf: boolean): ShaderMaterial {
  return new ShaderMaterial({
    transparent: isSurf,
    fog: true,
    defines: isSurf ? { SURF: "" } : {},

    uniforms: {
      ...UniformsUtils.clone(UniformsLib.fog),
      distances: { value: distances },
      area: { value: area },
      time: SEASON.time,
      sun: { value: SUN_DIRECTION },
      shallow: { value: new Color("#8fe0d2") },
      middle: { value: new Color("#35adc6") },
      deep: { value: new Color("#1c6ea6") },
    },

    vertexShader: /* glsl */ `
      uniform sampler2D distances;
      uniform vec4 area;
      uniform float time;
      varying vec3 place;
      varying float lift;
      #include <common>
      #include <fog_pars_vertex>
      ${SWELL_FUNCTION}

      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        lift = 0.0;

        #ifdef SURF
          lift = swellAt(world.xz, texture2D(distances, (world.xz - area.xy) / area.zw).r, time);
          world.y += lift;
        #endif

        place = world.xyz;
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,

    fragmentShader: /* glsl */ `
      uniform sampler2D distances;
      uniform vec4 area;
      uniform float time;
      uniform vec3 sun;
      uniform vec3 shallow;
      uniform vec3 middle;
      uniform vec3 deep;
      varying vec3 place;
      varying float lift;
      #include <common>
      #include <fog_pars_fragment>

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      float noise(vec2 p) {
        vec2 cell = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);

        return mix(mix(hash(cell), hash(cell + vec2(1.0, 0.0)), f.x), mix(hash(cell + vec2(0.0, 1.0)), hash(cell + vec2(1.0, 1.0)), f.x), f.y);
      }

      void main() {
        vec2 at = (place.xz - area.xy) / area.zw;
        float distance = texture2D(distances, clamp(at, 0.002, 0.998)).r;

        float far = length(cameraPosition - place);

        #ifndef SURF
          if (distance < ${INLAND.toFixed(1)}) {
            // Land beyond the map: a beach, and then woods and gardens. The tiles are higher and hide it.
            float patches = noise(place.xz * 0.018) * 0.6 + noise(place.xz * 0.07) * 0.4;
            vec3 green = mix(vec3(0.16, 0.27, 0.1), vec3(0.3, 0.38, 0.17), smoothstep(0.35, 0.65, patches));
            vec3 land = mix(green, vec3(0.8, 0.73, 0.55), smoothstep(-75.0, -45.0, distance + patches * 24.0));
            gl_FragColor = vec4(land, 1.0);
            #include <colorspace_fragment>
            #include <fog_fragment>

            return;
          }

          if (distance < ${(ROLLING - 2).toFixed(1)}) {
            discard;
          }
        #endif

        // Ripples run in two directions; the pattern of both is cut into flat tones like everything else.
        float ripple = noise(place.xz * vec2(0.55, 0.8) + vec2(time * 0.35, time * 0.2)) + noise(place.xz * vec2(1.1, 0.7) - vec2(time * 0.25, time * 0.4));
        float calm = smoothstep(260.0, 60.0, far);
        float tone = smoothstep(1.02, 1.08, ripple) * 0.5 + smoothstep(1.25, 1.3, ripple) * 0.5;

        vec3 color = mix(shallow, middle, smoothstep(2.0, 26.0, distance));
        color = mix(color, deep, smoothstep(30.0, 170.0, distance + (noise(place.xz * 0.02) - 0.5) * 50.0));
        color = mix(color, color * 1.13 + 0.015, tone * calm);

        // Seen flat, the water mirrors the sky; the sun glitters where it is low above it.
        vec3 view = normalize(cameraPosition - place);
        color = mix(color, vec3(0.62, 0.8, 0.92), pow(1.0 - max(view.y, 0.0), 5.0) * 0.55);
        vec3 bent = normalize(vec3((noise(place.xz * 1.7 + time * 0.8) - 0.5) * 0.5, 1.0, (noise(place.xz * 1.7 - time * 0.7 + 9.0) - 0.5) * 0.5));
        float glitter = pow(max(dot(reflect(-sun, bent), view), 0.0), 90.0);
        color += vec3(1.0, 0.95, 0.8) * smoothstep(0.35, 0.5, glitter) * 0.6 * smoothstep(420.0, 80.0, far);

        float alpha = 1.0;

        #ifdef SURF
          // Foam on the crests and where the water licks the sand.
          float share = lift / ${SWELL.height.toFixed(2)};
          float ragged = noise(place.xz * 1.6 + time * 0.3) * 0.6 + noise(place.xz * 4.3 - time * 0.2) * 0.4;
          float crest = smoothstep(0.5, 0.55, share * (0.45 + ragged * 0.95));
          float lick = 1.1 + 0.9 * sin(time * 0.75 + noise(place.xz * 0.12) * 7.0);
          float edge = smoothstep(0.32, 0.38, ragged + 0.55 - abs(distance - lick + 1.2) * 0.62);
          color = mix(color, color * 1.18, smoothstep(0.05, 0.65, share));
          alpha = mix(0.0, 0.94, smoothstep(lick - 2.6, lick + 9.0, distance));
          alpha = max(alpha, step(lick - 2.3, distance) * 0.35);
          float foam = max(crest, edge);
          color = mix(color, vec3(0.97, 0.99, 1.0), foam);
          alpha = max(alpha, foam * 0.95);
        #endif

        gl_FragColor = vec4(color, alpha);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
}

/** The sea: a flat plane far out, and waves rolling onto the beach. */
export class Water {
  readonly group = new Group();
  private readonly level: number;
  private readonly middle: { x: number; z: number };

  constructor(shore: Shore) {
    const nearest = shore.info.coast.filter(([x, z]) => Math.max(Math.abs(x), Math.abs(z)) < KNOWN / 2);
    const middleOf = (values: number[]) => (Math.min(...values) + Math.max(...values)) / 2;
    this.level = shore.level;
    this.middle = { x: middleOf(nearest.map(([x]) => x)), z: middleOf(nearest.map(([, z]) => z)) };
    const { texture, area } = createDistances(shore, this.middle);
    const plane = new Mesh(new PlaneGeometry(SEA, SEA).rotateX(-Math.PI / 2), createMaterial(texture, area, false));
    plane.position.set(this.middle.x, 0, this.middle.z);
    const surf = new Mesh(createSurf(shore, this.middle), createMaterial(texture, area, true));
    surf.frustumCulled = false;
    this.group.add(plane, surf);
    this.group.position.y = shore.level;
  }

  /** Flat, because nothing but a swimmer has to follow the waves. */
  addTo(collider: Collider): void {
    const plane = new PlaneGeometry(SEA, SEA).rotateX(-Math.PI / 2).translate(this.middle.x, this.level, this.middle.z);
    plane.deleteAttribute("uv");
    collider.addGeometry(plane, undefined, "water");
  }
}
