# Pigeon Simulator

A browser game in which you are a pigeon in a real city. The first map is the Main Market Square in Kraków.

## Running

```sh
npm install
npm run setup       # unpacks the Khronos KTX tools into tools/bin (macOS)
npm run map:build   # downloads about 715 MB of source data and builds the map
npm run dev
```

The first map build takes about half an hour, almost all of it spent on compressing textures. It can be interrupted:
finished downloads and textures are skipped the next time. `npm run map:build -- --geometry-only` rebuilds just the
geometry, the streets and what stands on them in about four minutes.

`npm test` runs the unit tests, `npm run build` type-checks and creates a production build.

## Publishing

Every push to `main` is tested and built. A new version is published at <https://bwalczyk1.github.io/pigeon-simulator/>
only by a version tag, or by starting the `release` workflow by hand in the Actions tab:

```sh
npm version minor -m "released version %s"
git push --follow-tags
```

If something fails, the previous version stays online.

Building the map takes too long for GitHub. After changing it, run

```sh
npm run map:publish
```

which uploads `public/maps` to the `map` release (needs the [GitHub CLI](https://cli.github.com)) and writes the name of
the archive to `maps/archive.txt`. Commit that file together with the code that needs the new map. A player downloads
about 180 MB on the first visit.

## Controls

| Key | In the air | On the ground |
|---|---|---|
| Mouse or arrow keys | direction of flight, up raises the beak | look around |
| Esc | menu | menu |
| Space / W / left mouse button | flap | Space takes off, W and the button walk |
| A / D | turn | walk sideways |
| S | brake and land | walk back |
| Shift | dive | run |
| E | | peck |
| V | switch between third and first person | |
| R | back to the start | |
| F3, F4 | frame statistics, free camera | |

If the browser refuses to capture the mouse, hold the right button and drag to look around.

## How it works

- `maps/` describes the available maps: which mesh sheets to use and where the origin is.
- `tools/map/` turns the source sheets into tiles: three levels of detail, KTX2 textures and a collision mesh.
- The scan melts people, cars, umbrellas and stalls together with the ground. `tools/map/square.ts` and
  `tools/map/streets.ts` cut the square and all streets out, find the bare ground below, paint over everything that
  stood on it in the photographs and lay a smooth surface with that picture. `tools/map/cars.ts` and
  `tools/map/props.ts` find out where the cars, umbrellas, trees and stalls were.
- `tools/map/flatten.ts` finds the planes of walls and roofs and moves the noisy points of the scan onto them.
- `src/world/` streams the tiles by distance and answers collision queries.
- `src/props/` contains our own models, which are put in those places: the Mickiewicz monument, stalls, cars, lamps, benches.
- `src/pigeon/` contains the flight model, the procedural pigeon and its animation. All parameters that decide how
  flying feels are in `src/pigeon/tuning.ts`.

## Data

The city model is the 3D mesh published by the Head Office of Geodesy and Cartography (GUGiK) at
[geoportal.gov.pl](https://www.geoportal.gov.pl/pl/dane/3d-mesh/), captured on 3 October 2021 and processed by this
project. It can be downloaded free of charge; confirm the terms with GUGiK before releasing the game commercially.

The outlines of the square, streets and buildings and the positions of lamps, benches, trees and bins come from
[OpenStreetMap](https://www.openstreetmap.org/copyright), © OpenStreetMap contributors, available under the Open
Database License. The build downloads them once into `data/raw`.
