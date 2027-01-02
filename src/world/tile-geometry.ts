import { BufferAttribute, BufferGeometry } from "three";
import type { DecodedGeometry } from "./geometry-decoder.ts";

/** Copies one attribute out of the packed 12-byte vertices (six 16-bit values each). */
function unpack(packed: Uint16Array, size: number, offset: number): BufferAttribute {
  const values = new Uint16Array((packed.length / 6) * size);

  for (let vertex = 0; vertex < packed.length / 6; vertex++) {
    for (let item = 0; item < size; item++) {
      values[vertex * size + item] = packed[vertex * 6 + offset + item];
    }
  }

  return new BufferAttribute(values, size, true);
}

/** Positions stay in the integer units of the file; the mesh has to be scaled by their size. */
export function createTileGeometry({ vertices, indices, normals }: DecodedGeometry): BufferGeometry {
  const packed = new Int16Array(vertices);
  const positions = new Int16Array((packed.length / 6) * 4);

  for (let vertex = 0; vertex < packed.length / 6; vertex++) {
    positions[vertex * 4] = packed[vertex * 6];
    positions[vertex * 4 + 1] = packed[vertex * 6 + 1];
    positions[vertex * 4 + 2] = packed[vertex * 6 + 2];
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 4));
  geometry.setIndex(new BufferAttribute(indices, 1));

  if (normals) {
    geometry.setAttribute("normal", new BufferAttribute(normals, 4, true));
  }

  geometry.computeBoundingSphere();

  return geometry;
}

export function createTexturedGeometry(decoded: DecodedGeometry): BufferGeometry {
  return createTileGeometry(decoded).setAttribute("uv", unpack(new Uint16Array(decoded.vertices), 2, 4));
}
