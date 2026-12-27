import type { Input } from "../engine/input.ts";
import type { PigeonMode } from "../pigeon/pigeon-body.ts";
import { element } from "./elements.ts";

interface TouchButton {
  code: string;
  label: string;
  icon: string;
  className: string;
}

/** Shown while flying, on the ground or always. */
const BUTTONS: Record<"flying" | "grounded" | "riding" | "always" | "corner", TouchButton[]> = {
  flying: [
    { code: "KeyS", label: "Ląduj", icon: "🛬", className: "brake" },
    { code: "ShiftLeft", label: "Nurkuj", icon: "⤵", className: "dive" },
  ],

  grounded: [{ code: "ShiftLeft", label: "Biegnij", icon: "💨", className: "run" }],

  riding: [{ code: "KeyS", label: "Hamuj", icon: "🛑", className: "brake" }],

  always: [{ code: "KeyQ", label: "Bomba", icon: "💩", className: "drop" }],

  corner: [
    { code: "KeyV", label: "Widok", icon: "👁", className: "view" },
    { code: "KeyF", label: "Zdjęcie", icon: "📷", className: "photo-button" },
    { code: "Escape", label: "Pauza", icon: "❚❚", className: "pause" },
  ],
};

/** Buttons for everything that a finger on the picture cannot do. */
export class TouchButtons {
  private readonly root = element("div", "touch-buttons");
  private readonly groups = new Map<string, HTMLElement>();
  private readonly input: Input;
  private readonly held = new Map<HTMLElement, string>();

  constructor(parent: HTMLElement, input: Input) {
    this.input = input;

    for (const [name, buttons] of Object.entries(BUTTONS)) {
      const group = element("div", `group ${name}`, ...buttons.map((item) => this.create(item)));
      this.groups.set(name, group);
      this.root.append(group);
    }

    this.root.hidden = true;
    parent.append(this.root);
  }

  update(visible: boolean, mode: PigeonMode): void {
    this.toggle(this.root, visible);
    this.toggle(this.groups.get("flying")!, visible && (mode === "flying" || mode === "held"));
    this.toggle(this.groups.get("grounded")!, visible && mode === "grounded");
    this.toggle(this.groups.get("riding")!, visible && mode === "riding");
  }

  private create({ code, label, icon, className }: TouchButton): HTMLElement {
    const node = element("button", className, element("span", "icon", icon), element("span", "label", label));
    node.type = "button";

    node.addEventListener("pointerdown", (event) => {
      event.preventDefault();

      // Keeps the button held when the finger slides off.
      if (event.isTrusted) {
        node.setPointerCapture(event.pointerId);
      }

      this.held.set(node, code);
      node.classList.add("held");
      this.input.press(code);
    });

    for (const type of ["pointerup", "pointercancel"] as const) {
      node.addEventListener(type, () => this.release(node));
    }

    return node;
  }

  private release(node: HTMLElement): void {
    const code = this.held.get(node);

    if (code) {
      this.held.delete(node);
      node.classList.remove("held");
      this.input.release(code);
    }
  }

  /** A button that disappears under the finger never hears about its end. */
  private toggle(group: HTMLElement, visible: boolean): void {
    if (group.hidden === !visible) {
      return;
    }

    group.hidden = !visible;

    if (!visible) {
      for (const node of group.querySelectorAll("button")) {
        this.release(node);
      }
    }
  }
}
