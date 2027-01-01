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

  // The ids are eastings and northings in hundreds of metres.
  grid: { start: { e: 0, n: 0 }, step: { e: 100, n: 100 }, size: { e: 200, n: 200 }, overhang: 0 },
  system: "PL-2000/7",
  origin: { e: 7423920, n: 5547810, h: 210 },
  osmBounds: { south: 50.0572, west: 19.933, north: 50.065, east: 19.9445 },

  carsAmongPedestrians: true,

  detail: {
    textured: [{ share: 0, maxError: 0.02 }, { share: 0.3, maxError: 0.25 }],
    colored: { share: 0.25, maxError: 0.5 },
    collision: { share: 0, maxError: 0.05 },
  },

  square: {
    bounds: { minX: -146, maxX: 142, minZ: -146, maxZ: 150 },
    // The Main Square and St. Mary's Square.
    outlines: [201133718, 122519148],

    keep: [
      // Town Hall Tower with its pavilion and stairs.
      [[-75.6, 1.6], [-67, -1.6], [-60.1, 0.8], [-61.8, 8.1], [-67, 18.7], [-71.5, 26.3], [-82.2, 22.4], [-78.8, 11.4]],
    ],

    pavingAngle: 0.436,
    // Mickiewicz looks at St. Mary's Basilica.
    monumentFacing: -0.26,
    fountain: 374515882,
    pretzelCarts: [[43.7, -40.5], [102.7, -26.6], [86, 8], [81.8, 14.4], [52, 31], [42, 48]],
    flowerTents: [
      [50.4, -31.9], [48.8, -18.7], [70.2, -20.2], [67.7, -17.9], [79.3, -19.6], [63.1, -10.8], [72, -6.5],
    ],

    // Around the Mickiewicz monument.
    rosettes: [{ x: 42.33, z: 12.63, radius: 12.9 }],
  },
};
