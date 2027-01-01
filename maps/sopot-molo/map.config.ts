import type { MapConfig } from "../map-config.ts";

/** Pier, beach and the lower end of Monte Cassino street in Sopot, 990 x 790 m, PL-2000 zone 6 / EVRF2007. */
export const sopotMolo: MapConfig = {
  id: "sopot-molo",
  name: "Molo, Sopot",
  sheetBaseUrl: "https://opendata.geoportal.gov.pl/DaneFotogrametryczne/Mesh/83427/83427_",

  // From south to north, one row after the other, without those that show nothing but water.
  sheets: [
    "116136_Tile-151-49-1-1", "116187_Tile-152-49-1-1", "116233_Tile-153-49-1-1", "116270_Tile-154-49-1-1", "116307_Tile-155-49-1-1",
    "116344_Tile-156-49-1-1", "116381_Tile-157-49-1-1", "116418_Tile-158-49-1-1",
    "116137_Tile-151-50-1-1", "116188_Tile-152-50-1-1", "116234_Tile-153-50-1-1", "116271_Tile-154-50-1-1", "116308_Tile-155-50-1-1",
    "116345_Tile-156-50-1-1", "116382_Tile-157-50-1-1",
    "116138_Tile-151-51-1-1", "116189_Tile-152-51-1-1", "116235_Tile-153-51-1-1", "116272_Tile-154-51-1-1", "116309_Tile-155-51-1-1",
    "116346_Tile-156-51-1-1", "116383_Tile-157-51-1-1",
    "116139_Tile-151-52-1-1", "116190_Tile-152-52-1-1", "116236_Tile-153-52-1-1", "116273_Tile-154-52-1-1", "116310_Tile-155-52-1-1",
    "116347_Tile-156-52-1-1", "116384_Tile-157-52-1-1",
    "116140_Tile-151-53-1-1", "116191_Tile-152-53-1-1", "116237_Tile-153-53-1-1", "116274_Tile-154-53-1-1", "116311_Tile-155-53-1-1",
    "116348_Tile-156-53-1-1", "116385_Tile-157-53-1-1", "116459_Tile-159-53-1-1", "116496_Tile-160-53-1-1",
    "116141_Tile-151-54-1-1", "116192_Tile-152-54-1-1", "116238_Tile-153-54-1-1", "116275_Tile-154-54-1-1", "116312_Tile-155-54-1-1",
    "116349_Tile-156-54-1-1", "116423_Tile-158-54-1-1", "116460_Tile-159-54-1-1", "116497_Tile-160-54-1-1",
    "116142_Tile-151-55-1-1", "116193_Tile-152-55-1-1", "116239_Tile-153-55-1-1", "116276_Tile-154-55-1-1", "116313_Tile-155-55-1-1",
    "116461_Tile-159-55-1-1", "116498_Tile-160-55-1-1",
    "116143_Tile-151-56-1-1", "116194_Tile-152-56-1-1", "116240_Tile-153-56-1-1", "116277_Tile-154-56-1-1",
  ],

  grid: {
    start: { e: 6521657.74, n: 6030063.81 },
    step: { e: 98.97, n: 98.62 },
    size: { e: 98.97, n: 98.62 },
    overhang: 2,
  },

  system: "PL-2000/6",
  // The gate of the pier; heights are those above the sea.
  origin: { e: 6537100, n: 6035300, h: 0 },
  osmBounds: { south: 54.4424, west: 18.5634, north: 54.4508, east: 18.5802 },

  carsAmongPedestrians: false,

  carFree: [
    // The squares between the hotels and the pier.
    [[-172, -20], [-20, -20], [-20, 128], [-100, 128], [-172, 90]],
    // Both ramps of the tunnel below the main street, and the square above it.
    [[-250, 20], [-212, 20], [-196, 108], [-150, 230], [-200, 230], [-262, 225], [-268, 130]],
  ],

  // Ten times as many triangles as in Kraków, and windows that bend as soon as the photographs shift a little.
  detail: {
    textured: [{ share: 0, maxError: 0.05, pictureWeight: 300 }, { share: 0.05, maxError: 0.25, pictureWeight: 200 }],
    colored: { share: 0.05, maxError: 0.22 },
    collision: { share: 0, maxError: 0.12 },
  },

  sea: {
    level: 0.05,
    coast: [4342914, 4342915],
    offshore: [[4000, -4000], [4000, 2000]],
    // The marina at the head of the pier, with the landing stage beside its stairs.
    harbours: [[[262, -22], [262, -148], [246, -156], [244, -168], [296, -206], [296, -262], [500, -262], [500, -22]]],

    scrap: [[9.3, 19.7, 2.5], [12.5, 17.3, 2.5], [48, -36, 3], [56.7, -25.7, 5], [-12, -19.5, 2]],

    // From OpenStreetMap: the long pier (way 172671466) up to the stairs of the marina, and the small one (295461411).
    piers: [
      {
        deck: 3.1,
        open: [0, 12],

        outline: [
          [-51, 2.2], [-31.5, 39.7], [16.3, 13.5], [9.5, 0.4], [99.3, -53.1], [102.9, -46.2], [111.2, -50.9], [107.6, -57.8],
          [182.7, -101.1], [186.5, -94.5], [197.6, -101], [193.6, -107.4], [302.4, -173.8], [296.9, -182.8], [188.5, -116.8],
          [184.5, -123.5], [173.6, -117.6], [176.9, -111.3], [102.4, -66.7], [98.8, -74], [89.9, -68.7], [93.7, -61.6],
          [4.2, -8.6], [-3.3, -22.9],
        ],
      },
      {
        deck: 1.6,
        open: [0],

        outline: [
          [-218.4, -355.8], [-217.3, -353.7], [-196, -364.2], [-193.1, -358.5], [-191, -359.6], [-193.7, -365.3],
          [-190.5, -366.8], [-191.6, -368.9], [-194.8, -367.4], [-197.5, -372.9], [-199.7, -371.8], [-197, -366.3],
        ],
      },
    ],
  },
};
