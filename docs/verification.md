# Verification checklist

Repeat all rows of the finished stages after every new stage, in the running game (`npm run dev`), with an empty
browser console. `game.simulate(seconds, controls)` advances the game from the console without real time passing.

| Stage | What to check in the browser |
|---|---|
| 1. Shell | The page loads, F3 shows frame statistics, F4 switches to the free camera. |
| 2. Map pipeline | All 16 tiles are shown without gaps; the Town Hall Tower, St. Mary's Basilica, St. Adalbert's Church and the Mickiewicz monument are where they should be. |
| 3. World | Tiles near the camera get sharper and distant ones coarser; nothing can be flown through; the edge of the map pushes the pigeon back. |
| 4. Flight | Lap around St. Mary's tower; landing on the Cloth Hall roof with S; walking, running and pecking on the square; take-off with Space; first person view with V. |

Performance target: 60 fps at 1080p on an Apple M4 and less than 700 MB of textures on a flight around the square.
