import { BoxGeometry, PerspectiveCamera, Vector3 } from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { applyFilter, FILTERS, svgMatrix } from "../src/photo/filters.ts";
import { DISTANCE, PhotoCamera } from "../src/photo/photo-camera.ts";
import { fileName } from "../src/photo/picture.ts";
import { Collider } from "../src/world/collider.ts";

const filter = (id: string) => FILTERS.find((item) => item.id === id)!;

describe("filters", () => {
  const paint = (id: string, color: number[]) => {
    const pixels = Uint8ClampedArray.from([...color, 255]);
    applyFilter(pixels, filter(id));

    return [...pixels];
  };

  it("leave the original alone and keep white, black and opacity in place", () => {
    expect(paint("none", [12, 200, 99])).toEqual([12, 200, 99, 255]);
    expect(paint("vivid", [255, 255, 255])).toEqual([255, 255, 255, 255]);
    expect(paint("grey", [0, 0, 0])).toEqual([0, 0, 0, 255]);
  });

  it("take away or add colour", () => {
    const [r, g, b] = paint("grey", [200, 80, 40]);
    expect(r === g && g === b).toBe(true);
    const vivid = paint("vivid", [200, 80, 40]);
    expect(vivid[0] - vivid[2]).toBeGreaterThan(160);
    const [red, , blue] = paint("old", [120, 120, 120]);
    expect(red).toBeGreaterThan(blue + 25);
  });

  it("are the same on the screen", () => {
    for (const item of FILTERS) {
      const values = svgMatrix(item).split(" ").map(Number);
      expect(values).toHaveLength(20);
      const color = [180, 90, 60];
      const pixels = Uint8ClampedArray.from([...color, 255]);
      applyFilter(pixels, item);

      for (let row = 0; row < 3; row++) {
        const [r, g, b, , added] = values.slice(row * 5, row * 5 + 5);
        const shown = Math.min(255, Math.max(0, r * color[0] + g * color[1] + b * color[2] + added * 255));
        expect(Math.abs(shown - pixels[row])).toBeLessThan(1);
      }
    }
  });
});

describe("PhotoCamera", () => {
  let camera: PerspectiveCamera;
  let photo: PhotoCamera;
  const subject = new Vector3(0, 5, 0);
  const held = new Set<string>();
  let look = { x: 0, y: 0 };

  const input = {
    axis: (negative: string, positive: string) => Number(held.has(positive)) - Number(held.has(negative)),
    takeLook: () => {
      const taken = look;
      look = { x: 0, y: 0 };

      return taken;
    },
  } as unknown as Parameters<PhotoCamera["update"]>[0];

  beforeAll(() => {
    // A wall 2 m to the west of the pigeon.
    const collider = new Collider();
    collider.addGeometry(new BoxGeometry(0.5, 20, 20), new Vector3(-2.25, 5, 0));
    camera = new PerspectiveCamera(62, 1.5, 0.05, 100);
    camera.position.set(0, 5.2, 1.6);
    photo = new PhotoCamera(camera, collider);
    photo.start(subject, 0, 0);
  });

  it("looks at the pigeon from every side", () => {
    photo.update(input, 0.1);
    expect(camera.position.z).toBeGreaterThan(1);
    look = { x: 400, y: 100 };
    photo.update(input, 0.1);
    const ahead = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const wanted = subject.clone().setY(5.16).sub(camera.position).normalize();
    expect(ahead.dot(wanted)).toBeGreaterThan(0.999);
  });

  it("stays in front of walls", () => {
    photo.start(subject, -Math.PI / 2, 0);
    photo.distance = DISTANCE.max;
    photo.update(input, 0.1);
    expect(camera.position.x).toBeGreaterThan(-2);
    expect(camera.position.x).toBeLessThan(-1.7);
  });

  it("does not go too far aside, and zooms and tilts", () => {
    photo.start(subject, 0, 0);
    held.add("KeyD");

    for (let i = 0; i < 200; i++) {
      photo.update(input, 0.1);
    }

    held.clear();
    expect(camera.position.x).toBeGreaterThan(4);
    expect(camera.position.x).toBeLessThan(5.1);
    const { fov } = camera;
    photo.zoom = 2;
    photo.tilt = 20;
    photo.update(input, 0.1);
    expect(Math.tan((camera.fov * Math.PI) / 360) * 2).toBeCloseTo(Math.tan((fov * Math.PI) / 360));
    expect(camera.rotation.z).toBeCloseTo((20 * Math.PI) / 180);
    photo.stop();
    expect(camera.fov).toBe(fov);
  });
});

describe("fileName", () => {
  it("sorts by time", () => {
    expect(fileName("golab-krakow", new Date(2026, 11, 7, 9, 5, 3))).toBe("golab-krakow-2026-12-07-090503.jpg");
  });
});
