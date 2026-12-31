import { MathUtils, type PerspectiveCamera, Vector3 } from "three";
import { COMBO_TIME, type Score } from "../life/score.ts";
import { MOST_DROPPINGS, type Stamina } from "../life/stamina.ts";
import { element } from "./elements.ts";
import { clock } from "./texts.ts";

const MOST_POPUPS = 16;
const NOTICE_TIME = 2.8;
/** Distance of the marker from the edge of the screen, in pixels. */
const EDGE = 56;
const MARGIN = { x: 100, y: 110 };
/** Pixels that a long text keeps from the edge. */
const GAP = 10;

export type PopupKind = "points" | "small" | "speech";

interface Popup {
  node: HTMLElement;
  position: Vector3;
  left: number;
  /** Half of its width, but not less than the usual distance from the edge. */
  margin: number;
}

const POPUP_TIME: Record<PopupKind, number> = { points: 1.5, small: 0.9, speech: 2.2 };

export interface HudState {
  score: Score;
  stamina: Stamina;
  /** Infinity in free flight. */
  timeLeft: number;
  /** The obstacle course that is being flown. */
  course: { passed: number; count: number; timeLeft: number } | null;
  /** The race that is on: the place of the player among all birds, rings, and the seconds since the start. */
  race: { place: number; birds: number; passed: number; count: number; time: number } | null;
  /** Something to show the way to, if any. */
  marker: { icon: string; position: Vector3; distance: number } | null;
  hint: string;
}

/** Points, strength, time and little texts floating over the city. */
export class Hud {
  private readonly root = element("div", "hud");
  private readonly points = element("strong", "points", "0");
  private readonly combo = element("span", "combo");
  private readonly time = element("div", "time");
  private readonly energy = element("div", "energy");
  private readonly droppings = element("div", "droppings");
  private readonly hint = element("div", "hint");
  private readonly marker = element("div", "marker");
  private readonly course = element("div", "course");
  private readonly popups: Popup[] = [];
  private shownPoints = 0;
  private noticeText = "";
  private noticeLeft = 0;
  private readonly shown = new Map<HTMLElement, string>();

  constructor(parent: HTMLElement) {
    const bar = element("div", "energy-row", element("span", "icon", "🥨"), this.energy);
    bar.setAttribute("aria-label", "Energia");
    const drops = element("div", "droppings-row", element("span", "icon", "💩"), this.droppings);
    drops.setAttribute("aria-label", "Amunicja");
    this.root.append(element("div", "score", this.points, this.combo), this.time, this.course, element("div", "stamina", bar, drops), this.hint, this.marker);
    this.root.hidden = true;
    parent.append(this.root);
    this.droppings.append(...Array.from({ length: MOST_DROPPINGS }, () => element("i")));
  }

  set visible(visible: boolean) {
    this.root.hidden = !visible;
  }

  /** Lets a text rise from a place in the city. */
  popup(text: string, position: Vector3, kind: PopupKind, color = ""): void {
    if (this.popups.length === MOST_POPUPS) {
      this.popups.shift()!.node.remove();
    }

    const label = element("span", "", text);
    const node = element("div", `popup ${kind}`, label);
    node.style.color = color;
    this.root.append(node);
    this.popups.push({ node, position: position.clone(), left: POPUP_TIME[kind], margin: Math.max(MARGIN.x, label.offsetWidth / 2 + GAP) });
  }

  /** Shows a sentence for a moment where the state of the course is. */
  notice(text: string, seconds = NOTICE_TIME): void {
    this.noticeText = text;
    this.noticeLeft = seconds;
  }

  /** Removes everything that belongs to the last round. */
  clear(): void {
    this.noticeLeft = 0;

    for (const { node } of this.popups.splice(0)) {
      node.remove();
    }

    this.shownPoints = 0;
  }

  update({ score, stamina, timeLeft, course, race, marker, hint }: HudState, camera: PerspectiveCamera, dt: number): void {
    // Counts up instead of jumping.
    this.shownPoints += Math.ceil((score.points - this.shownPoints) * Math.min(1, dt * 10));
    this.write(this.points, this.shownPoints.toLocaleString("pl-PL"));
    this.write(this.combo, score.combo > 1 ? `seria ×${score.multiplier}` : "");
    this.combo.hidden = score.combo < 2;
    this.combo.style.setProperty("--left", (score.timeLeft / COMBO_TIME).toFixed(2));
    this.time.hidden = !Number.isFinite(timeLeft);
    this.write(this.time, Number.isFinite(timeLeft) ? clock(timeLeft) : "");
    this.time.classList.toggle("ending", timeLeft <= 10);
    this.energy.style.setProperty("--energy", stamina.energy.toFixed(3));
    this.energy.classList.toggle("low", stamina.isHungry);

    for (const [i, drop] of [...this.droppings.children].entries()) {
      drop.classList.toggle("full", i < stamina.droppings);
    }

    this.write(this.hint, hint);
    this.hint.hidden = hint === "";
    this.noticeLeft = Math.max(0, this.noticeLeft - dt);
    this.course.hidden = course === null && race === null && this.noticeLeft === 0;
    this.write(this.course, race ? raceStatus(race) : course ? `⭕ ${course.passed}/${course.count}   ⏱ ${clock(course.timeLeft)}` : this.noticeText);
    this.course.classList.toggle("ending", course !== null && course.timeLeft <= 5);
    this.showMarker(marker, camera);
    this.movePopups(camera, dt);
  }

  /** Touches the page only when the text changed. */
  private write(node: HTMLElement, text: string): void {
    if (this.shown.get(node) !== text) {
      this.shown.set(node, text);
      node.textContent = text;
    }
  }

  private showMarker(marker: HudState["marker"], camera: PerspectiveCamera): void {
    this.marker.hidden = marker === null;

    if (!marker) {
      return;
    }

    const { x, y, behind } = project(marker.position, camera);
    const halfWidth = innerWidth / 2 - EDGE;
    const halfHeight = innerHeight / 2 - EDGE * 2.2;
    // What lies behind the player is shown at the lower edge on the side to turn to.
    const dx = behind ? -x * 1e3 : x * (innerWidth / 2);
    const dy = behind ? innerHeight : -y * (innerHeight / 2);
    const scale = Math.max(1, Math.abs(dx) / halfWidth, Math.abs(dy) / halfHeight);
    this.marker.style.transform = `translate(${innerWidth / 2 + dx / scale}px, ${innerHeight / 2 + dy / scale}px)`;
    this.write(this.marker, `${marker.icon} ${Math.round(marker.distance)} m`);
  }

  private movePopups(camera: PerspectiveCamera, dt: number): void {
    for (const popup of [...this.popups]) {
      popup.left -= dt;

      if (popup.left <= 0) {
        popup.node.remove();
        this.popups.splice(this.popups.indexOf(popup), 1);

        continue;
      }

      const { x, y, behind } = project(popup.position, camera);
      // Stays readable when the place itself is outside of the picture.
      const left = MathUtils.clamp(((x + 1) * innerWidth) / 2, popup.margin, innerWidth - popup.margin);
      const top = MathUtils.clamp(((1 - y) * innerHeight) / 2, MARGIN.y, innerHeight - MARGIN.y);
      popup.node.hidden = behind;
      popup.node.style.transform = `translate(${left}px, ${top}px)`;
    }
  }
}

const raceStatus = ({ place, birds, passed, count, time }: NonNullable<HudState["race"]>): string =>
  `🏁 ${place}/${birds}   ⭕ ${passed}/${count}   ⏱ ${clock(Math.floor(time))}`;

const point = new Vector3();

/** Position on the screen from -1 to 1. */
function project(position: Vector3, camera: PerspectiveCamera): { x: number; y: number; behind: boolean } {
  point.copy(position).applyMatrix4(camera.matrixWorldInverse);
  const behind = point.z > -0.05;
  point.copy(position).project(camera);

  return { x: point.x, y: point.y, behind };
}
