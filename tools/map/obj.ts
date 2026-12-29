export interface Origin {
  e: number;
  n: number;
  h: number;
}

export interface ObjGroup {
  material: string;
  /** Offset and number of corners in `cornerPositions` / `cornerUvs`. */
  start: number;
  count: number;
}

export interface ObjMesh {
  /** Game-space positions (x east, y up, z south), metres from the origin. */
  positions: Float64Array;
  uvs: Float32Array;
  /** Per triangle corner: index into positions and into uvs. */
  cornerPositions: Uint32Array;
  cornerUvs: Uint32Array;
  groups: ObjGroup[];
}

const NEWLINE = 10;
const SPACE = 32;
const SLASH = 47;
const MINUS = 45;
const DOT = 46;
const LOWER_E = 101;
const UPPER_E = 69;

class GrowingArray<T extends Float64Array | Float32Array | Uint32Array> {
  length = 0;
  data: T;
  private readonly allocate: (size: number) => T;

  constructor(allocate: (size: number) => T, capacity = 1 << 20) {
    this.allocate = allocate;
    this.data = allocate(capacity);
  }

  push(value: number): void {
    if (this.length === this.data.length) {
      const larger = this.allocate(this.data.length * 2);
      larger.set(this.data);
      this.data = larger;
    }

    this.data[this.length++] = value;
  }

  trimmed(): T {
    return this.data.slice(0, this.length) as T;
  }
}

/**
 * Parses the textured triangle meshes published by GUGiK.
 *
 * The origin is subtracted in double precision: easting/northing values are in
 * the millions, which float32 can only represent in steps of half a metre.
 */
export function parseObj(bytes: Uint8Array, origin: Origin): ObjMesh {
  const positions = new GrowingArray((size) => new Float64Array(size));
  const uvs = new GrowingArray((size) => new Float32Array(size));
  const cornerPositions = new GrowingArray((size) => new Uint32Array(size));
  const cornerUvs = new GrowingArray((size) => new Uint32Array(size));
  const groups: ObjGroup[] = [];
  const end = bytes.length;
  let at = 0;

  const skipSpaces = () => {
    while (at < end && bytes[at] === SPACE) {
      at++;
    }
  };

  const isDigit = (code: number) => code >= 48 && code <= 57;

  const readNumber = (): number => {
    skipSpaces();
    let sign = 1;

    if (bytes[at] === MINUS) {
      sign = -1;
      at++;
    }

    // The integer mantissa keeps full double precision for up to 15 digits,
    // dividing once is more accurate than accumulating fractions.
    let mantissa = 0;
    let decimals = 0;
    let digits = 0;

    for (let fraction = false; at < end; at++) {
      const code = bytes[at];

      if (code === DOT) {
        fraction = true;
      } else if (isDigit(code)) {
        if (digits < 15) {
          mantissa = mantissa * 10 + (code - 48);
          digits += mantissa > 0 ? 1 : 0;
          decimals += fraction ? 1 : 0;
        } else if (!fraction) {
          decimals--;
        }
      } else {
        break;
      }
    }

    let exponent = 0;

    if (bytes[at] === LOWER_E || bytes[at] === UPPER_E) {
      at++;
      exponent = readNumber();
    }

    const scale = exponent - decimals;

    return sign * (scale < 0 ? mantissa / 10 ** -scale : mantissa * 10 ** scale);
  };

  const readCorner = () => {
    const position = readNumber();
    let uv = 0;

    if (bytes[at] === SLASH) {
      at++;
      uv = bytes[at] === SLASH ? 0 : readNumber();
    }

    // A normal index may follow; the renderer does not need it.
    while (at < end && bytes[at] > SPACE) {
      at++;
    }

    return { position: position - 1, uv: uv - 1 };
  };

  const atLineEnd = () => {
    skipSpaces();

    return at >= end || bytes[at] < SPACE;
  };

  while (at < end) {
    const first = bytes[at];
    const second = bytes[at + 1];

    if (first === 118 && second === SPACE) {
      at += 2;
      const e = readNumber();
      const n = readNumber();
      const h = readNumber();
      positions.push(e - origin.e);
      positions.push(h - origin.h);
      positions.push(origin.n - n);
    } else if (first === 118 && second === 116) {
      at += 2;
      uvs.push(readNumber());
      uvs.push(readNumber());
    } else if (first === 102 && second === SPACE) {
      at += 2;

      if (groups.length === 0) {
        groups.push({ material: "", start: 0, count: 0 });
      }

      const group = groups[groups.length - 1];
      const anchor = readCorner();
      let previous = readCorner();

      while (!atLineEnd()) {
        const next = readCorner();

        for (const corner of [anchor, previous, next]) {
          cornerPositions.push(corner.position);
          cornerUvs.push(corner.uv);
        }

        group.count += 3;
        previous = next;
      }
    } else if (first === 117 && second === 115) {
      let lineEnd = at;

      while (lineEnd < end && bytes[lineEnd] >= SPACE) {
        lineEnd++;
      }

      const material = new TextDecoder().decode(bytes.subarray(at + "usemtl ".length, lineEnd)).trim();
      groups.push({ material, start: cornerPositions.length, count: 0 });
    }

    while (at < end && bytes[at] !== NEWLINE) {
      at++;
    }

    at++;
  }

  return gatherMaterials({
    positions: positions.trimmed(),
    uvs: uvs.trimmed(),
    cornerPositions: cornerPositions.trimmed(),
    cornerUvs: cornerUvs.trimmed(),
    groups: groups.filter((group) => group.count > 0),
  });
}

/** Some files name the same material again and again; every group is drawn on its own, so there should be one for each. */
function gatherMaterials(mesh: ObjMesh): ObjMesh {
  const byMaterial = Map.groupBy(mesh.groups, ({ material }) => material);

  if (byMaterial.size === mesh.groups.length) {
    return mesh;
  }

  const cornerPositions = new Uint32Array(mesh.cornerPositions.length);
  const cornerUvs = new Uint32Array(mesh.cornerUvs.length);
  let at = 0;

  const groups = [...byMaterial].map(([material, parts]) => {
    const from = at;

    for (const { start, count } of parts) {
      cornerPositions.set(mesh.cornerPositions.subarray(start, start + count), at);
      cornerUvs.set(mesh.cornerUvs.subarray(start, start + count), at);
      at += count;
    }

    return { material, start: from, count: at - from };
  });

  return { ...mesh, cornerPositions, cornerUvs, groups };
}

/** Maps material names to texture file names. */
export function parseMtl(text: string): Map<string, string> {
  const textures = new Map<string, string>();
  let material = "";

  for (const line of text.split(/\r?\n/)) {
    const [keyword, ...rest] = line.trim().split(/\s+/);

    if (keyword === "newmtl") {
      material = rest.join(" ");
    } else if (keyword === "map_Kd") {
      textures.set(material, rest.join(" "));
    }
  }

  return textures;
}
