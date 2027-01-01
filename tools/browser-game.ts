/** What the checks of all maps need to play the running game; only for the console of `npm run dev`. */
import { Vector3 } from "three";
import type { Game } from "../src/game.ts";

export const game = (globalThis as unknown as { game: Game }).game;
const { pigeon, view, world } = game;
const { body } = pigeon;

export interface Result {
  name: string;
  ok: boolean;
  detail: string;
}

export const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Puts the pigeon into the air and looks in a direction. */
export function start(x: number, y: number, z: number, yaw = 0, speed = 0): void {
  game.restart();
  body.place(new Vector3(x, y, z), yaw);
  body.velocity.set(-Math.sin(yaw) * speed, 0, -Math.cos(yaw) * speed);
  view.yaw = yaw;
  view.pitch = -0.1;
}

/** Sinks with the brakes on until something stops the pigeon. */
export function land(x: number, y: number, z: number): boolean {
  start(x, y, z);

  for (let i = 0; i < 80 && body.mode === "flying"; i++) {
    game.simulate(0.1, "KeyS");
  }

  return body.mode === "grounded";
}

/** Lets the game run and draw, no matter whether the browser draws this tab right now. */
export function run(seconds: number): void {
  game.simulate(seconds);
  game.render(1, 1 / 60);
}

/** Highest point of the map below a place, not counting trees and the like. */
export const heightAt = (x: number, z: number) => world.collider.groundBelow(new Vector3(x, world.collider.sky, z), world.collider.sky + 150)?.point.y ?? NaN;

export function expect(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(message);
  }
}

/** Plays without any record, and leaves the one of the player as it was. */
export function withoutRecord<T>(play: () => T): T {
  const { id } = world.plan;
  const key = `pigeon-simulator.records${id === "krakow-rynek" ? "" : `.${id}`}`;
  const saved = { text: localStorage.getItem(key), points: game.records.points, combo: game.records.combo, race: game.records.race };
  Object.assign(game.records, { points: 0, combo: 0, race: 0 });
  game.records.submit({ points: 0, combo: 0 });

  try {
    return play();
  } finally {
    game.quit();
    localStorage.removeItem(key);
    Object.assign(game.records, { points: saved.points, combo: saved.combo, race: saved.race });

    if (saved.text !== null) {
      localStorage.setItem(key, saved.text);
    }
  }
}
