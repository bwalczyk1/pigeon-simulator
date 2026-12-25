import { BufferAttribute, type BufferGeometry, Color, Vector3 } from "three";

type Painter = (position: Vector3) => Color;

/** Gives every vertex a flat colour and drops attributes that the toon material does not use. */
export function paint<T extends BufferGeometry>(geometry: T, painter: Color | Painter): T {
  const position = geometry.attributes.position;
  const colors = new Float32Array(position.count * 3);
  const point = new Vector3();

  for (let i = 0; i < position.count; i++) {
    const color = painter instanceof Color ? painter : painter(point.fromBufferAttribute(position, i));
    color.toArray(colors, i * 3);
  }

  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  geometry.deleteAttribute("uv");

  return geometry;
}
