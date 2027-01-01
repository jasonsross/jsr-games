# Zoo Break 2: design and build plan

This is the master copy. The older `zoo-break-2-spec.md` in Drive is out of date.
See also [PIPELINE.md](PIPELINE.md) (how assets are made) [ASSETS.md](ASSETS.md) (every model and its state) and [MOTIONS.md](MOTIONS.md) (every motion and the game event that uses it).

**Now:** Rocky Coast is played in the realistic finish (`rocky-coast.html`). `?finished` is a stroll round it with no keepers; `?blocks` is the same game in plain shapes, kept for trying out layouts. Done, for review: every enclosure, the plants, houses, gates and outer wall. All have a free camera: the 🎥 button or C. **Next:** whatever the review finds, then the polish pass.

The courtyard prototype (`index.html`) still plays the older design (a squad that follows you, in the courtyard). Where it differs, this document is right.

## The game

A stealth-puzzle adventure for the browser. Designed for ages 4 to 5: clear shapes, pictures instead of text, forgiving failures, quick response. A hard mode for older children can come later, with faster and sharper keepers; leave room for it, but don't build it yet.

**Core loop**
1. Explore part of a zoo from an angled overhead view.
2. Sneak past zookeepers using their visible sightlines, cover and timing. This is the constant task.
3. In between, use the right animal to get past an obstacle, pull a lever or reach a key.
4. Rescue that area's animal. From then on you can play as it.
5. Open the gate to the next area.

**One animal at a time.** Only the animal you're playing is in the level; nobody follows you. They all appear together to celebrate at the exit.
- Switching pauses the game and shows big pictures of your animals to choose from. The new one appears on the same spot in a puff of leaves.
- At an obstacle, a picture bubble shows who can help. Tapping it switches straight away.
- Animals that can't be where you're standing are greyed out (the monkey in deep water). Switching doesn't shake off a chase.

**Getting caught.** The first two times, you wriggle out of the net where you are. The third time, you go back to the last safe spot and the count starts again. You keep keys, levers and rescues, and there's no game over.

**Playable animals**

Each has one trick for keepers and one for the level. Keeper tricks are for defence: no level requires one.

| Animal | Keeper trick | Level trick | State |
|---|---|---|---|
| Monkey | Banana Peel: a keeper slips, falls and has to get back up | Climbs vines and rope nets | Climbing is new |
| Penguin | Belly Slide: quick dash | Swims | Playable |
| Elephant | Charge: dizzies keepers | Smashes or pushes heavy things | Level trick is new |
| Cheetah | Sprint: escapes chases | Decide with its level | Model ready |
| Chameleon | Camo: brief stealth | Decide with its level | Model ready |

**Zookeepers** are simple and predictable:
- **Patrol:** a steady route, with the area they can see drawn on the ground.
- **Curious (`?`):** pauses about 0.8 s on noticing something, so young players can react.
- **Chase (`!`):** runs after you. Trees, walls and the fountain hide you, even up close.
- **Search (`?`):** when he loses you, walks to where he last saw you, looks around, then goes back to patrol.
- **Speeds (m/s):** patrol 2.6, chase 4.15, every animal 4.4. You can stay ahead of a chase, but cover or an ability is what ends it. Tuning is in `src/game/KeeperAwareness.ts` and `src/types.ts`.
- **Net swing:** a short wind-up (about 0.3 s) before it lands, so Monkey and Penguin can dodge by turning sharply as he swings; running straight on doesn't work. Elephant is too big to dodge and has the charge instead. A miss leaves him off balance for a second. Tuning is in `src/game/KeeperNet.ts`.
- **For this age:** about three keepers per level (Rocky Coast is twice the size and has six, three on each side of the water), each on a short, obvious loop. Speeds above come from the prototype; Rocky Coast uses patrol 1.9, chase 3.4 and 1.1 s to react, set in its layout file. Levers, keys and obstacles sit in safe spots, never where a child has to think while being chased.
- Later types: Sleepy Gate Guard, Flashlight Keeper for twilight levels.

**Controls:** WASD or arrows, Space for ability, Tab to switch, Esc to pause. On touch: left joystick, right buttons of at least 48 px.

**On screen:** keys, active animal and ability cooldown, times caught, pause and settings (volume, reduced motion, quality). Settings and progress save in the browser.

## Campaign

One zoo, crossed area by area towards the front gate. Each level is an area with its own landscape, the animal you rescue, and at least three kinds of animal watching from realistic enclosures in our storybook style.

| Level | Area | Rescue | Animals watching (*new model needed*) |
|---|---|---|---|
| 1 | Bamboo Jungle | None: learn to move, sneak, climb and use a key as the monkey | Panda, *red panda, peacock* |
| 2 | Rocky Coast | Penguin | Otter, *sea lion, puffin* |
| 3 | Savanna | Elephant | Giraffe, flamingo, *zebra* |
| 4 | Big Cat Canyon | Cheetah | Lion, *tiger, leopard* |
| 5 | Tropical House, a big greenhouse | Chameleon | *Lemur, toucan, giant tortoise* |
| 6 | Front Plaza at dusk, from the current courtyard | Everyone escapes | All of them |

New animals start as simple models made in Blender. Later we choose which deserve a better one.

**Every level**
- Feels like a real zoo: natural enclosure shapes first, with paths that loop around and sometimes through them, places to stop and look, and buildings such as a café.
- Several ways round and no dead ends, but the same few steps whichever way you go.
- One landmark in the middle as the first goal. The camera looks down, so it isn't always in view: a picture at the edge of the screen points to it.
- One new idea per level. No optional collectibles for now; keys are needed to open the gate.

### Level 2: Rocky Coast

![Rocky Coast layout](levels/rocky-coast.jpg)

A seaside harbour, 52 by 80 m, about twice the first version: grey rocks, sandy paths, rope, old boats and a red and white lighthouse.

The gate needs four keys, one at each animal's home, so you see most of the map. They can be picked up in any order on each side of the water; the picture pointer shows one at a time, nearest first.

1. Key by the penguins, on the west path.
2. Key on the boardwalk over the otters.
3. Climb the lighthouse net and pull the lever, which frees the penguin (monkey).
4. Swim the wide harbour (penguin).
5. Key on top of the puffin cliff (monkey).
6. Key behind the sea lions, then the gate.

Three ways up the far side: round the cliff, over the ice bridge, or round past the sea lions. The bridge is quickest but misses both keys. It is always open: one lever in the level. Length comes from space, paths, keepers and the walk round the keys. Six keepers, each on his own loop, three on each side of the water. Getting caught never loses a key.

**What each enclosure needs.** They should look like a good zoo built them for that animal. The blocks set aside the space; the realism pass makes them real.

| Animal | In the layout now | To add in the realism pass |
|---|---|---|
| Penguins | **Done:** stepped ice ledges with icicles, dark rock, snow drifts, a deep cold pool with broken ice, a den with pebbles, a glass viewing wall, a picture sign and a fish bucket; a colony of ten with a swimmer, a walker and a chick | |
| Otters | **Done, for review:** a small waterfall into a pebbly stream with reeds, mossy logs and boulders, ferns, and a holt dug in under a tree stump. A family of seven, two of them drifting on their backs | |
| Puffins and sea lions | **Done, for review:** one cold cove. A small, steep cliff of split grey rock with grass, sea pinks and burrows on a shelf, a peak behind, and ledges over the water; grey shingle; a natural bridge of cracked sea ice floating on the water (never an arch or built bridge); most of the water for the sea lions, with flat rocks to lie on. Puffins dive off the cliff, sea lions swim laps | Netting under the ice, because sea lions can eat seabirds; kelp; seats for visitors |

**Plants match the place, on every level.** Each level's trees, flowers and ground cover are ones that grow in its biome, and each part of the park has its own mix, so a child can tell where they are. Rocky Coast is a cold northern coast, just below the Arctic:

| Part of the park | Trees | Below them |
|---|---|---|
| Entrance and café | Spruce, Scots pine | Heather, juniper, Arctic poppies |
| Round the penguins | Spruce with snow on it | Snow blown over the wall, cotton grass |
| Round the otters | Birch, young spruce | Ferns, poppies |
| Harbour | Pines bent by the sea wind | Juniper, sea pinks, beach grass, driftwood |
| Puffin cliff | Bent pines, young spruce | Heather, cotton grass |
| Exit | Tall spruce, some birch | Ferns, poppies |

The mix is in `src/level/landscape.ts`. **Gates** always open away from the animals or the park, with a clear path through to somewhere.

## To decide later

Noted, not agreed.

- **Hiding in bushes.** A rough version is parked on the branch `claude/brave-pasteur-dpy7pf`. Bring it back if a later level needs it (monkey, penguin and chameleon fit; elephant doesn't).
- **Opening clip.** How the monkey gets out, perhaps a door left unlatched at feeding time, shown in the game's own graphics and leading straight into Level 1.
- **Running.** Should the player have a separate run that alerts keepers more easily? Current answer: no run button; bursts of speed come only from abilities. Revisit if chases feel too hard.

## The look

Warm storybook diorama, in the spirit of *Link's Awakening* and *Captain Toad*. Target image: [`art/references/levels/courtyard.jpg`](../art/references/levels/courtyard.jpg) (Drive: `option-c-zoo-ref.jpg`).

- Fixed angled camera, about 35° down and turned 45°.
- Curved cobble paths with rounded curbs; grass and soil that blend together.
- Uneven clusters of plants, never even rows or bare lawn.
- Each park has its own time of day: morning, midday, golden afternoon, twilight.

**When the look and the play conflict, play wins.** Match the concept's layout and mood, but move or resize something if it hides a keeper's sightline, leaves no room to slip past, or confuses where you can walk. List any such change in the pull request.

## How levels are built

| Layer | What it is | Repetition |
|---|---|---|
| Ground | Paths, grass, banks, pond shapes | Unique to each level |
| Kit | Fence, wall, boardwalk and curb pieces that snap together | Reused freely |
| Hero props | Fountain, bridge, gate | A few per level |
| Scatter | Grass, flowers, pebbles | Placed by rules |

One layout file per level (`art/levels/<level>.json`) is the single description of the place: paths, water, enclosures, keepers' routes, levers, keys. The game works out the land, what's solid and who can stand where from it (`src/level/`), then shows it as plain blocks (`blocks.ts`) or finished (`finished.ts`). Both use the same file, so moving a path moves everything with it. `npm test` checks that the level can be finished, nothing is cut off, and keepers never get stuck.

**Avoiding a copy-paste look**
- 3 oaks and 3–4 bushes, each varied in rotation, size and tint.
- Hide joins with grass and flowers.
- Matching lamps and fence panels are fine.
- Draw repeated objects as one batch (instancing).

**Made in Blender or live in the game?**

| Blender | Live in the game |
|---|---|
| Pond bed, banks, fountain stone | Water: ripples, depth color, shoreline foam |
| Trees and plants | Wind sway |
| Soft contact shading, baked in | Sun shadows |
| Lamps, gates, keys | Glow, opening, sparkles, splashes |

Blender marks where water goes; the game animates it. Phones get a lighter version.

## Technology

- Three.js, Vite and TypeScript, published to GitHub Pages. Every pull request gets a preview.
- Blender run by script. No hand-edited `.blend` files; scripts are the source.
- Meshy only for new characters or sculpted props, and only after the cost is approved.

## Folders

```
zoo-break-2/
  docs/          this spec, the pipeline, the asset list
  art/
    assets.json  every model: source, state, notes
    references/  concept images needed for level work
    blender/     scripts that build and process assets
      legacy/    superseded scripts, for reference
    fixes/       hand-made repairs, such as a repainted texture
    raw/         raw downloads (not in git; originals are in Drive)
  tools/         asset checks and repairs
  public/        finished models and textures the game loads
  src/           game code
```

Drive `gamedev/zoobreak/` holds raw Meshy files (`assets/`) and concept images (`asset_references/`).

## Build plan

Settle the big things first, and review one thing at a time. Each step ends with a preview link.

| Step | Work | Done when |
|---|---|---|
| Done | Prototype, asset checks, character motions | |
| 1 Does it play well? | All of Rocky Coast in plain blocks (`?blocks`) | You're happy with the size, paths, difficulty and keepers |
| 2 Does it look right? | One small corner, finished | You're happy with the style, colour and detail |
| 3 Are the pieces good? | Lighthouse, buildings and animals side by side | We've chosen which, if any, need Meshy |
| 4 Put it together | The approved style on the approved layout | The whole level is finished |
| 5 Polish | Lighting, sound, small details, phone speed | A 4-year-old can finish it, smoothly on a mid-range phone |
| Then | The other levels, in the same five steps | The campaign can be played through |

Steps 1 and 2 can run at the same time. Step 4 waits for both.

**Working efficiently**
- Settle the layout before detailing it.
- Run `npm run assets` for technical checks; save image reviews for looks.
- Rebuild one piece at a time.
- Start a fresh session for each phase and read this file first.
