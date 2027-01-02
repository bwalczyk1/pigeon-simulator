import type { MapPlan } from "../maps/map-plan.ts";
import { goalOf, type Lock, PLANS } from "../maps/plans.ts";
import { introOf, type News, NEWS } from "../news.ts";
import type { Records } from "../records.ts";
import { ROUND_TIME, type RoundKind } from "../round.ts";
import type { Settings, SettingValues } from "../settings.ts";
import { button, element } from "./elements.ts";
import { BIRDS, plural, stopwatch } from "./texts.ts";

const keyboard = ({ name, of, hurry }: (typeof BIRDS)["gull"]): [string, string][] => [
  ["Mysz / ← → ↑ ↓", "kierunek lotu i patrzenia"],
  ["W / lewy przycisk", "machanie skrzydłami, na ziemi chodzenie"],
  ["Spacja / klik", "start z ziemi"],
  ["Q / prawy przycisk", "bomba"],
  ["S", "hamowanie i lądowanie"],
  ["Żółty okrąg", `stań w nim, a ${name} naje się bez klawiszy`],
  ["Shift", `nurkowanie, ${hurry}`],
  ["A / D", "skręt"],
  ["V", `widok z oczu ${of}`],
  ["F", "tryb fotograficzny"],
  ["M", "dźwięk"],
  ["R / Esc", "od nowa / pauza"],
];

const touch = ({ name }: (typeof BIRDS)["gull"]): [string, string][] => [
  ["Przytrzymaj", "machanie skrzydłami, na ziemi chodzenie"],
  ["Przesuń", "skręt, wznoszenie i nurkowanie"],
  ["Zostaw palec z boku", "ciągły skręt"],
  ["Dotknij", "start z ziemi"],
  ["🛬", "hamowanie i lądowanie"],
  ["Żółty okrąg", `stań w nim, a ${name} naje się bez klawiszy`],
  ["💩", "bomba"],
  ["📷", "tryb fotograficzny"],
];

const QUALITIES: [SettingValues["quality"], string][] = [
  ["auto", "Automatyczna"],
  ["low", "Niska"],
  ["medium", "Średnia"],
  ["high", "Wysoka"],
];

export interface Result {
  points: number;
  hits: number;
  combo: number;
  isRecord: boolean;
  /** The map to which this round has opened the way. */
  opened: MapPlan | null;
}

export interface MenuActions {
  play(kind: RoundKind): void;
  resume(): void;
  restart(): void;
  photograph(): void;
  /** Ends a timed round with its result, and leads to the start from anywhere else. */
  quit(): void;
  /** Goes to another map. */
  travel(plan: MapPlan): void;
  /** What keeps a map closed, or null when it is open. */
  lockOf(plan: MapPlan): Lock | null;
}

/** Everything the player sees when not flying: news, start, pause, result and settings. */
export class Menu {
  private readonly root = element("section", "menu");
  private readonly head = element("div", "menu-head");
  private readonly actions = element("div", "menu-actions");
  private readonly bar = element("div", "progress");
  private readonly news = element("div", "news");
  /** Choices between the maps and the seasons, before the start only. */
  private readonly choices = element("div", "choices");
  private readonly maps = element("div", "maps");
  private readonly controls = element("ul", "controls");
  private readonly sections: HTMLElement;
  /** Buttons that need the city. */
  private flights: HTMLButtonElement[] = [];
  private readonly records: Records;
  private readonly plan: MapPlan;
  private readonly mapName: string;
  private readonly bird: (typeof BIRDS)["gull"];
  private readonly handlers: MenuActions;
  private progress = 0;
  private starting = true;

  constructor(parent: HTMLElement, plan: MapPlan, mapName: string, settings: Settings, records: Records, handlers: MenuActions) {
    this.plan = plan;
    this.bird = BIRDS[plan.species.id];
    this.mapName = mapName;
    this.records = records;
    this.handlers = handlers;

    this.sections = element(
      "div",
      "",
      section("Sterowanie", this.controls, true),
      section("Ustawienia", createSettings(settings, plan.season === "choice")),
      section(`Co nowego w wersji ${NEWS[0].version}`, createNews(NEWS[0])),
      section("Źródła i licencje", createCredits()),
    );

    this.choices.append(this.maps);

    if (plan.season === "choice") {
      this.choices.append(createSeasons(settings));
    }

    this.root.append(this.head, this.news, this.choices, this.actions, this.bar, this.sections);

    parent.append(this.root);
    this.usesTouch = false;
    this.showStart();
  }

  set usesTouch(usesTouch: boolean) {
    this.controls.replaceChildren(
      ...(usesTouch ? touch : keyboard)(this.bird).map(([key, action]) => element("li", "", element("kbd", "", key), action)),
    );
  }

  hide(): void {
    this.root.hidden = true;

    // Some browsers leave the focus on the invisible button, which would then receive all keys.
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }

  /** Tells a player who comes back what has changed, before the start. */
  showNews(news: readonly News[]): void {
    this.show("Co nowego? 🎉", `${introOf(news[0])} Wersja ${news[0].version}:`);
    this.news.replaceChildren(...news.map(createNews));
    this.news.hidden = false;
    this.sections.hidden = true;
    this.flights = [];
    this.actions.replaceChildren(button("Super, lecimy dalej!", () => this.showStart(), "primary"));
  }

  showStart(): void {
    const { points, race } = this.records;
    const bests = [points > 0 ? `Rekord rundy: ${format(points)} pkt` : "", race > 0 ? `Najszybszy wyścig: ${stopwatch(race)}` : ""];
    this.show("Pigeon Simulator", this.mapName, bests.filter(Boolean).join(" · "));
    this.starting = true;
    this.choices.hidden = false;
    // A round may have opened one of them.
    this.maps.replaceChildren(...createMaps(this.plan, this.handlers));

    this.flights = [
      button(`Runda na punkty (${ROUND_TIME / 60}\u00a0min)`, () => this.handlers.play("timed"), "primary"),
      button("Lot bez limitu czasu", () => this.handlers.play("free")),
    ];

    this.actions.replaceChildren(...this.flights);
    this.setProgress(this.progress);
  }

  showPause(): void {
    this.show("Pauza", `${this.bird.Name} zaczeka.`);

    this.actions.replaceChildren(
      button("Wróć do gry", () => this.handlers.resume(), "primary"),
      button("📸 Tryb fotograficzny", () => this.handlers.photograph()),
      button("Od nowa", () => this.handlers.restart()),
      button("Zakończ", () => this.handlers.quit()),
    );
  }

  showResult({ points, hits, combo, isRecord, opened }: Result): void {
    const best = isRecord ? "Nowy rekord! 🏆" : `Rekord rundy: ${format(this.records.points)} pkt`;
    const details = `${plural(hits, "trafienie", "trafienia", "trafień")}, najdłuższa seria: ${combo}`;
    this.show("Koniec rundy!", details, best, ...this.findGoals(points));
    this.head.insertBefore(element("strong", "result", `${format(points)} pkt`), this.head.children[1]);

    this.actions.replaceChildren(
      button("Jeszcze raz", () => this.handlers.play("timed"), opened ? "" : "primary"),
      button("Lot bez limitu czasu", () => this.handlers.play("free")),
      button("Menu główne", () => this.handlers.quit()),
    );

    if (opened) {
      this.head.append(element("p", "opened", `${opened.icon} Nowa mapa odblokowana: ${opened.title}!`));
      this.actions.prepend(button(`Leć na nową mapę: ${opened.title}`, () => this.handlers.travel(opened), "primary"));
    }
  }

  /** What a round was short of to open another map. */
  private findGoals(points: number): string[] {
    return PLANS.flatMap((plan) => {
      const lock = plan.unlock?.map === this.plan.id ? this.handlers.lockOf(plan) : null;

      return lock ? [`🔒 ${plan.title}: zabrakło ${format(lock.needed - points)} pkt`] : [];
    });
  }

  /** Share of the city that has to be there before the pigeon can fly. */
  setProgress(progress: number): void {
    if (progress === this.progress && !this.starting) {
      return;
    }

    this.progress = progress;
    const ready = progress >= 1;
    this.starting = !ready;
    this.bar.hidden = ready;
    this.bar.style.setProperty("--progress", String(progress));
    this.bar.textContent = `Wczytuję miasto… ${Math.round(progress * 100)}%`;

    for (const item of this.flights) {
      item.disabled = !ready;
    }
  }

  private show(title: string, ...lines: string[]): void {
    this.root.hidden = false;
    this.root.scrollTop = 0;
    this.news.hidden = true;
    this.choices.hidden = true;
    this.sections.hidden = false;
    this.head.replaceChildren(element("h1", "", title), ...lines.filter(Boolean).map((line) => element("p", "", line)));
  }
}

const format = (points: number) => points.toLocaleString("pl-PL");

function section(title: string, content: HTMLElement, open = false): HTMLElement {
  const details = element("details", "", element("summary", "", title), content);
  details.open = open;

  return details;
}

function createNews({ changes }: News): HTMLElement {
  return element("ul", "changes", ...changes.map(([icon, text]) => element("li", "", element("span", "icon", icon), element("span", "", text))));
}

/** Where to fly, and as whom, with what has to be done first for maps that are still closed. */
function createMaps(current: MapPlan, { travel, lockOf }: Pick<MenuActions, "travel" | "lockOf">): HTMLElement[] {
  const goals: HTMLElement[] = [];

  const buttons = PLANS.map((plan) => {
    const lock = lockOf(plan);

    const node = button(`${lock ? "🔒" : plan.icon} ${plan.title}`, () => {
      if (plan !== current) {
        travel(plan);
      }
    });

    node.setAttribute("aria-pressed", String(plan === current));

    node.disabled = lock !== null;
    const goal = goalOf(plan, lockOf);

    if (goal) {
      const text = element("p", "goal", `Zdobądź ${format(goal.needed)} pkt w ${ROUND_TIME / 60}\u00a0min ${goal.place}, aby odblokować ${plan.title}`);
      text.style.setProperty("--progress", String(goal.best / goal.needed));
      goals.push(text);
    }

    return node;
  });

  const group = element("div", "seasons", ...buttons);
  group.style.setProperty("--choices", String(buttons.length));
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", "Mapa");

  return [group, ...goals];
}

/** Two buttons of which one is always pressed. */
function createSeasons(settings: Settings): HTMLElement {
  const buttons = ([[true, "🎄 Świąteczny wieczór"], [false, "☀️ Zwykły dzień"]] as const).map(([isChristmas, label]) => {
    const node = button(label, () => settings.set("christmas", isChristmas));
    const show = () => node.setAttribute("aria-pressed", String(settings.get("christmas") === isChristmas));
    settings.onChange(show);
    show();

    return node;
  });

  const group = element("div", "seasons", ...buttons);
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", "Pora roku");

  return group;
}

function createSettings(settings: Settings, hasChristmas: boolean): HTMLElement {
  const quality = element("select");

  quality.append(
    ...QUALITIES.map(([value, label]) => {
      const option = element("option", "", label);
      option.value = value;

      return option;
    }),
  );

  quality.value = settings.get("quality");
  quality.addEventListener("change", () => settings.set("quality", quality.value as SettingValues["quality"]));

  const slider = (key: "volume" | "sensitivity", min: number, max: number) => {
    const input = element("input");
    input.type = "range";
    input.min = String(min);
    input.max = String(max);
    input.step = "0.05";
    input.value = String(settings.get(key));
    input.addEventListener("input", () => settings.set(key, Number(input.value)));

    return input;
  };

  const checkbox = (key: "muted" | "invertY" | "christmas") => {
    const input = element("input");
    input.type = "checkbox";
    input.checked = settings.get(key);
    input.addEventListener("change", () => settings.set(key, input.checked));

    settings.onChange((changed) => {
      if (changed === key) {
        input.checked = settings.get(key);
      }
    });

    return input;
  };

  const rows: [string, HTMLElement][] = [
    ...(hasChristmas ? [["Świąteczny wieczór", checkbox("christmas")] as [string, HTMLElement]] : []),
    ["Jakość obrazu", quality],
    ["Głośność", slider("volume", 0, 1)],
    ["Wycisz dźwięk", checkbox("muted")],
    ["Czułość skrętu", slider("sensitivity", 0.4, 2)],
    ["Odwróć górę i dół", checkbox("invertY")],
  ];

  return element("div", "settings", ...rows.map(([label, control]) => element("label", "", element("span", "", label), control)));
}

function link(text: string, url: string): HTMLAnchorElement {
  const created = element("a", "", text);
  created.href = url;
  created.target = "_blank";
  created.rel = "noopener";

  return created;
}

function createCredits(): HTMLElement {
  return element(
    "div",
    "credits",
    element(
      "p",
      "",
      "Model 3D miasta: ",
      link("Główny Urząd Geodezji i Kartografii", "https://www.geoportal.gov.pl"),
      " (geoportal.gov.pl), zdjęcia Krakowa z 2021 r., Sopotu z 2024 r. i Zakopanego z 2025 r., przetworzony: wygładzone ściany, wyczyszczony bruk i ulice. Stamtąd są też wysokości Tatr (numeryczny model terenu NMT, siatka 100 m).",
    ),
    element(
      "p",
      "",
      "Położenie latarni, ławek, drzew, lasów i obrysy budynków: © autorzy ",
      link("OpenStreetMap", "https://www.openstreetmap.org/copyright"),
      ", licencja ODbL.",
    ),
    element("p", "", "Biblioteki: three.js, three-mesh-bvh, meshoptimizer (MIT) i Basis Universal (Apache 2.0)."),
    element("p", "", "Ptaki, ludzie, samochody, morze i dźwięki powstają w kodzie gry. Żaden turysta nie ucierpiał."),
  );
}
