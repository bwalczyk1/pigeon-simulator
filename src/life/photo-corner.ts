import { type BufferGeometry, type Color, CylinderGeometry, Group, MathUtils, Mesh, MeshBasicMaterial, Shape, ShapeGeometry, Vector3 } from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { angleTo } from "../pigeon/pigeon-body.ts";
import type { Collider, Part } from "../world/collider.ts";
import { createOutlineMaterial, createToonMaterial } from "../world/toon.ts";
import { type ActorLook, ActorMesh, createSilhouette } from "./actor-mesh.ts";
import { dress, type Dressed, type Pedestrian, PERSON_LOOK } from "./crowd.ts";
import type { Ground, Spot } from "./ground.ts";
import { Person } from "./person.ts";
import { createPerson, type PersonKind } from "./person-model.ts";
import { WhiteBear } from "./white-bear.ts";
import { BEAR, BEAR_DEFORMATION, CAMERA, createOldCamera, createWhiteBear } from "./white-bear-model.ts";

/** Where the bear stands, and where he looks; everything else is arranged in front of him. */
export interface PhotoPlan {
  x: number;
  z: number;
  yaw: number;
}

/** Places seen from the bear: metres to his right and ahead of him. */
type Place = readonly [side: number, ahead: number];

const BESIDE: Place = [-1, 0.05];
const TRIPOD: Place = [0, 4.3];
const PHOTOGRAPHER: Place = [0.05, 5.05];
const QUEUE: readonly Place[] = [[-2.9, 2.5], [-3.7, 3.2], [-4.5, 3.9], [-5.3, 4.6]];
/** Where people walk afterwards, before they want another picture. */
const STROLL = { nearest: 12, farthest: 22, tries: 24 };

const VISITORS: readonly PersonKind[] = ["tourist", "lady", "stroller", "tourist", "lady"];
/** Nobody waits longer than this for somebody who ran away. */
const PATIENCE = 14;
/** Seconds from the moment when somebody stands beside him to the flash, the last of them after the photographer has called, and after it. */
const POSE = { time: 3.2, called: 1.7, after: 1.3 };

/** Metres from the player: where people move at all, where the bear is noticed for the first time, and how far a call carries. */
const AWAKE = 150;
const NOTICED = 42;
export const EARSHOT = 32;
/** A bird this close to the faces is in the picture, which counts again after some seconds. */
const IN_PICTURE = 2.3;
const BOMB_PAUSE = 25;
const FLASH_TIME = 0.24;

export type PhotoEvent = { type: "bearNoticed" } | { type: "smile"; position: Vector3 } | { type: "photobomb"; position: Vector3 };

interface Places {
  beside: Spot;
  queue: Spot[];
  photographer: Spot;
}

/** Somebody who goes where he or she is sent, unless something falls from the sky. */
class Visitor extends Person implements Pedestrian, Dressed {
  readonly kind: PersonKind;
  readonly shirt: Color;
  readonly trousers: Color;
  readonly hair: Color;
  readonly skin: Color;
  /** Nothing in the hands. */
  readonly snack = null;
  facing = 0;
  private target: Spot;

  constructor(kind: PersonKind, target: Spot, random: () => number) {
    super(random, 0.94 + random() * 0.1);
    this.kind = kind;
    this.target = target;
    const { shirt, trousers, hair, skin } = dress(random);
    this.shirt = shirt;
    this.trousers = trousers;
    this.hair = hair;
    this.skin = skin;
  }

  /** Even with something on the head, which is nothing to run away from for long. */
  get hasArrived(): boolean {
    return (this.mood === "walking" || this.mood === "standing") && this.distance < 0.25;
  }

  letGo(): null {
    return null;
  }

  /** Stands there at once. */
  appear(spot: Spot, facing: number): void {
    this.target = spot;
    this.place(spot);
    this.facing = facing;
    this.yaw = facing;
  }

  send(ground: Ground, spot: Spot, facing: number): void {
    this.facing = facing;

    if (spot !== this.target) {
      this.target = spot;
      this.walkAlong(ground.way(this.standing, spot.x, spot.z) ?? []);
    }
  }

  override step(ground: Ground, dt: number): void {
    super.step(ground, dt);

    if (this.hasArrived) {
      this.yaw += angleTo(this.yaw, this.facing) * (1 - Math.exp(-6 * dt));
    }
  }

  protected override chooseWay(ground: Ground): Spot[] | null {
    if (this.mood === "fleeing") {
      return super.chooseWay(ground);
    }

    // Around whatever is in the way.
    return this.distance < 0.1 ? null : (ground.way(this.standing, this.target.x, this.target.z) ?? super.chooseWay(ground));
  }

  private get distance(): number {
    return Math.hypot(this.standing.x - this.target.x, this.standing.z - this.target.z);
  }
}

/** The White Bear beside the pond on Krupówki, a photographer, and people who want a picture with him, one after the other. */
export class PhotoCorner {
  readonly bear: WhiteBear;
  /** Nobody without a place to stand. */
  readonly people: Visitor[] = [];
  readonly tripod: Vector3;
  /** Seconds since the last flash. */
  sinceFlash = Infinity;
  /** Whether the player has been here. */
  isKnown = false;
  private readonly ground: Ground;
  private readonly strolls: Spot[] = [];
  private readonly queue: Visitor[] = [];
  private readonly places: Places | null = null;
  private act: "inviting" | "posing" | "thanking" = "inviting";
  private timer = 0;
  private hasCalled = false;
  private untilBomb = 0;

  constructor(ground: Ground, plan: PhotoPlan, random: () => number = Math.random) {
    this.ground = ground;
    this.bear = new WhiteBear(plan);
    const at = ([side, ahead]: Place): Spot | null => {
      const [sin, cos] = [Math.sin(plan.yaw), Math.cos(plan.yaw)];

      return ground.openAir(plan.x + cos * side - sin * ahead, plan.z - sin * side - cos * ahead);
    };

    const [middle, beside, tripod, photographer] = [[0, 0], BESIDE, TRIPOD, PHOTOGRAPHER].map((place) => at(place as Place));
    const queue = QUEUE.map(at).filter((spot) => spot !== null);
    this.bear.y = middle?.y ?? 0;
    this.tripod = tripod ? new Vector3(tripod.x, tripod.y, tripod.z) : new Vector3(plan.x, this.bear.y, plan.z);

    if (!beside || !photographer || queue.length < QUEUE.length) {
      return;
    }

    this.places = { beside, queue, photographer };

    for (let i = 0; i < STROLL.tries; i++) {
      const angle = i * 2.4;
      const distance = MathUtils.lerp(STROLL.nearest, STROLL.farthest, (i * 0.618) % 1);
      const spot = at([Math.sin(angle) * distance, Math.cos(angle) * distance]);

      if (spot && ground.way(beside, spot.x, spot.z) && ground.way(spot, queue[2].x, queue[2].z)) {
        this.strolls.push(spot);
      }
    }

    this.people.push(new Visitor("highlander", photographer, random), ...VISITORS.map((kind) => new Visitor(kind, queue[0], random)));
    this.reset();
  }

  /** Everybody takes the usual place again. */
  reset(): void {
    this.bear.reset();
    this.act = "inviting";
    this.timer = 0;
    this.hasCalled = false;
    this.untilBomb = 0;
    this.sinceFlash = Infinity;
    this.isKnown = false;

    if (!this.places) {
      return;
    }

    const [photographer, ...visitors] = this.people;
    photographer.appear(this.places.photographer, this.bear.yaw + Math.PI);
    this.queue.splice(0, Infinity, ...visitors);

    for (const [i, visitor] of visitors.entries()) {
      visitor.appear(...this.placeOf(i, this.places));
    }
  }

  step(player: { position: Vector3 }, dt: number): PhotoEvent[] {
    const { bear, people } = this;
    const distance = Math.hypot(player.position.x - bear.x, player.position.z - bear.z);
    this.untilBomb = Math.max(0, this.untilBomb - dt);
    this.sinceFlash += dt;

    if (distance > AWAKE) {
      return [];
    }

    bear.step(dt);

    for (const person of people) {
      person.step(this.ground, dt);
    }

    const events: PhotoEvent[] = [];

    if (!this.isKnown && distance < NOTICED) {
      this.isKnown = true;
      events.push({ type: "bearNoticed" });
    }

    if (this.places) {
      this.arrange(this.places);
      this.photograph(player.position, events, dt);
    }

    return events;
  }

  /** Sends everybody to the place that the order of the queue gives them. */
  private arrange(places: Places): void {
    const [, ...visitors] = this.people;

    for (const visitor of visitors) {
      const i = this.queue.indexOf(visitor);

      if (i >= 0) {
        visitor.send(this.ground, ...this.placeOf(i, places));
      } else if (visitor.hasArrived) {
        // Wants another one.
        this.queue.push(visitor);
      }
    }
  }

  /** Where the one at a position of the queue stands, and where he or she looks. */
  private placeOf(position: number, { beside, queue }: Places): [spot: Spot, facing: number] {
    if (position === 0) {
      return [beside, this.bear.yaw];
    }

    const spot = queue[Math.min(position, queue.length) - 1];

    return [spot, Math.atan2(spot.x - this.bear.x, spot.z - this.bear.z)];
  }

  private photograph(bird: Vector3, events: PhotoEvent[], dt: number): void {
    const { bear } = this;
    const [photographer] = this.people;
    const [model] = this.queue;
    this.timer += dt;

    if (this.act === "thanking") {
      if (this.timer > POSE.after) {
        this.begin("inviting");
        this.dismiss();
      }

      return;
    }

    const isReady = bear.isDressed && photographer.hasArrived && (model?.hasArrived ?? false);
    bear.isPosing = isReady;

    if (this.act === "inviting") {
      if (isReady) {
        this.begin("posing");
      } else if (this.timer > PATIENCE && this.queue.length > 1) {
        this.queue.push(this.queue.shift()!);
        this.timer = 0;
      }

      return;
    }

    if (!isReady) {
      this.begin("inviting");

      return;
    }

    if (!this.hasCalled && this.timer > POSE.time - POSE.called) {
      this.hasCalled = true;
      events.push({ type: "smile", position: new Vector3(photographer.x, photographer.y + photographer.height, photographer.z) });
    }

    if (this.timer > POSE.time) {
      this.begin("thanking");
      this.sinceFlash = 0;

      if (this.isInPicture(bird) && this.untilBomb === 0) {
        this.untilBomb = BOMB_PAUSE;
        events.push({ type: "photobomb", position: bird.clone() });
      }
    }
  }

  /** Close to the heads of those who look into the camera. */
  private isInPicture(bird: Vector3): boolean {
    const { bear, places } = this;
    const heads = new Vector3((bear.x + places!.beside.x) / 2, bear.face, (bear.z + places!.beside.z) / 2);

    return bird.distanceTo(heads) < IN_PICTURE;
  }

  /** Whoever has got a picture goes for a walk. */
  private dismiss(): void {
    const visitor = this.queue.shift();

    if (visitor && this.strolls.length > 0) {
      const spot = this.strolls[Math.floor(Math.random() * this.strolls.length)];
      visitor.send(this.ground, spot, visitor.yaw);
    } else if (visitor) {
      this.queue.push(visitor);
    }
  }

  private begin(act: PhotoCorner["act"]): void {
    this.act = act;
    this.timer = 0;
    this.hasCalled = false;
  }
}

/** As drawn in a comic: a yellow star with a white one in front. */
function createFlash(): Group {
  const flash = new Group();

  for (const [i, { color, size }] of [{ color: "#ffd94a", size: 1 }, { color: "#ffffff", size: 0.72 }].entries()) {
    const spikes = 9;
    const shape = new Shape();

    for (let k = 0; k <= spikes * 2; k++) {
      const angle = (k / spikes) * Math.PI;
      const radius = size * (k % 2 === 0 ? 1 - (k % 4) * 0.1 : 0.48);
      shape.lineTo(Math.sin(angle) * radius, Math.cos(angle) * radius);
    }

    const mesh = new Mesh(new ShapeGeometry(shape), new MeshBasicMaterial({ color, toneMapped: false }));
    mesh.position.z = i * 0.02;
    flash.add(mesh);
  }

  return flash;
}

const BEAR_LOOK: ActorLook<WhiteBear> = {
  deformation: BEAR_DEFORMATION,
  tints: {},

  pose(bear, matrix, motion, light) {
    const { x, y, z, size } = bear;
    matrix.makeRotationY(bear.yaw).scale({ x: size, y: size, z: size } as Vector3).setPosition(x, y, z);
    motion.set(bear.clock, bear.cuddle, bear.headless, bear.splat);
    light.set("#ffffff");
  },
};

/** Draws the bear, the camera with its flash and the people, and makes him solid. */
export class PhotoStage {
  readonly group = new Group();
  private readonly mesh = new ActorMesh(createWhiteBear(), BEAR_LOOK, 1);
  private readonly people: { kind: PersonKind; mesh: ActorMesh<Visitor> }[];
  private readonly flash = createFlash();
  private readonly head: Part;
  private readonly corner: PhotoCorner;

  constructor(corner: PhotoCorner, collider: Collider) {
    this.corner = corner;
    const { bear, tripod, people } = corner;
    const kinds = [...new Set(people.map(({ kind }) => kind))];
    this.people = kinds.map((kind) => ({ kind, mesh: new ActorMesh<Visitor>(createPerson(kind), PERSON_LOOK, people.length) }));

    const camera = createOldCamera();
    const lamp = new Vector3(...CAMERA.lamp).applyAxisAngle(new Vector3(0, 1, 0), bear.yaw + Math.PI).add(tripod);
    const meshes = [new Mesh(mergeVertices(camera, 1e-4), createToonMaterial()), new Mesh(createSilhouette(camera), createOutlineMaterial())];

    for (const mesh of meshes) {
      mesh.rotation.y = bear.yaw + Math.PI;
      mesh.position.copy(tripod);
    }

    this.flash.position.copy(lamp).y += 0.3;
    this.flash.visible = false;
    this.group.add(this.mesh.group, ...this.people.map(({ mesh }) => mesh.group), ...meshes, this.flash);

    const { radius, shoulders, mask } = BEAR;
    const solid = (geometry: BufferGeometry, x: number, y: number, z: number) => collider.addGeometry(geometry, new Vector3(x, y, z), "prop");
    const [body, height] = [(radius - 0.08) * bear.size, shoulders * bear.size];
    solid(new CylinderGeometry(body, body, height, 12), bear.x, bear.y + height / 2, bear.z);
    solid(new CylinderGeometry(0.12, 0.35, 1.5, 8), tripod.x, tripod.y + 0.75, tripod.z);
    // A bird can sit on his head while he wears it.
    this.head = solid(new CylinderGeometry(mask.top * bear.size, mask.bottom * bear.size, mask.height * bear.size, 14), bear.x, bear.y + mask.y * bear.size, bear.z);
  }

  /** The head is only solid where it belongs. */
  step(): void {
    this.head.isSolid = this.corner.bear.isDressed;
  }

  render(viewpoint: Vector3, contourDistance: number): void {
    const { bear, people, sinceFlash } = this.corner;
    this.mesh.update([bear], viewpoint, contourDistance);

    for (const { kind, mesh } of this.people) {
      mesh.update(people.filter((person) => person.kind === kind), viewpoint, contourDistance);
    }

    const share = sinceFlash / FLASH_TIME;
    this.flash.visible = share < 1;
    this.flash.scale.setScalar(0.25 + 0.4 * Math.sin(Math.min(1, share) * Math.PI));
    this.flash.lookAt(viewpoint);
  }
}
