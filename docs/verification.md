# Verification checklist

Repeat all rows of the finished stages after every new stage, in the running game (`npm run dev`), with an empty
browser console. Most of it runs by itself from the console of a visible tab:

```js
const checks = await import("/tools/browser-checks.ts");
await checks.check(); // about 20 seconds; what can be decided without looking
await checks.measure(); // frame times of a flight around the square, 40 seconds
```

The look of things still needs eyes. `game.simulate(seconds, ...keys)` advances the game without real time passing,
e.g. `game.simulate(2, "KeyW")`.

| Stage | What to check in the browser |
|---|---|
| 1. Shell | The page loads, F3 shows frame statistics, F4 switches to the free camera; "Leć!" starts the game also when the browser refuses to capture the mouse, Esc opens the menu and keeps the course. |
| 2. Map pipeline | All 16 tiles are shown without gaps; the Town Hall Tower, St. Mary's Basilica, St. Adalbert's Church and the Mickiewicz monument are where they should be. |
| 3. World | Tiles near the camera get sharper and distant ones coarser; nothing can be flown through; the edge of the map pushes the pigeon back; no freezes when tiles change their level. |
| 4. Flight | Lap around St. Mary's tower; landing on the Cloth Hall roof with S; touching the ground lands at any speed, also with W held, and walls still knock back; walking, running and pecking on the square; take-off with Space; first person view with V; the arrow keys steer like the mouse; the shadow below the pigeon is visible on the square, on roofs and in flight. |
| 5. Square | No melted people, umbrellas or stalls on the Main Square and St. Mary's Square, and no gaps between the paving and the walls; the paving shows its real pattern and sharp joints; our models stand where the photographs show them and their shadows continue the photographed ones; models in the shade of buildings are darker; the pigeon can land on Mickiewicz's head, a lamp, an umbrella, a tree, a stall and a bench, and gets stuck nowhere. |
| 5b. Streets and houses | Walls and roofs are flat and their edges straight; no melted cars or people on the streets (e.g. Stolarska, Mały Rynek, Plac Szczepański); parked cars stand along the streets in the colours of the photographs, never in walls or in each other; the pigeon can land on them. |
| 5c. Cloth Hall | Two arches in the north and in the south and one in the west and in the east lead through the Cloth Hall; their stone frames fit the photographed arches without gaps; inside there are stalls, lamps, shields, a few people and food; walls, stalls and beams are solid, the pigeon can sit on the beams, and the roof has no holes from above. |
| 6. Life of a pigeon | About 150 people walk on the paving around the player, never through walls, cars or stalls, and are darker in the shade; pigeons peck in groups, take off together when the player rushes in and land elsewhere; food with yellow rings lies at pretzel carts, café tables and the monument, and snackers drop crumbs; standing in a ring eats by itself, without any key, and gives energy and droppings; Q or the right mouse button drops one where the white ring shows; hits give points and combos, the person gets a white head, raises the arms and runs away; droppings leave stains on the ground, roofs and cars. |
| 6b. Hejnał and pretzels | 20 to 40 seconds after the start, and again a minute or two after each call, a trumpeter in uniform comes to the window of the taller tower of St. Mary's (west side, on a balcony with a white and blue banner), plays the Hejnał twice with notes in the air, waves and goes back; the trumpet is louder and brighter closer to the tower and stops in the menu; a dropping or flying into him gives 1000 points and breaks the call off with a cracked note. People with pretzels drop them when hit, flown into or walked into, complain and walk on without; the pretzel can be eaten. |
| 6c. Children | A child nearby stretches out the arms without a sound and runs up when the pigeon has been on the ground for two seconds; taking off ends the chase, at the last moment with a few points; a caught pigeon flutters in the hands, a hint explains how to break free with Space, clicks or taps, and it costs the combo and some strength; afterwards nobody comes for 20 to 30 seconds. |
| 6d. Cheeseburgers | Half-eaten cheeseburgers lie in yellow rings in front of the McDonald's restaurants at Szewska 2, Floriańska 55 and Grodzka 26, and people there drop them instead of crumbs. |
| 6e. Obstacle courses | Three courses above the Planty park (north-west, south-west, south-east); a first ring has arrows and is announced from 170 m; flying through starts the clock, the next ring appears ahead, the display shows rings and time; rings stop nobody and count when the body goes through the inside; all in time give 1000 points and more and a fanfare, otherwise a sad trombone. |
| 6f. Carriages | Four carriages with two horses, a driver and guests circle the square; wheels and legs turn with the speed, hooves can be heard nearby; people and pigeons get out of the way; the pigeon can land on them, ride along and take off; droppings on them give points. |
| 7. Finish | The menu offers a round of three minutes and an endless flight, settings that work at once and survive a reload, and the sources; the display shows points, combo, time, strength and droppings, and the way to food when they run out; Esc freezes the world; a round ends with a result and the record; wings, wind, people, hits and the flock can be heard, M mutes; on a phone (375 x 812 and 812 x 375, touch) a held finger flaps and walks, swipes steer, a tap takes off, the buttons fit on the screen and textures stay below 250 MB. |
| 8. News | A player of an older version sees "Co nowego?" once after a new version with an entry in `src/news.ts`: recognised by settings, a record or the downloaded map in the browser's cache; new players and second visits get the usual menu, where the list can be opened, too. Needs a browser with a working cache, which the preview of the development tools may not have. |

Performance target: 60 fps at 1080p on an Apple M4 and less than 700 MB of textures on a flight around the square.
Measure on an idle machine: with all cores busy (e.g. during `npm run map:build`) macOS sometimes holds a frame back
for a whole second. In the low power mode of macOS browsers draw 30 frames per second at most, whatever the game does.
