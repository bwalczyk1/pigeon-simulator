import { PerspectiveCamera, Scene, Vector3, WebGLRenderer } from "three";
import { FreeCamera } from "./engine/free-camera.ts";
import { CLICK, Input } from "./engine/input.ts";
import { FIXED_STEP, startLoop } from "./engine/loop.ts";
import { type CameraTarget, PigeonCamera } from "./engine/pigeon-camera.ts";
import { Resolution } from "./engine/resolution.ts";
import { Sound } from "./engine/sound.ts";
import { Feedback } from "./feedback.ts";
import { RING_RADIUS } from "./life/courses.ts";
import { type Actions, Life, type LifeEvent } from "./life/life.ts";
import { KRAKOW } from "./maps/krakow.ts";
import type { MapPlan } from "./maps/map-plan.ts";
import { addressOf, choosePlan, type Lock, lockOf, PLANS } from "./maps/plans.ts";
import { isDownloaded, type News, takeNews } from "./news.ts";
import { PhotoCamera } from "./photo/photo-camera.ts";
import { PhotoPanel } from "./photo/photo-panel.ts";
import { deliver, develop } from "./photo/picture.ts";
import { Pigeon } from "./pigeon/pigeon.ts";
import { Records } from "./records.ts";
import { Round, type RoundKind } from "./round.ts";
import { Settings } from "./settings.ts";
import { browserStore } from "./storage.ts";
import { DebugPanel } from "./ui/debug-panel.ts";
import { Hints } from "./ui/hints.ts";
import { Hud, type HudState } from "./ui/hud.ts";
import { FOOD_ICONS } from "./ui/texts.ts";
import { Menu } from "./ui/menu.ts";
import { TouchButtons } from "./ui/touch-buttons.ts";
import { SEASON } from "./world/season.ts";
import type { Waves } from "./world/shore.ts";
import { World } from "./world/world.ts";

const DROP_KEYS = ["KeyQ", "Mouse2"];

/** Seconds at the end of a round that can be heard. */
const COUNTDOWN = 10;
/** With this few droppings left, the way to the next food is shown. */
const SHORT_OF_DROPPINGS = 2;
const FOOD_IN_REACH = 2;
const RING_IN_REACH = 8;
/** The surfboard helps against sharks only if it is close enough to swim there. */
const BOARD = { inReach: 2, tooFar: 14 };
const LAJKONIK_IN_REACH = 12;
/** His calls would cover it from here on. */
const CORN_IN_REACH = 28;
/** A course shows where it begins from this distance on. */
const COURSE_NEARBY = 170;
/** The same for a snowboard at the top of its slope. */
const SNOWBOARD_NEARBY = { inReach: 3, marker: 260 };
/** The same for the White Bear, until the player has seen him. */
const BEAR_NEARBY = { inReach: 20, marker: 190 };
/** The same for the stage of a race, until the player has been there; the hint explains it from closer by. */
const STAGE_NEARBY = { inReach: 7, hint: 26, marker: 90 };

/** Pixels along the longer side of a photograph; phones have less memory. */
const PHOTO_SIZE = { phone: 1920, computer: 2560 };

type Mode = "menu" | "playing" | "paused" | "photo" | "finished";

/** Like lockOf, but during development `&unlocked` in the address opens every map. */
function findLock(plan: MapPlan): Lock | null {
  return import.meta.env.DEV && new URLSearchParams(location.search).has("unlocked") ? null : lockOf(plan, browserStore());
}

export class Game {
  readonly input: Input;
  readonly camera = new PerspectiveCamera(62, 1, 0.05, 2000);
  readonly pigeon: Pigeon;
  readonly view: PigeonCamera;
  readonly renderer: WebGLRenderer;
  readonly world: World;
  readonly settings: Settings;
  readonly life: Life;
  readonly round = new Round();
  readonly records: Records;
  mode: Mode = "menu";
  private readonly scene: Scene;
  private readonly freeCamera: FreeCamera;
  private readonly menu: Menu;
  private readonly photoCamera: PhotoCamera;
  private readonly photoPanel: PhotoPanel;
  private readonly hud: Hud;
  private readonly buttons: TouchButtons;
  private readonly debugPanel: DebugPanel;
  private readonly sound = new Sound();
  private readonly feedback: Feedback;
  private readonly resolution = new Resolution();
  private readonly hints = new Hints();
  private freeFlight = false;
  private usesTouch: boolean | null = null;

  private constructor(
    canvas: HTMLCanvasElement,
    ui: HTMLElement,
    renderer: WebGLRenderer,
    scene: Scene,
    world: World,
    settings: Settings,
    news: readonly News[],
  ) {
    this.settings = settings;
    this.renderer = renderer;
    this.scene = scene;
    this.world = world;
    this.camera.far = world.farthest;
    this.records = new Records(browserStore(), world.plan.id);
    this.input = new Input(canvas);
    this.freeCamera = new FreeCamera(this.camera);
    this.view = new PigeonCamera(this.camera, world.collider);
    this.pigeon = new Pigeon(scene, world.collider, world.area, world.plan.species);
    this.life = new Life(scene, world);
    this.hud = new Hud(ui);
    this.buttons = new TouchButtons(ui, this.input);
    this.feedback = new Feedback(this.hud, this.sound, world.plan);

    this.menu = new Menu(ui, world.plan, world.manifest.name, settings, this.records, {
      play: (kind) => this.play(kind),
      resume: () => this.resume(),
      restart: () => this.play(this.round.kind),
      photograph: () => this.photograph(),
      quit: () => this.end(),
      travel: (plan) => this.travel(plan),
      lockOf: findLock,
    });

    this.photoCamera = new PhotoCamera(this.camera, world.collider);
    this.useWindAndSea();

    this.photoPanel = new PhotoPanel(ui, canvas, this.photoCamera, world.plan.words.greeting, {
      take: () => void this.takePhoto(),
      leave: () => this.leavePhotoMode(),
    });

    if (news.length > 0) {
      this.menu.showNews(news);
    }

    this.debugPanel = new DebugPanel(ui);
    this.restart();
    this.applySettings();
    this.listen(canvas);
  }

  static async create(canvas: HTMLCanvasElement, ui: HTMLElement): Promise<Game> {
    const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    const scene = new Scene();
    const settings = new Settings(browserStore(), matchMedia("(pointer: coarse)").matches);
    // Has to look for the map of an earlier visit before this one downloads it.
    const news = await takeNews(browserStore(), () => isDownloaded(World.manifestUrl(KRAKOW.id)));
    const plan = choosePlan(location.search, settings.get("map"), (wanted) => findLock(wanted) === null);
    const world = await World.load(renderer, scene, plan, settings);
    const game = new Game(canvas, ui, renderer, scene, world, settings, news);
    void world.loadCollisions(world.plan.start.position);
    startLoop(game);

    return game;
  }

  get ready(): boolean {
    return this.world.collisionTiles >= this.world.plan.tilesToStart;
  }

  get playing(): boolean {
    return this.mode === "playing";
  }

  /** Whether a timed round is under way, be it paused or not. */
  private get isInRound(): boolean {
    return this.round.kind === "timed" && (this.playing || this.mode === "paused");
  }

  /** The bird rises in the wind and swims on the waves, and no camera gets wet. */
  private useWindAndSea(): void {
    const { shore } = this.world;
    const { body } = this.pigeon;
    body.wind = (position) => this.world.updraft?.updraftAt(position) ?? 0;

    if (shore) {
      const waves: Waves = (x, z) => shore.surfaceAt(x, z, SEASON.time.value);

      for (const swimmer of [body, this.view, this.photoCamera]) {
        swimmer.waves = waves;
      }
    }
  }

  /** Opens the page anew with another map, because the world and everybody in it are built once. */
  private travel(plan: MapPlan): void {
    this.settings.set("map", plan.id);
    location.assign(addressOf(plan, location));
  }

  /** Starts a new round or an endless flight. */
  play(kind: RoundKind = "free"): void {
    this.keepResult();
    this.round.start(kind);
    this.restart();
    this.resume();
  }

  resume(): void {
    this.mode = "playing";
    this.menu.hide();
    this.hud.visible = true;
    this.input.releaseAll();
    this.input.takeLook();
    this.sound.start();
    void this.input.capture();
  }

  pause(): void {
    if (!this.playing) {
      return;
    }

    this.leave("paused");
    this.sound.pause();
    this.menu.showPause();
  }

  /** Stops the world and lets the player walk around the pigeon with a camera. */
  photograph(): void {
    if (!this.playing && this.mode !== "paused") {
      return;
    }

    this.leave("photo");
    this.sound.pause();
    this.menu.hide();
    this.input.capturesMouse = false;
    this.input.takeLook();
    this.pigeon.firstPerson = false;
    this.photoCamera.start(this.pigeon.body.position, this.view.yaw, this.view.pitch);
    this.photoPanel.show(this.input.usesTouch);
  }

  /** The picture as the player sees it, but sharper, with its filter and border. */
  developPhoto(): HTMLCanvasElement {
    const { renderer, camera, world } = this;
    const longest = this.input.usesTouch ? PHOTO_SIZE.phone : PHOTO_SIZE.computer;
    renderer.setPixelRatio(Math.max(renderer.getPixelRatio(), longest / Math.max(innerWidth, innerHeight)));
    renderer.setSize(innerWidth, innerHeight, false);
    // The size of the snowflakes depends on that of the picture.
    world.update(camera.position, renderer.domElement.height, 0);
    renderer.render(this.scene, camera);
    // Has to happen before the browser shows the canvas, which empties it.
    const picture = develop(renderer.domElement, this.photoPanel.look, this.world.plan.words.greeting);
    this.resize();

    return picture;
  }

  /** What the player asks for: a timed round counts as if its time were up, anything else just ends. */
  end(): void {
    if (this.isInRound) {
      // The world was silent during the pause.
      this.sound.start();
      this.finish();
    } else {
      this.quit();
    }
  }

  quit(): void {
    this.leave("menu");
    this.menu.showStart();
  }

  /** Puts everything back to how a flight begins. */
  restart(): void {
    this.respawn();
    this.life.reset();
    this.hud.clear();
    this.sound.stopCall();
  }

  step(dt: number): void {
    const { input, pigeon, mode } = this;

    if (input.wasPressed("F4")) {
      this.toggleFreeFlight();
    }

    if (input.wasPressed("KeyM")) {
      this.settings.set("muted", !this.settings.get("muted"));
    }

    if (input.wasPressed("Escape")) {
      this.pause();
    }

    if (mode === "photo") {
      this.controlPhoto();
      input.endStep();

      return;
    }

    if (mode === "paused") {
      input.endStep();

      return;
    }

    if (mode === "playing" && input.wasPressed("KeyF")) {
      this.photograph();
      input.endStep();

      return;
    }

    let actions: Actions | null = null;

    if (this.freeFlight) {
      this.freeCamera.update(input, dt);
    } else if (this.playing && this.ready) {
      actions = this.control(dt);
    }

    const events = this.life.step(pigeon, actions, this.settings.level, dt);

    if (actions) {
      this.keepTimes(events);
      this.feedback.hearPigeon(pigeon, dt);
      this.feedback.show(events, dt);
      this.count(dt);
    }

    input.endStep();
  }

  render(alpha: number, frameDt: number): void {
    const { world, camera, renderer, view, pigeon, playing, mode } = this;
    const { body } = pigeon;
    const { level } = this.settings;
    const isPhoto = mode === "photo";
    const lifeDt = mode === "paused" || isPhoto ? 0 : frameDt;

    if (!playing && mode !== "paused" && !isPhoto && !this.freeFlight) {
      // Slowly circles the pigeon while the menu is open.
      view.yaw += Math.min(frameDt, 0.1) * 0.06;
    }

    const share = playing ? alpha : 1;
    pigeon.render(share, lifeDt);

    if (isPhoto) {
      this.photoCamera.update(this.input, Math.min(frameDt, 0.1));
    } else if (!this.freeFlight) {
      if (playing) {
        view.look(this.input, this.settings.get("sensitivity"), this.settings.get("invertY"));
      }

      view.update(this.cameraTarget(), frameDt);
    }

    pigeon.visible = this.freeFlight || isPhoto || view.showsPigeon;
    camera.updateMatrixWorld();
    world.update(camera.position, renderer.domElement.height, isPhoto ? 0 : Math.min(frameDt, 0.1));
    this.life.render(camera.position, pigeon, playing, share, level, lifeDt);
    renderer.render(this.scene, camera);
    const { skateboard, surfboard } = this.life;
    const isRolling = playing && skateboard !== null && body.mode === "riding" && !skateboard.isAirborne;
    const isInWind = playing && (body.mode !== "riding" || this.life.snowboard !== null);
    this.sound.update(camera.position, view.yaw, isInWind ? body.speed : 0, camera.position.y);
    this.sound.roll(isRolling ? skateboard.speed : 0);

    if (world.shore) {
      const { x, y, z } = camera.position;
      const distance = Math.hypot(Math.max(0, -world.shore.offshoreAt(x, z)), y * 0.8);
      this.sound.sea(1 / (1 + (distance / 28) ** 2), surfboard?.isRidden && !surfboard.isAirborne ? surfboard.speed : 0);
    }

    this.updateInterface(frameDt);

    if (playing && this.settings.get("quality") === "auto" && world.isSolid && this.resolution.update(frameDt)) {
      this.resize();
    }
  }

  /** Runs the game with some keys held and without real time passing, for automated checks. */
  simulate(seconds: number, ...keys: string[]): void {
    for (const key of keys) {
      this.input.press(key);
    }

    for (let i = 0; i < Math.round(seconds / FIXED_STEP); i++) {
      this.step(FIXED_STEP);
      this.view.update(this.cameraTarget(), FIXED_STEP);
    }

    for (const key of keys) {
      this.input.release(key);
    }
  }

  private listen(canvas: HTMLCanvasElement): void {
    addEventListener("resize", () => this.resize());
    this.settings.onChange((key) => {
      this.applySettings();

      if (key === "christmas") {
        this.life.resettle();
        this.leaveMarket();
      }
    });

    document.addEventListener("pointerlockchange", () => {
      if (!this.input.locked) {
        this.pause();
      }
    });

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        this.pause();
        this.sound.pause();
      }
    });

    canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      this.pause();
      dispatchEvent(new CustomEvent("game-failed", { detail: "Karta graficzna przestała odpowiadać." }));
    });
  }

  private controlPhoto(): void {
    const { input } = this;

    if (input.wasPressed("Enter", "Space")) {
      void this.takePhoto();
    } else if (input.wasPressed("KeyF")) {
      this.leavePhotoMode();
    } else if (input.wasPressed("Escape")) {
      this.closePhotoMode();
      this.mode = "paused";
      this.menu.showPause();
    }
  }

  private async takePhoto(): Promise<void> {
    const picture = this.developPhoto();
    this.photoPanel.blink();
    void this.sound.shutter();

    try {
      await deliver(picture, this.world.plan.words.fileName, this.input.usesTouch);
    } catch (error) {
      console.error("the photograph was not saved", error);
      this.photoPanel.say("Nie udało się zapisać zdjęcia. Spróbuj jeszcze raz.");
    }
  }

  private leavePhotoMode(): void {
    this.closePhotoMode();
    this.resume();
  }

  private closePhotoMode(): void {
    this.photoPanel.hide();
    this.photoCamera.stop();
    this.input.capturesMouse = true;
    this.pigeon.firstPerson = this.view.mode === "first-person";
  }

  /** Moves the pigeon and returns what the player does besides flying. */
  private control(dt: number): Actions {
    const { input, pigeon, view } = this;

    if (input.wasPressed("KeyR")) {
      this.keepResult();
      this.round.start(this.round.kind);
      this.restart();
    } else if (pigeon.body.position.y < -20) {
      this.respawn();
    }

    if (input.wasPressed("KeyV")) {
      this.toggleView();
    }

    view.turn(input, dt);

    if (pigeon.body.mode === "flying" || pigeon.body.mode === "riding") {
      view.yaw -= input.axis("KeyA", "KeyD") * pigeon.body.tuning.flight.steerRate * dt;
    }

    const controls = Pigeon.controlsFrom(input, view.yaw, view.pitch);
    pigeon.step(controls, this.life.mealFor(pigeon), dt);

    // A quick tap may begin and end between two steps.
    const dropping = input.isHeld(...DROP_KEYS) || input.wasPressed(...DROP_KEYS);

    return { dropping, tugging: input.wasPressed("Space", CLICK), controls };
  }

  private count(dt: number): void {
    const { round } = this;
    const before = Math.ceil(round.timeLeft);
    const isOver = round.step(dt);
    const now = Math.ceil(round.timeLeft);

    if (now !== before && now > 0 && now <= COUNTDOWN) {
      this.sound.tick();
    }

    if (isOver) {
      this.finish();
    }
  }

  /** A round that the player starts anew does not end with a result, but its points count, too. */
  private keepResult(): void {
    if (this.isInRound) {
      const { points, longestCombo: combo } = this.life.score;
      this.records.submit({ points, combo });
    }
  }

  /** Finds out which races were faster than any before. */
  private keepTimes(events: readonly LifeEvent[]): void {
    for (const event of events) {
      if (event.type === "raceFinished") {
        event.isRecord = this.records.submitRace(event.time);
      }
    }
  }

  private finish(): void {
    const { points, hits, longestCombo: combo } = this.life.score;
    const closed = PLANS.filter((plan) => findLock(plan));
    const isRecord = this.records.submit({ points, combo });
    const opened = closed.find((plan) => !findLock(plan)) ?? null;
    this.leave("finished");
    this.sound.stopCall();
    this.sound.finish(isRecord);
    this.menu.showResult({ points, hits, combo, isRecord, opened });
  }

  private leave(mode: Mode): void {
    this.mode = mode;
    this.hud.visible = false;
    this.input.releaseAll();
    this.input.free();
  }

  private respawn(): void {
    const { position, yaw } = this.world.plan.start;
    this.pigeon.place(position, yaw);
    this.pigeon.body.velocity.set(-Math.sin(yaw), 0, -Math.cos(yaw)).multiplyScalar(9);
    this.view.yaw = yaw;
    this.view.pitch = -0.12;
    this.view.snap(this.cameraTarget());
  }

  private updateInterface(frameDt: number): void {
    const { input, life, pigeon, playing } = this;
    const { mode } = pigeon.body;
    const eating = playing && life.mealFor(pigeon) !== null;

    if (input.usesTouch !== this.usesTouch) {
      this.usesTouch = input.usesTouch;
      this.menu.usesTouch = input.usesTouch;
      document.body.classList.toggle("touch", input.usesTouch);
    }

    this.menu.setProgress(Math.min(1, this.world.collisionTiles / this.world.plan.tilesToStart));
    this.buttons.update(playing && input.usesTouch, mode);

    if (playing) {
      this.hud.update(this.hudState(eating, frameDt), this.camera, frameDt);
    }

    this.debugPanel.update(frameDt, () => this.debugLines());
  }

  private hudState(eating: boolean, dt: number): HudState {
    const { life, pigeon, round, input } = this;
    const { body } = pigeon;
    const { stamina, score } = life;
    const course = life.courses?.running ?? null;
    const race = life.race?.isRunning ? life.race : null;
    const updraft = body.wind?.(body.position) ?? 0;
    const stage = life.race?.state === "counting" ? "counting" : this.distanceToStage() < STAGE_NEARBY.hint ? "near" : null;

    return {
      score,
      stamina,
      timeLeft: round.timeLeft,
      course: course && { passed: course.passed, count: course.rings.length, timeLeft: course.timeLeft },
      race: race && { place: race.place, birds: race.rivals.length + 1, passed: race.passed, count: race.rings.length, time: race.time },
      marker: this.marker(),
      hint: this.hints.choose({ body, stamina, eating, usesTouch: input.usesTouch, flapping: pigeon.isFlapping, species: this.world.plan.species.id, updraft, wind: this.world.plan.words.wind, race: stage, onSnow: life.snowboard?.isRidden ?? false }, dt),
    };
  }

  /** Metres to a race that can begin and that the player does not know yet; Infinity if there is none. */
  private distanceToStage(): number {
    const { race } = this.life;

    return race?.state === "open" && !race.wasFlown ? race.stage.distanceTo(this.pigeon.body.position) : Infinity;
  }

  /** What the player needs to find: the next ring, a way out of the water, food, or the beginning of a course. */
  private marker(): HudState["marker"] {
    const { life, pigeon } = this;
    const { position, mode } = pigeon.body;
    const { stamina, courses } = life;

    const at = (icon: string, place: Vector3, nearest: number, farthest = Infinity) => {
      const distance = place.distanceTo(position);

      return distance > nearest && distance < farthest ? { icon, position: place, distance } : null;
    };

    // Above the hoop, where it does not cover the way through.
    const above = (ring: Vector3) => new Vector3(ring.x, ring.y + RING_RADIUS + 1, ring.z);
    const goal = life.race?.next;

    if (goal) {
      return at(goal === life.race!.rings.at(-1) ? "🏁" : "⭕", above(goal.position), RING_IN_REACH);
    }

    if (courses?.running) {
      return at("⭕", above(courses.running.next!.position), RING_IN_REACH);
    }

    if (life.sharks?.isHunting && life.surfboard) {
      const { x, y, z } = life.surfboard.position;

      return at("🏄", new Vector3(x, y + 1, z), BOARD.inReach, BOARD.tooFar);
    }

    if (stamina.isHungry || stamina.droppings <= SHORT_OF_DROPPINGS) {
      const meal = life.meals?.nearest(position.x, position.z);
      const lying = meal ? at(FOOD_ICONS[meal.kind], new Vector3(meal.x, meal.y + 0.4, meal.z), FOOD_IN_REACH) : null;
      const snack = life.isThief ? life.nearestSnack(position) : null;
      const held = snack ? at(FOOD_ICONS[snack.kind], snack.position, FOOD_IN_REACH) : null;

      return held && (!lying || held.distance < lying.distance) ? held : lying;
    }

    const { procession } = life;

    if (procession?.isOut && procession.leader.isTarget) {
      const { x, y, z, height } = procession.leader;
      const lajkonik = at("🎉", new Vector3(x, y + height + 0.8, z), LAJKONIK_IN_REACH);

      if (lajkonik) {
        return lajkonik;
      }
    }

    const { seller } = life;

    if (life.isThief && seller?.isOut && !seller.isSoldOut) {
      const { x, y, z, height } = seller;
      const corn = at("🌽", new Vector3(x, y + height + 1.6, z), CORN_IN_REACH);

      if (corn) {
        return corn;
      }
    }

    const stage = this.distanceToStage() < STAGE_NEARBY.marker ? life.race!.stage : null;
    const rings = mode === "flying" ? (courses?.visible ?? []) : [];
    const bear = life.photos && !life.photos.isKnown ? life.photos.bear : null;
    const board = life.snowboard && !life.snowboard.isRidden ? life.snowboard.position : null;

    const [start] = [
      stage && at("🏁", new Vector3(stage.x, stage.y + 3.6, stage.z), STAGE_NEARBY.inReach),
      board && at("🏂", new Vector3(board.x, board.y + 1.2, board.z), SNOWBOARD_NEARBY.inReach, SNOWBOARD_NEARBY.marker),
      bear && at("🐻‍❄️", new Vector3(bear.x, bear.y + bear.height + 1, bear.z), BEAR_NEARBY.inReach, BEAR_NEARBY.marker),
      ...rings.map(({ ring }) => at("⭕", above(ring.position), RING_IN_REACH, COURSE_NEARBY)),
    ]
      .filter((marker) => marker !== null)
      .sort((a, b) => a.distance - b.distance);

    return start ?? null;
  }

  private applySettings(): void {
    const { settings } = this;
    this.sound.setVolume(settings.get("muted") ? 0 : settings.get("volume"));
    this.world.christmas = settings.get("christmas");
    this.resolution.reset();
    this.resize();
  }

  /** The Christmas market is there at once, and a pigeon in the middle of its tree or a stall could not get out. */
  private leaveMarket(): void {
    const { pigeon, world } = this;
    const { body } = pigeon;
    const { x, y, z } = body.position;

    if (!world.furniture.market?.at(x, z)) {
      return;
    }

    const top = world.collider.groundBelow(new Vector3(x, 60, z), 100)?.point.y ?? y;

    if (y < top) {
      pigeon.place(new Vector3(x, top + body.radius, z), body.yaw);
    }
  }

  private toggleView(): void {
    this.view.toggleMode();
    this.pigeon.firstPerson = this.view.mode === "first-person";
  }

  private cameraTarget(): CameraTarget {
    const { body, position, roll } = this.pigeon;

    return { position, roll, speed: body.speed, grounded: body.mode === "grounded" };
  }

  private toggleFreeFlight(): void {
    this.freeFlight = !this.freeFlight;
    this.freeCamera.yaw = this.view.yaw;
    this.freeCamera.pitch = this.view.pitch;
  }

  private resize(): void {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, this.settings.level.pixelRatio) * this.resolution.scale);
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }

  private debugLines(): string[] {
    const { info } = this.renderer;
    const { body } = this.pigeon;
    const { tiles, square, streets } = this.world;

    return [
      `${info.render.calls} calls, ${(info.render.triangles / 1e6).toFixed(2)} M triangles`,
      `${((tiles.textureBytes + (square?.textureBytes ?? 0) + streets.textureBytes) / 1e6).toFixed(0)} MB textures, levels ${tiles.levels.join("")}`,
      `quality ${this.settings.quality}, ${this.renderer.domElement.width} x ${this.renderer.domElement.height}`,
      `${body.mode} ${body.speed.toFixed(1)} m/s, lift ${body.lift.toFixed(2)}`,
      `at ${body.position.toArray().map((value) => value.toFixed(1)).join(" ")}, yaw ${body.yaw.toFixed(2)}`,
    ];
  }
}
