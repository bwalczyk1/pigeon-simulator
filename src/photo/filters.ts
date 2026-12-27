/** Rows for red, green and blue: how much of each colour goes in, and what is added (0 to 1). */
type ColorMatrix = [number, number, number, number][];

export interface Filter {
  id: string;
  name: string;
  /** None for the picture as it is. */
  matrix: ColorMatrix | null;
}

const LUMA = [0.2126, 0.7152, 0.0722] as const;

/** More colour above 1, grey at 0. */
const saturated = (amount: number): ColorMatrix =>
  [0, 1, 2].map((row) => [...LUMA.map((share, column) => share * (1 - amount) + (row === column ? amount : 0)), 0] as [number, number, number, number]);

export const FILTERS: readonly Filter[] = [
  { id: "none", name: "Oryginał", matrix: null },
  { id: "vivid", name: "Żywy", matrix: saturated(1.45) },
  { id: "warm", name: "Ciepły", matrix: [[1.1, 0.05, 0, 0.02], [0.02, 1.01, 0, 0.01], [0, 0.02, 0.84, 0]] },
  { id: "cold", name: "Chłodny", matrix: [[0.88, 0.04, 0, 0], [0, 0.99, 0.04, 0.01], [0, 0.05, 1.12, 0.03]] },
  { id: "old", name: "Stara pocztówka", matrix: [[0.42, 0.72, 0.18, 0.02], [0.36, 0.64, 0.16, 0.01], [0.28, 0.5, 0.13, 0]] },
  { id: "grey", name: "Czarno-biały", matrix: [[...LUMA, 0], [...LUMA, 0], [...LUMA, 0]] },
];

/** The 20 numbers of an SVG colour matrix, for the picture on the screen. */
export function svgMatrix({ matrix }: Filter): string {
  const rows = (matrix ?? saturated(1)).map(([r, g, b, added]) => [r, g, b, 0, added]);

  return [...rows, [0, 0, 0, 1, 0]].flat().map((value) => value.toFixed(4)).join(" ");
}

/** Does the same to pixels, because not every browser can draw a canvas through a filter. */
export function applyFilter(pixels: Uint8ClampedArray, { matrix }: Filter): void {
  if (!matrix) {
    return;
  }

  const [[rr, rg, rb, ra], [gr, gg, gb, ga], [br, bg, bb, ba]] = matrix;

  for (let i = 0; i < pixels.length; i += 4) {
    const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
    pixels[i] = r * rr + g * rg + b * rb + ra * 255;
    pixels[i + 1] = r * gr + g * gg + b * gb + ga * 255;
    pixels[i + 2] = r * br + g * bg + b * bb + ba * 255;
  }
}
