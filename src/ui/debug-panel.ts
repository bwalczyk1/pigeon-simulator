const REFRESH_INTERVAL = 0.5;

/** Small overlay with frame statistics, toggled with F3. */
export class DebugPanel {
  private readonly element = document.createElement("pre");
  private elapsed = 0;
  private frames = 0;
  private slowest = 0;

  constructor(parent: HTMLElement) {
    this.element.className = "debug";
    this.element.hidden = true;
    parent.append(this.element);

    addEventListener("keydown", (event) => {
      if (event.code === "F3") {
        event.preventDefault();
        this.element.hidden = !this.element.hidden;
      }
    });
  }

  update(frameDt: number, details: () => string[]): void {
    this.elapsed += frameDt;
    this.frames++;
    this.slowest = Math.max(this.slowest, frameDt);

    if (this.elapsed < REFRESH_INTERVAL) {
      return;
    }

    if (!this.element.hidden) {
      const fps = Math.round(this.frames / this.elapsed);
      const slowest = (this.slowest * 1000).toFixed(1);
      this.element.textContent = [`${fps} fps, slowest ${slowest} ms`, ...details()].join("\n");
    }

    this.elapsed = 0;
    this.frames = 0;
    this.slowest = 0;
  }
}
