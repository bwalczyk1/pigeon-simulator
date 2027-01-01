import { BoxGeometry, Group, Mesh, MeshBasicMaterial, type Object3D, type WebGLRenderer } from "three";
import { expect, it } from "vitest";
import { drawShadowMask } from "../src/props/shadow-mask.ts";
import type { SquareInfo } from "../src/world/tile-format.ts";

const SQUARE = { bounds: { minX: -5, maxX: 5, minZ: -5, maxZ: 5 } } as SquareInfo;

it("draws the shadows of models that are hidden in the distance", () => {
  const near = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
  const far = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
  const group = new Group().add(near, far);
  near.name = "near";
  far.name = "far";
  far.visible = false;
  let drawn: string[] = [];

  const renderer = {
    capabilities: { maxTextureSize: 4096 },
    setRenderTarget() {},
    clear() {},
    initRenderTarget() {},
    copyTextureToTexture() {},

    render(scene: Object3D) {
      drawn = scene.children.filter(({ visible }) => visible).map(({ name }) => name);
    },
  };

  drawShadowMask(renderer as unknown as WebGLRenderer, [near, far], SQUARE);

  expect(drawn).toEqual(["near", "far"]);
  expect(group.children.map(({ name, visible }) => [name, visible])).toEqual([["near", true], ["far", false]]);
});
