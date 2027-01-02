import { PL_1992, project } from "../../tools/map/coordinates.ts";

/** A place with its height above the sea in metres. */
export type Spot = [e: number, n: number, height: number];

const at = (lat: number, lon: number, height: number): Spot => {
  const { e, n } = project(lat, lon, PL_1992);

  return [e, n, height];
};

/** The ridge of the sleeping knight, from his chin in the west over the top with the cross to his feet in the east. */
export const GIEWONT: Spot[] = [
  [566950, 154700, 1425], [567150, 154580, 1465], [567280, 154440, 1520], [567400, 154280, 1615], [567470, 154150, 1690], [567550, 154070, 1739], [567620, 154010, 1712],
  [567700, 154050, 1715], [567790, 154090, 1770], [567870, 154115, 1845], [567950, 154130, 1895], [568010, 154150, 1868], [568070, 154185, 1823], [568160, 154230, 1835],
  [568240, 154270, 1852], [568320, 154310, 1867], [568400, 154350, 1850], [568480, 154395, 1830], [568580, 154440, 1800], [568690, 154480, 1750], [568800, 154520, 1715],
  [568900, 154560, 1660], [569000, 154600, 1615], [569150, 154610, 1600], [569300, 154640, 1575], [569480, 154695, 1560], [569600, 154740, 1470],
];

/** Tops that lie between the places where the heights were measured, 100 metres from each other. */
export const PEAKS: Spot[] = [
  [560800, 153000, 1829], // Kominiarski Wierch
  at(49.2317, 19.9094, 2122), // Krzesanica
  at(49.2361, 19.9189, 2096), // Małołączniak
  at(49.2364, 19.9322, 2005), // Kopa Kondracka
  at(49.2319, 19.9816, 1987), // Kasprowy Wierch
  at(49.2314, 19.9889, 2012), // Beskid
  at(49.2235, 20.003, 2128), // Pośrednia Turnia
  at(49.2194, 20.0092, 2301), // Świnica
  at(49.2253, 20.0147, 2155), // Kościelec
  at(49.2183, 20.0286, 2291), // Kozi Wierch
  at(49.2269, 20.0328, 2239), // Granaty
  at(49.234, 20.0258, 2087), // Żółta Turnia
  at(49.1872, 20.06, 2438), // Mięguszowiecki Szczyt Wielki
  at(49.1795, 20.0881, 2499), // Rysy
  at(49.2642, 19.9414, 1377), // Sarnia Skała
  at(49.2767, 19.9897, 1206), // Nosal
];

/**
 * Ridges in Slovakia, where the Polish heights end. The map tools make up the ground between them; peaks and passes
 * stand where they really are and are as high as they really are.
 */
export const RIDGES: Spot[][] = [
  // The Western Tatras, whose last peaks lie on the border.
  [
    at(49.2356, 19.768, 1653), at(49.2205, 19.7655, 1695), at(49.2075, 19.7631, 2064), at(49.2022, 19.778, 1957), at(49.198, 19.796, 2137),
    at(49.204, 19.8083, 2002), at(49.1993, 19.8189, 2176), at(49.195, 19.831, 1959), at(49.1915, 19.8405, 2159), at(49.193, 19.853, 1788),
    at(49.1915, 19.8705, 2121), at(49.1985, 19.8822, 2066), at(49.2067, 19.8947, 1977), at(49.2139, 19.9, 1686), at(49.223, 19.8995, 1880),
    at(49.2314, 19.9022, 2096),
  ],
  // The highest of all, behind the lake Morskie Oko.
  [at(49.2194, 20.0092, 2301), at(49.2085, 20.018, 2100), at(49.2, 20.033, 2230), at(49.1872, 20.06, 2438), at(49.1795, 20.0881, 2499), at(49.1728, 20.0944, 2547), at(49.164, 20.134, 2655)],
  [at(49.164, 20.134, 2655), at(49.18, 20.15, 2350), at(49.1985, 20.1867, 2627), at(49.1953, 20.2131, 2634), at(49.2197, 20.2094, 2230), at(49.235, 20.2, 1800), at(49.249, 20.183, 2142), at(49.256, 20.192, 2152), at(49.262, 20.215, 2061)],
];
