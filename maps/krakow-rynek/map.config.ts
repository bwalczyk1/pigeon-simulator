import type { MapConfig } from "../map-config.ts";

/** Main Market Square in Kraków, 800 x 800 m, PL-2000 zone 7 / EVRF2007. */
export const krakowRynek: MapConfig = {
  id: "krakow-rynek",
  name: "Rynek Główny, Kraków",
  sheetBaseUrl: "https://opendata.geoportal.gov.pl/DaneFotogrametryczne/Mesh/78944/78944_",

  sheets: [
    "7460_74236_55474", "7292_74236_55476", "7124_74236_55478", "6956_74236_55480",
    "7461_74238_55474", "7293_74238_55476", "7125_74238_55478", "6957_74238_55480",
    "7462_74240_55474", "7294_74240_55476", "7126_74240_55478", "6958_74240_55480",
    "7463_74242_55474", "7295_74242_55476", "7127_74242_55478", "6959_74242_55480",
  ],

  sheetSize: 200,
  origin: { e: 7423920, n: 5547810, h: 210 },
  osmBounds: { south: 50.0598, west: 19.9345, north: 50.0635, east: 19.9405 },
};
