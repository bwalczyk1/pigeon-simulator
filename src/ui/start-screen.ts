const CONTROLS: [string, string][] = [
  ["Mysz", "kierunek lotu i patrzenia"],
  ["← → ↑ ↓", "to samo bez myszy"],
  ["Spacja / W", "machanie skrzydłami, start z ziemi"],
  ["A / D", "skręt"],
  ["S", "hamowanie i lądowanie"],
  ["Shift", "nurkowanie, na ziemi bieg"],
  ["W A S D", "chodzenie"],
  ["Lewy przycisk", "to samo co W"],
  ["E", "dziobanie"],
  ["V", "widok z oczu gołębia"],
  ["R", "powrót na start"],
];

/** Shown while loading and whenever the mouse is not captured. */
export class StartScreen {
  private readonly element = document.createElement("section");
  private readonly button = document.createElement("button");
  private readonly bar = document.createElement("div");

  constructor(parent: HTMLElement, mapName: string, onStart: () => void) {
    this.element.className = "start";

    const rows = CONTROLS.map(([key, action]) => {
      const row = document.createElement("li");
      const label = document.createElement("kbd");
      label.textContent = key;
      row.append(label, action);

      return row;
    });

    const title = document.createElement("h1");
    title.textContent = "Pigeon Simulator";
    const place = document.createElement("p");
    place.textContent = mapName;
    const list = document.createElement("ul");
    list.append(...rows);
    this.bar.className = "progress";
    this.button.disabled = true;
    this.button.addEventListener("click", onStart);
    const credits = document.createElement("small");
    credits.textContent =
      "Model 3D miasta: Główny Urząd Geodezji i Kartografii (geoportal.gov.pl), przetworzony. " +
      "Położenie latarni, ławek i drzew: © autorzy OpenStreetMap (openstreetmap.org/copyright).";
    this.element.append(title, place, list, this.button, this.bar, credits);
    parent.append(this.element);
    this.setProgress(0);
  }

  set visible(visible: boolean) {
    this.element.hidden = !visible;
  }

  setProgress(progress: number): void {
    const ready = progress >= 1;
    this.button.disabled = !ready;
    this.button.textContent = ready ? "Leć!" : `Wczytuję Rynek… ${Math.round(progress * 100)}%`;
    this.bar.style.setProperty("--progress", String(progress));
    this.bar.hidden = ready;
  }
}
