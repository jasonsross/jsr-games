# How assets are made

Status of each model: [ASSETS.md](ASSETS.md). Overall plan: [SPEC.md](SPEC.md).

## Setup

```
pip install bpy pillow numpy      # Blender as a Python module
python art/blender/courtyard/build_courtyard_assets.py
```

- Scripts find their folders through `art/blender/zb2_paths.py`, so they work from any checkout.
- Scripts that read raw files look in `art/raw/` (not in git), or the folder in `ZB2_RAW`. Download what you need from Drive `gamedev/zoobreak/assets/`.
- Scripts write straight to `public/models/`. Check `git diff --stat` afterwards.
- They were written for Blender 4.0. On 5.3, all of them load, and the golden key and flowerbed builds were run; expect small fixes elsewhere.

**Rigged downloads.** The rigged Meshy files, `<character>_walk.glb` and `<character>_run.glb`, are in the Drive `assets` folder for the elephant, monkey, chameleon, cheetah, giraffe, lion, otter, panda and zookeeper. Copy the ones you need into `art/raw/` before running an `animate_*_meshy.py` script.

**Still missing:** `zookeeper_albedo_healed_v4.png`, the keeper's repaired leg texture. It was made after Meshy, so Meshy doesn't have it. The zookeeper half of `animate_zookeeper_and_elephant_meshy.py` can't run without it. A compressed copy of the texture is inside `public/models/characters/zookeeper.glb`.

The GLBs in `public/models/characters/` hold work done after Meshy, so don't delete them or overwrite them without comparing first.

**Save Meshy results the same day.** Meshy's docs say it keeps API results for only 3 days. Download every model, rig and animation as soon as it finishes, and put it in the Drive `assets` folder.

## After any asset change

```
python art/blender/optimize_glbs.py   # compress textures to WebP
npm run assets                        # check everything, refresh ASSETS.md
npm run build
```

`npm run assets` fails on unlisted or missing models, missing clips, loops that jump, or models over budget (20,000 triangles, 2048 px textures, 1.7 MB). List a new model in `art/assets.json` first.

If it reports a Walk or Run loop that jumps, run `node tools/close-loops.mjs`. Meshy clips are 30 fps, and exporting at 24 fps cuts off the last part-frame; the tool puts the closing pose back without touching anything else.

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
3. **Look before rigging:** render front, three-quarter, side and back. Save the approved raw file to Drive.
4. **Rig** (`check_rigging` 1 credit, `rig_model` 5 credits): download both the walking and running files, and **save those to Drive too**.
5. **Animate in Blender:** import both files and add the remaining clips on Meshy's skeleton.
   - Playable and exhibit animals: `Idle`, `Walk`, `Run`, `Action`. Keepers also need `Curious`.
   - Key every frame with linear interpolation, using motion that repeats exactly over the clip.
   - Where hands touch the body, solve the arm from a target on the hips or head (`solve_2bone_ik`) with 1.5–2.2 cm of clearance.
   - If Meshy won't rig a shape (it declined the penguin and flamingo), build a simple rig in Blender and keep the head and torso rigid.
6. **Fix texture bleed** by healing only the affected pixels.
7. **Check:** confirm limbs don't pass through the body, then review one 8-view sheet with front and side views.
8. Compress, list it in `art/assets.json`, and add it to `public/viewer.html`.

**Keeper variants** reuse Male 1's rig and clips at no cost (`transfer_keepers_rig.py`).

## New prop with Meshy (20 credits)

Use steps 1–3, then set scale and ground contact in Blender and finish with step 8. Prefer Blender for anything with straight edges or repeating parts.
