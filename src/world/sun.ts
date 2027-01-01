import { Vector3 } from "three";

type Direction = readonly [x: number, y: number, z: number];

/** Measured from the shadow of the Town Hall Tower in the photographs: noon in early October. */
const USUAL: Direction = [0.145, 0.72, 0.99];

/** Where the sun stands in the photographs of the map. Everybody shares this vector, so it must not be replaced. */
export const SUN_DIRECTION = new Vector3(...USUAL).normalize();

/** Moves the sun to where it stood when the photographs of a map were taken. */
export function pointSun(direction: Direction = USUAL): void {
  SUN_DIRECTION.set(...direction).normalize();
}
