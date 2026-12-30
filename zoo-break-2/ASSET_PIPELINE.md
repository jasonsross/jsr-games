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
4. **Blender Cleanup & Simple Natural Rigging (`zoo-break-2/blender/characters/`):**
   - **Transform & Material:** Straighten yaw to face `-Y` (Blender front -> `+Z` in Three.js), ground feet at `Z = 0`, center X symmetrically, weld UV-seam verts (`remove_doubles` `0.0004`, preserving loop UVs), and set `Roughness = 0.72` (avoid chalky `1.0`).
   - **Keep Rigging Simple & Rock-Solid:**
     - **Rigid Head Lock (mandatory):** Lock 100% of skull, eyes, cheeks, snout, and hair vertices to `Head` so facial features never bulge or distort. (For Elephant, restrict `Ear_L/R` strictly to outer ear flaps past `|x| >= 0.30`.)
     - **Rigid Torso/Clothing Lock (mandatory for clothed bipeds):** Lock 100% of torso, shirt front/back, pockets, badges, collar, and inner shoulder vertices (`|x| < shoulder_x`) to `Chest`/`Pelvis` so arm swings NEVER pull badges, pockets, or epaulettes off the shirt.
     - **Aligned Bone Rolls:** Set clean bone rolls (`+X` world-aligned for sagittal pitch) so arm swings move genuinely **forward in front of the body** and backward evenly, never pinned behind the back.
     - **2-Bone Legs (Bipeds):** Use `Thigh_L/R` + `Shin_L/R` (with backward knee flexion during passing/recovery stride) so bipedal walking and running look fluid rather than stiff-legged.
   - **Standard Animation Clips:**
     - Playable Animals: `Idle`, `Walk`, `Run`, `Action` (distinct signature ability).
     - Zookeepers: `Idle`, `Walk`, `Run`, `Curious`, `Action` (net catch lunge).
     - Exhibit Spectators: `Idle` (simple 4–6 bone ambient rig).
     - Static Foliage/Props: Unrigged (optional Blender lattice variants for tree silhouette variety).
5. **Token-Minimal Gait & Artifact QA Gate (1 Image per Character):**
   - Before compressing or pushing, render **1 compact 4-panel Gait QA Contact Sheet** per rigged character and visually inspect it:
     1. **Idle Front** — relaxed arms, face/chest/clothing clean.
     2. **Walk Side (Left Forward)** — arms clearly swing *forward* in front of chest + bent knee recovery.
     3. **Walk 3/4 (Right Forward)** — shirt/pockets/badge stay glued to chest, zero eye/head bulge.
     4. **Run Side (Peak Stride)** — forward lean, crisp knee & elbow flexion, zero mesh tearing.
6. **WebP Compression & Live Inspection Publish:**
   - Run `/usr/bin/python3 zoo-break-2/blender/optimize_glbs.py` (`EXT_texture_webp`, ~80–85% size reduction: `5 MB -> ~750–850 KB`).
   - Add new models to `zoo-break-2/public/viewer.html`, verify `npm run build`, and push to the active preview PR branch so the user can orbit/zoom/play clips live in `viewer.html` and `?inspect=1`.

---

## 2. Asset Roster Status

| Category | Asset | Meshy T3 Raw | Rigged & QA'd | In `viewer.html` | Notes |
| :--- | :--- | :---: | :---: | :---: | :--- |
| Playable | **Monkey** | ✅ | ✅ | ✅ | 2-bone legs + forward arm swing + rigid head/torso lock (Gait QA passed) |
| Playable | **Elephant** | ✅ | ✅ | ✅ | Shortened straight tail + rigid head lock |
| Playable | **Chameleon** | ✅ | ✅ | ✅ | Rotated forward + rigid head lock |
| Playable | **Cheetah** | ⏳ (4-in-1 split) | ✅ | ✅ | Optional upgrade to individual T3 later |
| Playable | **Penguin** | ⏳ (4-in-1 split) | ✅ | ✅ | Optional upgrade to individual T3 later |
| Keeper | **Zookeeper (Male)** | ✅ | ✅ | ✅ | Rigid torso/shirt lock (zero pocket/badge detach) + 2-bone legs + forward arm swing (Gait QA passed) |
| Keeper | **Zookeeper (Female)** | ⏳ | — | — | Ref ready in `asset_references/` |
| Exhibit | **Giraffe, Flamingo, Lion, Panda, Otter** | ⏳ | — | — | Refs ready in `asset_references/` |
| Foliage | **Oak Tree, Round Bush, Flowering Bush, Pond Rocks** | ⏳ | — | Blender placeholders | 4 cropped JPGs ready in Drive |
