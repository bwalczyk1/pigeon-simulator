import { type BufferGeometry, Color, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { createCob } from "../src/life/corn-model.ts";
import { FOOD_MODELS } from "../src/life/food-models.ts";
import { createPerson } from "../src/life/person-model.ts";

const triangles = ({ index, attributes }: BufferGeometry) => (index ?? attributes.position).count / 3;

/** Every corner with its colour, as hue from 0 to 1. */
function cornersOf({ attributes: { position, color } }: BufferGeometry) {
  return Array.from({ length: position.count }, (_, i) => ({
    point: new Vector3().fromBufferAttribute(position, i),
    hue: new Color(color.getX(i), color.getY(i), color.getZ(i)).getHSL({ h: 0, s: 0, l: 0 }).h,
  }));
}

const isYellow = (hue: number) => hue > 0.1 && hue < 0.16;
const isGreen = (hue: number) => hue > 0.24 && hue < 0.36;

describe("corn on the cob", () => {
  const shape = { length: 0.3, radius: 0.05, rows: 10, kernels: 8, leaves: 4 };
  const corners = cornersOf(createCob(shape));
  const thickness = (from: number, to: number) =>
    Math.max(...corners.filter(({ point: { y }, hue }) => isYellow(hue) && y >= from * shape.length && y <= to * shape.length).map(({ point: { x, z } }) => Math.hypot(x, z)));

  it("is yellow and gets thinner towards its tip", () => {
    expect(thickness(0.1, 0.4)).toBeGreaterThan(shape.radius);
    expect(thickness(0.7, 0.8)).toBeLessThan(thickness(0.1, 0.4) * 0.9);
    expect(thickness(0.95, 1.1)).toBeLessThan(thickness(0.1, 0.4) * 0.6);
  });

  it("has green leaves around its lower half that bend outwards", () => {
    const leaves = corners.filter(({ hue }) => isGreen(hue)).map(({ point }) => point);
    const highest = leaves.reduce((best, point) => (point.y > best.y ? point : best));

    expect(highest.y).toBeLessThan(shape.length * 0.6);
    expect(Math.hypot(highest.x, highest.z)).toBeGreaterThan(shape.radius * 1.5);
  });

  it("turns all its faces outwards", () => {
    const { position } = createCob({ ...shape, leaves: 0 }).attributes;
    const point = (i: number) => new Vector3().fromBufferAttribute(position, i);

    for (let i = 0; i < position.count; i += 3) {
      const [a, b, c] = [point(i), point(i + 1), point(i + 2)];
      const middle = a.clone().add(b).add(c).divideScalar(3);
      const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();

      // The lower and upper sides of the kernels look along the cob.
      expect(normal.dot(new Vector3(middle.x, 0, middle.z).normalize())).toBeGreaterThan(-0.35);
    }
  });

  it("lies on the ground and does not cost more than a person", () => {
    const corn = FOOD_MODELS.corn();
    corn.computeBoundingBox();
    const { min, max } = corn.boundingBox!;

    expect(max.x - min.x).toBeGreaterThan(0.25);
    expect(max.y).toBeLessThan(0.17);
    expect(triangles(corn)).toBeLessThan(2500);
    expect(triangles(createPerson("cornSeller"))).toBeLessThan(12000);
  });
});
