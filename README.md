# Pigeon Simulator

A 3D browser game in which you are a pigeon in the real Main Market Square of Kraków: you fly between the towers, land
on Mickiewicz's head, steal pretzels and drop what pigeons drop on tourists. A second map is the pier and the beach of
Sopot, where you are a herring gull that rides the waves on a surfboard and has to watch out for sharks. It opens after a
round of three minutes with 3000 points in Kraków. As many points in Sopot open the third one: Zakopane below the Tatra
mountains, deep in snow, where a raven steals smoked cheese, rides a snowboard and gets into other people's photographs.

**[Play it here](https://bwalczyk1.github.io/pigeon-simulator/)**, on a computer or a phone. The game itself is in Polish.

![The pigeon above the Main Market Square, in front of St. Mary's Basilica](docs/images/square.jpg)

It is written in TypeScript with [Three.js](https://threejs.org), without a game or physics engine. The city comes from
an official 3D scan; the pigeons, people, cars, stalls, buildings' insides and all sounds are made by the code, so there
are no model, image or audio files besides the map.

## How it is made

### The city

The Polish mapping agency publishes a textured 3D mesh of whole cities, computed from aerial photographs. It looks good
from an aeroplane, but not to a pigeon: walls are lumpy, and people, cars, umbrellas and stalls are melted together with
the ground. A set of scripts in `tools/map` turns 16 sheets of it (800 x 800 m, about 715 MB) into the map of the game:

- The noisy points of the scan are moved onto the planes of the walls and roofs they belong to.
- The square and all streets are cut out. The scripts find the bare ground below, paint over everything that stood on it
  in the photographs and lay a smooth surface with that picture.
- Parked cars, umbrellas, trees and stalls are recognised in the scan and in the photographs, with their size and
  colour. Lamps, benches and outlines of buildings come from OpenStreetMap. The game puts its own models in these places.
- Every tile is stored in three levels of detail: full textures, half-size textures, and colours of vertices only.
  Textures are compressed for the graphics card (KTX2), and there is a simpler mesh for collisions. The finest level
  contains only what the half one lacks, and parts of the photographs that no triangle shows are smoothed, so that they
  take hardly any space.

The game loads the levels by distance, decodes geometry in web workers and uploads textures in small pieces, so that
flying does not stutter.

### The look

The photographs already contain sunlight and shadows, so the city is drawn without any lighting, in brighter colours.
Everything else has cartoon shading and contours, with the sun where it stood when the photographs were taken. Shadows
of things that never move are drawn once and merged with the photographed ones instead of darkening them twice.

By default the game shows a winter evening instead. The same shaders take the sun out of the photographs, put snow on
everything that looks up and let lamps shine on it: their light is drawn once into a picture of the map from above, which
every surface then looks up. The Christmas market stands where it does every year, between the Cloth Hall and the Town
Hall Tower. A switch in the menu goes back to the day of the photographs.

![The Christmas market below the Town Hall Tower](docs/images/christmas-market.jpg)

The scan knows only closed walls. Where one can really go through a building, an arched way is cut out of the picture
and of the collisions while the game runs, and the inside is built behind it. St. Florian's Gate and the bridge over
Pijarska street are open like that, and so is the Cloth Hall:

![The pigeon flying through the Cloth Hall](docs/images/cloth-hall.jpg)

### The pigeon

Flight is a small model of its own: lift grows with speed, diving trades height for speed, flapping adds energy and
turning carves a curve. The tests check, for example, that gliding never gains energy. The pigeon is a sphere for the
city, which is searched with a bounding volume hierarchy, and it moves in fixed steps of 1/60 s, so it behaves the same
on every device. All parameters that decide how flying feels are in one file, `src/pigeon/tuning.ts`.

### The gull and the sea

The second map brings its own bird. A species is a description of colours, proportions and flight: the gull shares the
skeleton and the animations with the pigeon, but it is larger, glides further on longer wings, rises in the wind above
the beach without beating them, and snatches waffles, ice cream and chips out of hands. Now and then a man walks along the
water and praises his boiled corn, which is worth even more. Others sunbathe on their towels, swim and float in rubber
rings, until sharks come after the gull.

The scan of Sopot shows waves as if they were rocks. The scripts cut the water away along the coastline from
OpenStreetMap, let the sand slope into it, and keep the marina with its boats. The sea is drawn by a shader. Close to
the beach its surface follows a formula that the rest of the game knows, too, so that a swimming gull and a surfboard
go up and down with the same waves that can be seen. The long wooden pier is a model on piles instead of the scanned
block, because a gull wants to fly below it.

![The gull above the pier of Sopot, with the marina at its end](docs/images/sopot.jpg)

### The raven and the mountains

The third map goes up and down: between the street Krupówki and the top of Gubałówka lie 300 metres. A raven flies there,
larger than the gull and more agile. It steals smoked cheese at the wooden booths of the highlanders, rises in the wind
that meets the slope, and can ride up on the roof of the funicular, whose two cars pass each other halfway.

On a slope the ground cannot be told from what stands on it by its height. The scripts look for even surfaces instead and
follow every road from its middle as far as there is no jump, which leads across bridges and along terraces, but not onto
parked cars. Each tile measures its heights from its own middle, because the numbers in its files reach only 128 metres.

The scan ends after some hundred metres, but from the top one sees half of the Tatra mountains. In Poland their shape is
measured: the mapping agency publishes a height for every 100 metres. Tops that lie between these places are put back to
their real height, and Giewont, which looks like a sleeping knight, has a finer shape with the real line of its ridge. The
heights end at the border, so the scripts make up the Slovak side: ridges stand where they really are, and the slopes
between them are found by letting every point become the average of its neighbours, beginning with the last measured ones.
Houses and forests around the tiles come from OpenStreetMap.

It is always winter there, on a bright day, although the photographs were taken in August. The shaders cover with snow
what looks up. Walls of the scan consist of triangles that lean here and there, which would leave them full of white
splinters, so the workers that decode a tile also find out where its surface looks on the whole: every point takes the
average of its surroundings a few times. Dark green tells the trees, whose branches carry snow on all sides.

On the meadow below the mast lies a groomed slope of 350 metres with three kickers, and at its top a snowboard. Its speed
comes from the slope alone, a kicker throws it up as steeply as it was climbing, and before a somersault begins the game
follows the jump to its end to see whether there is enough time. The way back up is the roof of the funicular.

![The raven turning over on a snowboard above the slope of Gubałówka](docs/images/snowboard.jpg)

For a hundred years people on Krupówki have had their picture taken with a man dressed up as a white bear. He stands beside
the pond with a photographer and a queue of tourists, who step up to him one after the other. Whoever sits on his head when
the lamp flashes is in the picture, too, and after a dropping he takes the head off to see who that was.

![The White Bear with his head in his hands](docs/images/white-bear.jpg)

### The life around it

People and other pigeons live around the player and find their ways by asking the collision geometry where the ground
is and what stands in the way. All of one kind are drawn at once, and their limbs move in the vertex shader, which keeps
150 people and a flock cheap. They react: people duck, complain, run away and drop their pretzels, children try to catch
the pigeon, and flocks take off. In winter, children throw snowballs that are aimed at where the pigeon is going to be.
A pigeon that flies into the Christmas tree brings down its baubles, which bounce off the branches and break.

Horse-drawn carriages circle the square on a path that was searched for between everything that stands there. They are
solid while they move: people step aside, and the pigeon can land on one and ride along. Above the Planty park, rings
make obstacle courses; their heights are measured from the scanned trees when the game starts. Every few minutes Lajkonik,
the rider with a hobby horse whom Kraków celebrates in June, dances across the square with his retinue and a band. Somewhere off the square
lies a skateboard with a little physics of its own:

![The pigeon jumping onto a bench with a skateboard](docs/images/skateboard.jpg)

Whoever sits down between the five pigeons with scarves beside the monument takes part in the Great Pretzel Race: through
the Cloth Hall, around the towers of St. Mary's, along Floriańska street, below the bridge over Pijarska street and back
above the roofs and the Planty park to a finish made of dough. The rivals follow smooth curves through the same rings, each
with a character: one tires, one takes a short cut, one cannot pass by food. They slow down in corners and on the way up
like the player, wait a little for somebody who falls behind, and lose time when a dropping hits them.

![Six pigeons taking off for the Great Pretzel Race](docs/images/race.jpg)

The gulls of Sopot wear hats instead, and have a race of their own, for the Golden Chip and a little harder: through a
tunnel of piles below the pier, across the marina and the open sea, and back with the wind above the beach. Low above the
water, waves and leaping sharks wait for everybody, not only for the player.

![Six gulls taking off for the race in Sopot](docs/images/race-sopot.jpg)

### The photo mode

The world stops, and the player walks around the pigeon with a camera. The same colour matrices make the filters on the
screen, as SVG filters, and in the saved picture, where they are applied pixel by pixel because not every browser can
draw through a filter. On phones the picture goes to the share sheet.

### The sound

Everything that can be heard is synthesised with the Web Audio API: wings, wind, the murmur of the crowd, and a trumpet
that sounds different from far away.

### Testing

Unit tests cover the rules, the flight, the collisions and the map scripts. A second set of checks plays the running
game from the browser console, without waiting for real time: it lands on every kind of model, flies through the Cloth
Hall or uses the touch controls. GitHub Actions run the tests and the build after every push.

## Where to find what

| Folder | Content |
|---|---|
| `src/engine` | game loop, input, cameras, sound |
| `src/world` | loading and drawing the map, collisions |
| `src/pigeon` | flight, walking, model and animation of the player |
| `src/life` | people, flocks, carriages, food, droppings, obstacle courses, the race, snowballs, three boards, the White Bear and points |
| `src/maps` | what the game knows about each map: the bird, the start, who and what can be met |
| `src/photo` | photo mode: camera, filters and saving |
| `src/props` | models made by code: monument, stalls, cars, lamps, the Cloth Hall, open gates, the Christmas market, the pier |
| `src/ui` | menu, display and buttons for phones |
| `tools/map` | scripts that build the map from the source data |
| `maps` | which part of the world to build |
| `tests`, `docs` | unit tests, the checklist for the browser and plans |

## Running it locally

The maps are not in the repository, so they have to be built once. This needs Node.js 24, macOS for the texture tools,
and for Kraków about half an hour, most of it for compressing textures. Sopot takes longer: its scan is ten times as
dense, about 4 GB to download.

```sh
npm install
npm run setup       # unpacks the Khronos texture tools into tools/bin
npm run map:build krakow-rynek   # downloads the source data and builds the map; can be interrupted
npm run map:build sopot-molo     # the same for the second map
npm run map:build zakopane       # and for the third one, about 1 GB to download
npm run dev
```

`npm test` runs the unit tests, and [docs/verification.md](docs/verification.md) describes the checks in the browser.
While `npm run dev` runs, `?map=sopot-molo&unlocked` or `?map=zakopane&unlocked` at the end of the address opens the other
maps without any points.

## Data

The city model is the 3D mesh published by the Head Office of Geodesy and Cartography (GUGiK) at
[geoportal.gov.pl](https://www.geoportal.gov.pl/pl/dane/3d-mesh/), captured on 3 October 2021 (Kraków), 14 May 2024
(Sopot) and 8 August 2025 (Zakopane) and processed by this project. The heights of the mountains around Zakopane come from
the same agency's [digital terrain model](https://www.geoportal.gov.pl/pl/dane/numeryczny-model-terenu-nmt/) with a grid
of 100 metres (NMT 100).

Outlines of squares, streets, buildings and forests, the coastline, the track of the funicular and the positions of lamps, benches, trees and bins come from
[OpenStreetMap](https://www.openstreetmap.org/copyright), © OpenStreetMap contributors, available under the Open
Database License.
