import { BufferAttribute, BufferGeometry, Color, ConeGeometry, Group, InstancedMesh, Matrix4, Quaternion, Vector3 } from "three";
import { paint } from "../engine/paint.ts";
import { nearestIn, type FlightArea } from "../pigeon/pigeon-body.ts";
import type { Collider } from "../world/collider.ts";
import type { Neighbourhood } from "../world/tile-format.ts";
import { createToonMaterial } from "../world/toon.ts";
import { box, facet, join, randomFrom } from "./parts.ts";

/** Nobody can get further beyond the tiles than this, so only what is closer has to be solid. */
const SOLID = 90;
/** Height of a roof compared with the walls below it, and how far it sticks out compared with the length and the width. */
const ROOF = { height: 1.15, eaves: 0.09, gable: 0.06 };
const WHITE = "#ffffff";
const WALLS = ["#d9d2c6", "#cfc4b0", "#e2dfd8", "#a58a70", "#96785c", "#c6b9a6"].map((color) => new Color(color));
const ROOFS = ["#6f6e75", "#83665c", "#5f5d66", "#8a6c60", "#646b68", "#7a746e"].map((color) => new Color(color));
const SPRUCES = ["#5a6a4a", "#657553", "#52624a", "#6f7c55"].map((color) => new Color(color));
const SNOW = new Color("#f2f6fc");
const NEEDLES = new Color("#3f5a4c");
const SNOWY_SPRUCES = ["#ffffff", "#e4ebe6", "#d5dfe0", "#f1f2ec"].map((color) => new Color(color));
const SNOWY_ROOFS = ["#ffffff", "#f3f6fb", "#e9eff8"].map((color) => new Color(color));
const UP = new Vector3(0, 1, 0);

/** House of one metre in every direction with its ridge along the x axis; the roof of Zakopane is steep. */
function createWalls(): BufferGeometry {
  return join([box([1, 1, 1], WHITE), facet(gable(0.5, 1, 0.5, 1 + ROOF.height * 0.82))]);
}

function createRoof(): BufferGeometry {
  return facet(gable(0.5 + ROOF.gable, 0.94, 0.5 + ROOF.eaves, 1 + ROOF.height));
}

/** Prism from the height `bottom` up to a ridge along the x axis. */
function gable(x: number, bottom: number, z: number, top: number): BufferGeometry {
  const points = [[-x, bottom, -z], [x, bottom, -z], [x, bottom, z], [-x, bottom, z], [-x, top, 0], [x, top, 0]];
  const faces = [[3, 2, 5], [3, 5, 4], [1, 0, 4], [1, 4, 5], [2, 1, 5], [0, 3, 4], [0, 1, 2], [0, 2, 3]];
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(Float32Array.from(faces.flat().flatMap((point) => points[point])), 3));
  geometry.computeVertexNormals();

  return paint(geometry, new Color(WHITE));
}

/** Spruce of one metre, with as few triangles as possible, because there are thousands of them. */
function createSpruce(isSnowy: boolean): BufferGeometry {
  return join(
    [[0.18, 0.62, 0.04], [0.125, 0.56, 0.44]].map(([radius, height, y]) => {
      const cone = facet(new ConeGeometry(radius, height, 5, 1, true).translate(0, y + height / 2, 0));

      // Snow lies on the tips and lets the green shine through below.
      return paint(cone, (point) => (!isSnowy ? new Color(WHITE) : point.y > y + height / 2 ? SNOW : NEEDLES));
    }),
  );
}

/** The town and the woods where the scan has ended, as simple as what is seen from far away may be. */
export class NeighbourhoodModels {
  readonly group = new Group();
  private readonly solids: [BufferGeometry, Matrix4[]][];

  /** `isSnowy` leaves no roof bare. */
  constructor({ houses, trees }: Neighbourhood, parts: readonly FlightArea[], isSnowy: boolean) {
    const random = randomFrom(11);
    const pick = (colors: Color[]) => colors[Math.floor(random() * colors.length)];

    const homes = houses.map(([x, y, z, yaw, length, width, height]) =>
      new Matrix4().compose(new Vector3(x, y - 1, z), new Quaternion().setFromAxisAngle(UP, yaw), new Vector3(length, height + 1, width)),
    );

    const spruces = trees.map(([x, y, z, height]) =>
      new Matrix4().compose(new Vector3(x, y - 0.5, z), new Quaternion().setFromAxisAngle(UP, random() * 6), new Vector3(height, height, height)),
    );

    const walls = createWalls();
    const roof = createRoof();
    const spruce = createSpruce(isSnowy);

    for (const [geometry, places, colors] of [[walls, homes, WALLS], [roof, homes, isSnowy ? SNOWY_ROOFS : ROOFS], [spruce, spruces, isSnowy ? SNOWY_SPRUCES : SPRUCES]] as const) {
      const mesh = new InstancedMesh(geometry, createToonMaterial("none"), places.length);

      for (const [i, place] of places.entries()) {
        mesh.setMatrixAt(i, place);
        mesh.setColorAt(i, pick(colors));
      }

      mesh.computeBoundingSphere();
      this.group.add(mesh);
    }

    const place = new Vector3();

    const isClose = (matrix: Matrix4) => {
      place.setFromMatrixPosition(matrix);

      return nearestIn(parts, place.x, place.z).distance < SOLID;
    };

    const near = homes.filter(isClose);
    this.solids = [[walls, near], [roof, near], [spruce, spruces.filter(isClose)]];
  }

  addTo(collider: Collider): void {
    for (const [geometry, places] of this.solids) {
      if (places.length > 0) {
        collider.addGeometry(copies(geometry, places), new Vector3(), "prop");
      }
    }
  }
}

/** One geometry with the corners of many copies. */
function copies(geometry: BufferGeometry, places: Matrix4[]): BufferGeometry {
  const source = geometry.attributes.position;
  const positions = new Float32Array(source.count * places.length * 3);
  const point = new Vector3();

  for (const [i, place] of places.entries()) {
    for (let k = 0; k < source.count; k++) {
      point.fromBufferAttribute(source, k).applyMatrix4(place).toArray(positions, (i * source.count + k) * 3);
    }
  }

  const merged = new BufferGeometry();
  merged.setAttribute("position", new BufferAttribute(positions, 3));
  // The collider looks up triangles by their indices.
  merged.setIndex([...Array(source.count * places.length).keys()]);

  return merged;
}
