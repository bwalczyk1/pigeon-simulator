/**
 * Photographs that are stored in two files. KTX2 begins with what all mipmaps share, followed by the mipmaps from the
 * smallest one up, so everything before the largest one is the same picture in half the size.
 */

/** Places in the header; the list of mipmaps follows it, beginning with the largest one. */
const WIDTH = 20;
const HEIGHT = 24;
const LEVEL_COUNT = 40;
const DESCRIPTION = 48;
const KEY_VALUES = 56;
const GLOBAL_DATA = 64;
const LEVELS = 80;
const LEVEL_SIZE = 24;

/** The global data of Basis pictures have a header, too, and then a description of every mipmap. */
const GLOBAL_HEADER_SIZE = 20;
const IMAGE_SIZE = 20;

const long = (view: DataView, at: number) => Number(view.getBigUint64(at, true));

/** Where the largest mipmap begins and ends. */
function largestMipmap(file: ArrayBuffer): [start: number, end: number] {
  const view = new DataView(file);
  const start = long(view, LEVELS);

  return [start, start + long(view, LEVELS + 8)];
}

/** Width and height of the whole picture, also when only its first file is given. */
export function pictureSize(file: ArrayBuffer): { width: number; height: number } {
  const view = new DataView(file);

  return { width: view.getUint32(WIDTH, true), height: view.getUint32(HEIGHT, true) };
}

export function isWhole(file: ArrayBuffer): boolean {
  return file.byteLength >= largestMipmap(file)[1];
}

export function splitTexture(file: ArrayBuffer): [half: ArrayBuffer, rest: ArrayBuffer] {
  const [start] = largestMipmap(file);

  return [file.slice(0, start), file.slice(start)];
}

export function joinTexture(half: ArrayBuffer, rest: ArrayBuffer): ArrayBuffer {
  const file = new Uint8Array(half.byteLength + rest.byteLength);
  file.set(new Uint8Array(half));
  file.set(new Uint8Array(rest), half.byteLength);

  return file.buffer;
}

/** Turns the first file into a complete picture by striking the missing mipmap off the lists. */
export function halveTexture(half: ArrayBuffer): ArrayBuffer {
  const source = new DataView(half);
  const { width, height } = pictureSize(half);
  const levels = source.getUint32(LEVEL_COUNT, true) - 1;
  const file = new Uint8Array(half.byteLength);
  const view = new DataView(file.buffer);
  let end = LEVELS + levels * LEVEL_SIZE;

  const copy = (start: number, size: number): number => {
    file.set(new Uint8Array(half, start, size), end);
    end += size;

    return end - size;
  };

  file.set(new Uint8Array(half, 0, LEVELS));
  view.setUint32(WIDTH, width >> 1, true);
  view.setUint32(HEIGHT, height >> 1, true);
  view.setUint32(LEVEL_COUNT, levels, true);

  for (const part of [DESCRIPTION, KEY_VALUES]) {
    view.setUint32(part, copy(source.getUint32(part, true), source.getUint32(part + 4, true)), true);
  }

  // The format wants the global data to begin at a multiple of eight.
  end = Math.ceil(end / 8) * 8;
  const start = long(source, GLOBAL_DATA);
  const size = long(source, GLOBAL_DATA + 8);
  view.setBigUint64(GLOBAL_DATA, BigInt(copy(start, GLOBAL_HEADER_SIZE)), true);
  view.setBigUint64(GLOBAL_DATA + 8, BigInt(size - IMAGE_SIZE), true);
  copy(start + GLOBAL_HEADER_SIZE + IMAGE_SIZE, size - GLOBAL_HEADER_SIZE - IMAGE_SIZE);

  for (let level = levels; level > 0; level--) {
    const from = LEVELS + level * LEVEL_SIZE;
    const length = long(source, from + 8);
    view.setBigUint64(from - LEVEL_SIZE, BigInt(copy(long(source, from), length)), true);
    view.setBigUint64(from - LEVEL_SIZE + 8, BigInt(length), true);
  }

  return file.buffer.slice(0, end);
}
