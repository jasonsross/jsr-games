# Zoo Break 2 — 3D Asset & Rigging Pipeline (Living Doc)

> **Purpose:** Single source of truth for generating, auto-rigging, animating, QA-checking, optimizing, and publishing Option C 3D assets for *Zoo Break 2*. Future Antigravity sessions should read and evolve this doc whenever we refine our workflow.

---

## 1. End-to-End Character Build Pipeline (**26 Meshy Credits / Character**)

1. **Reference Prep (`gamedev/zoobreak/asset_references/` & `/home/antigravity/upload/`):**
   - Single-subject `1024×1024` storybook-stylized JPG on a flat neutral studio background.
   - Bipeds/humanoids in clean **A-pose** (arms ~45° from sides, legs separated, no held props glued to hands).
   - Quadrupeds in clean neutral standing stance with clear leg separation.
2. **3D Mesh + Texture Generation (`meshy` MCP — `image_to_3d`, 20 credits):**
   - **Rule:** Always call `get_balance` first and get explicit user confirmation of the exact credit total before any paid Meshy call.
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
3. **Pre-Rigging Visual Gate (Raw 4-Angle Turnaround):**
   - Download the raw `.glb` and render **1 single 4-angle studio turnaround PNG** (`Front`, `3/4`, `Side`, `Back`) in headless Blender.
   - Present to the user in a markdown artifact to catch geometry/silhouette issues *before* rigging.
   - Back up approved raw `.glb`s to Google Drive `gamedev/zoobreak/assets/`.
4. **Meshy Auto-Rigging + Mocap Walk & Run (`check_rigging` + `rig_model`, 6 credits):**
   - **Standard for every riggable biped & quadruped we generate:**
     1. Run `check_rigging` (**1 credit**) on the approved `image_to_3d` `task_id` to confirm `riggable: true` and get `animation_type` (`biped` or `quadruped`).
     2. Run `rig_model` (**5 credits**) with that `animation_type` (omit `include_fingers` on quad meshes).
     3. Download **both** `walking` and `running` `.glb`s via `download_model` (**0 credits**).
   - Gives us a clean 28–34 bone skeleton (Mixamo biped or Meshy quadruped) with smooth automatic skin weights and motion-captured **Walk** & **Run** clips out of the box.
   - *(Optional: For species-specific quadruped mocap like `leopard`, `cattle`, `horse`, `fox`, we can also pull clips via `animate_model` at 3 credits/clip. For non-standard silhouettes that `check_rigging` declines—e.g., stylized birds or reptiles—fall back to a simple Blender rig with Rigid Head/Torso Lock.)*
5. **Blender Animation & Texture Pass on Meshy’s Skeleton (0 credits):**
   - Import Meshy’s `walking.glb` + `running.glb` into Blender, preserving Meshy’s `Walk` & `Run` NLA tracks (or replacing them when a species needs a distinct gait—e.g., Monkey’s all-fours knuckle-walk & angled bound in [`animate_monkey_meshy.py`](file:///home/antigravity/jasonsross/jsr-games/zoo-break-2/blender/characters/animate_monkey_meshy.py)).
   - **Author remaining required clips directly on Meshy’s skeleton** (reference: [`animate_zookeeper_and_elephant_meshy.py`](file:///home/antigravity/jasonsross/jsr-games/zoo-break-2/blender/characters/animate_zookeeper_and_elephant_meshy.py)):
     - Playable Animals: `Idle`, `Walk`, `Run`, `Action` (signature ability).
     - Zookeepers: `Idle`, `Walk`, `Run`, `Curious`, `Action` (catch/net lunge).
     - Exhibit Spectators: `Idle` (simple ambient cycle).
   - **Seamless Loop Rule (mandatory for all Blender-authored clips):**
     - Sample **every single frame** (`1..N+1` at `24 fps`) from exact `2π`-periodic harmonics (`sin`/`cos`).
     - Set **all F-curve keyframe interpolations to `LINEAR`** (eliminates Blender’s default Bezier end-tangent velocity drop -> mathematically invisible loop wrap, `loop_pose_err = 0.00000`).
     - Pose bones via **world-space quaternion deltas** (`QUATERNION` rotation mode) so there is zero bone-roll guesswork or gimbal lock.
     - **Surface-Targeted 2-Bone Analytical IK (for contact poses):** For human poses where hands rest on the body/head (e.g., hands-on-hips `Idle`, hand-to-chin `Curious`), anchor the wrist target in the posed `Hips`/`Head` bone's local space with explicit skin clearance (`~1.5–2.2 cm`) and solve shoulder + elbow angles analytically (`solve_2bone_ik`) with a natural elbow pole vector so hands track torso/head motion without drifting or clipping.
   - **Texture Cleanup (0 credits):** If Meshy’s 2K albedo has minor UV-seam or inner-limb occlusion bleed (e.g., reddish inner-calf lines), heal only those pixels in Python/PIL using the surrounding clean tone and pack the healed image into the GLB without touching Meshy’s skeleton or animations.
6. **Two-Layer QA Gate (0-Token Loop + BVH Self-Intersection QA & 1-Image Motion Strip):**
   - **Automated 0-Token QA:** Verify `loop_pose_err < 0.002` AND run `mathutils.bvhtree.BVHTree` self-intersection checks (`ForeArm`/`Hand` vertices vs `Hips`/`Spine`/`Head` core) across 6 evenly spaced frames per clip, reporting exact `max_clip` depth in millimeters before exporting.
   - **1-Image 8-Panel QA Contact Sheet (`1600×900`, 1 image token):**
     - Render 8 views with a ground-plane reference — always including **both Front and Side Profile** views across multiple phases (`25%` / `75%`) of newly authored clips so 3D depth, hand clearance, and motion arcs are verified before publishing.
7. **WebP Compression & Clean Publish to `viewer.html`:**
   - Run `/usr/bin/python3 zoo-break-2/blender/optimize_glbs.py` (`EXT_texture_webp`, ~80–88% size reduction: `~5 MB -> ~850–1050 KB`).
   - Keep **one canonical `.glb` per character** in `zoo-break-2/public/models/characters/` and `zoo-break-2/public/viewer.html` (no temporary `*_raw.glb` duplicates).
   - Verify `npm --prefix zoo-break-2 run build`, commit, and push to the active preview PR branch.

---

## 2. Static Foliage & Prop Pipeline (**20 Meshy Credits / Asset**)
- Generate via `image_to_3d` (`meshy-t3-preview` + `meshy-n1`, 20 credits), render 4-angle turnaround, skip rigging, normalize scale/grounding (`Z = 0`) in Blender, compress with `optimize_glbs.py`, and publish to `viewer.html`.
- Optional: create 2–3 subtle Blender lattice/scale variants for organic silhouette variety in the courtyard.

---

## 3. Asset Roster Status

| Category | Asset | Meshy T3 Raw | Meshy Auto-Rig | Full Clips & QA | In `viewer.html` | Signature `Action` / Notes |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| Playable | **Monkey** | ✅ | ✅ (28-bone biped) | ✅ | ✅ | **Banana Peel** toss & hop; all-fours `Walk`, angled `Run`, `Idle` |
| Playable | **Elephant** | ✅ | ✅ (32-bone quad) | ✅ | ✅ | **Charge** (head-down stampede); shortened straight tail; Meshy `Walk`/`Run` + `Idle` |
| Playable | **Chameleon** | ✅ | ✅ (33-bone quad) | ✅ | ✅ | **Camo** (low crouch + shimmer stealth); Meshy `Walk`/`Run` + Blender `Idle`/`Action` |
| Playable | **Cheetah** | ✅ | ✅ (41-bone quad) | ✅ | ✅ | **Sprint** (low full-extension turbo burst); Meshy `Walk`/`Run` + Blender `Idle`/`Action` |
| Playable | **Penguin** | ✅ | — (Blender 7-bone) | ✅ | ✅ | **Belly Slide** (dive & glide); `check_rigging` declined bird -> Blender Rigid Head Lock + 24fps seamless |
| Keeper | **Zookeeper Male 1** | ✅ | ✅ (28-bone biped) | ✅ | ✅ | **Net Catch Lunge** + `Curious` scan; Meshy `Walk`/`Run` + healed calves + `Idle` |
| Keeper | **Zookeeper Male 2–4** | ✅ | ♻️ (0-cr rig reuse) | ✅ | ✅ | Reused Male 1's 28-bone Mixamo rig + all 5 clips via REST-pose `DATA_TRANSFER` ([`transfer_keepers_rig.py`](file:///home/antigravity/jasonsross/jsr-games/zoo-break-2/blender/characters/transfer_keepers_rig.py)) |
| Keeper | **Zookeeper Female 1–4** | ✅ | ♻️ (0-cr rig reuse) | ✅ | ✅ | Reused Male 1's 28-bone Mixamo rig + all 5 clips + rigid head-hair lock (ponytails & Afro puffs) |
| Exhibit | **Giraffe** | ✅ | ✅ (44-bone quad) | ✅ | ✅ | **Cheer** (tall neck-bob, sway & hoof prance); Meshy `Walk`/`Run` + `Idle` |
| Exhibit | **Flamingo** | ✅ | — (Blender 9-bone) | ✅ | ✅ | **Cheer** (wing-flutter hop & head nods); Rigid Head Lock + `Idle`/`Walk` |
| Exhibit | **Lion** | ✅ | ✅ (33-bone quad) | ✅ | ✅ | **Cheer** (proud rear & mane shake); healed under-ear dark spot; Meshy `Walk`/`Run` + `Idle` |
| Exhibit | **Giant Panda** | ✅ | ✅ (40-bone quad) | ✅ | ✅ | **Cheer** (chubby bounce & paw wave); Meshy `Walk`/`Run` + `Idle` |
| Exhibit | **Otter** | ✅ | ✅ (51-bone quad) | ✅ | ✅ | **Cheer** (excited rear, paw clap & tail wag); clean symmetrical cheek whiskers; Meshy `Walk`/`Run` + `Idle` |
| Foliage | **Oak Tree, Round Bush, Flowering Bush, Pond Rocks** | ✅ | — (static) | ✅ | ✅ | Normalized & grounded in [`process_foliage_t3.py`](file:///home/antigravity/jasonsross/jsr-games/zoo-break-2/blender/courtyard/process_foliage_t3.py) (529–677 KB WebP each) |
| Hero Props | **Fountain, Arched Bridge, Park Bench, Victorian Lamp** | ✅ | — (static) | ✅ | ✅ | PCA-aligned & grounded in [`process_hero_props_t3.py`](file:///home/antigravity/jasonsross/jsr-games/zoo-break-2/blender/courtyard/process_hero_props_t3.py) (481–670 KB WebP each) |
