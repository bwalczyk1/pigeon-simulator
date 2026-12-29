import {
  type BufferGeometry,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  Shape,
  ShapeGeometry,
  Vector2,
  type Vector3,
} from "three";
import { paint } from "../engine/paint.ts";
import type { Landmark } from "../maps/map-plan.ts";
import type { Collider } from "../world/collider.ts";
import type { Shore } from "../world/shore.ts";
import type { ShoreInfo } from "../world/tile-format.ts";
import { ball, box, column, join, limb, ring, turnedShape } from "./parts.ts";
import type { PropModel } from "./prop-model.ts";
import { type Instance, type PropReach, PropSet } from "./prop-set.ts";

type Pier = ShoreInfo["piers"][number];
type Point = [x: number, z: number];

const WHITE = "#f7f5ef";
const WHITE_SHADE = "#dcdfe2";
const PLANKS = "#d9cfbd";
const TIMBER = "#8d7a66";
const TIMBER_DARK = "#6d5d4e";
const IRON = "#3f4b57";
const GLASS = "#fff6d8";

/** Thickness of the deck with its beams, and the depth to which the piles are drawn. */
const DECK = 0.36;
const SEABED = -2.6;
const RAILING = { height: 1.02, post: 2.2, inset: 0.14 };
/** Rows of piles across the pier and piles within a row. */
export const PILES = { row: 7.5, across: 2.9, radius: 0.17 };
/** Beach under a deck lower than this leaves no way through; a wall hides it. */
const OPEN_FROM = -6;
const BENCH_EVERY = 11;
const LAMP_EVERY = 22;
const ELBOW_ROOM = 2.9;

/** Direction of the longest side of an outline. */
function axisOf(outline: Point[]): Vector2 {
  let axis = new Vector2(1, 0);
  let longest = 0;

  for (const [i, [ax, az]] of outline.entries()) {
    const [bx, bz] = outline[(i + 1) % outline.length];
    const length = Math.hypot(bx - ax, bz - az);

    if (length > longest) {
      longest = length;
      axis = new Vector2((bx - ax) / length, (bz - az) / length);
    }
  }

  return axis.x < 0 ? axis.negate() : axis;
}

export function isWithin([x, z]: Point, outline: readonly Point[]): boolean {
  let inside = false;

  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [ax, az] = outline[i];
    const [bx, bz] = outline[j];

    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) {
      inside = !inside;
    }
  }

  return inside;
}

function plate(outline: Point[], y: number, color: string): BufferGeometry {
  const shape = new Shape(outline.map(([x, z]) => new Vector2(x, -z)));
  const geometry = new ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, y, 0);

  return paint(geometry, new Color(color));
}

/** Boards across the pier, a little different from each other, whose gaps vanish in the distance. */
function createPlankMaterial(axis: Vector2): MeshBasicMaterial {
  const material = new MeshBasicMaterial({ vertexColors: true, toneMapped: false });

  material.onBeforeCompile = (shader) => {
    shader.uniforms.axis = { value: axis };

    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 place;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nplace = (modelMatrix * vec4(transformed, 1.0)).xz;");

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `
          #include <common>
          uniform vec2 axis;
          varying vec2 place;

          float boardTint(float board) {
            return fract(sin(board * 91.7) * 43758.5453) - 0.5;
          }
        `,
      )
      .replace(
        "#include <color_fragment>",
        /* glsl */ `
          #include <color_fragment>
          float along = dot(place, axis) / 0.16;
          float footprint = fwidth(along);
          float board = floor(along);
          float gap = 1.0 - smoothstep(0.05, 0.05 + footprint + 0.03, min(fract(along), 1.0 - fract(along)));
          float near = 1.0 - smoothstep(0.25, 0.9, footprint);
          diffuseColor.rgb *= 1.0 + (boardTint(board) * 0.14 - gap * 0.45) * near;
          // Groups of boards that were replaced at some time.
          diffuseColor.rgb *= 1.0 + boardTint(floor(along / 23.0) + 0.5) * 0.07;
        `,
      );
  };

  material.customProgramCacheKey = () => "planks";

  return material;
}

/** White wooden bench as they stand on the pier, 1.9 m long. */
function createWhiteBench(): PropModel {
  return {
    geometry: join([
      ...[-0.13, 0.03, 0.19].map((z) => box([1.9, 0.05, 0.14], WHITE, [0, 0.42, z])),
      ...[0.62, 0.8].map((y) => box([1.9, 0.12, 0.04], WHITE, [0, y, -0.25])),
      ...[-0.75, 0.75].flatMap((x) => [
        box([0.07, 0.92, 0.07], WHITE_SHADE, [x, 0, -0.23]),
        box([0.07, 0.42, 0.07], WHITE_SHADE, [x, 0, 0.18]),
      ]),
    ]),
    collision: join([box([1.9, 0.47, 0.52], WHITE, [0, 0, 0.02]), box([1.9, 0.92, 0.08], WHITE, [0, 0, -0.25])]),
  };
}

/** White post with two globes. */
function createPierLamp(): PropModel {
  const height = 3.7;

  return {
    geometry: join([
      turnedShape([[0.15, 0], [0.15, 0.3], [0.08, 0.42], [0.055, height - 0.4], [0.07, height]], WHITE, 10),
      ...[-1, 1].flatMap((side) => [
        limb([0, height - 0.55, 0], [side * 0.42, height - 0.35, 0], 0.028, WHITE, 6),
        ball(0.17, GLASS, [side * 0.46, height - 0.12, 0]),
        column({ bottom: 0.07, height: 0.05, sides: 8 }, IRON, [side * 0.46, height - 0.32, 0]),
      ]),
    ]),
    collision: join([column({ bottom: 0.08, height, sides: 5 }, WHITE), box([1.2, 0.3, 0.3], WHITE, [0, height - 0.3, 0])]),
  };
}

/** Ring that is thrown to somebody in the water, on a white board at the railing. */
function createLifebuoy(): PropModel {
  const buoy = ring(0.27, 0.07, "#ef5b3c", 20).translate(0, 0.72, 0.09);

  const bands = [0, 1, 2, 3].map((i) => {
    const angle = (i / 4) * Math.PI * 2 + Math.PI / 4;

    return ball(0.085, WHITE, [Math.cos(angle) * 0.27, 0.72 + Math.sin(angle) * 0.27, 0.09], [1, 1, 0.95]);
  });

  return { geometry: join([box([0.7, 0.8, 0.05], WHITE_SHADE, [0, 0.35, 0]), buoy, ...bands]), collision: box([0.7, 1.15, 0.16], WHITE) };
}

/** Posts and rails along one side, seen from its beginning; the rails run along x. */
function createRailing(length: number): { geometry: BufferGeometry; collision: BufferGeometry } {
  const { height, post } = RAILING;
  const fields = Math.max(1, Math.round(length / post));
  const width = length / fields;

  const parts = Array.from({ length: fields + 1 }, (_, i) => box([0.09, height, 0.09], WHITE, [i * width, 0, 0]));

  for (let i = 0; i < fields; i++) {
    // Crossed bars between the posts.
    const [from, to] = [i * width + 0.05, (i + 1) * width - 0.05];
    parts.push(limb([from, 0.16, 0], [to, height - 0.16, 0], 0.022, WHITE_SHADE, 4), limb([from, height - 0.16, 0], [to, 0.16, 0], 0.022, WHITE_SHADE, 4));
  }

  parts.push(box([length, 0.07, 0.13], WHITE, [length / 2, height, 0]), box([length, 0.05, 0.06], WHITE, [length / 2, 0.1, 0]));

  return { geometry: join(parts), collision: box([length, height + 0.07, 0.13], WHITE, [length / 2, 0, 0]) };
}

/** Benches, lamps and the like; everything that repeats. */
class Fittings extends PropSet {
  constructor(sets: [PropModel, Instance[]][]) {
    super();

    for (const [model, instances] of sets) {
      if (instances.length > 0) {
        this.add(model, instances);
      }
    }
  }
}

/** Wooden pier on piles: one can walk on it, sit on its railings and fly below. */
export class WoodenPier implements Landmark {
  readonly group = new Group();
  /** Straight way below the deck between the piles, from the beach to the end of the pier. */
  readonly lane: { from: Point; to: Point };
  /** Where the piles stand that can be flown around. */
  readonly piles: Point[] = [];
  private readonly outline: Point[];
  private readonly axis: Vector2;
  /** Where rows and gaps between piles are counted from. */
  private readonly start = { along: 0, across: 0 };
  private readonly deck: BufferGeometry;
  private readonly solid: BufferGeometry[] = [];
  private readonly fittings: Fittings;

  /** Benches and lamps leave room around the places in `taken`. */
  constructor(pier: Pier, shore: Shore, taken: readonly { x: number; z: number }[] = []) {
    const { outline, deck, open = [] } = pier;
    const axis = axisOf(outline);
    this.outline = outline;
    this.axis = axis;
    const frame: BufferGeometry[] = [plate([...outline].reverse(), deck - DECK, TIMBER_DARK)];
    const railings: BufferGeometry[] = [];
    this.deck = plate(outline, deck, PLANKS);
    // The outline may run either way around; the deck has to look up and its lower side down.
    lookUp(this.deck, 1);
    lookUp(frame[0], -1);

    const benches: Instance[] = [];
    const lamps: Instance[] = [];
    const buoys: Instance[] = [];
    let walked = 0;

    for (const [i, [ax, az]] of outline.entries()) {
      const [bx, bz] = outline[(i + 1) % outline.length];
      const length = Math.hypot(bx - ax, bz - az);
      const [dx, dz] = [(bx - ax) / length, (bz - az) / length];
      const yaw = Math.atan2(-dz, dx);
      const [mx, mz] = [(ax + bx) / 2, (az + bz) / 2];
      // Towards the middle of the deck.
      const side = isWithin([mx - dz * 0.3, mz + dx * 0.3], outline) ? 1 : -1;
      const inwards = (distance: number): Point => [-dz * side * distance, dx * side * distance];
      const isOnLand = shore.offshoreAt(mx, mz) < OPEN_FROM;
      const at = (geometry: BufferGeometry, y: number, inset: number) => {
        const [ix, iz] = inwards(inset);

        return geometry.rotateY(yaw).translate(ax + ix, y, az + iz);
      };

      const skirt = isOnLand ? deck - shore.level : DECK + 0.05;
      const board = (color: string) => at(box([length, skirt, 0.1], color, [length / 2, 0, 0]), deck - skirt + 0.02, 0.05);
      frame.push(board(WHITE_SHADE));
      this.solid.push(board(WHITE_SHADE));

      if (open.includes(i)) {
        continue;
      }

      const railing = createRailing(length);
      railings.push(at(railing.geometry, deck, RAILING.inset));
      this.solid.push(at(railing.collision, deck, RAILING.inset));

      // Things along the railing, counted over all sides so that they do not begin anew at every corner.
      for (let along = BENCH_EVERY - (walked % BENCH_EVERY); along < length - 1.2; along += BENCH_EVERY) {
        const count = Math.round((walked + along) / BENCH_EVERY);
        const [ix, iz] = inwards(0.62);
        const place = { x: ax + dx * along + ix, y: deck, z: az + dz * along + iz };

        if (along > 1.2) {
          // Benches face the middle of the pier.
          benches.push({ at: place, yaw: Math.atan2(-dz * side, dx * side) });
        }

        const beside = along + BENCH_EVERY / 2;

        if (beside < length - 0.5) {
          const [jx, jz] = inwards(count % 2 === 0 ? 0.4 : 0.26);
          const spot = { x: ax + dx * beside + jx, y: deck, z: az + dz * beside + jz };

          if (count % Math.round(LAMP_EVERY / BENCH_EVERY) === 0) {
            lamps.push({ at: spot, yaw });
          } else if (count % 6 === 1) {
            buoys.push({ at: spot, yaw: Math.atan2(-dz * side, dx * side) });
          }
        }
      }

      walked += length;
    }

    this.lane = this.placePiles(outline, axis, deck, shore, frame);
    const toon = createPlankMaterial(axis);
    this.group.add(new Mesh(this.deck, toon));
    const free = (items: Instance[]) => items.filter(({ at }) => taken.every(({ x, z }) => Math.hypot(at.x - x, at.z - z) > ELBOW_ROOM));
    this.fittings = new Fittings([[createWhiteBench(), free(benches)], [createPierLamp(), free(lamps)], [createLifebuoy(), free(buoys)]]);
    this.group.add(this.fittings.group, new Structure(join(frame), join(railings)).group);
  }

  update(viewpoint: Vector3, reach: PropReach): void {
    this.fittings.update(viewpoint, reach);
  }

  addTo(collider: Collider): void {
    collider.addGeometry(bare(this.deck), undefined, "ground");
    collider.addGeometry(bare(join(this.solid)), undefined, "prop");
    this.fittings.addTo(collider);
  }

  /** Between which rows of piles a place below the deck lies, and between which piles of a row; null beside the pier. */
  below(x: number, z: number): { row: number; gap: number } | null {
    if (!isWithin([x, z], this.outline)) {
      return null;
    }

    const { axis, start } = this;

    return {
      row: Math.floor((x * axis.x + z * axis.y - start.along) / PILES.row),
      gap: Math.floor((z * axis.x - x * axis.y - start.across) / PILES.across),
    };
  }

  /** -1 or 1 for the two sides of the pier. */
  sideOf(x: number, z: number): number {
    const { from: [ax, az], to: [bx, bz] } = this.lane;

    return Math.sign((bx - ax) * (z - az) - (bz - az) * (x - ax)) || 1;
  }

  private placePiles(outline: Point[], axis: Vector2, deck: number, shore: Shore, frame: BufferGeometry[]): WoodenPier["lane"] {
    const along = outline.map(([x, z]) => x * axis.x + z * axis.y);
    const across = outline.map(([x, z]) => z * axis.x - x * axis.y);
    const { row, across: gap, radius } = PILES;
    const start = Math.min(...across) + gap / 2;
    this.start.along = Math.min(...along) + row / 2;
    this.start.across = start;
    const rows: { along: number; middle: number }[] = [];
    const onMap = (a: number, c: number): Point => [a * axis.x - c * axis.y, a * axis.y + c * axis.x];

    for (let a = Math.min(...along) + row / 2; a < Math.max(...along); a += row) {
      const found: number[] = [];

      for (let c = start; c < Math.max(...across); c += gap) {
        const point = onMap(a, c);

        if (isWithin(point, outline) && shore.offshoreAt(...point) > OPEN_FROM) {
          found.push(c);
        }
      }

      for (const [x, z] of found.map((c) => onMap(a, c))) {
        const pile = () => column({ bottom: radius * 1.1, top: radius, height: deck - DECK - SEABED, sides: 7 }, TIMBER, [x, SEABED, z]);
        frame.push(pile());
        this.solid.push(pile());
        this.piles.push([x, z]);
      }

      if (found.length > 1) {
        const [[ax, az], [bx, bz]] = [found[0], found.at(-1)!].map((c) => onMap(a, c));
        const y = deck - DECK - 0.16;
        frame.push(limb([ax, y, az], [bx, y, bz], 0.13, TIMBER_DARK, 6));
        rows.push({ along: a, middle: (found[0] + found.at(-1)!) / 2 });
      }
    }

    // Between the two piles closest to the middle of most rows.
    const middle = rows.map((item) => item.middle).sort((a, b) => a - b)[rows.length >> 1] ?? start;
    const lane = start + (Math.floor((middle - start) / gap) + 0.5) * gap;

    return { from: onMap(rows[0]?.along ?? 0, lane), to: onMap(rows.at(-1)?.along ?? 0, lane) };
  }
}

/** Two merged models that never move: what carries the deck, and the railings. */
class Structure extends PropSet {
  constructor(frame: BufferGeometry, railings: BufferGeometry) {
    super();
    const origin = { at: { x: 0, y: 0, z: 0 } };
    this.add({ geometry: frame }, [origin]);
    this.add({ geometry: railings }, [origin]);
  }
}

function bare(geometry: BufferGeometry): BufferGeometry {
  const copy = geometry.clone();

  for (const name of ["color", "normal", "uv"]) {
    copy.deleteAttribute(name);
  }

  return copy;
}

/** Turns the triangles of a flat plate so that it is seen from above (1) or from below (-1). */
function lookUp(geometry: BufferGeometry, direction: 1 | -1): void {
  const { index, attributes: { normal, position } } = geometry;
  const [a, b, c] = [0, 1, 2].map((k) => index!.getX(k));
  const [ux, uz] = [position.getX(b) - position.getX(a), position.getZ(b) - position.getZ(a)];
  const [vx, vz] = [position.getX(c) - position.getX(a), position.getZ(c) - position.getZ(a)];

  if (Math.sign(uz * vx - ux * vz) !== direction) {
    for (let i = 0; i < index!.count; i += 3) {
      const second = index!.getX(i + 1);
      index!.setX(i + 1, index!.getX(i + 2));
      index!.setX(i + 2, second);
    }
  }

  for (let i = 0; i < normal.count; i++) {
    normal.setXYZ(i, 0, direction, 0);
  }
}
