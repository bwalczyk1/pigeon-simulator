import { button, element } from "../ui/elements.ts";
import { FILTERS, type Filter, svgMatrix } from "./filters.ts";
import { DISTANCE, type PhotoCamera, TILT, ZOOM } from "./photo-camera.ts";
import type { Look } from "./picture.ts";

export interface PhotoActions {
  take(): void;
  leave(): void;
}

const HELP = {
  mouse: "Przeciągnij, aby obrócić. Kółko: odległość, W A S D: przesunięcie, Enter: zdjęcie, F: powrót.",
  touch: "Przeciągnij palcem, aby obrócić, i dwoma, aby się zbliżyć.",
};

const NAMESPACE = "http://www.w3.org/2000/svg";

/** Sliders, filters and buttons of the photo mode, with the filter and the border shown on the picture itself. */
export class PhotoPanel {
  readonly look: Look = { filter: FILTERS[0], isPostcard: false };
  private readonly root = element("div", "photo");
  private readonly border: HTMLElement;
  private readonly flash = element("div", "photo-flash");
  private readonly help = element("p", "photo-help");
  private readonly sliders: { input: HTMLInputElement; read: () => number }[] = [];
  private readonly chips: { node: HTMLButtonElement; filter: Filter }[];
  private readonly postcard = button("🖼 Pocztówka", () => this.choose({ ...this.look, isPostcard: !this.look.isPostcard }));
  private readonly canvas: HTMLCanvasElement;
  private readonly camera: PhotoCamera;
  /** Distance between two fingers. */
  private pinch: number | null = null;

  constructor(parent: HTMLElement, canvas: HTMLCanvasElement, camera: PhotoCamera, greeting: string, actions: PhotoActions) {
    this.canvas = canvas;
    this.camera = camera;
    this.border = element("div", "photo-border", element("span", "", greeting));

    this.chips = FILTERS.map((filter) => ({
      filter,
      node: button(filter.name, () => this.choose({ ...this.look, filter })),
    }));

    const looks = element("div", "photo-looks", this.postcard, ...this.chips.map(({ node }) => node));
    looks.setAttribute("role", "group");
    looks.setAttribute("aria-label", "Wygląd zdjęcia");

    const panel = element(
      "section",
      "photo-panel",
      looks,
      element(
        "div",
        "photo-sliders",
        this.slider("Odległość", DISTANCE, 0.05, () => camera.distance, (value) => (camera.distance = value)),
        this.slider("Przybliżenie", ZOOM, 0.05, () => camera.zoom, (value) => (camera.zoom = value)),
        this.slider("Pochylenie", TILT, 1, () => camera.tilt, (value) => (camera.tilt = value)),
      ),
      element("div", "photo-buttons", button("Wróć do gry", () => actions.leave()), button("📸 Zrób zdjęcie", () => actions.take(), "primary")),
    );

    this.root.append(createFilters(), this.border, this.flash, this.help, panel);
    this.root.hidden = true;
    this.border.hidden = true;
    this.choose(this.look);
    parent.append(this.root);
    this.listen();
  }

  show(usesTouch: boolean): void {
    this.root.hidden = false;
    this.say(usesTouch ? HELP.touch : HELP.mouse);
    this.choose(this.look);
    this.update();
  }

  hide(): void {
    this.root.hidden = true;
    this.canvas.style.filter = "";
    this.pinch = null;
  }

  /** Moves the sliders after the wheel or two fingers changed something. */
  update(): void {
    for (const { input, read } of this.sliders) {
      input.value = String(read());
    }
  }

  /** Shows a sentence at the upper edge for a few seconds. */
  say(text: string): void {
    this.help.textContent = text;
    restartAnimation(this.help, "on");
  }

  /** The screen turns white for a moment. */
  blink(): void {
    restartAnimation(this.flash, "on");
  }

  private choose(look: Look): void {
    Object.assign(this.look, look);

    for (const { node, filter } of this.chips) {
      node.setAttribute("aria-pressed", String(filter === look.filter));
    }

    this.postcard.setAttribute("aria-pressed", String(look.isPostcard));
    this.border.hidden = !look.isPostcard;
    this.canvas.style.filter = look.filter.matrix && !this.root.hidden ? `url(#photo-${look.filter.id})` : "";
  }

  private slider(label: string, { min, max }: { min: number; max: number }, step: number, read: () => number, write: (value: number) => void): HTMLElement {
    const input = element("input");
    input.type = "range";
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.addEventListener("input", () => write(Number(input.value)));
    // Otherwise the next keys would move the slider instead of the camera.
    input.addEventListener("pointerup", () => input.blur());
    this.sliders.push({ input, read });

    return element("label", "", element("span", "", label), input);
  }

  private listen(): void {
    const { canvas } = this;

    const approach = (factor: number) => {
      this.camera.distance = Math.min(DISTANCE.max, Math.max(DISTANCE.min, this.camera.distance * factor));
      this.update();
    };

    canvas.addEventListener(
      "wheel",
      (event) => {
        if (!this.root.hidden) {
          event.preventDefault();
          approach(Math.exp(event.deltaY * 0.0015));
        }
      },
      { passive: false },
    );

    canvas.addEventListener(
      "touchmove",
      ({ touches: [first, second] }) => {
        if (this.root.hidden || !second) {
          this.pinch = null;

          return;
        }

        const spread = Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY);
        approach(this.pinch === null ? 1 : this.pinch / Math.max(1, spread));
        this.pinch = spread;
      },
      { passive: true },
    );

    canvas.addEventListener("touchend", () => (this.pinch = null));
  }
}

function restartAnimation(node: HTMLElement, className: string): void {
  node.classList.remove(className);
  // The browser has to notice that it was gone.
  void node.offsetWidth;
  node.classList.add(className);
}

/** One filter for every look, because some browsers do not notice when a filter changes. */
function createFilters(): SVGSVGElement {
  const svg = document.createElementNS(NAMESPACE, "svg");
  svg.setAttribute("width", "0");
  svg.setAttribute("height", "0");
  svg.setAttribute("aria-hidden", "true");
  svg.style.position = "absolute";

  for (const filter of FILTERS) {
    const node = document.createElementNS(NAMESPACE, "filter");
    node.id = `photo-${filter.id}`;
    node.setAttribute("color-interpolation-filters", "sRGB");
    const matrix = document.createElementNS(NAMESPACE, "feColorMatrix");
    matrix.setAttribute("type", "matrix");
    matrix.setAttribute("values", svgMatrix(filter));
    node.append(matrix);
    svg.append(node);
  }

  return svg;
}
