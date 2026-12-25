# Verification checklist

Repeat all rows of the finished stages after every new stage, in the running game (`npm run dev`), with an empty
browser console. `game.simulate(seconds, controls)` advances the game from the console without real time passing.

| Stage | What to check in the browser |
|---|---|
| 1. Shell | The page loads, F3 shows frame statistics, F4 switches to the free camera; "Leć!" starts the game also when the browser refuses to capture the mouse, Esc opens the menu and keeps the course. |
| 2. Map pipeline | All 16 tiles are shown without gaps; the Town Hall Tower, St. Mary's Basilica, St. Adalbert's Church and the Mickiewicz monument are where they should be. |
| 3. World | Tiles near the camera get sharper and distant ones coarser; nothing can be flown through; the edge of the map pushes the pigeon back; no freezes when tiles change their level. |
| 4. Flight | Lap around St. Mary's tower; landing on the Cloth Hall roof with S; walking, running and pecking on the square; take-off with Space; first person view with V; the arrow keys steer like the mouse; the shadow below the pigeon is visible on the square, on roofs and in flight. |
| 5. Square | No melted people, umbrellas or stalls on the Main Square and St. Mary's Square, and no gaps between the paving and the walls; the paving shows its real pattern and sharp joints; our models stand where the photographs show them and their shadows continue the photographed ones; models in the shade of buildings are darker; the pigeon can land on Mickiewicz's head, a lamp, an umbrella, a tree, a stall and a bench, and gets stuck nowhere. |
| 5b. Streets and houses | Walls and roofs are flat and their edges straight; no melted cars or people on the streets (e.g. Stolarska, Mały Rynek, Plac Szczepański); parked cars stand along the streets in the colours of the photographs, never in walls or in each other; the pigeon can land on them. |

Performance target: 60 fps at 1080p on an Apple M4 and less than 700 MB of textures on a flight around the square.
Measure on an idle machine: with all cores busy (e.g. during `npm run map:build`) macOS sometimes holds a frame back
for a whole second.
