import { PISTE } from "../../src/maps/zakopane-piste.ts";
import type { MapConfig } from "../map-config.ts";
import { GIEWONT, PEAKS, RIDGES } from "./mountains.ts";

/** Krupówki street in Zakopane, the market below Gubałówka and its slope, 2.4 x 2.6 km cut out along the way, PL-1992 / EVRF2007. */
export const zakopane: MapConfig = {
  id: "zakopane",
  name: "Krupówki i Gubałówka, Zakopane",
  sheetBaseUrl: "https://opendata.geoportal.gov.pl/DaneFotogrametryczne/Mesh/83410/83410_",

  // From south to north, everything within 400 m of the way from the upper end of Krupówki to the top of Gubałówka.
  sheets: [
    "77276_5694_1582", "77277_5696_1582", "77278_5698_1582",
    "77206_5692_1584", "77207_5694_1584", "77208_5696_1584", "77209_5698_1584",
    "77136_5690_1586", "77137_5692_1586", "77138_5694_1586", "77139_5696_1586", "77140_5698_1586",
    "77067_5690_1588", "77068_5692_1588", "77069_5694_1588", "77070_5696_1588",
    "77008_5688_1590", "77009_5690_1590", "77010_5692_1590", "77011_5694_1590", "77012_5696_1590",
    "76949_5686_1592", "76950_5688_1592", "76951_5690_1592", "76952_5692_1592", "76953_5694_1592",
    "76890_5684_1594", "76891_5686_1594", "76892_5688_1594", "76893_5690_1594", "76894_5692_1594",
    "76831_5682_1596", "76832_5684_1596", "76833_5686_1596", "76834_5688_1596", "76835_5690_1596", "76836_5692_1596",
    "76772_5680_1598", "76773_5682_1598", "76774_5684_1598", "76775_5686_1598", "76776_5688_1598", "76777_5690_1598",
    "76713_5678_1600", "76714_5680_1600", "76715_5682_1600", "76716_5684_1600", "76717_5686_1600",
    "76654_5676_1602", "76655_5678_1602", "76656_5680_1602", "76657_5682_1602", "76658_5684_1602",
    "76596_5676_1604", "76597_5678_1604", "76598_5680_1604", "76599_5682_1604",
    "76538_5676_1606", "76539_5678_1606", "76540_5680_1606",
  ],

  // The ids are eastings and northings in hundreds of metres; trees on the border stick out.
  grid: { start: { e: 0, n: 0 }, step: { e: 100, n: 100 }, size: { e: 200, n: 200 }, overhang: 10 },
  system: "PL-1992",
  // The lower end of Krupówki.
  origin: { e: 568900, n: 159500, h: 800 },
  // In the morning, 42° high in the south-east, measured from the shadows in the photographs.
  sun: [0.623, 0.669, 0.405],
  // With half a kilometre around the sheets, where the town goes on.
  osmBounds: { south: 49.2818, west: 19.9215, north: 49.3164, east: 19.9717 },

  carsAmongPedestrians: false,
  slopes: { margin: 64 },
  // The funicular, and the loop where its cars pass each other; the raven on the roof needs some room, too.
  railway: { ways: [13969512, 267743088], halfWidth: 3.4, height: 6.5 },
  piste: PISTE,
  // Up to the peaks around Morskie Oko in the south-east.
  surroundings: {
    heights: {
      archive: "malopolskie-nmt100/malopolskie_grid100.zip",
      url: "https://opendata.geoportal.gov.pl/NumDaneWys/NMT_100/ASCII_XYZ/malopolskie_grid100.zip",
    },

    peaks: PEAKS,
    lines: RIDGES,
    bounds: { minX: -12000, maxX: 14000, minZ: -6800, maxZ: 14000 },
    // Giewont.
    landmark: { minX: -2720, maxX: 1360, minZ: 3920, maxZ: 6480, ridge: GIEWONT },
  },

  detail: {
    textured: [{ share: 0, maxError: 0.04 }, { share: 0.15, maxError: 0.28 }],
    colored: { share: 0.1, maxError: 0.6 },
    collision: { share: 0, maxError: 0.12 },
  },

  // Meadows, forest and scattered houses on the slope and behind it, without the stations of the funicular and the market at the top.
  lean: {
    sheets: [
      "5676_1606", "5678_1606", "5680_1606", "5680_1604", "5682_1604", "5680_1602", "5682_1602", "5684_1602",
      "5678_1600", "5680_1600", "5682_1600", "5684_1600", "5686_1600", "5680_1598", "5682_1598", "5684_1598", "5686_1598",
      "5682_1596",
    ],

    pictures: 0.5,

    detail: {
      textured: [{ share: 0.3, maxError: 0.08 }, { share: 0.08, maxError: 0.4 }],
      colored: { share: 0.06, maxError: 0.8 },
      collision: { share: 0.2, maxError: 0.15 },
    },
  },
};
