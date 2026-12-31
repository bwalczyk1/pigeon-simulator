import { Color, DynamicDrawUsage, Group, InstancedMesh, MathUtils, Matrix4, Mesh, MeshBasicMaterial, Quaternion, Vector3 } from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import type { BirdLook } from "../pigeon/species.ts";
import { createOutlineGeometry } from "../props/prop-set.ts";
import type { Collider } from "../world/collider.ts";
import { daylight } from "../world/shade.ts";
import { createOutlineMaterial, createToonMaterial } from "../world/toon.ts";
import { ActorMesh } from "./actor-mesh.ts";
import { hatNumber } from "./hat-models.ts";
import { type Race, ROW, STAGE } from "./race.ts";
import { createPointer, createRacer, createStage, hatMotion, racerDeformation } from "./race-models.ts";
import type { Rival } from "./rival.ts";

const CLEAN = new Color(0, 0, 0);
const MESSY = new Color(1, 1, 1);
/** Size of the arrow above a rival for every metre of distance, and its limits. */
const POINTER = { perMetre: 0.011, smallest: 0.13, largest: 1.1, above: 0.42, nearest: 5 };
const VISIBLE_RANGE = 280;

/** Draws the stage and the rivals of a race. */
export class RaceStage {
  readonly group = new Group();
  private readonly race: Race;
  private readonly racers: ActorMesh<Rival>;
  private readonly pointers: InstancedMesh;
  private readonly model: Mesh;
  private readonly contour: Mesh;
  private readonly isSunny: boolean;
  private time = 0;

  /** The stage is solid, so nobody walks across it. */
  constructor(race: Race, look: BirdLook, collider: Collider, isSunny: boolean) {
    this.race = race;
    this.isSunny = isSunny;

    this.racers = new ActorMesh<Rival>(
      createRacer(look, race.rivals.some(({ character }) => character.hat)),
      {
        deformation: racerDeformation(look),

        tints: {
          scarf: ({ color }) => color,
          mess: ({ isDirty }) => (isDirty ? MESSY : CLEAN),
        },

        pose: (rival, matrix, motion, light) => {
          matrix.copy(rival.matrix);
          motion.set(rival.beat, rival.air, rival.peck, hatMotion(hatNumber(rival.character.hat)));
          daylight(rival.isHome ? Number(this.isSunny) : 1, light).multiply(rival.feathers);
        },
      },
      race.rivals.length,
    );

    const seats = race.rivals.map((_, i) => (i < ROW.free ? i : i + 1));
    const sideOf = (seat: number) => (seat - race.rivals.length / 2) * ROW.distance;
    const { geometry, silhouette = geometry, collision } = createStage(seats.map(sideOf), sideOf(ROW.free), ROW.ahead, race.plan.finish);
    const place = new Matrix4().makeRotationY(race.plan.stage.yaw).setPosition(race.stage.x, race.stage.y - STAGE.height, race.stage.z);
    collision.deleteAttribute("color");
    collision.deleteAttribute("normal");
    collider.addGeometry(mergeVertices(collision.applyMatrix4(place)), new Vector3(), "prop");
    this.model = new Mesh(mergeVertices(geometry, 1e-4), createToonMaterial());
    this.contour = new Mesh(createOutlineGeometry(silhouette), createOutlineMaterial());

    for (const mesh of [this.model, this.contour]) {
      mesh.applyMatrix4(place);
    }

    this.pointers = new InstancedMesh(createPointer(), new MeshBasicMaterial({ vertexColors: true, toneMapped: false }), race.rivals.length);
    this.pointers.instanceMatrix.setUsage(DynamicDrawUsage);
    this.pointers.frustumCulled = false;

    for (const [i, { color }] of race.rivals.entries()) {
      this.pointers.setColorAt(i, color);
    }

    this.group.add(this.model, this.contour, this.racers.group, this.pointers);
  }

  render(viewpoint: Vector3, alpha: number, contourDistance: number, dt: number): void {
    const { race, model, contour } = this;
    this.time += dt;

    for (const rival of race.rivals) {
      rival.updateMatrix(alpha);
    }

    const distance = viewpoint.distanceTo(race.stage);
    model.visible = distance < VISIBLE_RANGE;
    contour.visible = distance < contourDistance;
    daylight(Number(this.isSunny), (model.material as ReturnType<typeof createToonMaterial>).color);
    this.racers.update(race.rivals, viewpoint, contourDistance);
    this.point(viewpoint);
  }

  /** Marks the rivals while the race is on, because pigeons are small. */
  private point(viewpoint: Vector3): void {
    const { race, pointers } = this;
    const matrix = new Matrix4();
    const position = new Vector3();
    pointers.visible = race.isRunning;

    for (const [i, rival] of race.rivals.entries()) {
      const distance = position.setFromMatrixPosition(rival.matrix).distanceTo(viewpoint);
      const isNeeded = distance > POINTER.nearest && !rival.hasFinished;
      const size = isNeeded ? MathUtils.clamp(distance * POINTER.perMetre, POINTER.smallest, POINTER.largest) : 0;
      position.y += POINTER.above + size * (0.3 + Math.sin(this.time * 5 + i) * 0.12);
      pointers.setMatrixAt(i, matrix.compose(position, new Quaternion().setFromAxisAngle(UP, this.time * 2), new Vector3(size, size, size)));
    }

    pointers.instanceMatrix.needsUpdate = true;
  }
}

const UP = new Vector3(0, 1, 0);
