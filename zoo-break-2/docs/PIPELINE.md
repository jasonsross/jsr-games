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

**Missing inputs.** These files were only ever on the original machine and aren't in Drive:
- `<character>_walk.glb` and `<character>_run.glb`, the rigged Meshy downloads
- `zookeeper_albedo_healed_v4.png`

Without them, the `animate_*_meshy.py` scripts can't be rerun. Until they're recovered, **the GLBs in `public/models/characters/` are the rig masters**: edit those, and don't delete them.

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
