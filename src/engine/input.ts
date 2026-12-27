import { Press } from "./press.ts";
import { TouchSteering } from "./touch-steering.ts";

/** Pressed for one step when the left mouse button or a finger was released quickly. */
export const CLICK = "Click";
/** Held as long as a finger rests on the screen. */
export const TOUCH = "Touch";

/** How far a click may wobble, in pixels of mouse movement. */
const MOUSE_WOBBLE = 40;
const FINGER_WOBBLE = 45;

/** Collects keyboard, mouse and touch state between simulation steps. */
export class Input {
  /** Set by the first touch and unset by the mouse, because some computers have both. */
  usesTouch = matchMedia("(pointer: coarse)").matches;
  /** Whether a click on the picture captures the mouse; not while there are sliders to be moved. */
  capturesMouse = true;
  private readonly held = new Set<string>();
  private readonly pressed = new Set<string>();
  private lookX = 0;
  private lookY = 0;
  private finger: number | null = null;
  private readonly steering = new TouchSteering();
  private readonly mousePress = new Press(MOUSE_WOBBLE);
  private readonly fingerPress = new Press(FINGER_WOBBLE);
  private readonly canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;

    addEventListener("keydown", (event) => {
      // Buttons and sliders of the menu need their keys themselves.
      if (event.target instanceof Element && event.target.closest("button, input, select, summary, a")) {
        return;
      }

      if (event.code === "Space" || event.code.startsWith("Arrow")) {
        event.preventDefault();
      }

      if (!event.repeat) {
        this.press(event.code);
      }
    });

    addEventListener("keyup", (event) => this.release(event.code));
    addEventListener("blur", () => this.releaseAll());
    this.listenToMouse();
    this.listenToTouch();
  }

  get locked(): boolean {
    return document.pointerLockElement === this.canvas;
  }

  /** Steering of a finger that rests beside its starting point: -1 (left) to 1 (right). */
  get touchTurn(): number {
    return this.finger === null ? 0 : this.steering.turn;
  }

  /** Captures the mouse or hides the bars of a phone. Browsers may refuse, so the game must not depend on it. */
  async capture(): Promise<void> {
    if (this.usesTouch) {
      try {
        await document.documentElement.requestFullscreen?.({ navigationUI: "hide" });
      } catch (error) {
        console.info("no full screen", error);
      }

      return;
    }

    try {
      await this.canvas.requestPointerLock();
    } catch (error) {
      console.info("mouse not captured, drag to look around", error);
    }
  }

  /** Gives the mouse back. */
  free(): void {
    if (this.locked) {
      document.exitPointerLock();
    }
  }

  press(code: string): void {
    this.held.add(code);
    this.pressed.add(code);
  }

  release(code: string): void {
    this.held.delete(code);
  }

  releaseAll(): void {
    this.held.clear();
    this.finger = null;
  }

  look(x: number, y: number): void {
    this.lookX += x;
    this.lookY += y;
  }

  isHeld(...codes: string[]): boolean {
    return codes.some((code) => this.held.has(code));
  }

  wasPressed(...codes: string[]): boolean {
    return codes.some((code) => this.pressed.has(code));
  }

  /** -1, 0 or 1 depending on which of the two keys is held. */
  axis(negative: string, positive: string): number {
    return Number(this.held.has(positive)) - Number(this.held.has(negative));
  }

  /** Mouse movement in pixels since the last call. */
  takeLook(): { x: number; y: number } {
    const look = { x: this.lookX, y: this.lookY };
    this.lookX = 0;
    this.lookY = 0;

    return look;
  }

  /** Forgets single presses; call once per simulation step. */
  endStep(): void {
    this.pressed.clear();
  }

  private listenToMouse(): void {
    this.canvas.addEventListener("mousedown", (event) => {
      this.usesTouch = false;

      if (!this.locked && this.capturesMouse) {
        void this.capture();
      }

      if (event.button === 0) {
        this.mousePress.begin(event.timeStamp);
      }

      this.press(`Mouse${event.button}`);
    });

    addEventListener("mouseup", (event) => {
      if (event.button === 0 && this.isHeld("Mouse0") && this.mousePress.end(event.timeStamp)) {
        this.pressed.add(CLICK);
      }

      this.release(`Mouse${event.button}`);
    });

    addEventListener("mousemove", (event) => {
      this.mousePress.move(event.movementX, event.movementY);

      // Without a captured mouse, dragging still turns the view.
      if (this.locked || this.isHeld("Mouse0", "Mouse2")) {
        this.look(event.movementX, event.movementY);
      }
    });

    // The right button belongs to the game.
    this.canvas.addEventListener("contextmenu", (event) => event.preventDefault());
  }

  /** The first finger on the picture flies the pigeon; buttons are separate elements with fingers of their own. */
  private listenToTouch(): void {
    const { canvas, steering, fingerPress } = this;
    const own = (event: TouchEvent) => [...event.changedTouches].find((touch) => touch.identifier === this.finger);

    canvas.addEventListener(
      "touchstart",
      (event) => {
        // Otherwise the browser would send mouse events for the same touch.
        event.preventDefault();
        this.usesTouch = true;

        if (this.finger !== null) {
          return;
        }

        const [touch] = event.changedTouches;
        this.finger = touch.identifier;
        steering.begin(touch.clientX, touch.clientY);
        fingerPress.begin(event.timeStamp);
        this.press(TOUCH);
      },
      { passive: false },
    );

    canvas.addEventListener(
      "touchmove",
      (event) => {
        event.preventDefault();
        const touch = own(event);

        if (touch) {
          const { x, y } = steering.move(touch.clientX, touch.clientY);
          fingerPress.move(x, y);
          this.look(x, y);
        }
      },
      { passive: false },
    );

    const lift = (event: TouchEvent) => {
      event.preventDefault();

      if (!own(event)) {
        return;
      }

      this.finger = null;
      this.release(TOUCH);

      if (event.type === "touchend" && fingerPress.end(event.timeStamp)) {
        this.pressed.add(CLICK);
      }
    };

    canvas.addEventListener("touchend", lift, { passive: false });
    canvas.addEventListener("touchcancel", lift, { passive: false });
  }
}
