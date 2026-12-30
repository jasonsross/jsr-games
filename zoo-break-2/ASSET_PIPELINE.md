# Zoo Break 2 — 3D Asset & Rigging Pipeline (Living Doc)

> **Purpose:** Single source of truth for generating, inspecting, rigging, optimizing, and publishing Option C 3D assets for *Zoo Break 2*. Future Antigravity sessions should read and evolve this doc whenever we refine our workflow.

---

## 1. End-to-End Asset Dev Flow

1. **Reference Prep (`gamedev/zoobreak/asset_references/` & `/home/antigravity/upload/`):**
   - Single-subject `1024×1024` storybook-stylized JPG on a flat neutral studio background.
   - Humanoids/bipeds in clean **A-pose** (arms ~45° from sides, legs separated, no held props glued to hands).
   - Quadrupeds in clean neutral standing stance with clear leg separation.
2. **3D Generation (`meshy` MCP — `image_to_3d`):**
   - Always call `get_balance` first and confirm exact credit cost with the user before generating.
   - Standard parameters (**20 credits/model**: `10` geometry + `10` 2K texture):
     ```json
     {
       "ai_model": "meshy-t3-preview",
       "topology": "quad",
       "target_polycount": 7500,
       "should_texture": true,
       "texture_model": "meshy-n1"
     }
     ```
   - Produces native game-ready ~14k–15.5k tri quad meshes with contiguous 2K UVs (**no decimation or UV rebaking needed**).
3. **Pre-Rigging Visual Gate (Raw Turnaround Check):**
   - Download the raw `.glb` and render **1 single 4-angle studio turnaround PNG** (`Front`, `3/4`, `Side`, `Back`) in headless Blender.
   - Present to the user in a markdown artifact to catch geometry/silhouette issues (e.g., Elephant's long bent tail, Chameleon's sideways orientation) *before* rigging.
   - Back up approved raw `.glb`s to Google Drive `gamedev/zoobreak/assets/`.
4. **Rigging & Animation (Hybrid Meshy Auto-Rig + Blender):**
   - **Standard Bipeds & Quadrupeds (Preferred):** Run Meshy `check_rigging` (1 credit) + `rig_model` (5 credits — includes clean 30-bone Mixamo biped / 34-bone quadruped skeleton + mocap Walk & Run).
   - **Species-Specific Motion & Custom Clips:**
     - Use Meshy `animate_model` (3 credits/clip from 127 quadruped & hundreds of biped mocap clips) **OR** author species-authentic clips directly on Meshy's skeleton in Blender (e.g., [`animate_monkey_meshy.py`](file:///home/antigravity/jasonsross/jsr-games/zoo-break-2/blender/characters/animate_monkey_meshy.py) for Monkey's all-fours knuckle-walk, angled bound, crouch idle, and banana toss).
     - **Seamless Loop Rule (mandatory for Blender clips):** Sample **every frame** (`24 fps`) from exact `2π`-periodic harmonics with **`LINEAR` interpolation** (no Bezier end-tangent velocity flattening -> `loop_pose_err = 0.00000`).
     - **Texture Cleanup (0 credits):** If Meshy's 2K albedo has UV-seam/occlusion bleed (e.g., inner-leg reddish stripe), heal the albedo directly in Python/PIL and repack without touching Meshy's skeleton or animations.
     - **Fallback (non-standard silhouettes like birds/chameleon):** Simple Blender rig with **Rigid Head Lock** + **Rigid Torso/Clothing Lock** + 24fps LINEAR loops.
5. **Two-Layer QA Gate (0-Token Geometric QA + 1-Image 8-Panel Contact Sheet):**
   - **Automated Geometric QA (0 tokens):** Verify `loop_pose_err < 0.002` and check loop velocity continuity + mesh strain across frames before exporting.
   - **1-Image 8-Panel QA Contact Sheet (`1600×900`, 1 image token):**
     - Top row: **4-phase side stride filmstrip** (`0%`, `25%`, `50%`, `75%`) with ground-plane reference.
     - Bottom row: **Walk 3/4**, **Run 3/4**, **Idle Front**, and **Action Peak / artifact close-up**.
6. **WebP Compression & Live Inspection Publish:**
   - Run `/usr/bin/python3 zoo-break-2/blender/optimize_glbs.py` (`EXT_texture_webp`, ~80–88% size reduction: `5 MB -> ~850–1050 KB`).
   - Add new models to `zoo-break-2/public/viewer.html`, verify `npm run build`, and push to the active preview PR branch so the user can orbit/zoom/play clips live in `viewer.html` and `?inspect=1`.

---

## 2. Asset Roster Status

| Category | Asset | Meshy T3 Raw | Rigged & QA'd | In `viewer.html` | Notes |
| :--- | :--- | :---: | :---: | :---: | :--- |
| Playable | **Monkey** | ✅ | ✅ | ✅ | Meshy 30-bone rig + Blender all-fours Walk, angled Run, Idle, Action (24fps seamless) |
| Playable | **Elephant** | ✅ | ✅ | ✅ | Meshy 34-bone quadruped rig (`elephant_meshy_raw.glb`) + Blender shortened-tail version |
| Playable | **Chameleon** | ✅ | ✅ | ✅ | Rotated forward + rigid head lock |
| Playable | **Cheetah** | ⏳ (4-in-1 split) | ✅ | ✅ | Optional upgrade to individual T3 + Meshy quadruped (`leopard` mocap) |
| Playable | **Penguin** | ⏳ (4-in-1 split) | ✅ | ✅ | Optional upgrade to individual T3 later |
| Keeper | **Zookeeper (Male)** | ✅ | ✅ | ✅ | Meshy 30-bone Mixamo rig (`zookeeper_meshy_raw.glb`) + healed inner-calf albedo |
| Keeper | **Zookeeper (Female)** | ⏳ | — | — | Ref ready in `asset_references/` |
| Exhibit | **Giraffe, Flamingo, Lion, Panda, Otter** | ⏳ | — | — | Refs ready in `asset_references/` |
| Foliage | **Oak Tree, Round Bush, Flowering Bush, Pond Rocks** | ⏳ | — | Blender placeholders | 4 cropped JPGs ready in Drive |
