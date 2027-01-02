# Zoo Break 2: design and build plan

This is the master copy. The older `zoo-break-2-spec.md` in Drive is out of date.
See also [PIPELINE.md](PIPELINE.md) (how assets are made) [ASSETS.md](ASSETS.md) (every model and its state) and [MOTIONS.md](MOTIONS.md) (every motion and the game event that uses it).

**Now:** two levels, joined by a title, a map and saved progress (`index.html`). Both are in finished art. **Next:** play both on a real phone, then agree the brief for the Savanna (level 3).

`courtyard.html` is the first prototype: an older design, with a squad that follows you. Where it differs, this document is right. It stays until level 6 has taken what it needs.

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

**Getting caught.** The first two times, you wriggle out of the net where you are. The third time, you go back to where you last got a key or pulled a lever (or the start) and the count starts again. You keep keys, levers and rescues, and there's no game over.

**Playable animals**

Each has one trick for keepers and one for the level. Keeper tricks are for defence: no level requires one.

| Animal | Keeper trick | Level trick | State |
|---|---|---|---|
| Monkey | Banana Peel: a keeper slips, falls and has to get back up | Climbs vines and rope nets | Playable |
| Penguin | Belly Slide: quick dash | Swims | Playable |
| Elephant | Charge: dizzies keepers | Smashes or pushes heavy things | Model ready; level trick to make |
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

**On screen:** times caught, keys, pause, the trick button, and the animal button once there are two. A see-through marker at the edge of the screen points straight at the next thing, and goes away once it's in view.

**Menus** (`src/menu/`)
- **Title:** one big play button. **Map:** the whole zoo as small islands along one path, with the monkey standing at the next level. Levels not built yet wait under clouds, each with the dark shape of whoever is to be freed there; once freed, they show in colour.
- **Winning** a level leads back to the map, where the monkey walks on and the next level opens by itself.
- **Pause:** carry on, map, start again, look around with a free camera, volume. The game pauses itself when the phone is put down or shows something else.
- **For grown-ups:** open every level, start over (held for a moment), the test pages.
- Which levels are won is kept in the browser. Where you were inside a level isn't.
- The look: cream panels, honey-yellow main buttons, leaf green between places, the Grandstander typeface for names. Icons are drawn in `src/icons.ts`, never emoji, which differ from phone to phone. The islands, faces and title are made from the game's own models: `npm run playtest pictures`.
- It can be added to a phone's home screen, and then fills it.

## Campaign

One zoo, crossed area by area towards the front gate. Each level is an area with its own landscape, the animal you rescue, and at least three kinds of animal watching from realistic enclosures in our storybook style.

| Level | Area | Rescue | Animals watching (*new model needed*) |
|---|---|---|---|
| 1 | Bamboo Jungle | None: learn to move, sneak, climb and use a key as the monkey | Panda, red panda, peacock, rhino |
| 2 | Rocky Coast | Penguin | Otter, sea lion, puffin |
| 3 | Savanna | Elephant | Giraffe, flamingo, *zebra* |
| 4 | Big Cat Canyon | Cheetah | Lion, *tiger, leopard* |
| 5 | Tropical House, a big greenhouse | Chameleon | *Lemur, toucan, giant tortoise* |
| 6 | Front Plaza at dusk, from the current courtyard | Everyone escapes | All of them |

New animals start as simple models made in Blender. Later we choose which deserve a better one.

**Every level**
- Feels like a real zoo: natural enclosure shapes first, with paths that loop around and sometimes through them, places to stop and look, and buildings such as a café.
- Several ways round and no dead ends, but the same few steps whichever way you go.
- One landmark in the middle as the first goal. The camera looks down, so it isn't always in view: the marker points to it.
- One new idea per level. No optional collectibles for now; keys are needed to open the gate.

Each level's brief: [Bamboo Jungle](levels/bamboo-jungle.md), [Rocky Coast](levels/rocky-coast.md).

## To decide later

Noted, not agreed.

- **Hiding in bushes.** A rough version is parked on the branch `claude/brave-pasteur-dpy7pf`. Bring it back if a later level needs it (monkey, penguin and chameleon fit; elephant doesn't).
- **Opening.** Level 1 starts with the monkey's own gate left unlatched. A better breakout could come later.
- **Voices.** The user will bring recordings. No music or background for now.
- **Saving inside a level:** keys found so far are lost if you leave for the map. Add it if children are upset by that.
- **Bigger team in later levels.** From level 3 on, levels should start with everyone freed so far. The code only knows the monkey and penguin yet.
- **Running.** Should the player have a separate run that alerts keepers more easily? Current answer: no run button; bursts of speed come only from abilities. Revisit if chases feel too hard.

## The look

Warm storybook diorama, in the spirit of *Link's Awakening* and *Captain Toad*. Target image: [`art/references/levels/courtyard.jpg`](../art/references/levels/courtyard.jpg) (Drive: `option-c-zoo-ref.jpg`).

- Fixed camera looking north, 38° down.
- Curved cobble paths with rounded curbs; grass and soil that blend together.
- Uneven clusters of plants, never even rows or bare lawn.
- Each park has its own time of day: morning, midday, golden afternoon, twilight.

**When the look and the play conflict, play wins.** Match the concept's layout and mood, but move or resize something if it hides a keeper's sightline, leaves no room to slip past, or confuses where you can walk. List any such change in the pull request.

## How levels are built

The steps, rules, checks and lessons are in [LEVELS.md](LEVELS.md). In short: one layout file describes the place; the game works out land, water and what's solid from it, and shows it as plain blocks or finished art. Moving a path moves everything with it.

**Made in Blender or live in the game?**

| Blender | Live in the game |
|---|---|
| Pond bed, banks, fountain stone | Water: ripples, depth color, shoreline foam |
| Trees and plants | Wind sway |
| Soft contact shading, baked in | Sun shadows |
| Lamps, gates, keys | Glow, opening, sparkles, splashes |

Blender marks where water goes; the game animates it. Phones get the same detail as computers until one shows it's too slow.

## Technology

- Three.js, Vite and TypeScript, published to GitHub Pages. Every pull request gets a preview.
- Blender run by script. No hand-edited `.blend` files; scripts are the source.
- Meshy only for new characters or sculpted props, and only after the cost is approved.

## Folders

```
zoo-break-2/
  docs/          this spec, how to build levels, the asset pipeline, the asset list
  art/
    assets.json  every model: source, state, notes
    references/  concept images needed for level work
    blender/     scripts that build and process assets
      legacy/    superseded scripts, for reference
    fixes/       hand-made repairs, such as a repainted texture
    raw/         raw downloads (not in git; originals are in Drive)
  tools/         asset checks and repairs, layout tools, automatic play-throughs
  public/        finished models and textures the game loads
  src/           game code
```

Drive `gamedev/zoobreak/` holds raw Meshy files (`assets/`) and concept images (`asset_references/`).

## Build plan

Every level goes through the five rounds in [LEVELS.md](LEVELS.md): brief, plain shapes, look, finished level, polish.

| | State |
|---|---|
| Prototype, asset checks, character motions | Done |
| Code that can load more than one level | Done |
| [Bamboo Jungle](levels/bamboo-jungle.md) (level 1) | Finished art; to test on a phone |
| [Rocky Coast](levels/rocky-coast.md) (level 2) | Finished art; to test on a phone |
| Title, map, saved progress, pause menu | Done, for review |
| Savanna (level 3) | Next: the brief |
| Levels 4 to 6 | Later |
