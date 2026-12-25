import { BoxGeometry, Color, GridHelper, Mesh, MeshNormalMaterial, PerspectiveCamera, Scene, WebGLRenderer } from "three";
import { FreeCamera } from "./engine/free-camera.ts";
import { Input } from "./engine/input.ts";
import { startLoop } from "./engine/loop.ts";
import { DebugPanel } from "./ui/debug-panel.ts";

const canvas = document.querySelector<HTMLCanvasElement>("#view")!;
const ui = document.querySelector<HTMLElement>("#ui")!;
const renderer = new WebGLRenderer({ canvas, antialias: true });
const scene = new Scene();
const camera = new PerspectiveCamera(65, 1, 0.05, 2000);
const input = new Input(canvas);
const freeCamera = new FreeCamera(camera);
const debugPanel = new DebugPanel(ui);

scene.background = new Color("#b9cbdc");
scene.add(new GridHelper(200, 40), new Mesh(new BoxGeometry(2, 2, 2), new MeshNormalMaterial()));
camera.position.set(0, 12, 30);

const resize = () => {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
};

addEventListener("resize", resize);
resize();

startLoop({
  step(dt) {
    freeCamera.update(input, dt);
    input.endStep();
  },

  render(_alpha, frameDt) {
    renderer.render(scene, camera);
    debugPanel.update(frameDt, () => [`${renderer.info.render.calls} calls, ${renderer.info.render.triangles} triangles`]);
  },
});
