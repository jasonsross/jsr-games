# Zoo Break 2: design and build plan

This is the master copy. The older `zoo-break-2-spec.md` in Drive is out of date.
See also [PIPELINE.md](PIPELINE.md) (how assets are made) [ASSETS.md](ASSETS.md) (every model and its state) and [MOTIONS.md](MOTIONS.md) (every motion and the game event that uses it).

**Now:** Phase 1 done. Making the Park 1 motions, rough versions first, tested in the prototype. **Next:** Phase 2, plain courtyard.

## The game

A stealth-puzzle adventure for the browser. It should be playable by a 4-year-old and still fun for older players: clear shapes, signs instead of text, forgiving failures, quick response.

**Core loop**
1. Explore a zoo park from an angled overhead view.
2. Sneak past zookeepers using their visible sightlines, cover and timing.
3. Collect keys and use each animal's ability to clear obstacles and outsmart keepers.
4. Rescue animals into your squad and switch between them at any time.
5. Open the exit gate to reach the next park, ending in a grand finale breakout.

**Playable animals**

| Animal | Ability | In the game? |
|---|---|---|
| Monkey | Banana Peel: a keeper slips, falls and has to get back up | Yes |
| Penguin | Belly Slide: quick dash, crosses water | Yes |
| Elephant | Charge: dizzies keepers, clears heavy obstacles; one extra net escape | Yes, after rescue |
| Cheetah | Sprint: escapes chases, crosses open plazas | Model ready, Phase 6 |
| Chameleon | Camo: brief stealth for tight corridors | Model ready, Phase 6 |

**Exhibit animals** (they watch and cheer): Giraffe, Flamingo, Lion, Giant Panda, Otter.

**Zookeepers** are simple and predictable:
- **Patrol:** a steady route, with the area they can see drawn on the ground.
- **Curious (`?`):** pauses about 0.8 s on noticing something, so young players can react.
- **Chase (`!`):** runs after you. Trees, walls and the fountain hide you, even up close.
- **Search (`?`):** when he loses you, walks to where he last saw you, looks around, then goes back to patrol.
- **Speeds (m/s):** patrol 2.6, chase 4.15, every animal 4.4. You can stay ahead of a chase, but cover or an ability is what ends it. Tuning is in `src/game/KeeperAwareness.ts` and `src/types.ts`.
- **Net swing:** a short wind-up (about 0.3 s) before it lands, so Monkey and Penguin can dodge by turning sharply as he swings; running straight on doesn't work. Elephant is too big to dodge and has the charge instead. A miss leaves him off balance for a second. Tuning is in `src/game/KeeperNet.ts`.
- Being caught costs a net escape (3 as standard, 4 for Elephant) and keeps keys and rescues.
- Later types: Sleepy Gate Guard, Flashlight Keeper for twilight levels.

**Controls:** WASD or arrows, Space for ability, Tab/Q/1/2 to switch, Esc to pause. On touch: left joystick, right buttons of at least 48 px.

**On screen:** keys, active animal and ability cooldown, escapes left, pause and settings (volume, reduced motion, quality). Settings and progress save in the browser.

## To decide later

Noted, not agreed. Settle these by playing the prototype.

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

One layout file per level (`art/levels/<level>.json`, from Phase 2) is the single description of the place. A Blender script turns it into the visuals, collision, walkable areas, heights and spawn points, and the game loads the result. Today those are typed separately in `CourtyardBuilder.ts`, which is why they drift apart and are slow to change.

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

One phase at a time. Each ends with a preview link and a review.

| Phase | Work | Done when |
|---|---|---|
| 0 Prototype | Movement, switching, keepers, key, gate, all 18 characters | Done |
| 1 Organize and repair | Spec, folders, portable scripts, asset checks, loop fixes | You're happy with the plan and layout |
| 2 Plain courtyard | Layout file; paths, pond, boardwalk and heights with simple surfaces | The layout matches the concept and is fun to walk around |
| 3 Finished art | Rebuild weak props, ground detail, plant variants and planting | A side-by-side with the concept holds up |
| 4 Life and light | Water, wind, lighting, effects, phone performance | Smooth on a mid-range phone |
| 5 Complete Park 1 | Keepers, rescues, sound, menus, saving | A 4-year-old can finish it |
| 6 More parks | Cheetah, Chameleon, new layouts and times of day, finale | Campaign can be played through |

**Working efficiently**
- Settle the layout before detailing it.
- Run `npm run assets` for technical checks; save image reviews for looks.
- Rebuild one piece at a time.
- Start a fresh session for each phase and read this file first.
