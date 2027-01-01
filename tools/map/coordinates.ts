import type { CoordinateSystem } from "../../maps/map-config.ts";

const SEMI_MAJOR_AXIS = 6378137;
const FLATTENING = 1 / 298.257222101;
const DEGREES = Math.PI / 180;

export interface TransverseMercator {
  centralMeridian: number;
  scale: number;
  falseEasting: number;
  falseNorthing: number;
}

/** PL-2000 (EPSG:2176 to 2179); Kraków lies in zone 7, the Tricity in zone 6. */
export const pl2000 = (zone: number): TransverseMercator => ({
  centralMeridian: zone * 3,
  scale: 0.999923,
  falseEasting: zone * 1_000_000 + 500_000,
  falseNorthing: 0,
});

/** PL-1992 (EPSG:2180), one system for the whole country. */
export const PL_1992: TransverseMercator = { centralMeridian: 19, scale: 0.9993, falseEasting: 500_000, falseNorthing: -5_300_000 };

export const systemNamed = (name: CoordinateSystem): TransverseMercator => (name === "PL-1992" ? PL_1992 : pl2000(Number(name.at(-1))));

/** Projects WGS84/ETRS89 degrees to metres; sub-centimetre accurate within a zone. */
export function project(lat: number, lon: number, crs: TransverseMercator): { e: number; n: number } {
  const e2 = FLATTENING * (2 - FLATTENING);
  const ep2 = e2 / (1 - e2);
  const phi = lat * DEGREES;
  const sin = Math.sin(phi);
  const cos = Math.cos(phi);
  const radius = SEMI_MAJOR_AXIS / Math.sqrt(1 - e2 * sin * sin);
  const t = (sin / cos) ** 2;
  const c = ep2 * cos * cos;
  const a = (lon - crs.centralMeridian) * DEGREES * cos;

  const meridian =
    SEMI_MAJOR_AXIS *
    ((1 - e2 / 4 - (3 * e2 ** 2) / 64 - (5 * e2 ** 3) / 256) * phi -
      ((3 * e2) / 8 + (3 * e2 ** 2) / 32 + (45 * e2 ** 3) / 1024) * Math.sin(2 * phi) +
      ((15 * e2 ** 2) / 256 + (45 * e2 ** 3) / 1024) * Math.sin(4 * phi) -
      ((35 * e2 ** 3) / 3072) * Math.sin(6 * phi));

  const easting =
    a +
    ((1 - t + c) * a ** 3) / 6 +
    ((5 - 18 * t + t * t + 72 * c - 58 * ep2) * a ** 5) / 120;

  const northing =
    (a * a) / 2 +
    ((5 - t + 9 * c + 4 * c * c) * a ** 4) / 24 +
    ((61 - 58 * t + t * t + 600 * c - 330 * ep2) * a ** 6) / 720;

  return {
    e: crs.falseEasting + crs.scale * radius * easting,
    n: crs.falseNorthing + crs.scale * (meridian + radius * Math.tan(phi) * northing),
  };
}
