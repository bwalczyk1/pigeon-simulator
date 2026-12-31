import { type BufferGeometry, Color, Group, Mesh, MeshBasicMaterial, TorusGeometry, Vector3 } from "three";
import { paint } from "../engine/paint.ts";
import { join } from "../props/parts.ts";
import { createOutlineMaterial, createToonMaterial } from "../world/toon.ts";
import { createSilhouette } from "./actor-mesh.ts";
import { HOOP, type Ring, RING_RADIUS, type VisibleRing } from "./courses.ts";
import type { RacePlan } from "./race.ts";
import { createFinish } from "./race-models.ts";

const GOLD = "#ffcf33";
const RED = "#ff6a4d";
const STRIPES = 8;
const MOST_VISIBLE = 4;
/** Seconds in which a passed ring flies apart. */
const FADE = 0.45;
const FORWARD = new Vector3(0, 0, 1);

/** Striped hoop around the origin that is flown through along z. */
function createHoop(): BufferGeometry {
  const part = (Math.PI * 2) / STRIPES;

  return join(
    Array.from({ length: STRIPES }, (_, i) =>
      paint(new TorusGeometry(RING_RADIUS, HOOP, 8, 7, part).rotateZ(i * part), new Color(i % 2 === 0 ? GOLD : RED)),
    ),
  );
}

/** Three chevrons in the middle of a first ring, pointing along z. */
function createArrow(): BufferGeometry {
  return join(
    [0, 1, 2].map((i) =>
      // A torus with three corners and a gap makes a chevron.
      paint(new TorusGeometry(0.5 - i * 0.06, 0.07, 4, 2, (Math.PI * 4) / 3).rotateZ(-Math.PI / 6).rotateX(Math.PI / 2).translate(0, 0, i * 0.55 - 0.5), new Color(GOLD)),
    ),
  );
}

interface Shown {
  group: Group;
  hoop: Group;
  finish: Group;
  arrow: Mesh;
}

/** Draws the rings that can be flown through. */
export class CourseRings {
  readonly group = new Group();
  private readonly shown: Shown[];
  private readonly burst: Mesh<BufferGeometry, MeshBasicMaterial>;
  private burstAge = FADE;
  private burstSize = 1;
  private time = 0;

  /** `finish` is what the last ring of a race is made of. */
  constructor(finish: RacePlan["finish"] = "pretzel") {
    const hoop = createHoop();
    const arrow = createArrow();
    const toon = createToonMaterial();
    const outline = createOutlineMaterial("#2b2f42", 0.0016);
    const last = createFinish(finish, RING_RADIUS, HOOP * 1.7);
    const [hoopContour, lastContour] = [hoop, last].map(createSilhouette);

    this.shown = Array.from({ length: MOST_VISIBLE }, () => {
      const item = { group: new Group(), hoop: new Group(), finish: new Group(), arrow: new Mesh(arrow, toon) };
      item.hoop.add(new Mesh(hoop, toon), new Mesh(hoopContour, outline));
      item.finish.add(new Mesh(last, toon), new Mesh(lastContour, outline));
      item.group.add(item.hoop, item.finish, item.arrow);
      item.group.visible = false;
      this.group.add(item.group);

      return item;
    });

    this.burst = new Mesh(new TorusGeometry(RING_RADIUS, HOOP * 0.7, 6, 40), new MeshBasicMaterial({ color: "#fff3c4", transparent: true, toneMapped: false }));
    this.burst.visible = false;
    this.group.add(this.burst);
  }

  /** Shows that a ring was passed. */
  celebrate({ position, direction, radius }: Ring): void {
    this.burst.position.copy(position);
    this.burst.quaternion.setFromUnitVectors(FORWARD, direction);
    this.burstSize = radius / RING_RADIUS;
    this.burstAge = 0;
  }

  render(visible: readonly VisibleRing[], dt: number): void {
    this.time += dt;
    const position = new Vector3();
    const pulse = 1 + Math.sin(this.time * 4) * 0.035;

    for (const [i, { group, hoop, finish, arrow }] of this.shown.entries()) {
      const item = visible[i];
      group.visible = item !== undefined;

      if (item) {
        const { ring, isStart, isFinish = false } = item;
        const shape = isFinish ? finish : hoop;
        group.position.copy(ring.position);
        group.lookAt(position.copy(ring.position).add(ring.direction));
        hoop.visible = !isFinish;
        finish.visible = isFinish;
        shape.rotation.z = this.time * 0.5;
        shape.scale.setScalar((pulse * ring.radius) / RING_RADIUS);
        arrow.visible = isStart;
      }
    }

    this.burstAge += dt;
    this.burst.visible = this.burstAge < FADE;
    this.burst.scale.setScalar(this.burstSize * (1 + (this.burstAge / FADE) * 0.8));
    this.burst.material.opacity = Math.max(0, 1 - this.burstAge / FADE);
  }
}
