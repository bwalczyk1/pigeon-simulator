import { PerspectiveCamera, Scene, Vector3, WebGLRenderer } from "three";
import { FreeCamera } from "./engine/free-camera.ts";
import { Input } from "./engine/input.ts";
import { FIXED_STEP, startLoop } from "./engine/loop.ts";
import { type CameraTarget, PigeonCamera } from "./engine/pigeon-camera.ts";
import { type Actions, Life, type LifeEvent } from "./life/life.ts";
import { IDLE_CONTROLS } from "./pigeon/pigeon-body.ts";
import { Pigeon } from "./pigeon/pigeon.ts";
import { TUNING } from "./pigeon/tuning.ts";
import { browserStore, Settings } from "./settings.ts";
import { DebugPanel } from "./ui/debug-panel.ts";
import { StartScreen } from "./ui/start-screen.ts";
import { World } from "./world/world.ts";

/** East side of the square, looking west at the Cloth Hall. */
const START = { position: new Vector3(75, 14, 25), yaw: 1.25 };

/** Collision tiles needed before the pigeon can be let loose; the rest keeps loading. */
const TILES_TO_START = 6;

export class Game {
  readonly input: Input;
  readonly camera = new PerspectiveCamera(62, 1, 0.05, 2000);
  readonly pigeon: Pigeon;
  readonly view: PigeonCamera;
  readonly renderer: WebGLRenderer;
  readonly world: World;
  readonly settings: Settings;
  readonly life: Life;
  playing = false;
  private readonly scene: Scene;
  private readonly freeCamera: FreeCamera;
  private readonly startScreen: StartScreen;
  private readonly debugPanel: DebugPanel;
  private readonly lifeEvents: LifeEvent[] = [];
  private freeFlight = false;
  /** View direction to return to when the menu closes. */
  private playYaw = START.yaw;

  private constructor(
    canvas: HTMLCanvasElement,
    ui: HTMLElement,
    renderer: WebGLRenderer,
    scene: Scene,
    world: World,
    settings: Settings,
  ) {
    this.settings = settings;
    this.renderer = renderer;
    this.scene = scene;
    this.world = world;
    this.input = new Input(canvas);
    this.freeCamera = new FreeCamera(this.camera);
    this.view = new PigeonCamera(this.camera, world.collider);
    this.pigeon = new Pigeon(scene, world.collider, world.area);
    this.life = new Life(scene, world);
    this.startScreen = new StartScreen(ui, world.manifest.name, () => this.play());
    this.debugPanel = new DebugPanel(ui);
    this.restart();

    addEventListener("resize", () => this.resize());
    settings.onChange(() => this.resize());
    this.resize();

    document.addEventListener("pointerlockchange", () => {
      if (!this.input.locked) {
        this.pause();
      }
    });
  }

  static async create(canvas: HTMLCanvasElement, ui: HTMLElement): Promise<Game> {
    const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    const scene = new Scene();
    const settings = new Settings(browserStore(), matchMedia("(pointer: coarse)").matches);
    const world = await World.load(renderer, scene, "krakow-rynek", settings);
    const game = new Game(canvas, ui, renderer, scene, world, settings);
    void world.loadCollisions(START.position);
    startLoop(game);

    return game;
  }

  get ready(): boolean {
    return this.world.collisionTiles >= TILES_TO_START;
  }

  play(): void {
    if (this.playing) {
      return;
    }

    // Undoes the camera circling behind the menu, which must not change the course.
    this.view.yaw = this.playYaw;
    this.playing = true;
    this.startScreen.visible = false;
    this.input.takeLook();
    void this.input.requestLock();
  }

  pause(): void {
    if (!this.playing) {
      return;
    }

    this.playYaw = this.view.yaw;
    this.playing = false;
    this.startScreen.visible = true;
  }

  restart(): void {
    this.pigeon.place(START.position, START.yaw);
    this.pigeon.body.velocity.set(-Math.sin(START.yaw), 0, -Math.cos(START.yaw)).multiplyScalar(9);
    this.view.yaw = START.yaw;
    this.playYaw = START.yaw;
    this.view.pitch = -0.12;
    this.view.snap(this.cameraTarget());
  }

  step(dt: number): void {
    const { input, pigeon, view } = this;

    if (input.wasPressed("F4")) {
      this.toggleFreeFlight();
    }

    if (input.wasPressed("Escape")) {
      this.pause();
    }

    let actions: Actions | null = null;

    if (this.freeFlight) {
      this.freeCamera.update(input, dt);
    } else if (this.playing && this.ready) {
      if (input.wasPressed("KeyR") || pigeon.body.position.y < -20) {
        this.restart();
      }

      if (input.wasPressed("KeyV")) {
        this.toggleView();
      }

      view.turn(input, dt);

      if (pigeon.body.mode === "flying") {
        view.yaw -= input.axis("KeyA", "KeyD") * TUNING.flight.steerRate * dt;
      }

      actions = { pecking: input.isHeld("KeyE"), dropping: input.isHeld("KeyQ", "Mouse2") };
      pigeon.step(Pigeon.controlsFrom(input, view.yaw, view.pitch), actions.pecking, dt);
    }

    this.lifeEvents.push(...this.life.step(pigeon, actions, this.settings.level, dt));

    input.endStep();
  }

  render(alpha: number, frameDt: number): void {
    const { world, camera, renderer, view, pigeon } = this;
    this.startScreen.setProgress(Math.min(1, world.collisionTiles / TILES_TO_START));

    if (!this.playing && !this.freeFlight) {
      // Slowly circles the pigeon while the menu is open.
      view.yaw += frameDt * 0.06;
    }

    pigeon.render(this.playing ? alpha : 1, frameDt);

    if (!this.freeFlight) {
      if (this.playing) {
        view.look(this.input, this.settings.get("sensitivity"), this.settings.get("invertY"));
      }

      view.update(this.cameraTarget(), frameDt);
    }

    pigeon.visible = this.freeFlight || view.showsPigeon;

    world.update(camera.position);
    this.lifeEvents.length = 0;
    this.life.render(camera.position, pigeon, this.playing, this.playing ? alpha : 1, this.settings.level);
    renderer.render(this.scene, camera);
    this.debugPanel.update(frameDt, () => this.debugLines());
  }

  /** Runs the game without real time passing, for automated checks. */
  simulate(seconds: number, controls: Partial<typeof IDLE_CONTROLS> = {}, pecking = false): void {
    for (let i = 0; i < Math.round(seconds / FIXED_STEP); i++) {
      this.pigeon.step({ ...IDLE_CONTROLS, aimYaw: this.view.yaw, aimPitch: this.view.pitch, ...controls }, pecking, FIXED_STEP);
      this.pigeon.render(1, FIXED_STEP);
      this.view.update(this.cameraTarget(), FIXED_STEP);
    }

    this.world.update(this.camera.position);
    this.renderer.render(this.scene, this.camera);
  }

  toggleView(): void {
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
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, this.settings.level.pixelRatio));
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
      `${body.mode} ${body.speed.toFixed(1)} m/s, lift ${body.lift.toFixed(2)}`,
      `at ${body.position.toArray().map((value) => value.toFixed(1)).join(" ")}, yaw ${body.yaw.toFixed(2)}`,
    ];
  }
}
