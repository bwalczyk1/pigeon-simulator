import { Game } from "./game.ts";
import { button, element } from "./ui/elements.ts";

const canvas = document.querySelector<HTMLCanvasElement>("#view")!;
const ui = document.querySelector<HTMLElement>("#ui")!;

function showFailure(reason: string): void {
  const reload = button("Spróbuj ponownie", () => location.reload(), "primary");
  const text = `Nie udało się uruchomić gry: ${reason}`;
  ui.replaceChildren(element("section", "menu", element("h1", "", "Ojej"), element("p", "", text), reload));
}

addEventListener("game-failed", (event) => showFailure((event as CustomEvent<string>).detail));

try {
  const game = await Game.create(canvas, ui);

  if (import.meta.env.DEV) {
    Object.assign(globalThis, { game });
  }
} catch (error) {
  console.error(error);
  showFailure((error as Error).message);
}
