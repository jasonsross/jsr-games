# How assets are made

Status of each model: [ASSETS.md](ASSETS.md). Overall plan: [SPEC.md](SPEC.md).

## Setup

```
pip install bpy pillow numpy      # Blender as a Python module
python art/blender/courtyard/build_courtyard_assets.py
```

- Scripts find their folders through `art/blender/zb2_paths.py`, so they work from any checkout.
- Scripts that read raw files look in `art/raw/` (not in git), or the folder in `ZB2_RAW`. Download what you need from Drive `gamedev/zoobreak/assets/`.
- Scripts write full-quality models to `art/models/`. `npm run pack` then makes the small copies that players download. Check `git diff --stat` afterwards.
- They run on Blender 5.3 (`bpy` 5.3.1). Differences from the original 4.0 are handled in `art/blender/bpy_compat.py`. All character scripts were rebuilt and matched the live models. Of the courtyard scripts, only the golden key and flowerbed builds have been run.

## Where files live

| Place | Holds | Rule |
|---|---|---|
| Drive `assets/` | Exactly what Meshy gave us | Never edit. Replace only with a new Meshy result |
| Repo `art/blender/` and `art/fixes/` | Everything we do to it: scripts, and repairs a script can't make | This is where fixes go |
| Repo `art/models/` | The finished model at full quality | Output. Don't edit by hand |
| Repo `public/models/` | The packed copy the game loads, with its textures beside it | Made by `npm run pack`. Don't edit by hand |

Raw file + our scripts and fixes = finished model. Drive copies don't get our fixes; if they did, we couldn't tell Meshy's work from ours.

**What to keep in Drive for each model:**

| Model | Keep | Why |
|---|---|---|
| Rigged by Meshy (8 animals, Zookeeper Male 1) | `<name>_walk.glb`, `<name>_run.glb` | They contain the same shape and texture as the unrigged file, plus the skeleton |
| Not rigged by Meshy (penguin, flamingo, the other 7 keepers) | `<name>_t3.glb` | The only original |
| Props | `<name>_t3.glb` | The only original |

The monkey needs only `monkey_walk.glb`; its run is made in Blender. The `raw` field in `art/assets.json` names the file each model is built from. A Drive file not named there can go.

**Save Meshy results the same day.** Meshy's docs say it keeps API results for only 3 days.

## Fixing or changing a model

Fix it at the earliest step we own, then rebuild. Never patch only the finished file, or the next rebuild loses the fix.

| Problem | Where the fix goes |
|---|---|
| Texture flaw (stray line, dark spot) | A repaired full-size texture in `art/fixes/<name>_albedo.webp`, which the script swaps in, as with the keeper's inner legs. Avoid recolouring by rule: an old rule for the lion's ear also muddied his eye and nose |
| Pose, timing or a new clip | The model's script in `art/blender/characters/` |
| Body parts bending badly, small shape changes, holes | The model's script, as with the gaps behind the lion's ears |
| Keepers' rig, hands or motions | `build_keepers.py` builds all eight. Hands are in `keeper_hands.py`, the net and motions in `keeper_motions.py`. Rebuild every keeper after a change |
| Size, speed or behaviour in the game | Game code |
| Wrong design, or a bad shape throughout | A new Meshy model. Ask first: it costs credits |

1. Make the fix in the place above.
2. Rebuild that one model.
3. Look at the before and after pictures, including the face, then commit the fix and the finished model together, saying what was wrong. Git keeps the old versions, so no `_v2` or `_final` names.

**If Meshy makes a replacement:** save it to Drive under a new name, point `raw` and the script at it, and re-check every fix, because a repaired texture only fits the model it was made for. Delete the old Drive file once the new model is approved.

## Rebuilding a character

```
npm run rebuild lion
```

Put the character's raw files from Drive in `art/raw/` first. The command checks them, runs the character's script, compresses the textures, closes the loops, checks the model and saves before and after pictures to `art/_previews/<name>_compare.png`. If a step fails, it puts the live model back. If Blender isn't in your default Python, set `ZB2_PYTHON`.

**Keepers:** every keeper is built from raw files, in any order. They share Male 1's skeleton, so `zookeeper_walk.glb` and `zookeeper_run.glb` must be in `art/raw/` too. The script finds each keeper's fingers, adds finger and forearm bones, and adjusts every key pose to that keeper's own arms. If you move where the net lands, change `rim_ahead` in `keeper_motions.py` and `rimAhead` in `src/game/KeeperNet.ts` together. Run `npm run assets` at the end.

**Fingerprints:** `art/raw.sha256` holds a code for every raw file. If a Drive file is changed or mixed up, the rebuild stops. To check everything in `art/raw/`, run `npm run rebuild -- --check-raw`. After approving a new raw file, run `sha256sum <file>` in `art/raw/` and add or replace its line.

## After any other asset change

```
python art/blender/optimize_glbs.py   # compress textures to WebP
node tools/close-loops.mjs            # characters only: make clips loop smoothly
node tools/plant-feet.mjs             # animals only: keep feet on the ground
npm run assets                        # check everything, refresh ASSETS.md
npm run build
```

`npm run assets` fails on unlisted or missing models, missing clips, loops that jump, or models over budget (20,000 triangles, 2048 px textures, 1.7 MB). List a new model in `art/assets.json` first.

`close-loops.mjs` is needed after every character rebuild: Meshy clips are 30 fps, and exporting at 24 fps cuts off the last part-frame. The tool puts the closing pose back, and removes the empty first frame Blender leaves (a tiny freeze on every loop), without touching anything else.

`plant-feet.mjs` runs after it. It measures the lowest point of the body through each clip and raises or slightly tips the animal so feet neither sink nor float. Keepers' feet are placed by their own script, so it skips them.

## Which tool for what

| Asset | Made with |
|---|---|
| Level ground, walls, fences, boardwalks, simple props | Blender |
| New characters and organic hero sculpts | Meshy, then Blender |
| Rig fixes, extra animations, variants | Blender |
| Water, wind, glow, particles | Game code |

## New character with Meshy (26 credits)

Always check the balance and get approval for the exact cost first.

1. **Reference:** one subject, 1024×1024, plain background. People and upright animals in an A-pose with nothing in their hands; four-legged animals standing with legs apart.
2. **Model** (`image_to_3d`, 20 credits): `meshy-t3-preview`, `quad` topology, 7,500 target polygons, `meshy-n1` 2K texture. This gives about 15,000 triangles and needs no decimation.
3. **Look before rigging:** render front, three-quarter, side and back. Save the approved raw file to Drive the same day.
4. **Rig** (`check_rigging` 1 credit, `rig_model` 5 credits): save the walking and running files to Drive, then delete the unrigged file there.
5. **Animate in Blender:** import both files and add the remaining clips on Meshy's skeleton.
   - Playable and exhibit animals: `Idle`, `Walk`, `Run`, `Action`. Keepers also need `Curious`.
   - Key every frame with linear interpolation, using motion that repeats exactly over the clip.
   - Where hands touch the body, solve the arm from a target on the hips or head (`solve_2bone_ik`) with 1.5–2.2 cm of clearance.
   - If Meshy won't rig a shape (it declined the penguin and flamingo), build a simple rig in Blender and keep the head and torso rigid.
6. **Fix texture bleed** by healing only the affected pixels (see "Fixing or changing a model").
7. **Check:** confirm limbs don't pass through the body, then review one 8-view sheet with front and side views.
8. Compress, list it in `art/assets.json`, and add it to `public/viewer.html`.

**Keeper variants** reuse Male 1's skeleton, walk and run at no cost (`build_keepers.py`).

## New prop with Meshy (20 credits)

Use steps 1–3, then set scale and ground contact in Blender and finish with step 8. Prefer Blender for anything with straight edges or repeating parts.

## Packing for players

`npm run pack` (first time: `npm install --prefix tools/pack`) turns `art/models` into `public/models`. It only redoes what changed, and `npm run assets` complains if you forget.

- **Shapes and movements** are rounded to what the eye can see and compressed (meshopt).
- **Triangles too small to see** are left out (`tools/pack/trim.mjs`): a surface may move by 10 mm at most in the level, and a dot on an upright phone is about 14 mm. Chosen after comparing 0, 5 and 10 mm side by side. `art/models` keeps every triangle. `art/sizes.json` says how large each model is used; a model that isn't in it isn't trimmed, so run `npm run playtest sizes` for each new level, then pack.
- **Only the notes changed?** If you only change which close-up pattern a material gets, bake with `ZB2_KEEP_PICTURES=1`: it takes seconds, because last time's pictures in `art/_bakes` are used again. A model that Blender lays out differently this time is painted anew by itself.
- **Textures** become KTX2 files, which the graphics chip reads without unpacking: about a fifth of the memory, or less.
- **Sizes:** characters' textures are 1024. Things never seen large are listed in `SMALLER` in `tools/pack/pack.mjs`.
- **Loading order:** `src/ModelLoader.ts` lets a level start once all shapes and the textures in view are in. The rest arrive nearest first; until then a thing shows its average colour.
- **To compare** with the original: `npm run playtest models lamp`, then the same with `-- --original`.
- `public/libs` holds the unpackers. Copy `basis` again from `node_modules/three/examples/jsm/libs` after updating three.
