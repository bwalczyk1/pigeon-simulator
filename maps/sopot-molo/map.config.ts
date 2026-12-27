import type { MapConfig } from "../map-config.ts";

/** Pier, beach and the lower end of Monte Cassino street in Sopot, 990 x 790 m, PL-2000 zone 6 / EVRF2007. */
export const sopotMolo: MapConfig = {
  id: "sopot-molo",
  name: "Molo, Sopot",
  sheetBaseUrl: "https://opendata.geoportal.gov.pl/DaneFotogrametryczne/Mesh/83427/83427_",

  // From south to north, one row after the other, without those that show nothing but the sea.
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
    "116348_Tile-156-53-1-1", "116385_Tile-157-53-1-1",
    "116141_Tile-151-54-1-1", "116192_Tile-152-54-1-1", "116238_Tile-153-54-1-1", "116275_Tile-154-54-1-1", "116312_Tile-155-54-1-1",
    "116349_Tile-156-54-1-1",
    "116142_Tile-151-55-1-1", "116193_Tile-152-55-1-1", "116239_Tile-153-55-1-1", "116276_Tile-154-55-1-1", "116313_Tile-155-55-1-1",
    "116143_Tile-151-56-1-1", "116194_Tile-152-56-1-1", "116240_Tile-153-56-1-1", "116277_Tile-154-56-1-1",
  ],

  grid: {
    start: { e: 6521657.74, n: 6030063.81 },
    step: { e: 98.97, n: 98.62 },
    size: { e: 98.97, n: 98.62 },
    overhang: 2,
  },

  zone: 6,
  // The gate of the pier; heights are those above the sea.
  origin: { e: 6537100, n: 6035300, h: 0 },
  osmBounds: { south: 54.4424, west: 18.5634, north: 54.4508, east: 18.5802 },

  sea: {
    level: 0,
    coast: [4342914, 4342915],
    offshore: [[4000, -4000], [4000, 2000]],
    piers: [{ way: 172671466, deck: 3 }, { way: 206965329, deck: 3 }, { way: 295461411, deck: 2 }],
  },
};
