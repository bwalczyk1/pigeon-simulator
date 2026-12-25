import type { BufferGeometry } from "three";

export interface PropModel {
  /** Coloured by vertex, standing on the origin. */
  geometry: BufferGeometry;
  /** Closed shape for the contour, when the model itself has surfaces seen from both sides. */
  silhouette?: BufferGeometry;
  /** Few triangles that the pigeon bumps into and stands on. */
  collision: BufferGeometry;
}
