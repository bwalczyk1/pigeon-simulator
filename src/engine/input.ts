/** Collects keyboard and mouse state between simulation steps. */
export class Input {
  private readonly held = new Set<string>();
  private readonly pressed = new Set<string>();
  private lookX = 0;
  private lookY = 0;
  private readonly canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;

    addEventListener("keydown", (event) => {
      if (event.code === "Space" || event.code.startsWith("Arrow")) {
        event.preventDefault();
      }

      if (!event.repeat) {
        this.press(event.code);
      }
    });

    addEventListener("keyup", (event) => this.release(event.code));
    addEventListener("blur", () => this.held.clear());

    canvas.addEventListener("mousedown", (event) => {
      if (!this.locked) {
        void this.requestLock();
      }

      this.press(`Mouse${event.button}`);
    });

    addEventListener("mouseup", (event) => this.release(`Mouse${event.button}`));

    addEventListener("mousemove", (event) => {
      // Without a captured mouse, dragging still turns the view.
      if (this.locked || this.isHeld("Mouse0", "Mouse2")) {
        this.look(event.movementX, event.movementY);
      }
    });
  }

  get locked(): boolean {
    return document.pointerLockElement === this.canvas;
  }

  /** Captures the mouse. Browsers may refuse, e.g. right after Esc, so the game must not depend on it. */
  async requestLock(): Promise<void> {
    try {
      await this.canvas.requestPointerLock();
    } catch (error) {
      console.info("mouse not captured, drag to look around", error);
    }
  }

  press(code: string): void {
    this.held.add(code);
    this.pressed.add(code);
  }

  release(code: string): void {
    this.held.delete(code);
  }

  look(x: number, y: number): void {
    this.lookX += x;
    this.lookY += y;
  }

  isHeld(...codes: string[]): boolean {
    return codes.some((code) => this.held.has(code));
  }

  wasPressed(code: string): boolean {
    return this.pressed.has(code);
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
}
