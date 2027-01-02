import { Color, Group, type Scene, Vector3 } from "three";
import type { Pigeon } from "../pigeon/pigeon.ts";
import { directionOf, type PigeonBody, type PigeonControls } from "../pigeon/pigeon-body.ts";
import type { QualityLevel } from "../settings.ts";
import type { SurfaceHit } from "../world/collider.ts";
import type { PropLayout } from "../world/prop-layout.ts";
import { isEvening, isWinter, SEASON } from "../world/season.ts";
import type { Waves } from "../world/shore.ts";
import type { World } from "../world/world.ts";
import { Ambush, type AmbushEvent, type Prey } from "./ambush.ts";
import { type BaubleEvent, Baubles } from "./baubles.ts";
import { Bugler, BuglerStage } from "./bugler.ts";
import { Carriages } from "./carriages.ts";
import { Chase } from "./chase.ts";
import { CourseRings } from "./course-rings.ts";
import { CornSeller, findStrolls, type SellerEvent, SellerStage } from "./corn-seller.ts";
import { Courses } from "./courses.ts";
import { Crowd, type Pedestrian } from "./crowd.ts";
import { Decals } from "./decals.ts";
import { Droppings, type Impact } from "./droppings.ts";
import { Flock, type Threat } from "./flock.ts";
import { Ground } from "./ground.ts";
import { Funicular } from "./funicular.ts";
import { Grudge } from "./grudge.ts";
import { type Meal, type MealKind, Meals, mealSources, REACH } from "./meals.ts";
import { PERSON_RADIUS } from "./person.ts";
import { Piste } from "./piste.ts";
import { SNACK_PLACE } from "./person-model.ts";
import { EARSHOT as CALL_EARSHOT, PhotoCorner, type PhotoEvent, PhotoStage } from "./photo-corner.ts";
import { Lajkonik, type Marcher, Procession, type ProcessionEvent, ProcessionStage } from "./procession.ts";
import { Race, type RaceEvent, type RemarkTopic, STAGE } from "./race.ts";
import { RaceStage } from "./race-stage.ts";
import { Rival, RIVAL_HEIGHT, type RivalId } from "./rival.ts";
import { type AnyTrick, type Award, BAUBLES, COURSE, ESCAPE, MEAL, NEAR_MISS, RACE_PLACES, Score, SHARK_ESCAPE, type Target } from "./score.ts";
import { type SharkEvent, Sharks } from "./sharks.ts";
import { type SkateEvent, Skateboard } from "./skateboard.ts";
import { Snowballs } from "./snowballs.ts";
import { Snowboard, type SnowEvent } from "./snowboard.ts";
import { Stamina } from "./stamina.ts";
import { Sunbather, Sunbathers } from "./sunbathers.ts";
import { Surfboard, type SurfEvent } from "./surfboard.ts";
import { Bay, Swimmer, Swimmers } from "./swimmers.ts";
import { WhiteBear } from "./white-bear.ts";

const MOST_PEOPLE = 160;
const MOST_BIRDS = 48;
/** As many swimmers as this share of the people on land, and how many of them shout when sharks come. */
const SWIMMING = 0.16;
const SHOUTING = 3;
/** Metres from the player within which swimmers and sunbathers belong to the crowd; those further away are only seen. */
const COMPANY = 45;
const SHADOW = new Color("#9a9fb8");
const BIRD_SHADOW_RANGE = 60;
const STAGE_SHADOW_RANGE = 150;

const UP = new Vector3(0, 1, 0);
/** Coming at somebody faster than this is not just standing in the way. */
const POKE = 0.3;

/** Share of the strength that being caught costs. */
const FRIGHT = 0.2;

/** Seconds between two bites and between two droppings. */
const BITE_TIME = 0.32;
const DROP_TIME = 0.28;

/** A gull takes food out of hands when its beak passes this close, faster than it can stand in the air. */
const THEFT = { reach: 0.62, speed: 2.5, beak: 0.24 };
/** Bites of stolen food are not counted one by one. */
const LOOT_BITES = 3;
/** Seconds until the beak is free again. */
const SWALLOW_TIME = 1.8;

/** Flying past a head faster and closer than this scares people. */
const NEAR = { speed: 7, distance: 0.95, calm: 9 };
/** Snackers drop something this often, in seconds. */
const CRUMBLE_TIME = [7, 26] as const;
/** Height from which the aiming ring helps. */
const AIM_HEIGHT = 2.5;

/** Everybody gets something to eat before a race, for the way and for those in front. */
const RACE_DROPPINGS = 6;
/** Metres in which a hungry rival finds something, or a gull somebody who has it. */
const RIVAL_REACH = { food: 2.6, hands: 6 };
/** Metres from which sharks can be heard. */
const EARSHOT = 45;
/** What is left of the speed after a bite, and the push downwards. */
const BITTEN = new Vector3(0, -2.5, 0);

/** Everybody on foot around the square. */
type Passerby = Pedestrian | Marcher;
type Player = Prey & { isPlayer: true };
/** Somebody that a dropping can hit. */
type Victim = Passerby | Bugler | Lajkonik | Rival | WhiteBear;

export type LifeEvent =
  | { type: "bite"; position: Vector3; award: Award }
  | { type: "dropped"; position: Vector3 }
  | { type: "empty" }
  | { type: "hit"; by: "dropping" | "pigeon"; target: Target; position: Vector3; award: Award; person: Victim | null }
  | { type: "nearMiss"; position: Vector3; award: Award }
  | { type: "bumpedPerson"; position: Vector3 }
  | { type: "caught"; position: Vector3 }
  | { type: "snowball"; position: Vector3 }
  | { type: "dodged"; position: Vector3; award: Award }
  | { type: "lostSnack"; kind: MealKind; position: Vector3; person: Passerby }
  | { type: "stolen"; kind: MealKind; position: Vector3; award: Award; person: Passerby }
  | { type: "chasedAway"; position: Vector3 }
  | { type: "trick"; trick: AnyTrick; position: Vector3; award: Award }
  | Exclude<SkateEvent | SurfEvent | SnowEvent, { type: "trick" }>
  | { type: Exclude<SharkEvent["type"], "sharkMissed">; position: Vector3 }
  | { type: "sharkMissed"; position: Vector3; award: Award }
  | { type: "swimmerFled"; position: Vector3 }
  | { type: BaubleEvent["type"]; position: Vector3; award: Award }
  | { type: "birdLeft"; position: Vector3 }
  | { type: "callStarted"; position: Vector3 }
  | ProcessionEvent
  | SellerEvent
  | Exclude<PhotoEvent, { type: "photobomb" }>
  | { type: "photobomb"; position: Vector3; award: Award }
  | { type: "ringPassed"; index: number; position: Vector3; award: Award }
  | { type: "courseFinished"; position: Vector3; award: Award }
  | { type: "courseFailed" }
  | Extract<RaceEvent, { type: "raceAnnounced" | "falseStart" | "raceLost" | "raceCounted" | "raceStarted" }>
  | { type: "raceFinished"; place: number; time: number; isRecord: boolean; position: Vector3; award: Award }
  | { type: "remark"; rival: RivalId; topic: RemarkTopic; position: Vector3 }
  | { type: "sharkAhead"; position: Vector3 }
  | { type: "hoof"; position: Vector3 };

export interface Actions {
  dropping: boolean;
  /** Trying to get out of somebody's hands. */
  tugging: boolean;
  /** For a skateboard, if there is one below the feet. */
  controls: PigeonControls;
}

/** Everything alive around the player, and what the player does with it. */
export class Life {
  readonly crowd: Crowd;
  readonly flock: Flock;
  readonly bugler: Bugler | null = null;
  readonly chase: Chase;
  readonly snowballs: Snowballs;
  readonly droppings: Droppings<Victim>;
  readonly score = new Score();
  readonly stamina = new Stamina();
  meals: Meals | null = null;
  /** Everything from here on is known as soon as the ground below it is, if the map has it. */
  courses: Courses | null = null;
  private readonly rings: CourseRings;
  race: Race | null = null;
  private raceStage: RaceStage | null = null;
  /** Sharks along the way of the race. */
  ambush: Ambush<Rival | Player> | null = null;
  carriages: Carriages | null = null;
  funicular: Funicular | null = null;
  piste: Piste | null = null;
  /** Not there in winter. */
  skateboard: Skateboard | null = null;
  surfboard: Surfboard | null = null;
  snowboard: Snowboard | null = null;
  sharks: Sharks | null = null;
  seller: CornSeller | null = null;
  swimmers: Swimmers | null = null;
  sunbathers: Sunbathers | null = null;
  /** On the Christmas tree, in winter only. */
  baubles: Baubles | null = null;
  private sellerStage: SellerStage | null = null;
  photos: PhotoCorner | null = null;
  private photoStage: PhotoStage | null = null;
  private readonly group = new Group();
  private readonly stage: BuglerStage | null = null;
  procession: Procession | null = null;
  private readonly parade: ProcessionStage | null = null;
  /** How sharks see the player. */
  private readonly player: Player = { position: new Vector3(), velocity: new Vector3(), isPlayer: true };
  private readonly shadows = new Decals("shadow", MOST_PEOPLE + MOST_BIRDS + 60);
  private readonly ground: Ground;
  private readonly world: World;
  private layout: PropLayout | null = null;
  private settled = false;
  private started = false;
  private untilBite = 0;
  private untilDrop = 0;
  private untilCrumb = 3;
  private aimAt: SurfaceHit | null = null;
  /** Velocity of the player during the last step. */
  private readonly incoming = new Vector3();
  readonly grudge: Grudge;
  /** What the gull has in its beak, and for how many more seconds. */
  loot: { kind: MealKind; timeLeft: number } | null = null;

  constructor(scene: Scene, world: World) {
    this.world = world;
    this.rings = new CourseRings(world.plan.race?.finish);
    this.ground = new Ground(world.collider);
    this.crowd = new Crowd(this.ground, MOST_PEOPLE, world.plan.people);
    this.grudge = new Grudge(this.ground);
    this.flock = new Flock(this.ground, MOST_BIRDS, world.plan.species);
    this.chase = new Chase(this.ground);
    this.snowballs = new Snowballs(world.collider);
    this.droppings = new Droppings(world.collider, (point) => this.somebodyAt(point), world.plan.species.tuning.radius);
    this.group.add(this.crowd.group, this.flock.group, this.rings.group, this.droppings.group, this.snowballs.group, this.shadows.mesh);
    scene.add(this.group);

    if (world.plan.attractions.includes("bugler")) {
      this.bugler = new Bugler();
      this.stage = new BuglerStage(world.collider);
      this.group.add(this.stage.group);
    }

    if (world.plan.attractions.includes("procession")) {
      this.parade = new ProcessionStage();
      this.group.add(this.parade.group);
    }

    void world.furniture.layout.then((layout) => {
      this.layout = layout;
      this.meals = new Meals(this.ground, mealSources(layout, world.plan.food));
      this.group.add(this.meals.group);
    });
  }

  /** Starts counting anew, with people and pigeons around wherever the player is now. */
  reset(): void {
    this.started = false;
    this.score.reset();
    this.stamina.reset();
    this.droppings.clear();
    this.bugler?.reset();
    this.procession?.reset();
    this.chase.reset();
    this.grudge.reset();
    this.loot = null;
    this.snowballs.reset();
    this.skateboard?.reset();
    this.surfboard?.reset();
    this.snowboard?.reset();
    this.sharks?.reset();
    this.seller?.reset();
    this.photos?.reset();
    this.baubles?.reset();
    this.sunbathers?.reset();
    this.crowd.guests = [];
    this.courses?.reset();
    this.race?.reset();
    this.funicular?.reset();
    this.untilDrop = 0;
  }

  /** Lets everybody find a new place, because something else stands on the square now. */
  resettle(): void {
    this.started = false;
    this.snowballs.reset();
  }

  /** `actions` is null while the player is not playing. */
  step(pigeon: Pigeon, actions: Actions | null, level: QualityLevel, dt: number): LifeEvent[] {
    // Before all buildings are known, their insides would count as open ground.
    if (!this.world.isSolid) {
      return [];
    }

    const { position } = pigeon.body;

    if (!this.settled) {
      this.settled = true;
      this.settle();
    }

    if (!this.started) {
      this.started = true;
      const market = isEvening() ? this.world.furniture.market : null;
      this.crowd.attractions = market?.stalls ?? this.world.plan.meetingPoints;

      if (this.meals) {
        this.meals.guests = market?.food ?? [];
      }

      this.crowd.fill(position, level.people);
      this.swimmers?.fill(position, Math.round(level.people * SWIMMING));
      this.flock.gather(position, level.pigeons, this.meals);
    }

    const events: LifeEvent[] = [];
    this.world.furniture.market?.step(dt);
    this.bathe(position, level.people, events, dt);
    this.crowd.guests = this.guestsAround(position);
    this.crowd.step(position, level.people, dt);
    this.crumble(dt);
    this.meals?.step(dt);
    const threats: Threat[] = (this.carriages?.items ?? []).map(({ horses }) => ({ position: horses, radius: 2.6 }));
    this.funicular?.step(dt);
    events.push(...(this.carriages?.step(this.passersby, dt) ?? []).map((position): LifeEvent => ({ type: "hoof", position })));

    for (const impact of this.droppings.step(dt)) {
      threats.push({ position: impact.position, radius: 2.2 });
      this.count(impact, events);
    }

    if (actions) {
      this.score.step(dt);
      this.act(pigeon, actions, events, dt);

      if (this.isThief) {
        this.steal(pigeon, events, dt);
      } else {
        this.meetChild(pigeon, actions.tugging, events, dt);
      }

      this.meetPeople(pigeon, events);
      this.dodge(pigeon, events, dt);
      this.skate(pigeon, actions.controls, events, dt);
      this.surf(pigeon, actions.controls, events, dt);
      this.slide(pigeon, actions.controls, events, dt);
      this.meetSharks(pigeon, actions, events, dt);
      this.meetBugler(pigeon, events);
      this.meetLajkonik(pigeon, events);
      this.meetBear(pigeon.body, events, dt);

      this.flyCourse(position, events, dt);
      this.flyRace(pigeon.body, events, dt);
      this.meetAmbush(pigeon.body, events, dt);

      if (this.bugler?.step(dt)) {
        events.push({ type: "callStarted", position: this.bugler.bell });
      }

      events.push(...this.parades(position, dt), ...this.sells(position, dt));
    } else {
      this.race?.step(null, true, dt);
    }

    this.meetTree(actions ? pigeon.body : null, events, threats, dt);
    threats.push(...this.threatsBy(pigeon));
    const leaving = this.flock.step(position, level.pigeons, this.meals, threats, this.crowd.people, dt);
    events.push(...leaving.map((bird): LifeEvent => ({ type: "birdLeft", position: bird.position })));

    return events;
  }

  /** `aiming` shows where the next dropping would land. */
  render(viewpoint: Vector3, pigeon: Pigeon, aiming: boolean, alpha: number, level: QualityLevel, dt: number): void {
    const { body } = pigeon;
    this.crowd.update(viewpoint, level.contourDistance);
    this.flock.update(viewpoint, alpha, level.contourDistance);
    this.meals?.render(viewpoint);

    if (this.bugler) {
      this.stage?.render(this.bugler, viewpoint, level.contourDistance);
    }

    if (this.procession) {
      this.parade?.render(this.procession, this.isQuiet, viewpoint, level.contourDistance);
    }

    this.swimmers?.update(viewpoint, level.contourDistance);
    this.sunbathers?.update(viewpoint, level.contourDistance);

    if (this.seller) {
      this.sellerStage?.render(this.seller, viewpoint, level.contourDistance);
    }

    this.photoStage?.render(viewpoint, level.contourDistance);
    pigeon.carry(this.loot && this.meals ? this.meals.modelOf(this.loot.kind) : null, (this.loot?.timeLeft ?? 0) / SWALLOW_TIME);
    this.rings.render(this.race?.isRunning ? this.race.visible : (this.courses?.visible ?? []), dt);
    this.raceStage?.render(viewpoint, alpha, level.contourDistance, dt);
    this.ambush?.render(alpha);
    this.carriages?.render(viewpoint, level.contourDistance);
    this.funicular?.render(viewpoint, alpha, level.contourDistance);
    this.aimAt = aiming && body.mode === "flying" && this.stamina.droppings > 0 ? this.aim(pigeon) : null;
    this.droppings.render(alpha, this.aimAt);
    this.snowballs.render(alpha);
    this.skateboard?.render(alpha, !isWinter());
    this.surfboard?.render(alpha);
    this.snowboard?.render(alpha);
    this.sharks?.render(alpha);
    this.baubles?.render(viewpoint, alpha, isEvening(), level.contourDistance);
    this.drawShadows(viewpoint);
  }

  /** What the pigeon eats now, because it stands next to it. */
  mealFor({ body }: Pigeon): Meal | null {
    const { x, y, z } = body.position;

    return body.mode === "grounded" ? (this.meals?.within(x, y - body.radius, z, REACH) ?? null) : null;
  }

  private act(pigeon: Pigeon, { dropping }: Actions, events: LifeEvent[], dt: number): void {
    const { body } = pigeon;
    const grounded = body.mode === "grounded";
    this.stamina.step({ flapping: pigeon.isFlapping, resting: grounded }, dt);
    body.strength = this.stamina.strength;
    this.untilBite = Math.max(0, this.untilBite - dt);
    this.untilDrop = Math.max(0, this.untilDrop - dt);

    const meal = this.untilBite === 0 ? this.mealFor(pigeon) : null;

    if (meal) {
      this.untilBite = BITE_TIME;
      this.meals!.bite(meal);
      this.stamina.eat();
      events.push({ type: "bite", position: new Vector3(meal.x, meal.y, meal.z), award: this.score.add(MEAL) });
    }

    if (dropping && this.untilDrop === 0) {
      this.untilDrop = DROP_TIME;

      if (this.stamina.drop()) {
        this.droppings.release(body.position, body.velocity);
        events.push({ type: "dropped", position: body.position.clone() });
      } else {
        events.push({ type: "empty" });
      }
    }
  }

  /** Pigeons wait until something falls down, gulls and ravens do not. */
  get isThief(): boolean {
    return this.world.plan.species.isThief;
  }

  /** The nearest food in somebody's hands. */
  nearestSnack({ x, z }: Vector3): { position: Vector3; kind: MealKind } | null {
    const distance = (person: Pedestrian) => Math.hypot(person.x - x, person.z - z);
    const eaters = this.crowd.everybody.filter(({ snack, mood }) => snack && mood !== "fleeing");
    const nearest = eaters.reduce<Pedestrian | null>((best, person) => (best && distance(best) <= distance(person) ? best : person), null);

    return nearest?.snack ? { position: snackPlace(nearest), kind: nearest.snack } : null;
  }

  /** Everybody on foot. */
  private get passersby(): Passerby[] {
    return [...this.crowd.everybody, ...(this.procession?.marchers ?? [])];
  }

  /** Whether nobody plays the trumpet. */
  private get isQuiet(): boolean {
    return !this.bugler || this.bugler.act === "away";
  }

  /** Brings what the map has besides people and birds. */
  private settle(): void {
    const { collider, plan, furniture } = this.world;
    const heightAt = (x: number, z: number) => collider.groundBelow(new Vector3(x, collider.sky, z), collider.sky + 150)?.point.y ?? 0;
    this.courses = new Courses(collider, plan.courses);

    if (furniture.market) {
      this.baubles = new Baubles(collider, furniture.market.tree);
      this.group.add(this.baubles.group);
    }

    // Before the carriages are there, which would be found instead of the paving.
    if (plan.attractions.includes("procession")) {
      this.procession = new Procession(this.ground);
    }

    const floor = plan.race && this.ground.openAir(plan.race.stage.x, plan.race.stage.z);

    if (plan.race && floor) {
      const { shore } = this.world;
      const surfaceAt: Waves = (x, z) => shore!.surfaceAt(x, z, SEASON.time.value);
      const sea = shore && { level: shore.level, offshoreAt: (x: number, z: number) => shore.offshoreAt(x, z), surfaceAt };
      this.race = new Race(plan.race, floor.y, { size: plan.species.size, sea });
      this.raceStage = new RaceStage(this.race, plan.species.look, collider, floor.sunny);
      this.group.add(this.raceStage.group);

      if (shore && plan.race.sharks) {
        this.ambush = new Ambush(collider, shore, surfaceAt, plan.race.sharks);
        this.group.add(this.ambush.group);
      }
    }

    if (plan.funicular) {
      this.funicular = new Funicular(collider, plan.funicular, heightAt);
      this.group.add(this.funicular.group);
    }

    if (plan.piste) {
      this.piste = new Piste(collider, plan.piste, heightAt);
      this.snowboard = new Snowboard(collider, this.piste);
      this.group.add(this.piste.group, this.snowboard.group);
    }

    if (plan.photos) {
      this.photos = new PhotoCorner(this.ground, plan.photos);
      this.photoStage = new PhotoStage(this.photos, collider);
      this.group.add(this.photoStage.group);
    }

    if (plan.attractions.includes("carriages")) {
      this.carriages = new Carriages(collider, this.ground);
      this.group.add(this.carriages.group);
    }

    if (plan.attractions.includes("skateboard")) {
      this.skateboard = new Skateboard(collider);
      this.skateboard.reset();
      this.group.add(this.skateboard.group);
    }

    const { shore, pier, beach } = this.world;

    if (plan.attractions.includes("surfboard") && shore && pier) {
      this.surfboard = new Surfboard(collider, shore, pier, (x, z) => shore.surfaceAt(x, z, SEASON.time.value));
      this.group.add(this.surfboard.group);
    }

    if (plan.attractions.includes("sharks") && shore) {
      this.sharks = new Sharks(collider, shore, (x, z) => shore.surfaceAt(x, z, SEASON.time.value));
      this.group.add(this.sharks.group);
    }

    if (plan.attractions.includes("bathers") && shore && beach) {
      this.swimmers = new Swimmers(new Bay(collider, shore, (x, z) => shore.surfaceAt(x, z, SEASON.time.value)), Math.ceil(MOST_PEOPLE * SWIMMING));
      this.sunbathers = new Sunbathers(beach.towels);
      this.group.add(this.swimmers.group, this.sunbathers.group);
    }

    if (plan.attractions.includes("cornSeller") && shore) {
      this.seller = new CornSeller(findStrolls(shore, this.ground));
      this.sellerStage = new SellerStage();
      this.group.add(this.sellerStage.group);
    }
  }

  /** Lajkonik does not compete with the trumpeter, and the band falls silent for him. */
  private parades(pigeon: Vector3, dt: number): ProcessionEvent[] {
    const { isQuiet } = this;

    return this.procession?.step({ pigeon, people: this.crowd.people, carriages: this.carriages?.items ?? [], isQuiet }, dt) ?? [];
  }

  private sells(player: Vector3, dt: number): SellerEvent[] {
    return this.seller?.visit(this.ground, player, dt) ?? [];
  }

  /** Sharks scare everybody out of the water, but they only have eyes for the gull. */
  private bathe(player: Vector3, people: number, events: LifeEvent[], dt: number): void {
    const danger = this.sharks && this.sharks.state !== "away" ? player : null;
    const alarmed = this.swimmers?.step(player, Math.round(people * SWIMMING), danger, dt) ?? [];
    events.push(...alarmed.slice(0, SHOUTING).map(({ x, y, z, height }): LifeEvent => ({ type: "swimmerFled", position: new Vector3(x, y + height, z) })));
    this.sunbathers?.step(dt);
  }

  /** Those who have a way or a place of their own, but can be met and hit like anybody else. */
  private guestsAround({ x, z }: Vector3): Pedestrian[] {
    const { seller } = this;
    const others = [...(this.swimmers?.people ?? []), ...(this.sunbathers?.people ?? []), ...(this.photos?.people ?? [])];

    return [...(seller?.isOut ? [seller] : []), ...others.filter((person) => Math.hypot(person.x - x, person.z - z) < COMPANY)];
  }

  private somebodyAt(point: Vector3): Victim | null {
    const { bugler, procession, photos } = this;

    // A little above his head, which would be a surface like any other.
    if (photos?.bear.isTarget && photos.bear.contains(point, 0.16)) {
      return photos.bear;
    }

    if (bugler?.isTarget && bugler.contains(point)) {
      return bugler;
    }

    if (procession?.isOut && procession.leader.isTarget && procession.leader.contains(point)) {
      return procession.leader;
    }

    const rival = this.race?.rivals.find((bird) => bird.contains(point));

    if (rival) {
      return rival;
    }

    const marcher = procession?.marchers.find(
      ({ x, y, z, height }) => point.y > y && point.y < y + height + 0.05 && Math.hypot(point.x - x, point.z - z) < PERSON_RADIUS + 0.05,
    );

    return marcher ?? this.crowd.at(point, 0.05);
  }

  private count(impact: Impact<Victim>, events: LifeEvent[]): void {
    const { person, position, height } = impact;
    const target = this.targetOf(impact);
    person?.hit();

    if (person && !(person instanceof Bugler) && !(person instanceof Lajkonik) && !(person instanceof Rival) && !(person instanceof WhiteBear)) {
      this.takeSnack(person, events);
    }

    events.push({ type: "hit", by: "dropping", target, position, award: this.score.hit(target, height), person });
  }

  private targetOf({ person, surface, position }: Impact<Victim>): Target {
    if (person instanceof Bugler) {
      return "bugler";
    }

    if (person instanceof Lajkonik) {
      return "lajkonik";
    }

    if (person instanceof Rival) {
      return "rival";
    }

    if (person instanceof WhiteBear) {
      return "whiteBear";
    }

    if (person) {
      const unspoilt = person instanceof Swimmer ? "swimmer" : person instanceof Sunbather ? "sunbather" : "person";

      return person.isDirty ? "dirtyPerson" : unspoilt;
    }

    if (surface?.kind === "car" || surface?.kind === "carriage" || surface?.kind === "funicular") {
      return surface.kind;
    }

    if (surface?.kind !== "prop" || !this.layout) {
      return "ground";
    }

    const special = this.world.furniture.market?.at(position.x, position.z) ?? this.world.targetAt(position.x, position.z);

    if (special) {
      return special;
    }

    const { monument, cafeUmbrellas } = this.layout;

    if (monument && Math.hypot(position.x - monument.x, position.z - monument.z) < 4.5 && position.y > monument.y + 1.2) {
      return "monument";
    }

    const isTable = cafeUmbrellas.some(({ x, z, radius }) => Math.hypot(position.x - x, position.z - z) < radius + 0.4);

    return isTable ? "table" : "ground";
  }

  /** Keeps the pigeon out of people, who duck when it races past. */
  private meetPeople({ body }: Pigeon, events: LifeEvent[]): void {
    const { position, speed } = body;

    // Whoever holds the pigeon is as close as can be.
    for (const person of body.mode === "held" ? [] : this.passersby) {
      const dx = position.x - person.x;
      const dz = position.z - person.z;
      const distance = Math.hypot(dx, dz);
      const above = position.y - person.y;

      // Somebody on a pier does not notice who flies below it.
      if (distance > 1.5 || above > person.height + 1 || above < -body.radius) {
        continue;
      }

      const reach = PERSON_RADIUS * person.size + body.radius;

      if (distance < reach && above < person.height + body.radius) {
        const into = pushAway(body, person, reach);

        if (into > POKE) {
          this.takeSnack(person, events);
        }

        if (into > 2) {
          person.duck();
          person.calm = NEAR.calm;
          events.push({ type: "bumpedPerson", position: position.clone() });
        }
      } else if (body.mode === "flying" && speed > NEAR.speed && person.calm === 0) {
        const head = Math.hypot(distance, above - person.height + 0.2);

        if (head < NEAR.distance) {
          person.duck();
          person.calm = NEAR.calm;
          const top = new Vector3(person.x, person.y + person.height, person.z);
          events.push({ type: "nearMiss", position: top, award: this.score.add(NEAR_MISS) });
        }
      }
    }
  }

  /** Whoever is startled drops what is in the hands, which is as good as any other food. */
  private takeSnack(person: Passerby, events: LifeEvent[]): void {
    const kind = person.letGo();

    if (!kind) {
      return;
    }

    const place = snackPlace(person, 0.15 + Math.random() * 0.2);
    this.meals?.drop(place.x, person.y, place.z, kind, place.y - person.y);
    events.push({ type: "lostSnack", kind, position: new Vector3(person.x, person.y + person.height, person.z), person });
  }

  /** The gull snatches food out of hands while it flies past, and has to get away from its owner. */
  private steal({ body }: Pigeon, events: LifeEvent[], dt: number): void {
    const { position, speed, yaw, pitch } = body;

    if (this.loot) {
      this.loot.timeLeft -= dt;
      this.loot = this.loot.timeLeft > 0 ? this.loot : null;
    }

    if (body.mode === "flying" && !body.stunned && speed > THEFT.speed && !this.loot) {
      const beak = directionOf(yaw, pitch).multiplyScalar(THEFT.beak).add(position);
      const victim = this.crowd.everybody.find((person) => person.snack && beak.distanceTo(snackPlace(person)) < THEFT.reach);
      const kind = victim?.letGo();

      if (victim && kind) {
        this.loot = { kind, timeLeft: SWALLOW_TIME };
        this.grudge.provoke(victim);
        // Passing the head this close is no achievement of its own.
        victim.calm = NEAR.calm;

        for (let i = 0; i < LOOT_BITES; i++) {
          this.stamina.eat();
        }

        const top = new Vector3(victim.x, victim.y + victim.height, victim.z);
        events.push({ type: "stolen", kind, position: top, award: this.score.steal(kind), person: victim });
      }
    }

    if (this.grudge.step(body, this.crowd.everybody, dt)) {
      this.score.breakCombo();
      events.push({ type: "chasedAway", position: position.clone() });
    }
  }

  /** The trumpeter blocks the way like anybody else, but nobody else is worth as much. */
  private meetBugler({ body }: Pigeon, events: LifeEvent[]): void {
    const { bugler } = this;

    if (!bugler) {
      return;
    }

    const { position } = body;
    const reach = bugler.radius + body.radius;
    const above = position.y - bugler.y;

    if (!bugler.isOutside || above < 0 || above > bugler.height || Math.hypot(position.x - bugler.x, position.z - bugler.z) > reach) {
      return;
    }

    const { isTarget } = bugler;
    const into = pushAway(body, bugler, reach);

    if (isTarget && into > POKE) {
      bugler.hit(false);
      const award = this.score.hit("bugler", 0);
      events.push({ type: "hit", by: "pigeon", target: "bugler", position: position.clone(), award, person: bugler });
    }
  }

  /** Flying into him counts like a dropping, as with the trumpeter. */
  private meetLajkonik({ body }: Pigeon, events: LifeEvent[]): void {
    if (!this.procession) {
      return;
    }

    const { isOut, leader } = this.procession;
    const { position } = body;
    const reach = leader.radius + body.radius;
    const above = position.y - leader.y;

    if (!isOut || leader.scale < 0.5 || above < 0 || above > leader.height || Math.hypot(position.x - leader.x, position.z - leader.z) > reach) {
      return;
    }

    const { isTarget } = leader;
    const into = pushAway(body, leader, reach);

    if (isTarget && into > POKE) {
      leader.hit(false);
      events.push({ type: "hit", by: "pigeon", target: "lajkonik", position: position.clone(), award: this.score.hit("lajkonik", 0), person: leader });
    }
  }

  /** One can sit on his head, get into a picture with him, or fly into him, which he minds as much as a dropping. */
  private meetBear(body: PigeonBody, events: LifeEvent[], dt: number): void {
    const { photos } = this;

    if (!photos) {
      return;
    }

    const { bear } = photos;

    // The collision has taken away the speed by now.
    if (bear.isTarget && body.mode === "flying" && bear.isHitBy(body.position, this.incoming, body.radius)) {
      bear.hit(false);
      events.push({ type: "hit", by: "pigeon", target: "whiteBear", position: body.position.clone(), award: this.score.hit("whiteBear", 0), person: bear });
    }

    this.incoming.copy(body.velocity);

    for (const event of photos.step(body, dt)) {
      if (event.type === "photobomb") {
        events.push({ ...event, award: this.score.photobomb() });
      } else if (event.type !== "smile" || event.position.distanceTo(body.position) < CALL_EARSHOT) {
        events.push(event);
      }
    }

    this.photoStage!.step();
  }

  /** Lets a child run after the pigeon and hold it for a moment. */
  private meetChild({ body }: Pigeon, isTugging: boolean, events: LifeEvent[], dt: number): void {
    const event = this.chase.step(body, this.crowd.people, isTugging, dt);
    const position = body.position.clone();

    if (event === "caught") {
      this.score.breakCombo();
      this.stamina.tire(FRIGHT);
      events.push({ type: "caught", position });
    } else if (event === "escaped") {
      events.push({ type: "nearMiss", position, award: this.score.add(ESCAPE) });
    }
  }

  private skate(pigeon: Pigeon, controls: PigeonControls, events: LifeEvent[], dt: number): void {
    const board = this.skateboard;

    if (!board) {
      return;
    }

    if (isWinter()) {
      board.abandon(pigeon.body);

      return;
    }

    board.benches = this.layout?.benches ?? [];

    for (const event of board.step(pigeon.body, controls, dt)) {
      if (event.type === "crashed") {
        this.score.breakCombo();
      }

      events.push(event.type === "trick" ? { ...event, award: this.score.trick(event.trick) } : event);
    }

    pigeon.skating = board.isRidden ? { airborne: board.isAirborne, flipping: board.turned > 0 && board.turned < 0.85 } : null;
  }

  private surf(pigeon: Pigeon, controls: PigeonControls, events: LifeEvent[], dt: number): void {
    const board = this.surfboard;

    if (!board) {
      return;
    }

    for (const event of board.step(pigeon.body, controls, dt)) {
      if (event.type === "wipedOut") {
        this.score.breakCombo();
      }

      events.push(event.type === "trick" ? { ...event, award: this.score.trick(event.trick) } : event);
    }

    pigeon.skating = board.isRidden ? { airborne: board.isAirborne, flipping: false } : null;
  }

  private slide(pigeon: Pigeon, controls: PigeonControls, events: LifeEvent[], dt: number): void {
    const board = this.snowboard;

    if (!board) {
      return;
    }

    for (const event of board.step(pigeon.body, controls, dt)) {
      if (event.type === "crashed") {
        this.score.breakCombo();
      }

      events.push(event.type === "trick" ? { ...event, award: this.score.trick(event.trick) } : event);
    }

    pigeon.skating = board.isRidden ? { airborne: board.isAirborne, flipping: false, turnAt: (alpha) => board.turnAt(alpha) } : null;
  }

  /** Whoever sits on the water for too long is something to eat. */
  private meetSharks({ body }: Pigeon, { controls, tugging }: Actions, events: LifeEvent[], dt: number): void {
    for (const { type, position } of this.sharks?.step(body, { view: controls.aimYaw, isTugging: tugging }, dt) ?? []) {
      if (type === "sharkBit") {
        this.score.breakCombo();
        this.stamina.tire(FRIGHT);
      }

      events.push(type === "sharkMissed" ? { type, position, award: this.score.add(SHARK_ESCAPE) } : { type, position });
    }
  }

  /** Where there is snow, children make balls of it. */
  private dodge({ body }: Pigeon, events: LifeEvent[], dt: number): void {
    if (!isWinter()) {
      return;
    }

    // The others in a race would not be hit, which is not fair.
    if (this.race?.isRunning) {
      this.snowballs.rest();
    }

    for (const { type, position } of this.snowballs.step(body, this.crowd.people, dt)) {
      events.push(type === "hit" ? { type: "snowball", position } : { type, position, award: this.score.add(NEAR_MISS) });
    }
  }

  /** Baubles of the Christmas tree count when they break, which nobody waits for once the player is gone. */
  private meetTree(body: PigeonBody | null, events: LifeEvent[], threats: Threat[], dt: number): void {
    if (!isWinter()) {
      return;
    }

    for (const { type, position } of this.baubles?.step(body, dt) ?? []) {
      threats.push({ position, radius: 2.2 });

      if (body) {
        events.push({ type, position, award: this.score.add(type === "baubleBroke" ? BAUBLES.each : BAUBLES.all) });
      }
    }
  }

  /** Five other pigeons race against the player, who only has to sit down between them. */
  private flyRace(body: PigeonBody, events: LifeEvent[], dt: number): void {
    const { race, score } = this;
    const isBusy = this.courses?.running !== null;

    for (const event of race?.step(body, isBusy, dt) ?? []) {
      if (event.type === "raceRing") {
        this.rings.celebrate(event.ring);
        events.push({ type: "ringPassed", index: event.index, position: event.ring.position, award: score.add(COURSE.ring) });
      } else if (event.type === "raceFinished") {
        const { place, time, ring } = event;
        this.rings.celebrate(ring);
        // Whether it is a record is known where the records are.
        events.push({ type: "raceFinished", place, time, isRecord: false, position: ring.position, award: score.add(RACE_PLACES[place - 1] ?? 0) });
      } else if (event.type === "remark") {
        const { rival, topic } = event;
        events.push({ type: "remark", rival: rival.character.id, topic, position: rival.position.clone() });
      } else if (event.type === "rivalAte") {
        this.feed(event.position, events);
      } else if (event.type === "rivalDunked") {
        this.splash(event.position, body, events);
      } else {
        if (event.type === "raceStarted") {
          this.stamina.feast(RACE_DROPPINGS);
        }

        events.push(event);
      }
    }
  }

  /** A pigeon finds something on the ground, a gull takes it out of somebody's hands. */
  private feed({ x, y, z }: Vector3, events: LifeEvent[]): void {
    if (this.isThief) {
      const victim = this.crowd.everybody.find((person) => person.snack && Math.hypot(person.x - x, person.z - z) < RIVAL_REACH.hands);

      if (victim) {
        this.takeSnack(victim, events);
      }

      return;
    }

    const meal = this.meals?.within(x, y, z, RIVAL_REACH.food);

    for (let bites = meal?.bites ?? 0; bites > 0; bites--) {
      this.meals!.bite(meal!);
    }
  }

  private splash(position: Vector3, body: PigeonBody, events: LifeEvent[]): void {
    if (position.distanceTo(body.position) < EARSHOT) {
      events.push({ type: "splashed", position });
    }
  }

  /** Sharks leap at everybody in the race who flies low above the sea. */
  private meetAmbush(body: PigeonBody, events: LifeEvent[], dt: number): void {
    const { race, ambush } = this;

    if (!race || !ambush) {
      return;
    }

    this.player.position.copy(body.position);
    this.player.velocity.copy(body.velocity);
    const birds = [...(body.mode === "flying" && !body.isLimp ? [this.player] : []), ...race.rivals.filter(({ isHome }) => !isHome)];

    for (const event of ambush.step(birds, race.isRunning, dt)) {
      if (event.type !== "bit") {
        this.meetShark(event, body, events);
      } else if (event.prey instanceof Rival) {
        const { prey } = event;
        prey.stumble();
        this.splash(event.position, body, events);

        if (prey.position.distanceTo(body.position) < EARSHOT) {
          events.push({ type: "remark", rival: prey.character.id, topic: "bitten", position: prey.position.clone() });
        }
      } else {
        // The usual sharks take some strength, too, but that would be the end of the race.
        this.score.breakCombo();
        body.knock(BITTEN);
        events.push({ type: "sharkBit", position: event.position });
      }
    }
  }

  private meetShark({ type, position }: Exclude<AmbushEvent<Rival | Player>, { type: "bit" }>, body: PigeonBody, events: LifeEvent[]): void {
    if (type === "splashed") {
      this.splash(position, body, events);
    } else {
      events.push(type === "seen" ? { type: "sharkAhead", position } : { type: "sharkMissed", position, award: this.score.add(SHARK_ESCAPE) });
    }
  }

  private flyCourse(position: Vector3, events: LifeEvent[], dt: number): void {
    const { courses, score } = this;

    // All rings belong to the race while there is one.
    if (this.race?.isRunning) {
      return;
    }

    const passed = courses!.visible.map(({ ring }) => ring);
    const event = courses!.step(position, dt);

    if (event?.type === "failed") {
      events.push({ type: "courseFailed" });
    } else if (event) {
      this.rings.celebrate(passed.find((ring) => ring.position === event.position)!);

      events.push(
        event.type === "ring"
          ? { type: "ringPassed", index: event.index, position: event.position, award: score.add(COURSE.ring) }
          : {
              type: "courseFinished",
              position: event.position,
              award: score.add(COURSE.finished + Math.floor(event.secondsLeft) * COURSE.second),
            },
      );
    }
  }

  private threatsBy({ body }: Pigeon): Threat[] {
    const { position, speed, mode } = body;
    const own = mode === "flying" ? (speed > 4.5 ? 1.4 + speed * 0.16 : 0) : speed > 1.6 ? 0.9 : 0;
    const threats: Threat[] = own > 0 ? [{ position, radius: own }] : [];

    for (const { mood, x, y, z } of this.crowd.everybody) {
      if (mood === "fleeing" || mood === "chasing") {
        threats.push({ position: { x, y, z }, radius: 1.4 });
      }
    }

    return threats;
  }

  /** People with pretzels do not eat tidily. */
  private crumble(dt: number): void {
    this.untilCrumb -= dt;

    if (this.untilCrumb > 0 || !this.meals) {
      return;
    }

    const snackers = this.crowd.people.filter(({ snack, mood }) => snack && mood !== "shocked");
    const [shortest, longest] = CRUMBLE_TIME;
    this.untilCrumb = (shortest + Math.random() * (longest - shortest)) / Math.max(1, snackers.length * 0.35);
    const person = snackers[Math.floor(Math.random() * snackers.length)];

    if (person) {
      const ahead = directionOf(person.yaw + (Math.random() - 0.5), 0).multiplyScalar(0.55);
      this.meals.drop(person.x + ahead.x, person.y, person.z + ahead.z, this.world.plan.litterAt(person.x, person.z));
    }
  }

  private aim({ body }: Pigeon): SurfaceHit | null {
    const hit = this.droppings.predict(body.position, body.velocity);

    return hit && body.position.y - hit.point.y > AIM_HEIGHT ? hit : null;
  }

  private drawShadows(viewpoint: Vector3): void {
    let count = 0;

    for (const person of this.crowd.everybody) {
      // The feet of a swimmer are below the water.
      if (!(person instanceof Swimmer)) {
        const { x, y, z, size } = person;
        this.shadows.set(count++, { position: new Vector3(x, y, z), radius: 0.42 * size, color: SHADOW });
      }
    }

    for (const bird of this.flock.birds) {
      // Birds in the air are too high for a shadow that would help anybody.
      if (!bird.isAirborne && bird.position.distanceTo(viewpoint) < BIRD_SHADOW_RANGE) {
        const position = bird.position.clone();
        position.y -= bird.height;
        this.shadows.set(count++, { position, radius: 0.17 * bird.size, color: SHADOW });
      }
    }

    if (this.race && this.race.stage.distanceTo(viewpoint) < STAGE_SHADOW_RANGE) {
      const { stage, rivals } = this.race;
      this.shadows.set(count++, { position: stage.clone().setY(stage.y - STAGE.height), radius: STAGE.radius * 1.3, color: SHADOW });

      for (const { position } of rivals.filter(({ isHome }) => isHome)) {
        this.shadows.set(count++, { position: position.clone().setY(position.y - RIVAL_HEIGHT * this.world.plan.species.size), radius: 0.2, color: SHADOW });
      }
    }

    if (this.photos) {
      const { bear, tripod } = this.photos;
      this.shadows.set(count++, { position: new Vector3(bear.x, bear.y, bear.z), radius: 0.72, color: SHADOW });
      this.shadows.set(count++, { position: tripod, radius: 0.45, color: SHADOW });
    }

    for (const { body, horses } of this.carriages?.items ?? []) {
      this.shadows.set(count++, { position: new Vector3(body.x, body.y, body.z), radius: 1.35, color: SHADOW });
      this.shadows.set(count++, { position: new Vector3(horses.x, horses.y, horses.z), radius: 1.05, color: SHADOW });
    }

    for (const { x, y, z, scale } of this.procession?.isOut ? [this.procession.leader, ...this.procession.marchers] : []) {
      const radius = (x === this.procession!.leader.x ? 0.95 : 0.42) * scale;
      this.shadows.set(count++, { position: new Vector3(x, y, z), radius, color: SHADOW });
    }

    this.shadows.count = count;
  }
}

/** Where somebody holds food, or `further` in front of that. */
function snackPlace({ x, y, z, yaw, size }: Pick<Passerby, "x" | "y" | "z" | "yaw" | "size">, further = 0): Vector3 {
  const [side, height, ahead] = SNACK_PLACE;

  return new Vector3(side, height, ahead - further).multiplyScalar(size).applyAxisAngle(UP, yaw).add({ x, y, z } as Vector3);
}

/** Keeps the pigeon at a distance from somebody and returns how fast it came. */
function pushAway({ position, velocity }: PigeonBody, { x, z }: { x: number; z: number }, reach: number): number {
  const dx = position.x - x;
  const dz = position.z - z;
  const distance = Math.hypot(dx, dz);
  const [nx, nz] = distance > 0.01 ? [dx / distance, dz / distance] : [1, 0];
  const into = -(velocity.x * nx + velocity.z * nz);
  position.x += nx * (reach - distance);
  position.z += nz * (reach - distance);

  if (into > 0) {
    velocity.x += nx * into * 1.3;
    velocity.z += nz * into * 1.3;
  }

  return into;
}
