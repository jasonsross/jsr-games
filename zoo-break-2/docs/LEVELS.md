# How to build a level

Written from building Rocky Coast, so the next level takes the short way. What the game is: [SPEC.md](SPEC.md). How single models are made: [PIPELINE.md](PIPELINE.md).

## The steps

Five rounds. Each ends with one preview link and one list of notes from the user, all fixed together. Don't start a round before the last one is agreed: most wasted work on Rocky Coast came from decorating something before its size or shape was settled.

| | Round | Claude shows | The user decides |
|---|---|---|---|
| 1 | **Brief** | The form below, filled in, and a drawn map | The idea, the animals, the one big moment |
| 2 | **Plain shapes** (`?blocks`) | The whole level, playable to the end | Size, routes, keepers, difficulty. Best tested with a child |
| 3 | **Look** | One finished corner, and every new animal, plant and building side by side | Style, and which models need another go |
| 4 | **Finished level** | Everything in place: enclosures, plants, gates, outer wall, the land outside | One list of fixes |
| 5 | **Polish** | Fixes, movement, light, speed on a real phone | Done |

**The brief**

| | |
|---|---|
| Place, climate, time of day | |
| The one new idea | |
| The big moment | |
| Landmark | |
| Animal to free, and its trick | |
| Animals watching (at least three), and what each needs | |
| Keys and the lever: where, and who can reach them | |
| Two or more ways round | |
| Keepers: how many, which loops | |
| What keeps each animal in: a different boundary for each | |
| What visitors use here: seats, food, map, bins, water, something to have your picture taken by | |
| Plants and ground for each area | |
| Reused from earlier levels / new to make | |

**Keeping it quick**
- **Only people can judge sound, feel and fun.** Claude can't hear. If the user doesn't like something of that kind twice, stop and make it simpler or leave it out; don't keep searching.
- Say before starting if something is likely to take long or might not work, and offer a simpler version next to it.
- Give each animal its own kind of boundary, as real zoos do: glass, a moat, a sunken yard, hoops and flowers, posts and cable. Keep the tallest off the near side, and put glass where the camera sees it face on. Never use one kind for a whole level, and don't reuse another level's: Rocky Coast has ice blocks, woven willow, and a sea wall with rope rails (`coastEdges.ts`); Bamboo Jungle's are in `bambooHomes.ts`. `edges.ts` lays any model along an outline.
- By the paths, only what real zoos have, in the style of the place: benches facing the animals, a map, a snack cart, bins, drinking water, viewers. They go in the layout's `props`, each a model in that place's style: lobster pots by a dock, an old boat full of flowers, a cocoa cart. No loose crates or barrels. `props.test.ts` checks that they stand clear of paths, walls and trees.
- Ropes to climb go on a face turned towards the camera.
- Reuse first. New models are for what makes this place different.
- One try at each new model, all shown together in round 3, then improve only the ones picked.
- All the checks below run once at the end of a round. Between rounds, run only the check for what changed.
- Start a fresh session for each round. Read this file and the level's brief first.

## Rules

**For 4 and 5 year olds**
- Pictures, never words: signs, goals, buttons.
- Getting caught never loses a key. The third catch goes back to the last key or lever (the start if there's none yet).
- Nothing needs a banana trip, a precise jump or a fast reaction. No optional collectibles.
- Nothing solid that looks open, and nothing open that looks blocked.

**Layout**
- It should feel like a real zoo: curving paths, loops and more than one way round, never a corridor.
- Put a key at each animal's home, on every side of the map, so nobody can finish without passing each animal.
- The marker for the next thing sits at the edge of the screen, straight towards it, never over a button, and goes away once the thing is in view (`pointer.ts`). So every key should be easy to spot once it's on the screen.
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
| `src/level/kitTools.ts` | Shared by all finished levels: fetching models, placing one or many, hanging keys |
| `src/level/bambooFinished.ts` | Bamboo Jungle in finished art, with `bambooKit.ts` (its models), `bambooLand.ts` (plants), `bambooEdge.ts` (walls, gate, forest outside), `bambooHomes.ts` (what keeps each animal in) and `bambooAnimals.ts` |
| `src/level/finished.ts` | Rocky Coast in finished art. It calls the files below, and `coastEdges.ts` (what keeps each animal in) |
| `src/level/landscape.ts` | Plants: which grow in which area |
| `src/level/parkEdge.ts` | Outer wall, gates, houses, the country outside |
| `src/level/penguinHome.ts`, `otterHome.ts`, `cove.ts` | One file for each enclosure |
| `src/level/seeThrough.ts` | Fades whatever hides the player |
| `src/level/watchers.ts`, `coastAnimals.ts` | How the animals move and cheer; which live on Rocky Coast, and where |
| `src/level/looks.ts` | Each level's animals, finished art and mood (sky, sunlight, mist) |
| `src/menu/` | Title, map, which levels are open. `campaign.ts` is the list of levels |
| `src/level/materials.ts`, `surface.ts` | Ground, water, wind, snow |
| `art/blender/coast/`, `jungle/` | Scripts that make each level's models. `build_jungle_animals.py` also makes animals that walk, by rule |

**Copy Bamboo Jungle's files to start the next level's:** they're the shortest example of a whole finished level. **Reuse:** ground, water, wind, walls, gates, lamps, tables, signs (a new picture each), the land outside, keepers and all the tools. **Make new:** enclosures, plants, houses in that place's style, one landmark.

**Starting a new level**
1. Write `art/levels/<name>.json`. `test-park.json` is the smallest example; `LevelFile` in `layout.ts` lists everything a level can have, and most of it can be left out (water, crossings, rocks to climb, a rescue).
2. Add it to `LEVELS` in `layout.ts`. It can be played straight away in plain shapes: `level.html?level=<name>`.
3. Later, give it its animals and finished art in `looks.ts`. Its ground is one piece of shader text, like `JUNGLE_FLOOR` in `materials.ts`. Each part of the map gets its own plants (`ZONES` in `bambooLand.ts`), and trees too tall for their spot are swapped for lower ones by rule.
4. When it's ready for players, mark it `ready` in `src/menu/campaign.ts`: it comes out from under its clouds on the map, and the level before leads on to it. Improve its island in `tools/playtest/pictures.mjs` with the level's own models, and make the picture again.
5. `npm run playtest tour -- --level=<name>` plays any level the monkey can finish alone. `--level` works with the other tools too, except those that follow Rocky Coast's own route.

Only the penguin can be rescued so far. Level 3's elephant will need its own trick and its own lever scene. `npm run playtest load` shows how much there is to draw: stay near Rocky Coast's 1.8 million triangles and 310 draws. Before and after tidying shared code, run `npm run playtest fingerprint`: if the line is the same, nothing in the level moved.

## Making models

- Write a Blender script; never edit a model by hand. `art/blender/bake.sh` runs several parts at once.
- Fronts face -y in Blender, which is towards the camera in the game. Everything stands on z = 0 at its real size.
- **Natural rock:** join many rough pillars, merge them with a voxel remesh, push the surface about with noise, then reduce it. Stacked slabs look like cake.
- **Relief:** wood grain, bark, rope, chipped stone, ice and so on are added by material name, from `art/blender/relief.py`, so name a new material after one in `RECIPES`. Grain runs along each piece by itself. Leaves, flowers, metal and the painted pictures stay smooth. `grow_on` puts moss and lichen on stone and logs.
- **Close-up patterns:** every model's own picture is stretched over all of it, so big things would look blurry. Eight patterns that all models share (stone, wood, bark, straw, plaster, tile, leaves, snow) are drawn on top at a fixed real size. A part gets its pattern from its material's name: `CLOSE_UP` and `CLOSE_UP_BY_NAME` in `art/blender/relief.py`. Change the patterns themselves in `art/blender/patterns.py`; that needs no baking. Characters and animals have none.
- **Sharpness:** `npm run playtest sharp -- --level=<name>` lists how many dots each model's own picture has for each metre. A phone shows about 70, so give anything below that better use of its picture, or a larger one.
- **Pack:** after baking, `npm run pack` (and for a new level, `npm run playtest sizes -- --level=<name>` and pack again, or its models keep triangles nobody can see), or the game still shows the old model (see PIPELINE.md).
- **Random patterns in shaders:** use `NOISE` from `materials.ts`. Hashes made from fractions draw straight lines on phone chips.
- **Speed:** full detail, but only for what's on the screen. Anything there are many of goes through `many` in `kitTools.ts`, which hands the graphics chip only the copies in view (`copies.ts`); `npm run playtest same` proves that it changes nothing you see. The ground looks its random patterns up (`LOOKED_UP` in `materials.ts`) rather than working them out for every dot. Everything that changes is handed to the graphics chip before drawing starts (`poses.ts`): iPhones are slow when that happens halfway, and `npm run playtest uploads` finds it. The first iPhone test (30 ms a picture): the ground took 12, moving shadows 8, and the number of separate things only about 3. So in anything that covers much of the screen, write short loops out and let the chip blend looked-up values itself. On a phone, **Speed test** in the pause menu (For grown-ups), or `level.html?level=bamboo-jungle&test=18,14` for a given spot, redraws the picture with one thing left out at a time and lists what each costs: measure there before changing anything, because this computer has no graphics chip.
- **Insides:** run `npm run playtest sides` for a new level. It lists in `src/insides.json` which models never show the inside of a surface, and those insides then aren't drawn (6 of 26 ms on an iPhone).
- **Smoothness:** whatever the graphics chip meets for the first time makes the picture stick, so everything is drawn once before the level starts (`main.ts`). After adding anything that appears later, run `npm run playtest hitches`. Anything that glides must move the same amount however long a picture took (see `trail` in `main.ts`).
- **The marker** (`Guide.ts` says what's next, `pointer.ts` where it goes) sits at the edge of the screen. Where this animal can't go on (ropes, water), a picture of the one who can stays up for as long as you stand there. `npm run playtest follow` plays a whole level that way, and checks that the marker never covers a button: every level must pass it.
- **Buttons:** children hold the stick and press with the other hand, so every button uses `press` in `LevelHud.ts`, never `onclick`. Check with `npm run playtest fingers`.
- **A rescue hands over control:** the camera follows the freed animal out of its gate, and from there you are that animal. It never vanishes. Keepers go to the far end of their rounds first.
- **Sounds:** few and simple: key, lever, gate, win, splash, swimming, net, caught, wriggling free, slipping, and one "uh-oh" when a keeper sees you. All are made in `Sounds.ts`; hear them in `sounds.html`. No voices, footsteps, music or background. Claude can't hear, so it never hunts for or invents voices: the user picks a recording and Claude puts it in.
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
npm run playtest menus        title, map, winning, on to the next level
```

Also open `?blocks`, and read the speed display on a real phone (pause menu, For grown-ups). Keep full detail until a phone shows it's too slow.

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
| Put the game down for a second and a keeper had you | It pauses itself when the page is hidden |
| A button covered what it was celebrating | Look at every menu on a phone-sized screen, both ways up |
| A bench stood in the middle of a path | `props.test.ts` checks benches and tables too |
| Scripts lived outside the project | Anything used twice goes in `tools/` |
