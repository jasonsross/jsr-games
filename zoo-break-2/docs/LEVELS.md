# How to build a level

Written from building Rocky Coast, so the next level takes the short way. What the game is: [SPEC.md](SPEC.md). How single models are made: [PIPELINE.md](PIPELINE.md).

## The steps

Show the result after each step and agree it before starting the next. Most wasted work on Rocky Coast came from decorating something before its size or shape was settled.

| | Step | Agree before moving on |
|---|---|---|
| 1 | **Plan in words.** Place and climate, the animal to free, at least three spectator animals, what each needs, where the keys are, what the one big moment is | The idea |
| 2 | **Draw the layout** in `art/levels/<level>.json` and play it in plain shapes (`?blocks`) | Size, paths, keepers, difficulty |
| 3 | **Finish one corner** with real models | Style and level of detail |
| 4 | **One enclosure at a time**, starting with the animal you free | Each enclosure |
| 5 | **Plants**, chosen for the climate, with a different mix in each area | |
| 6 | **Buildings, gates, outer wall, the land outside** | The whole level |
| 7 | **Polish:** surfaces, movement, light, sound, speed on a real phone | Done |

## Rules

**For 4 and 5 year olds**
- Pictures, never words: signs, goals, buttons.
- Getting caught never loses a key. The third catch goes back to the last key or lever (the start if there's none yet).
- Nothing needs a banana trip, a precise jump or a fast reaction. No optional collectibles.
- Nothing solid that looks open, and nothing open that looks blocked.

**Layout**
- It should feel like a real zoo: curving paths, loops and more than one way round, never a corridor.
- Put a key at each animal's home, so players see most of the map, in any order.
- Keepers walk their own loops almost everywhere, with room to slip past. Keeper routes stay 0.5 m from anything solid.
- One lever is enough.
- Leave at least 1.1 m between a path's edge and an enclosure wall, for plants and signs.

**Enclosures**
- Ask what the animal needs, then how a good zoo would build it: ground, water deep enough, shelter, somewhere high or hidden, something to do.
- Crossings are part of the place. Rocky Coast's ice bridge is flat sea ice floating on the water, not a bridge built out of ice.
- Always something moving: a swimmer, a walker, a young one.
- **Gates** open away from the animals or the park. There's a gap in the wall, a worn path through it, and somewhere for it to go. Put them where the camera can see them, not edge-on.

**Plants**
- Only what grows in that climate. Give each area its own trees, shrubs and flowers, so players know where they are.
- Plant in drifts and groups: a tree, two to four shrubs at its feet, flowers in patches beside paths. Never even rows or an even sprinkle.

**The camera** looks north, 38° down. Anything hides about 1.3 m of ground behind it for every metre of height, so keep tall things off the south side of paths. Trees, houses, signs and gateways fade while the player or a nearby keeper is behind them. Cliffs stay solid, because things stand on them; whoever is behind one shows through the rock (`LAND` in `seeThrough.ts`). Check with `npm run playtest hidden`.

## Where things are

| File | What it does |
|---|---|
| `art/levels/<level>.json` | The single description of the place. Map metres: x right, y up the screen |
| `tools/level/rocky_coast.py` | Writes Rocky Coast's layout. Change the numbers there, not in its JSON. New levels can edit their JSON directly |
| `tools/level/find-gaps.mjs` | Suggests places for lamps, trees and boulders that keep paths clear |
| `src/level/Ground.ts` | Works out land, water, what's solid and who can stand where |
| `src/level/blocks.ts` | The level in plain shapes |
| `src/level/finished.ts` | The level in finished art. It calls the files below |
| `src/level/landscape.ts` | Plants: which grow in which area |
| `src/level/parkEdge.ts` | Outer wall, gates, houses, the country outside |
| `src/level/penguinHome.ts`, `otterHome.ts`, `cove.ts` | One file for each enclosure |
| `src/level/seeThrough.ts` | Fades whatever hides the player |
| `src/level/watchers.ts` | The animals that live there |
| `src/level/materials.ts`, `surface.ts` | Ground, water, wind, snow |
| `art/blender/coast/` | Scripts that make the models |

**Reuse for the next level:** ground, water, wind, walls, gates, lamps, tables, signs (a new picture each), the land outside, keepers and all the tools. **Make new:** enclosures, plants, houses in that place's style, one landmark.

`Ground.ts` still has Rocky Coast's harbour, island and lighthouse in it, and the code loads that one layout. Level 3 starts by making those optional.

## Making models

- Write a Blender script; never edit a model by hand. `art/blender/bake.sh` runs several parts at once.
- Fronts face -y in Blender, which is towards the camera in the game. Everything stands on z = 0 at its real size.
- **Natural rock:** join many rough pillars, merge them with a voxel remesh, push the surface about with noise, then reduce it. Stacked slabs look like cake.
- **Relief:** wood grain, bark, rope, chipped stone, ice and so on are added by material name, from `art/blender/relief.py`, so name a new material after one in `RECIPES`. Grain runs along each piece by itself. Leaves, flowers, metal and the painted pictures stay smooth. `grow_on` puts moss and lichen on stone and logs.
- **Pack:** after baking, `npm run pack`, or the game still shows the old model (see PIPELINE.md).
- **Random patterns in shaders:** use `NOISE` from `materials.ts`. Hashes made from fractions draw straight lines on phone chips.
- **Smoothness:** whatever the graphics chip meets for the first time makes the picture stick, so everything is drawn once before the level starts (`main.ts`). After adding anything that appears later, run `npm run playtest hitches`. Anything that glides must move the same amount however long a picture took (see `trail` in `main.ts`).
- **Buttons:** children hold the stick and press with the other hand, so every button uses `press` in `LevelHud.ts`, never `onclick`. Check with `npm run playtest fingers`.
- **A rescue hands over control:** the camera follows the freed animal out of its gate, and from there you are that animal. It never vanishes. Keepers go to the far end of their rounds first.
- **Sounds:** animals and people are real recordings (`art/sounds`), and each must be recognised by `art/sounds/check.py` before it goes in. Never make a voice out of waves: it sounds like a robot. Never turn a man or child into a woman by changing the speed: it sounds weird. The monkey is a cute "ooo ooo aaa aaa", never a scream. Sea lions and puffins stay quiet until there is a good recording. The rest is made in `Sounds.ts`. Hear them all in `sounds.html`. No music and no constant background (wind, waves, gulls) for now. Only animals on the screen speak or cheer.
- **Shadows:** what stands still has its shadow drawn once, before the level starts (`shadows.ts`). Anything that moves must be in `moving` (the scenery's list, or `Game.moving`), or its shadow stays behind.
- **Water:** drawn from two repeating pictures that `art/water/bake.py` makes from simulated waves. No drawn-on line patterns: they look like cracks. See it at phone sharpness with `npm run playtest water`.
- **Animals:** `npm run playtest motion otter Float` shows a motion from three sides, with the water line.
- `npm run playtest models <names>` shows them side by side. Look before placing them.
- List each one in `art/assets.json`, then run `npm run assets`.

## Checks before showing it

```
npm test                      the level can be finished, nobody gets stuck, no way into an enclosure
npm run build
npm run assets
npm run playtest              plays it to the end
npm run playtest keepers      catches, rounds and chases
npm run playtest stroll       every stopping place can be reached
npm run playtest hidden       what hides the player
npm run playtest look 30,8    pictures, to look at properly
npm run playtest phone        a phone-sized screen
```

Also open `?blocks`, and read the speed display on a real phone (📊 in the pause menu). Keep full detail until a phone shows it's too slow.

## Mistakes we've made

| What went wrong | Do this |
|---|---|
| A gate looked shut: the wall's stones ran straight through it | Leave the gap where the wall is built, and put a path through |
| Plants on high ground slid about in the wind | Sway from where each plant is rooted, not from sea level |
| Seals floated above their rocks | Measure the real surface under an animal; don't use the plain-shape height |
| The monkey walked through a rock on the cliff | Anything you can't walk through goes in the layout, so the rules know about it |
| The monkey turned blotchy on top of the lighthouse rock: the game thought it was inside the rock | `game.pos` is flat. For how high someone stands, use their body's position |
| The player started hidden behind the entrance | Look at the first picture a player sees |
| An otter on its back was a standing otter tipped over | Give each pose its own motion |
| A tree was suggested in the middle of the ice bridge | Look at suggested places on the map before keeping them |
| Scripts lived outside the project | Anything used twice goes in `tools/` |
