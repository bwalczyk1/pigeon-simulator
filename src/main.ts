import { Game } from "./game.ts";

const canvas = document.querySelector<HTMLCanvasElement>("#view")!;
const ui = document.querySelector<HTMLElement>("#ui")!;

try {
  const game = await Game.create(canvas, ui);

  if (import.meta.env.DEV) {
    Object.assign(globalThis, { game });
  }
} catch (error) {
  console.error(error);
  const message = document.createElement("section");
  message.className = "start";
  message.textContent = `Nie udało się uruchomić gry: ${(error as Error).message}`;
  ui.append(message);
}
