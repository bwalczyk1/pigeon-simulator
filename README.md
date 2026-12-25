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
geometry in about 30 seconds.

`npm test` runs the unit tests, `npm run build` type-checks and creates a production build.

## Controls

| Key | In the air | On the ground |
|---|---|---|
| Mouse | direction of flight | look around |
| Esc | menu | menu |
| Space / W | flap | Space takes off, W walks |
| A / D | turn | walk sideways |
| S | brake and land | walk back |
| Shift | dive | run |
| E | | peck |
| V | switch between third and first person | |
| R | back to the start | |
| F3, F4 | frame statistics, free camera | |

If the browser refuses to capture the mouse, hold a mouse button and drag to look around.

## How it works

- `maps/` describes the available maps: which mesh sheets to use and where the origin is.
- `tools/map/` turns the source sheets into tiles: three levels of detail, KTX2 textures and a collision mesh.
- `src/world/` streams the tiles by distance and answers collision queries.
- `src/pigeon/` contains the flight model, the procedural pigeon and its animation. All parameters that decide how
  flying feels are in `src/pigeon/tuning.ts`.

## Data

The city model is the 3D mesh published by the Head Office of Geodesy and Cartography (GUGiK) at
[geoportal.gov.pl](https://www.geoportal.gov.pl/pl/dane/3d-mesh/), captured on 3 October 2021 and processed by this
project. It can be downloaded free of charge; confirm the terms with GUGiK before releasing the game commercially.
