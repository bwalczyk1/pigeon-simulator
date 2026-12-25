import { PerspectiveCamera, Scene, WebGLRenderer } from "three";
import { FreeCamera } from "./engine/free-camera.ts";
import { Input } from "./engine/input.ts";
import { startLoop } from "./engine/loop.ts";
import { DebugPanel } from "./ui/debug-panel.ts";
import { World } from "./world/world.ts";

const canvas = document.querySelector<HTMLCanvasElement>("#view")!;
const ui = document.querySelector<HTMLElement>("#ui")!;
const renderer = new WebGLRenderer({ canvas, antialias: true });
const scene = new Scene();
const camera = new PerspectiveCamera(65, 1, 0.05, 2000);
const input = new Input(canvas);
const freeCamera = new FreeCamera(camera);
const debugPanel = new DebugPanel(ui);
const world = await World.load(renderer, scene, "krakow-rynek");

camera.position.set(60, 45, 110);
void world.loadCollisions(camera.position);

const resize = () => {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
};

addEventListener("resize", resize);
resize();

const render = () => {
  world.update(camera.position);
  renderer.render(scene, camera);
};

startLoop({
  step(dt) {
    freeCamera.update(input, dt);
    input.endStep();
  },

  render(_alpha, frameDt) {
    render();

    debugPanel.update(frameDt, () => [
      `${renderer.info.render.calls} calls, ${(renderer.info.render.triangles / 1e6).toFixed(2)} M triangles`,
      `${(world.tiles.textureBytes / 1e6).toFixed(0)} MB textures, levels ${world.tiles.levels.join("")}`,
      `${world.collisionTiles} collision tiles`,
      `at ${camera.position.toArray().map((value) => value.toFixed(1)).join(" ")}`,
    ]);
  },
});

if (import.meta.env.DEV) {
  Object.assign(globalThis, { game: { camera, freeCamera, input, render, renderer, scene, world } });
}
