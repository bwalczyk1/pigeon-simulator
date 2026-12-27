import { type BufferGeometry, Color, DataTexture, DoubleSide, Group, Mesh, SRGBColorSpace, type Vector3 } from "three";
import type { Collider } from "../world/collider.ts";
import { LAMP_COLOR, type LightSource } from "../world/lamp-lights.ts";
import { createMapMaterial } from "../world/map-material.ts";
import type { Opening } from "../world/opening.ts";
import { createPavingMaterial, NO_SHADOWS, STREET_SLAB } from "../world/paving-material.ts";
import { SHADE } from "../world/shade.ts";
import type { Roofed } from "../world/snowfall.ts";
import { join, randomFrom, type Vector } from "./parts.ts";
import { type LightAt, Shell } from "./shell.ts";

/**
 * Streets that lead through buildings, which the scan closed. Everything is given in metres along the way and to the
 * right of it, counted from its middle; heights are those of the map.
 */
interface Site {
  middle: { x: number; z: number };
  /** Direction of the way, turned from the east to the south. */
  angle: number;
  /** Metres by which the fronts lie further back for every metre to the right. */
  skew: number;
}

/** Shape of an arch: `at` is its middle, `spring` the height where it begins and `rise` what its top is above that. */
interface Arch {
  at: number;
  halfWidth: number;
  spring: number;
  rise: number;
  isPointed?: boolean;
}

type Outline = [side: number, height: number][];

const ARCH_STEPS = 14;
/** The same for an arch whose single bricks can be seen. */
const BRICK_STEPS = 40;
/** Faces of an upright side below the arch. */
const FOOT_STEPS = 4;

/** From the left foot over the arch to the right one. */
function outlineOf({ at, halfWidth, spring, rise, isPointed = false }: Arch, foot: number, steps = ARCH_STEPS): Outline {
  const side = (sign: -1 | 1): Outline =>
    Array.from({ length: FOOT_STEPS }, (_, i) => [at + sign * halfWidth, foot + ((spring - foot) * i) / FOOT_STEPS]);

  const arch = Array.from({ length: steps + 1 }, (_, i): [number, number] => {
    const share = -Math.cos((i / steps) * Math.PI);
    // A pointed arch is made of two arcs, each around the foot of the other one.
    const height = isPointed ? Math.sqrt((4 - (1 + Math.abs(share)) ** 2) / 3) : Math.sqrt(Math.max(0, 1 - share ** 2));

    return [at + share * halfWidth, spring + rise * height];
  });

  return [...side(-1), ...arch, ...side(1).reverse()];
}

const widened = (arch: Arch, by: number): Arch => ({ ...arch, halfWidth: arch.halfWidth + by, rise: arch.rise + by });

const isArch = (index: number, steps = ARCH_STEPS) => index > FOOT_STEPS && index <= FOOT_STEPS + steps;

type Paint = (index: number, ring: number) => Color;

/** Builds the walls of one way. */
class Masonry {
  /** What one can bump into. */
  readonly shell: Shell;
  /** Bricks, stones and windows drawn onto it. */
  readonly details: Shell;
  private readonly site: Site;
  private readonly random = randomFrom(7);

  constructor(site: Site, light: LightAt) {
    this.site = site;
    this.shell = new Shell(light);
    this.details = new Shell(light);
  }

  /** A place in a plane across the way. */
  place(plane: number, [side, height]: [number, number]): Vector {
    return [plane - this.site.skew * side, height, side];
  }

  /** Walls and vault between two planes. */
  lining(outline: Outline, from: number, to: number, paint: Paint): void {
    const rings = Math.max(1, Math.round(Math.abs(to - from) / 0.8));

    for (let ring = 0; ring < rings; ring++) {
      const [near, far] = [ring, ring + 1].map((index) => from + ((to - from) * index) / rings);

      for (let i = 1; i < outline.length; i++) {
        const [a, b] = [outline[i - 1], outline[i]];

        this.shell.quad(
          [this.place(near, a), this.place(near, b), this.place(far, b), this.place(far, a)],
          [0, a[0] - b[0], b[1] - a[1]],
          paint(i, ring),
        );
      }
    }
  }

  /** Face between two outlines that looks along the way, with a rim that reaches back by `depth`. */
  frame(inner: Outline, outer: Outline, plane: number, facing: -1 | 1, depth: number, paint: Paint): void {
    for (let i = 1; i < inner.length; i++) {
      const [a, b, c, d] = [inner[i - 1], inner[i], outer[i], outer[i - 1]];
      const back = plane - facing * depth;
      const color = paint(i, 0);
      this.shell.quad([this.place(plane, a), this.place(plane, b), this.place(plane, c), this.place(plane, d)], [facing, 0, 0], color);

      if (depth > 0) {
        const outwards: Vector = [0, c[0] - d[0], d[1] - c[1]];
        this.shell.quad([this.place(plane, d), this.place(plane, c), this.place(back, c), this.place(back, d)], outwards, color);
      }
    }
  }

  /** Upright rectangle across the way, with an arch in it if there is one. */
  front(plane: number, [left, right]: [number, number], [bottom, top]: [number, number], facing: -1 | 1, color: Color, arch?: Arch): void {
    const [ax, , az] = this.place(plane, [left, 0]);
    const [bx, , bz] = this.place(plane, [right, 0]);
    const stretch = Math.hypot(1, this.site.skew);

    this.shell.wall(
      [[ax, az], [bx, bz]],
      [facing, 0, 0],
      [() => bottom, () => top],
      arch ? [{ ...arch, at: (arch.at - left) * stretch, halfWidth: arch.halfWidth * stretch }] : [],
      color,
    );
  }

  /** Beam in front of a wall. */
  ledge(plane: number, [left, right]: [number, number], [bottom, top]: [number, number], facing: -1 | 1, color: Color): void {
    const [near, far] = [plane + facing * 0.16, plane];
    const corners = (at: number, height: number): [Vector, Vector] => [this.place(at, [left, height]), this.place(at, [right, height])];

    for (const [[from, low], [to, high], normal] of [
      [[near, bottom], [near, top], [facing, 0, 0]],
      [[near, top], [far, top], [0, 1, 0]],
      [[near, bottom], [far, bottom], [0, -1, 0]],
    ] as [[number, number], [number, number], Vector][]) {
      const [a, b] = corners(from, low);
      const [c, d] = corners(to, high);
      this.shell.quad([a, b, d, c], normal, color);
    }
  }

  /** Single stones that differ from the rest of a wall across the way; `isFree` tells where there is wall. */
  stonesOnFront(
    plane: number,
    [left, right]: [number, number],
    [bottom, top]: [number, number],
    facing: -1 | 1,
    { count, size, colors, isFree }: { count: number; size: [number, number]; colors: Color[]; isFree: (side: number, height: number) => boolean },
  ): void {
    for (let i = 0; i < count; i++) {
      const side = left + this.random() * (right - left);
      const height = bottom + Math.floor((this.random() * (top - bottom)) / (size[1] * 1.6)) * size[1] * 1.6;
      const color = colors[i % colors.length];
      const width = size[0] * (0.7 + this.random() * 0.5);

      if (!isFree(side, height) || !isFree(side + width, height + size[1])) {
        continue;
      }

      const at = plane + facing * 0.015;
      const corner = (across: number, up: number) => this.place(at, [side + across, height + up]);
      this.details.quad([corner(0, 0), corner(width, 0), corner(width, size[1]), corner(0, size[1])], [facing, 0, 0], color);
    }
  }

  /** The same for walls and vault along the way. */
  stonesOnLining(
    outline: Outline,
    [from, to]: [number, number],
    { count, size, colors, only }: { count: number; size: [number, number]; colors: Color[]; only: (index: number) => boolean },
  ): void {
    for (let i = 0; i < count; i++) {
      const index = 1 + Math.floor(this.random() * (outline.length - 1));
      const start = from + this.random() * (to - from - size[0]);
      const [a, b] = [outline[index - 1], outline[index]];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const share = Math.min(1, size[1] / length);
      const first = this.random() * (1 - share);

      if (!only(index)) {
        continue;
      }

      const inwards = [(b[1] - a[1]) / length, (a[0] - b[0]) / length].map((part) => part * 0.015);
      const at = (part: number): [number, number] => [a[0] + (b[0] - a[0]) * part + inwards[0], a[1] + (b[1] - a[1]) * part + inwards[1]];
      const [low, high] = [at(first), at(first + share)];

      this.details.quad(
        [this.place(start, low), this.place(start + size[0], low), this.place(start + size[0], high), this.place(start, high)],
        [0, a[0] - b[0], b[1] - a[1]],
        colors[i % colors.length],
      );
    }
  }

  /** Two narrow windows with pointed tops next to each other. */
  windows(plane: number, side: number, bottom: number, facing: -1 | 1): void {
    const pane = (arch: Arch, base: number, distance: number, color: Color) => {
      const top = outlineOf(arch, base).filter((_, i) => i >= FOOT_STEPS && i <= FOOT_STEPS + ARCH_STEPS);

      for (let i = 1; i < top.length; i++) {
        const at = plane + facing * distance;
        const [a, b] = [top[i - 1], top[i]];
        this.details.quad([this.place(at, [a[0], base]), this.place(at, [b[0], base]), this.place(at, b), this.place(at, a)], [facing, 0, 0], color);
      }
    };

    for (const at of [side - 0.29, side + 0.29]) {
      const arch = { at, halfWidth: 0.2, spring: bottom + 0.62, rise: 0.36, isPointed: true };
      pane(widened(arch, 0.09), bottom - 0.08, 0.03, SANDSTONE[0]);
      pane(arch, bottom, 0.05, GLASS);
    }
  }
}

const BRICK = [new Color("#94655a"), new Color("#a27265"), new Color("#7e5249")];
const VOUSSOIRS = [new Color("#bb7d62"), new Color("#a5674f")];
const RUBBLE = [new Color("#cfc3ab"), new Color("#ded4bf"), new Color("#b3a78f")];
const SANDSTONE = [new Color("#d9c6a0"), new Color("#c4ad84")];
/** Walls in the shade of a narrow street. */
const SHADY_STONE = [new Color("#b4b9ba"), new Color("#c8ccc9"), new Color("#9ca2a4")];
const SHADY_PLASTER = new Color("#7d849b");
const PLINTH = new Color("#676b7b");
const GLASS = new Color("#26242e");

interface Daylight {
  /** Metres from an end at which it is half as bright. */
  reach: number;
  /** Brightness of the fronts and of the inside, as shares of the usual shade. */
  front: number;
  inside: number;
  isSunny?: (side: number, height: number, facing: number) => boolean;
}

/** Light that falls in at both ends and gets weaker towards the middle. */
function daylightBetween(from: number, to: number, { reach, front, inside, isSunny = () => false }: Daylight): LightAt {
  const strength = (distance: number) => reach ** 2 / (reach ** 2 + Math.max(0, distance) ** 2);

  return ({ x, y, z }, normal) => {
    if (Math.abs(normal.x) > 0.5 && (x < from + 0.5 || x > to - 0.5)) {
      return isSunny(z, y, normal.x) ? new Color(1, 1, 1) : SHADE.clone().multiplyScalar(front);
    }

    // One side is a little brighter than the other, so that the edges can be seen.
    const facing = Math.abs(normal.z) > 0.5 ? 0.9 + 0.12 * Math.sign(normal.z) : 0.8;
    const share = 0.3 + 0.7 * Math.max(strength(x - from), strength(to - x));

    return SHADE.clone().multiplyScalar(inside * share * facing);
  };
}

/** Floor of the way: its extent along and across it, its height, which slopes, and the colour of the paving outside. */
interface Floor {
  along: [number, number];
  across: [number, number];
  height: (along: number, across: number) => number;
}

function createFloor({ skew }: Site, { along, across, height }: Floor): BufferGeometry {
  const shell = new Shell(() => new Color());

  const place = (x: number, side: number): Vector => [x - skew * side, height(x - skew * side, side), side];

  shell.quad(
    [place(along[0], across[0]), place(along[0], across[1]), place(along[1], across[1]), place(along[1], across[0])],
    [0, 1, 0],
    new Color(),
  );

  const floor = shell.build();
  floor.deleteAttribute("color");

  return floor;
}

/** Paving that continues that of the streets, without a photograph. */
function createFloorMaterial(color: string, angle: number) {
  const { r, g, b } = new Color(color).convertLinearToSRGB();
  const map = new DataTexture(Uint8Array.from([r, g, b, 1], (part) => Math.round(part * 255)), 1, 1);
  map.colorSpace = SRGBColorSpace;
  map.needsUpdate = true;
  const bounds = { minX: 0, maxX: 1, minZ: 0, maxZ: 1 };

  return createPavingMaterial({ bounds, angle, slab: STREET_SLAB, isSheltered: true }, map, { value: NO_SHADOWS });
}

/** What is left of a wall once an arch is taken out of it. */
const beside = (arch: Arch, [left, right]: [number, number], [bottom, top]: [number, number], margin: number) => (side: number, height: number) => {
  const { at, halfWidth, spring, rise } = widened(arch, margin);
  const share = (side - at) / halfWidth;

  return side > left && side < right && height > bottom && height < top
    && (Math.abs(share) >= 1 || height > spring + rise * Math.sqrt(1 - share ** 2));
};

interface Passage {
  site: Site;
  openings: Opening[];
  /** Under the open sky, under the building, and what people walk on with the colour of the paving outside. */
  outside: BufferGeometry[];
  inside: BufferGeometry[];
  floor: BufferGeometry;
  floorColor: string;
  /** What one can bump into. */
  solid: BufferGeometry[];
  roof: Roofed;
  lights: LightSource[];
}

/** From the coordinates of a way to those of the map. */
const onMap = ({ middle, angle }: Site, along: number, across: number) => ({
  x: middle.x + along * Math.cos(angle) - across * Math.sin(angle),
  z: middle.z + along * Math.sin(angle) + across * Math.cos(angle),
});

/** Wider than the way, so that no splinter of the scan is left at its edges. */
const MARGIN = 0.12;

/** Takes everything below an arch, or below a flat top when `rise` is 0, out of the scan. */
function openingAt(site: Site, [from, to]: [number, number], { at, halfWidth, spring, rise }: Arch): Opening {
  // The ends are measured in the middle of the opening.
  const shift = site.skew * at;

  return { from: onMap(site, from - shift, at), to: onMap(site, to - shift, at), halfWidth, spring, rise, skew: site.skew };
}

const lampsAt = (site: Site, places: number[], reach: number): LightSource[] =>
  places.map((along) => ({ ...onMap(site, along, 0), reach, color: LAMP_COLOR }));

/**
 * St. Florian's Gate, from Floriańska street in the south to the Barbican in the north: a wide brick arch on stone
 * pillars that carries the balcony, and behind it the pointed way through the tower.
 */
function createFlorianGate(): Passage {
  const site: Site = { middle: { x: 288.25, z: -360.75 }, angle: Math.atan2(-9.7, 2.5), skew: 0 };
  const [south, niche, north] = [-3.95, -1.3, 7.2];
  const foot = 4.2;
  const porch: Arch = { at: 0, halfWidth: 2.35, spring: 7.4, rise: 1.4 };
  const way: Arch = { at: 0, halfWidth: 1.9, spring: 6.3, rise: 2.05, isPointed: true };
  const [wide, narrow] = [outlineOf(porch, foot), outlineOf(way, foot)];


  const light = daylightBetween(south, north, {
    reach: 3.6,
    front: 0.3,
    inside: 0.6,
    // The house on the corner shades the eastern half of the gate.
    isSunny: (side, height, facing) => facing < 0 && side < 0.15 && height > foot - 1,
  });

  const inside = new Masonry(site, light);
  const outside = new Masonry(site, light);
  const blocks = (colors: Color[]): Paint => (i) => colors[i % colors.length];

  inside.lining(wide, south, niche, (i, ring) => (isArch(i) ? BRICK[(i + ring) % 2] : RUBBLE[0]));
  inside.stonesOnLining(wide, [south, niche], { count: 130, size: [0.3, 0.2], colors: [RUBBLE[1], RUBBLE[2]], only: (i) => !isArch(i) });
  inside.frame(narrow, wide, niche, -1, 0, () => RUBBLE[0]);
  inside.frame(narrow, outlineOf(widened(way, 0.34), foot), niche - 0.12, -1, 0.12, blocks(SANDSTONE));
  inside.lining(narrow, niche - 0.12, north, () => RUBBLE[0]);
  inside.stonesOnLining(narrow, [niche, north], { count: 320, size: [0.36, 0.22], colors: [RUBBLE[1], RUBBLE[2]], only: () => true });


  // Bricks are thinner than blocks of stone.
  const [edge, rim] = [porch, widened(porch, 0.46)].map((arch) => outlineOf(arch, foot, BRICK_STEPS));
  outside.frame(edge, rim, south, -1, 0.6, (i) => (isArch(i, BRICK_STEPS) ? VOUSSOIRS : SANDSTONE)[i % 2]);
  const portal: Arch = { at: 0, halfWidth: 2.95, spring: 7.3, rise: 2 };
  outside.frame(narrow, outlineOf(portal, foot), north, 1, 1.3, () => SHADY_STONE[0]);

  outside.stonesOnFront(north, [-2.9, 2.9], [foot + 0.3, 9], 1, {
    count: 260,
    size: [0.42, 0.24],
    colors: [SHADY_STONE[1], SHADY_STONE[2]],
    isFree: (side, height) =>
      beside(way, [-2.9, 2.9], [foot, 9], 0.34)(side, height) && !beside(portal, [-3, 3], [foot, 10], -0.1)(side, height),
  });

  outside.frame(narrow, outlineOf(widened(way, 0.32), foot), north + 0.1, 1, 0.1, blocks(SANDSTONE));

  const floor = createFloor(site, { along: [-4.9, 5.1], across: [-2.5, 2.5], height: () => 4.39 });

  return {
    site,
    openings: [
      openingAt(site, [-5, 8.4], widened(porch, MARGIN)),
      // Melted people on the ground in the north, but not the tree above them.
      openingAt(site, [8.3, 11], { at: 0, halfWidth: 2.2, spring: 5.6, rise: 0 }),
    ],
    outside: [outside.shell.build(), outside.details.build()],
    inside: [inside.shell.build(), inside.details.build()],
    floor,
    floorColor: "#4a4d5a",
    solid: [inside.shell.build(), outside.shell.build()],
    roof: { ...onMap(site, (south + north) / 2, 0), width: north - south, length: 5, angle: site.angle, height: 9 },
    lights: lampsAt(site, [-5, 1.6, 8.2], 8),
  };
}

/**
 * The bridge over Pijarska street between the Czartoryski Palace in the south and the arsenal in the north. The scan
 * filled the narrow street in front of it, so a part of the wall in the north is new as well.
 */
function createCzartoryskiBridge(): Passage {
  const site: Site = { middle: { x: 215.55, z: -356.3 }, angle: Math.atan2(-0.4, 4.3), skew: 0.19 };
  const [west, east] = [-2.2, 2.25];
  const foot = 4.2;
  const arch: Arch = { at: 0.35, halfWidth: 3.25, spring: 7.7, rise: 1.9 };
  const round = outlineOf(arch, foot);

  const light = daylightBetween(west, east, { reach: 3.2, front: 0.74, inside: 0.66 });
  const inside = new Masonry(site, light);
  const outside = new Masonry(site, light);

  inside.lining(round, west, east, (i, ring) => BRICK[(i + ring) % 2]);
  inside.stonesOnLining(round, [west, east], { count: 170, size: [0.34, 0.12], colors: [BRICK[2], BRICK[1]], only: () => true });

  for (const { plane, facing, extent, infill } of [
    { plane: west, facing: -1, extent: [-3.5, 4.1], infill: 13.05 },
    { plane: east, facing: 1, extent: [-3.1, 5.2], infill: 13.3 },
  ] as { plane: number; facing: -1 | 1; extent: [number, number]; infill: number }[]) {
    const ledge = 10.5;
    outside.front(plane, extent, [foot, ledge], facing, BRICK[0], arch);
    // Above the ledge the scan has the front, except where it was filled on one side.
    outside.front(plane, [extent[0], -0.5], [ledge, infill], facing, BRICK[0]);
    outside.front(plane, [-0.5, extent[1]], [ledge, 11.2], facing, BRICK[0]);
    const [edge, rim] = [arch, widened(arch, 0.42)].map((shape) => outlineOf(shape, foot, BRICK_STEPS));
    outside.frame(edge, rim, plane + facing * 0.1, facing, 0.1, (i) => VOUSSOIRS[i % 2]);
    outside.ledge(plane, extent, [ledge - 0.12, ledge + 0.14], facing, SANDSTONE[1]);
    outside.windows(plane, -1.75, 11.35, facing);

    outside.stonesOnFront(plane, extent, [foot + 0.4, ledge - 0.2], facing, {
      count: 260,
      size: [0.34, 0.12],
      colors: [BRICK[1], BRICK[2]],
      isFree: beside(arch, extent, [foot, ledge - 0.15], 0.5),
    });
  }

  // The house next to it does not quite reach the bridge.
  outside.front(east - 0.4, [2.9, 5.2], [10.4, 13.6], 1, BRICK[0]);

  /** Upright wall along the street in the north, with a strip on top that closes the gap to the scan. */
  const wall = (from: [number, number], to: [number, number], top: number, color: Color) => {
    outside.shell.wall([from, to], [0, 0, 1], [() => foot, () => top], [], color);
    outside.shell.quad([[from[0], top, from[1]], [to[0], top, to[1]], [to[0], top, -4], [from[0], top, -4]], [0, 1, 0], color);

    /** Rectangle on this wall, between two shares of its length. */
    return ([start, end]: [number, number], [low, high]: [number, number], paint: Color, distance: number) => {
      const place = (share: number, height: number): Vector => [
        from[0] + (to[0] - from[0]) * share,
        height,
        from[1] + (to[1] - from[1]) * share + distance,
      ];

      outside.details.quad([place(start, low), place(end, low), place(end, high), place(start, high)], [0, 0, 1], paint);
    };
  };

  // Plastered between pillars and a frieze of bricks, like the rest of the house.
  const draw = wall([-8.9, -1.95], [west + 0.19 * 3.45, -3.45], 13.05, SHADY_PLASTER);
  draw([0, 1], [foot, 5.3], PLINTH, 0.03);
  draw([0, 1], [12.35, 13.05], BRICK[0], 0.03);

  for (const start of [0.02, 0.47, 0.92]) {
    draw([start, start + 0.07], [5.3, 12.35], BRICK[0], 0.04);
  }

  wall([east + 0.19 * 3.05, -3.05], [5.8, -3], 13.6, BRICK[0]);

  const floor = createFloor(
    site,
    { along: [-2.9, 2.6], across: [-3.1, 3.8], height: (along, across) => 4.572 + 0.02 * along - 0.0155 * across },
  );

  return {
    site,
    openings: [
      openingAt(site, [west + 0.05, east - 0.05], widened(arch, MARGIN)),
      openingAt(site, [-9, west + 0.05], { at: -0.15, halfWidth: 3.45, spring: 13, rise: 0 }),
      openingAt(site, [-3.9, west + 0.05], { at: -2.8, halfWidth: 1, spring: 14.2, rise: 0 }),
      openingAt(site, [east - 0.05, 5.2], { at: 0.15, halfWidth: 3.15, spring: 13.55, rise: 0 }),
    ],
    outside: [outside.shell.build(), outside.details.build()],
    inside: [inside.shell.build(), inside.details.build()],
    floor,
    floorColor: "#3a3947",
    solid: [inside.shell.build(), outside.shell.build()],
    roof: { ...onMap(site, 0, 0.35), width: east - west, length: 6.8, angle: site.angle, height: 9.6 },
    lights: lampsAt(site, [0], 11),
  };
}

const PASSAGES = [createFlorianGate(), createCzartoryskiBridge()];

export const PASSAGE_OPENINGS: Opening[] = PASSAGES.flatMap(({ openings }) => openings);

/** Gates and arches over streets that can be walked and flown through. */
export class Passages {
  readonly group = new Group();
  readonly roofs = PASSAGES.map(({ roof }) => roof);
  readonly lights = PASSAGES.flatMap(({ lights }) => lights);
  private readonly parts: { passage: Passage; group: Group }[];

  /** `pavingAngle` is the direction of the slabs in the streets. */
  constructor(pavingAngle: number) {
    const open = createMapMaterial({ vertexColors: true, side: DoubleSide });
    const sheltered = createMapMaterial({ vertexColors: true, side: DoubleSide }, { isSheltered: true });

    this.parts = PASSAGES.map((passage) => {
      const { middle, angle } = passage.site;
      const group = new Group();
      group.add(
        new Mesh(join(passage.outside), open),
        new Mesh(join(passage.inside), sheltered),
        new Mesh(passage.floor, createFloorMaterial(passage.floorColor, pavingAngle)),
      );

      group.position.set(middle.x, 0, middle.z);
      group.rotation.y = -angle;
      group.updateMatrixWorld();

      return { passage, group };
    });

    this.group.add(...this.parts.map(({ group }) => group));
  }

  addTo(collider: Collider): void {
    for (const { passage, group } of this.parts) {
      const walls = join(passage.solid);
      walls.deleteAttribute("color");

      for (const [geometry, kind] of [[passage.floor.clone(), "ground"], [walls, "prop"]] as const) {
        collider.addGeometry(geometry.applyMatrix4(group.matrixWorld), undefined, kind);
      }
    }
  }
}

/** Places on both sides of every passage and the height at which a pigeon fits through it. */
export const passageWays = (): { from: Vector3Like; to: Vector3Like }[] =>
  PASSAGES.map(({ site, roof }) => {
    const reach = roof.width / 2 + 3;
    const { x, z } = roof;
    const [dx, dz] = [Math.cos(site.angle) * reach, Math.sin(site.angle) * reach];

    return { from: { x: x - dx, y: 6.2, z: z - dz }, to: { x: x + dx, y: 6.2, z: z + dz } };
  });

type Vector3Like = Pick<Vector3, "x" | "y" | "z">;
