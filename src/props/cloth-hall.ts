import { type BufferGeometry, Color, DoubleSide, Group, Mesh, MeshBasicMaterial, Vector3 } from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import type { Collider } from "../world/collider.ts";
import { LAMP_COLOR, type LightSource } from "../world/lamp-lights.ts";
import { createMapMaterial } from "../world/map-material.ts";
import type { Opening } from "../world/opening.ts";
import type { Place } from "../world/prop-layout.ts";
import { SHADE } from "../world/shade.ts";
import { createOutlineMaterial } from "../world/toon.ts";
import { createGoods, createHallStall, GOODS_KINDS, STALL } from "./hall-stalls.ts";
import { ball, box, column, join, limb, ring, type Vector } from "./parts.ts";
import { createOutlineGeometry } from "./prop-set.ts";
import { archHeight, illuminate, type LightAt, Shell } from "./shell.ts";

/**
 * The Cloth Hall as it is inside: a long hall with stalls and a way across it. Everything is given in metres along the
 * axes of the building, x across and z along it, counted from its middle; heights are those of the map.
 */
const CENTER = { x: -3.2, z: -13.6 };
const ANGLE = 0.495;

/** The square around it slopes a little to the south. */
const floorAt = (x: number, z: number) => 1.605 + 0.0021 * x - 0.00366 * z;

const HALL = { left: -5.4, right: 5.8, north: -50, south: 49, wall: 8.8, ridge: 11.6 };
const MIDDLE = (HALL.left + HALL.right) / 2;
const HALF_WIDTH = (HALL.right - HALL.left) / 2;

interface Gate {
  /** Side of the building, as the direction out of it. */
  out: [x: -1 | 0 | 1, z: -1 | 0 | 1];
  /** Distance of the front wall from the middle, and the middle of the arch along that wall. */
  wall: number;
  at: number;
  halfWidth: number;
  spring: number;
  rise: number;
  sunny: boolean;
}

/** The arches that lead to the hall, measured on the photographs of the fronts. */
const NORTH: Gate[] = [3.1, -2].map((at) => ({ out: [0, -1], wall: 54.1, at, halfWidth: 2.1, spring: 6, rise: 2.4, sunny: false }));
const SOUTH: Gate[] = [-2.65, 2.3].map((at) => ({ out: [0, 1], wall: 55, at, halfWidth: 2, spring: 5.6, rise: 2.1, sunny: true }));
const WEST: Gate = { out: [-1, 0], wall: 17.4, at: -0.83, halfWidth: 2.15, spring: 5.2, rise: 1.9, sunny: false };
const EAST: Gate = { out: [1, 0], wall: 18.6, at: 0.8, halfWidth: 2.15, spring: 5.2, rise: 1.9, sunny: true };
const GATES = [...NORTH, ...SOUTH, WEST, EAST];

/** The way across the hall is not quite square to it. */
const crossingAt = (x: number) => WEST.at + ((x + WEST.wall) * (EAST.at - WEST.at)) / (EAST.wall + WEST.wall);

type Spot = [x: number, z: number];

/** A place in the front wall of a gate, `outwards` metres in front of it. */
const inGate = ({ out: [x, z], wall, at }: Gate, side: number, outwards: number): Spot =>
  x === 0 ? [at + side, z * (wall + outwards)] : [x * (wall + outwards), at + side];

/** Metres that floors and openings reach out of the front walls, because the scan is uneven. */
const THRESHOLD = 1.3;
/** Width and depth of the stone frame around a gate. */
const FRAME = { width: 0.36, front: 0.35, back: 0.55 };

const BEAM_DISTANCE = 4.95;
const BEAMS = Array.from({ length: 19 }, (_, i) => HALL.north + BEAM_DISTANCE * (i + 1));
const LAMPS = BEAMS.filter((_, i) => i % 2 === 0).map((z) => new Vector3(MIDDLE, 7.1, z));

const PLASTER = new Color("#efe0c4");
const VAULT = new Color("#e6d3b1");
const RIB = new Color("#cbb48e");
const SLABS = [new Color("#c9b597"), new Color("#b7a284")];
const PLANKS = [new Color("#8c5d38"), new Color("#7d5130")];
const STONE = new Color("#dccfb8");
const OAK = "#6b4427";
const GOLD = "#e8b544";

const AMBIENT = new Color(0.52, 0.45, 0.39);
const LAMP_LIGHT = new Color(0.7, 0.52, 0.3);
const DAYLIGHT = new Color(0.42, 0.47, 0.54);

interface Source {
  at: Vector3;
  color: Color;
  /** Metres at which it is half as bright. */
  reach: number;
}

const SOURCES: Source[] = [
  ...LAMPS.map((at) => ({ at, color: LAMP_LIGHT, reach: 3.2 })),
  ...GATES.map((gate) => {
    const [x, z] = inGate(gate, 0, 0);

    return { at: new Vector3(x, 4, z), color: DAYLIGHT, reach: 4.5 };
  }),
];

/** Lamps along the hall and daylight at its gates; none of them ever moves, so the light is painted on once. */
const indoors: LightAt = (point, normal) => {
  const light = AMBIENT.clone();

  // Runs for every vertex of the hall, so it creates no objects.
  for (const { at, color, reach } of SOURCES) {
    const x = at.x - point.x;
    const y = at.y - point.y;
    const z = at.z - point.z;
    const square = x * x + y * y + z * z;
    const facing = 0.4 + 0.6 * Math.max(0, (x * normal.x + y * normal.y + z * normal.z) / Math.sqrt(square || 1));
    const strength = (facing * reach * reach) / (reach * reach + square);
    light.r += color.r * strength;
    light.g += color.g * strength;
    light.b += color.b * strength;
  }

  return light;
};

/** Outline of a gate from the left foot over the arch to the right one, as distances from its middle and heights. */
function profile({ halfWidth, spring, rise }: Pick<Gate, "halfWidth" | "spring" | "rise">, steps = 14): [side: number, height: number][] {
  const arch = Array.from({ length: steps + 1 }, (_, i): [number, number] => {
    const side = -Math.cos((i / steps) * Math.PI) * halfWidth;

    return [side, archHeight({ halfWidth, spring, rise }, side)];
  });

  // The feet reach below the floor.
  return [[-halfWidth, 1], [-halfWidth, spring / 2 + 0.8], ...arch, [halfWidth, spring / 2 + 0.8], [halfWidth, 1]];
}

/** Where the way from a gate ends in the hall, as a function of the distance from the middle of the way. */
function innerEnd({ out: [x, z], at }: Gate): (side: number) => Spot {
  if (x === 0) {
    return (side) => [at + side, z < 0 ? HALL.north : HALL.south];
  }

  const wall = x < 0 ? HALL.left : HALL.right;

  return (side) => [wall, crossingAt(wall) + side];
}

/** Vaulted way from the front of the building to the hall. */
function addTunnel(shell: Shell, gate: Gate): void {
  const end = innerEnd(gate);
  const outline = profile(gate);
  const length = Math.hypot(end(0)[0] - inGate(gate, 0, 0)[0], end(0)[1] - inGate(gate, 0, 0)[1]) + FRAME.front;
  const rings = Math.round(length / 0.9);

  const place = ([side, height]: [number, number], share: number): Vector => {
    const [ax, az] = inGate(gate, side, FRAME.front);
    const [bx, bz] = end(side);

    return [ax + (bx - ax) * share, height, az + (bz - az) * share];
  };

  for (let ringIndex = 0; ringIndex < rings; ringIndex++) {
    const [near, far] = [ringIndex / rings, (ringIndex + 1) / rings];

    for (let i = 1; i < outline.length; i++) {
      const [a, b] = [outline[i - 1], outline[i]];
      const side = (a[0] + b[0]) / 2 / gate.halfWidth;
      const [across, along] = gate.out[0] === 0 ? [-side, 0] : [0, -side];
      const isStraight = b[1] <= gate.spring && a[1] <= gate.spring;
      const normal: Vector = [across, isStraight ? 0 : -Math.sqrt(1 - Math.min(1, side ** 2)), along];
      shell.quad([place(a, near), place(b, near), place(b, far), place(a, far)], normal, ringIndex % 4 === 0 ? RIB : isStraight ? PLASTER : VAULT);
    }
  }
}

/** Stone frame that covers the edge of the scanned wall. */
function createFrame(gate: Gate): BufferGeometry {
  const [x, z] = gate.out;
  const light = gate.sunny ? new Color(1, 1, 1) : SHADE.clone().multiplyScalar(1.5);
  // The front catches the light of the square, the edges a little less.
  const shell = new Shell((_, normal) => light.clone().multiplyScalar(Math.abs(normal.x * x + normal.z * z) > 0.5 ? 1 : 0.8));
  const { halfWidth, spring, rise } = gate;
  const inner = profile(gate);
  const outer = profile({ halfWidth: halfWidth + FRAME.width, spring, rise: rise + FRAME.width });

  const place = ([side, height]: [number, number], outwards: number): Vector => {
    const [px, pz] = inGate(gate, side, outwards);

    return [px, height, pz];
  };

  for (let i = 1; i < inner.length; i++) {
    const { front, back } = FRAME;
    shell.quad([place(inner[i - 1], front), place(inner[i], front), place(outer[i], front), place(outer[i - 1], front)], [x, 0, z], STONE);
    shell.quad([place(outer[i - 1], front), place(outer[i], front), place(outer[i], -back), place(outer[i - 1], -back)], [0, 1, 0], STONE);
  }

  return shell.build();
}

/** Floor of slabs between two edges, each given by its two ends. */
function addFloor(shell: Shell, [a, b]: [Spot, Spot], [c, d]: [Spot, Spot], size = 1.25): void {
  const rows = Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1]) / size);
  const columns = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / size);

  const place = (row: number, column: number): Vector => {
    const [down, across] = [row / rows, column / columns];
    const mix = (axis: 0 | 1) => (a[axis] * (1 - across) + b[axis] * across) * (1 - down) + (c[axis] * (1 - across) + d[axis] * across) * down;
    const [x, z] = [mix(0), mix(1)];

    return [x, floorAt(x, z), z];
  };

  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      shell.quad(
        [place(row, column), place(row, column + 1), place(row + 1, column + 1), place(row + 1, column)],
        [0, 1, 0],
        SLABS[(row + column) % 2],
      );
    }
  }
}

function createFloors(): BufferGeometry {
  const shell = new Shell(indoors);
  const { left, right, north, south } = HALL;
  addFloor(shell, [[left, north], [right, north]], [[left, south], [right, south]]);

  for (const gate of GATES) {
    const end = innerEnd(gate);
    const { halfWidth } = gate;
    addFloor(shell, [inGate(gate, -halfWidth, THRESHOLD), inGate(gate, halfWidth, THRESHOLD)], [end(-halfWidth), end(halfWidth)]);
  }

  return shell.build();
}

function createWalls(): BufferGeometry {
  const shell = new Shell(indoors);
  const { left, right, north, south, wall, ridge } = HALL;

  // Both reach a little beyond the ceiling.
  const gable = (distance: number) => wall + 0.4 + (ridge - wall) * (1 - Math.abs(distance / HALF_WIDTH - 1));
  const eaves = () => wall + 0.1;

  for (const [z, gates, normal] of [[north, NORTH, [0, 0, 1]], [south, SOUTH, [0, 0, -1]]] as [number, Gate[], Vector][]) {
    const arches = gates.map((gate) => ({ ...gate, at: gate.at - left }));
    shell.wall([[left, z], [right, z]], normal, [(distance) => floorAt(left + distance, z), gable], arches, PLASTER);
  }

  for (const [x, gate, normal] of [[left, WEST, [1, 0, 0]], [right, EAST, [-1, 0, 0]]] as [number, Gate, Vector][]) {
    const arches = [{ ...gate, at: crossingAt(x) - north }];
    shell.wall([[x, north], [x, south]], normal, [(distance) => floorAt(x, north + distance), eaves], arches, PLASTER);
  }

  for (const side of [-1, 1]) {
    const eave = MIDDLE + side * HALF_WIDTH;
    const slope = new Vector3(-side * (ridge - wall), -HALF_WIDTH, 0).normalize();

    for (let z = north; z < south; z++) {
      for (let part = 0; part < 4; part++) {
        const at = (share: number): [number, number] => [eave + (MIDDLE - eave) * share, wall + (ridge - wall) * share];
        const [[ax, ay], [bx, by]] = [at(part / 4), at((part + 1) / 4)];
        shell.quad([[ax, ay, z], [bx, by, z], [bx, by, z + 1], [ax, ay, z + 1]], [slope.x, slope.y, 0], PLANKS[Math.abs(z) % 2]);
      }
    }
  }

  for (const gate of GATES) {
    addTunnel(shell, gate);
  }

  return shell.build();
}

const STALL_DISTANCE = 3.3;

/** Places of the stalls along both walls, leaving the way across the hall free. */
const STALLS = [HALL.left, HALL.right].flatMap((x, side) =>
  Array.from({ length: 28 }, (_, i) => HALL.north + 4.6 + i * STALL_DISTANCE)
    .filter((z) => Math.abs(z - crossingAt(x)) > WEST.halfWidth + STALL.width / 2 + 0.3)
    .map((z, i) => ({ x, z, turn: side === 0 ? Math.PI / 2 : -Math.PI / 2, goods: GOODS_KINDS[(i + side * 2) % GOODS_KINDS.length] })),
);

/** Colours of the shields along the walls: the field and a stripe on it. */
const ARMS: [string, string][] = [
  ["#c8373a", "#f4f1e8"], ["#2f6fc4", "#f0bd45"], ["#f0bd45", "#c8373a"], ["#f4f1e8", "#2f6fc4"],
  ["#4f8f4a", "#f4f1e8"], ["#f4f1e8", "#c8373a"], ["#6d4a9c", "#f0bd45"], ["#f0bd45", "#2b2f42"],
];

/** Shield with its back at z = 0. */
function createShield([field, stripe]: [string, string]): BufferGeometry[] {
  return [
    box([0.92, 0.62, 0.07], field, [0, 0, 0.05]),
    column({ bottom: 0.02, top: 0.651, height: 0.5, sides: 4 }, field).rotateY(Math.PI / 4).scale(1, 1, 0.076).translate(0, -0.5, 0.05),
    box([0.24, 0.62, 0.1], stripe, [0, 0, 0.05]),
    box([1.02, 0.08, 0.12], GOLD, [0, 0.6, 0.05]),
  ];
}

function createLamp({ x, y, z }: Vector3): { metal: BufferGeometry[]; bulbs: BufferGeometry[] } {
  const arms = Array.from({ length: 6 }, (_, i): [number, number] => {
    const angle = (i / 6) * Math.PI * 2;

    return [Math.cos(angle) * 0.62, Math.sin(angle) * 0.62];
  });

  return {
    metal: [
      limb([x, y, z], [x, HALL.wall - 0.2, z], 0.025, "#4a3a2c", 6),
      ring(0.62, 0.035, GOLD, 18).rotateX(Math.PI / 2).translate(x, y, z),
      ball(0.1, GOLD, [x, y - 0.06, z]),
      ...arms.map(([dx, dz]) => limb([x, y, z], [x + dx, y, z + dz], 0.018, GOLD, 6)),
    ],
    bulbs: arms.map(([dx, dz]) => ball(0.085, "#fff0b8", [x + dx, y + 0.13, z + dz], [1, 1.35, 1])),
  };
}

const createBeam = (z: number) => box([HALF_WIDTH * 2, 0.32, 0.28], OAK, [MIDDLE, HALL.wall - 0.36, z]);

/** Stalls, beams, shields and lamps with their contour, and the smaller things without one. */
function createFurniture(): Record<"large" | "small" | "contour", BufferGeometry> {
  // Models that are used again and again are put together once.
  const compact = (parts: BufferGeometry[]) => mergeVertices(join(parts), 1e-4);
  const stall = compact(createHallStall());
  const goods = new Map(GOODS_KINDS.map((kind) => [kind, compact(createGoods(kind))]));

  const atStalls = (model: (place: (typeof STALLS)[number]) => BufferGeometry) =>
    STALLS.map((place) => {
      const { x, z, turn } = place;

      return model(place).clone().rotateY(turn).translate(x, floorAt(x, z), z);
    });

  const beams = BEAMS.flatMap((z) => [
    createBeam(z),
    box([0.2, HALL.ridge - HALL.wall, 0.2], OAK, [MIDDLE, HALL.wall - 0.05, z]),
    ...[-1, 1].map((side) =>
      limb([MIDDLE + side * (HALF_WIDTH - 0.1), HALL.wall - 1.5, z], [MIDDLE + side * (HALF_WIDTH - 1.3), HALL.wall - 0.3, z], 0.1, OAK, 6)),
  ]);

  const shields = BEAMS.slice(1).flatMap((z, i) =>
    [HALL.left, HALL.right].flatMap((x, side) =>
      createShield(ARMS[(i * 3 + side * 5) % ARMS.length]).map((part) =>
        part.rotateY(side === 0 ? Math.PI / 2 : -Math.PI / 2).translate(x, 6.7, z - BEAM_DISTANCE / 2))));

  const lamps = LAMPS.map(createLamp);
  const others = compact([...beams, ...shields, ...lamps.flatMap(({ metal }) => metal)]);
  const stallContour = createOutlineGeometry(stall);

  return {
    large: illuminate(mergeGeometries([...atStalls(() => stall), others]), indoors),
    small: mergeGeometries([
      illuminate(mergeGeometries(atStalls((place) => goods.get(place.goods)!)), indoors),
      // The bulbs are as bright as they are painted.
      compact(lamps.flatMap(({ bulbs }) => bulbs)),
    ]),
    contour: mergeGeometries([...atStalls(() => stallContour), createOutlineGeometry(others)]),
  };
}

/** What the pigeon bumps into and stands on besides the walls. */
function createObstacles(): BufferGeometry {
  const { width, depth, height, counter } = STALL;

  const stalls = STALLS.flatMap(({ x, z, turn }) =>
    [
      box([width, counter + 0.07, 0.84], OAK, [0, 0, depth - 0.55]),
      box([width, height, 0.4], OAK, [0, 0, 0.2]),
      box([width + 0.2, 0.12, depth], OAK, [0, height - 0.12, depth / 2]),
    ].map((part) => part.rotateY(turn).translate(x, floorAt(x, z), z)),
  );

  return join([...stalls, ...BEAMS.map(createBeam), ...LAMPS.map(({ x, y, z }) => box([0.9, 0.1, 0.9], OAK, [x, y - 0.05, z]))]);
}

/** From the coordinates of the building to those of the map. */
function onMap([x, z]: Spot): { x: number; z: number } {
  const [sin, cos] = [Math.sin(ANGLE), Math.cos(ANGLE)];

  return { x: CENTER.x + x * cos - z * sin, z: CENTER.z + x * sin + z * cos };
}

/** Wider than the ways, so that no splinter of the scan is left at their edges; the frames cover the difference. */
const MARGIN = 0.12;

function createOpenings(): Opening[] {
  const size = ({ halfWidth, spring, rise }: Gate) => ({ halfWidth: halfWidth + MARGIN, spring, rise: rise + MARGIN });

  return [
    ...[...NORTH, ...SOUTH].map((gate) => ({ from: onMap(inGate(gate, 0, THRESHOLD)), to: onMap(innerEnd(gate)(0)), ...size(gate) })),
    { from: onMap(inGate(WEST, 0, THRESHOLD)), to: onMap(inGate(EAST, 0, THRESHOLD)), ...size(WEST) },
    {
      from: onMap([MIDDLE, HALL.north - 0.1]),
      to: onMap([MIDDLE, HALL.south + 0.1]),
      halfWidth: HALF_WIDTH + 0.1,
      spring: HALL.wall,
      rise: HALL.ridge - HALL.wall,
      room: floorAt(MIDDLE, 0),
    },
  ];
}

export const CLOTH_HALL_OPENINGS = createOpenings();

/** Where people drop food inside. */
export const CLOTH_HALL_FOOD: Place[] = ([[MIDDLE, -36], [MIDDLE, -12], [MIDDLE, 14], [MIDDLE, 35]] as Spot[]).map((spot) => ({
  ...onMap(spot),
  y: floorAt(...spot),
}));

/** Metres from the building within which its inside is drawn. */
const SHELL_RANGE = 280;
const FURNITURE_RANGE = 80;

/** The hall can be flown through from one end to the other and across. */
export class ClothHall {
  readonly group = new Group();
  /** Outline of everything that is indoors. */
  readonly roofs = [{ ...CENTER, width: WEST.wall + EAST.wall, length: NORTH[0].wall + SOUTH[0].wall, angle: ANGLE, height: 12 }];
  /** Light falls out of the gates in the evening. */
  readonly lights = GATES.map((gate): LightSource => ({ ...onMap(inGate(gate, 0, 1)), reach: 9, color: LAMP_COLOR }));
  /** What can only be seen from inside or through the gates. */
  private readonly furniture = new Group();
  private readonly floors = createFloors();
  private readonly walls = createWalls();

  constructor() {
    const { large, small, contour } = createFurniture();
    const material = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, toneMapped: false });

    for (const part of [large, small]) {
      part.deleteAttribute("normal");
    }

    const shell = join([this.floors, this.walls]);
    const outline = createOutlineMaterial("#2b2f42", 0.0013);
    this.furniture.add(new Mesh(large, material), new Mesh(small, material), new Mesh(contour, outline));
    // The frames are outside, where the time of the day changes.
    const frames = new Mesh(join(GATES.map(createFrame)), createMapMaterial({ vertexColors: true, side: DoubleSide }));
    this.group.add(new Mesh(shell, material), frames, this.furniture);
    this.group.position.set(CENTER.x, 0, CENTER.z);
    this.group.rotation.y = -ANGLE;
    this.group.updateMatrixWorld();
  }

  /** `share` of the usual distances, for devices that draw less. */
  update(viewpoint: Vector3, share: number): void {
    const { x, z } = this.group.worldToLocal(viewpoint.clone());
    const distance = Math.hypot(Math.max(0, Math.abs(x) - WEST.wall), Math.max(0, Math.abs(z) - NORTH[0].wall));
    this.group.visible = distance < SHELL_RANGE;
    this.furniture.visible = distance < FURNITURE_RANGE * share;
  }

  addTo(collider: Collider): void {
    const obstacles = createObstacles();

    for (const name of ["color", "normal"]) {
      obstacles.deleteAttribute(name);
    }

    const bare = this.walls.clone();
    bare.deleteAttribute("color");

    for (const [geometry, kind] of [[this.floors, "ground"], [join([bare, obstacles]), "prop"]] as const) {
      collider.addGeometry(geometry.clone().applyMatrix4(this.group.matrixWorld), new Vector3(), kind);
    }
  }
}
