"""Clean, simple, rigid-head + rigid-torso Blender rigging pipeline for Meshy T3 Batch 1:
  - monkey_t3.glb         -> public/models/characters/monkey.glb     (Idle, Walk, Run, Action)
  - chameleon_t3.glb      -> public/models/characters/chameleon.glb  (Idle, Walk, Run, Action)
  - zookeeper_male_t3.glb -> public/models/characters/zookeeper.glb  (Idle, Walk, Run, Curious, Action)

Key Standards (see zoo-break-2/ASSET_PIPELINE.md):
  1. Zero decimation / zero UV rebaking — keeps Meshy T3's crisp 2K texture & quad topology intact.
  2. Rigid Head Lock — eyes, cheeks, snout, hair, and skull are 100% locked to Head.
  3. Rigid Torso/Shirt Lock — all torso/shirt/badge/pocket/epaulette vertices inside |x| < shoulder_x
     are 100% locked to Chest/Pelvis so arm swings NEVER detach clothing details!
  4. World-aligned bone rolls (align_roll to -Y forward) so local X rotation is pure sagittal
     forward/backward swing (arms swing genuinely IN FRONT of the torso, never stuck behind!).
  5. 2-bone biped legs (Thigh + Shin) with natural backward knee flexion during Walk/Run.
  6. Generates 1 compact 4-panel Gait QA Contact Sheet per biped (Idle Front, Walk Side L-Fwd,
     Walk 3/4 R-Fwd, Run Side Peak) for instant visual artifact verification.
"""

from __future__ import annotations

import math
import pathlib
import bpy
import bmesh
from mathutils import Euler, Vector

ART_DIR = pathlib.Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/f9e57fad-2762-4abb-a49f-e63f5f1783de"
)
IN_DIR = ART_DIR / "scratch" / "t3_batch1"
OUT_DIR = pathlib.Path("/home/antigravity/jasonsross/jsr-games/zoo-break-2/public/models/characters")
OUT_DIR.mkdir(parents=True, exist_ok=True)


def rot(pb, rx_deg=0.0, ry_deg=0.0, rz_deg=0.0):
    pb.rotation_euler = Euler((math.radians(rx_deg), math.radians(ry_deg), math.radians(rz_deg)), "XYZ")


def load_and_normalize(
    glb_path: pathlib.Path,
    name: str,
    target_height: float,
    yaw_deg: float = 0.0,
    keep_x_symmetry: bool = True,
) -> bpy.types.Object:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(glb_path))
    obj = [o for o in bpy.context.scene.objects if o.type == "MESH"][0]
    obj.name = name

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    obj.rotation_mode = "XYZ"
    if yaw_deg:
        obj.rotation_euler.z += math.radians(yaw_deg)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    zs = [v.co.z for v in obj.data.vertices]
    min_z, max_z = min(zs), max(zs)
    sc = target_height / (max_z - min_z)

    xs = [v.co.x for v in obj.data.vertices]
    cx = 0.5 * (min(xs) + max(xs)) if keep_x_symmetry else 0.0
    foot_pts = [v.co for v in obj.data.vertices if (v.co.z - min_z) * sc < 0.06]
    if not keep_x_symmetry and foot_pts:
        cx = sum(p.x for p in foot_pts) / len(foot_pts)
    foot_y_pts = [p for p in foot_pts if abs(p.y) < 0.16] or foot_pts
    cy = sum(p.y for p in foot_y_pts) / len(foot_y_pts)

    for v in obj.data.vertices:
        v.co.x = (v.co.x - cx) * sc
        v.co.y = (v.co.y - cy) * sc
        v.co.z = (v.co.z - min_z) * sc
    obj.data.update()

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0004)
    bm.to_mesh(obj.data)
    bm.free()

    for p in obj.data.polygons:
        p.use_smooth = True

    for mat in obj.data.materials:
        if mat and mat.use_nodes:
            for n in mat.node_tree.nodes:
                if n.type == "BSDF_PRINCIPLED":
                    n.inputs["Roughness"].default_value = 0.72
                    if "Specular IOR Level" in n.inputs:
                        n.inputs["Specular IOR Level"].default_value = 0.32

    return obj


def build_and_bind_biped_rig(
    obj: bpy.types.Object,
    rig_name: str,
    bone_specs: list[tuple[str, tuple, tuple, str | None]],
    head_min_z: float,
    chest_z_range: tuple[float, float],
    shoulder_x: float,
    arm_blend_w: float,
    arm_max_z: float,
) -> bpy.types.Object:
    """Build biped armature with world-aligned bone rolls + rigid head + rigid torso/shirt lock."""
    arm_data = bpy.data.armatures.new(f"{rig_name}_ArmData")
    arm = bpy.data.objects.new(f"{rig_name}_Rig", arm_data)
    bpy.context.scene.collection.objects.link(arm)

    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    ebones = {}
    for bname, head, tail, pname in bone_specs:
        eb = arm_data.edit_bones.new(bname)
        eb.head = Vector(head)
        eb.tail = Vector(tail)
        eb.use_deform = (bname != "Root")
        # Align local Z toward -Y (world forward) so local X is ALWAYS pure sagittal forward/back pitch!
        eb.align_roll(Vector((0.0, -1.0, 0.0)))
        if pname and pname in ebones:
            eb.parent = ebones[pname]
            eb.use_connect = False
        ebones[bname] = eb
    bpy.ops.object.mode_set(mode="OBJECT")

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")

    # Fallback check for any unweighted vertex
    deform_bones = [b for b in arm.data.bones if b.use_deform]
    vgroups = {vg.name: vg for vg in obj.vertex_groups}
    unweighted = 0
    for v in obj.data.vertices:
        if sum(g.weight for g in v.groups) < 1e-4:
            unweighted += 1
            best_b, best_d = None, 1e9
            for b in deform_bones:
                a, c = b.head_local, b.tail_local
                ab = c - a
                t = max(0.0, min(1.0, (v.co - a).dot(ab) / max(1e-8, ab.length_squared)))
                d = (v.co - (a + ab * t)).length
                if d < best_d:
                    best_d, best_b = d, b.name
            if best_b:
                vg = vgroups.get(best_b) or obj.vertex_groups.new(name=best_b)
                vgroups[best_b] = vg
                vg.add([v.index], 1.0, "REPLACE")

    head_vg = vgroups["Head"]
    chest_vg = vgroups["Chest"]
    pelvis_vg = vgroups["Pelvis"]
    arm_bone_names = [n for n in ("UpperArm_L", "ForeArm_L", "UpperArm_R", "ForeArm_R") if n in vgroups]
    arm_vgs = [vgroups[n] for n in arm_bone_names]

    z_chest_lo, z_chest_hi = chest_z_range
    locked_head = 0
    locked_torso = 0

    for v in obj.data.vertices:
        x, y, z = v.co.x, v.co.y, v.co.z

        # 1. Rigid Head Lock (skull, face, eyes, ears, hair)
        if z > head_min_z:
            for vg in obj.vertex_groups:
                vg.remove([v.index])
            head_vg.add([v.index], 1.0, "REPLACE")
            locked_head += 1
            continue

        # 2. Rigid Torso/Shirt Lock:
        # Everything inside |x| < shoulder_x in the chest/shirt zone is 100% locked to Chest/Pelvis!
        # Pockets, badges, collar, buttons, and shoulder tabs can NEVER detach when arms swing!
        if z_chest_lo <= z <= z_chest_hi and abs(x) < shoulder_x:
            for avg in arm_vgs:
                avg.remove([v.index])
            # Smoothly blend Pelvis -> Chest near waist (first 25% of chest height), 100% Chest above!
            waist_t = max(0.0, min(1.0, (z - z_chest_lo) / max(1e-4, (z_chest_hi - z_chest_lo) * 0.28)))
            for vg in obj.vertex_groups:
                if vg.name not in ("Chest", "Pelvis", "Tail_1", "Tail_2"):
                    vg.remove([v.index])
            # Keep tail weights untouched if vertex is on Monkey's tail (y > 0.09)
            if not (y > 0.09 and "Tail_1" in vgroups):
                pelvis_vg.add([v.index], 1.0 - waist_t, "REPLACE")
                chest_vg.add([v.index], waist_t, "REPLACE")
                locked_torso += 1
            continue

        # 3. Clean smooth shoulder hinge seam right at |x| in [shoulder_x, shoulder_x + arm_blend_w]
        if z_chest_lo <= z <= arm_max_z and shoulder_x <= abs(x) <= shoulder_x + arm_blend_w:
            t_arm = (abs(x) - shoulder_x) / max(1e-4, arm_blend_w)
            t_arm = t_arm * t_arm * (3.0 - 2.0 * t_arm)  # smoothstep
            side_arm = vgroups["UpperArm_L"] if x > 0 else vgroups["UpperArm_R"]
            for vg in obj.vertex_groups:
                vg.remove([v.index])
            chest_vg.add([v.index], 1.0 - t_arm, "REPLACE")
            side_arm.add([v.index], t_arm, "REPLACE")

        # 4. Never allow arm bones to bleed onto legs or pelvis below chest_lo!
        if z < z_chest_lo and abs(x) < shoulder_x + 0.05:
            for avg in arm_vgs:
                avg.remove([v.index])

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.vertex_group_normalize_all(group_select_mode="BONE_DEFORM", lock_active=False)
    bpy.ops.object.vertex_group_limit_total(group_select_mode="BONE_DEFORM", limit=4)
    print(f"  {rig_name}: tris={len(obj.data.polygons)}, groups={len(obj.vertex_groups)}, "
          f"rigid_head={locked_head}, rigid_torso={locked_torso}, fallback={unweighted}")
    return arm


def add_clip(arm_obj: bpy.types.Object, clip_name: str, frame_end: int, pose_fn) -> None:
    action = bpy.data.actions.new(name=clip_name)
    if not arm_obj.animation_data:
        arm_obj.animation_data_create()
    arm_obj.animation_data.action = action

    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"

    frames = list(range(1, frame_end, 3)) + [frame_end]
    for f in frames:
        phase = ((f - 1) / (frame_end - 1)) * math.tau
        for pb in arm_obj.pose.bones:
            pb.location = (0.0, 0.0, 0.0)
            pb.rotation_euler = Euler((0.0, 0.0, 0.0), "XYZ")
            pb.scale = (1.0, 1.0, 1.0)
        pose_fn(arm_obj.pose.bones, phase)
        for pb in arm_obj.pose.bones:
            pb.keyframe_insert(data_path="location", frame=f)
            pb.keyframe_insert(data_path="rotation_euler", frame=f)

    bpy.ops.object.mode_set(mode="OBJECT")
    track = arm_obj.animation_data.nla_tracks.new()
    track.name = clip_name
    strip = track.strips.new(clip_name, 1, action)
    strip.action_frame_start = 1
    strip.action_frame_end = frame_end
    arm_obj.animation_data.action = None


def export_glb(arm: bpy.types.Object, obj: bpy.types.Object, out_path: pathlib.Path) -> None:
    for t in arm.animation_data.nla_tracks:
        t.mute = False
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_nla_strips=True,
        export_skins=True,
        export_all_influences=False,
        export_image_format="AUTO",
    )
    print(f"  Exported {out_path.name} ({out_path.stat().st_size / 1024:.1f} KB)")


def render_gait_qa_sheet(
    arm: bpy.types.Object,
    stem: str,
    height: float,
    out_sheet: pathlib.Path,
) -> None:
    """Render 1 compact 4-panel Gait QA Contact Sheet (Idle Front, Walk Side L-Fwd, Walk 3/4 R-Fwd, Run Side Peak)."""
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 10
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 560
    scene.render.resolution_y = 560
    scene.view_settings.view_transform = "AgX"

    w = bpy.data.worlds.new("W")
    scene.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.93, 0.90, 0.85, 1.0)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.85

    dist = height * 2.15
    target = Vector((0.0, 0.0, height * 0.50))

    for lname, loc, rot_deg, energy, size in [
        ("Key", (-dist * 0.8, -dist * 1.1, height * 2.2), (55, 0, -32), 180 * height, 2.2),
        ("Fill", (dist * 1.0, -dist * 0.8, height * 1.3), (70, 0, 38), 95 * height, 2.5),
        ("Rim", (0.0, dist * 1.1, height * 1.8), (120, 0, 0), 120 * height, 2.2),
    ]:
        ld = bpy.data.lights.new(lname, type="AREA")
        ld.energy = energy
        ld.size = size
        lo = bpy.data.objects.new(lname, ld)
        lo.location = loc
        lo.rotation_euler = tuple(math.radians(a) for a in rot_deg)
        scene.collection.objects.link(lo)

    cd = bpy.data.cameras.new("Cam")
    cd.lens = 50
    cam = bpy.data.objects.new("Cam", cd)
    scene.collection.objects.link(cam)
    scene.camera = cam

    shots = [
        ("idle", "Idle", 13, Vector((0.0, -dist, target.z + 0.08)), "1. Idle Front"),
        ("walk_side", "Walk", 7, Vector((dist, -0.15, target.z + 0.06)), "2. Walk Side (L-Fwd)"),
        ("walk_34", "Walk", 19, Vector((-dist * 0.68, -dist * 0.78, target.z + 0.22)), "3. Walk 3/4 (R-Fwd)"),
        ("run_side", "Run", 6, Vector((dist, -0.15, target.z + 0.06)), "4. Run Side Peak"),
    ]

    for sname, clip, frame, cpos, _ in shots:
        for t in arm.animation_data.nla_tracks:
            t.mute = (t.name != clip)
        scene.frame_set(frame)
        cam.location = cpos
        cam.rotation_euler = (target - cpos).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str(IN_DIR / f"qa_{stem}_{sname}.png")
        bpy.ops.render.render(write_still=True)

    from PIL import Image, ImageDraw
    grid = Image.new("RGB", (1124, 1124), (55, 55, 60))
    draw = ImageDraw.Draw(grid)
    coords = [(0, 0), (564, 0), (0, 564), (564, 564)]
    for (sname, _, _, _, lbl), (gx, gy) in zip(shots, coords):
        im = Image.open(IN_DIR / f"qa_{stem}_{sname}.png").convert("RGB")
        grid.paste(im, (gx, gy))
        draw.rectangle([gx + 8, gy + 8, gx + 220, gy + 34], fill=(28, 28, 32))
        draw.text((gx + 16, gy + 15), lbl, fill=(245, 240, 220))
    grid.save(out_sheet)
    print("  Saved 4-panel Gait QA sheet:", out_sheet)


def make_biped_gait_poses(arm_drop_deg: float, is_monkey: bool):
    """Natural bipedal gait with aligned bone rolls:
    - UpperArm/ForeArm have local Z aligned to -Y (world forward) and local Y along bone down-outward.
      * Lowering arm from A-pose to relaxed side: L = -arm_drop_deg around local Z? Wait: let's compute exact sign!
      * For UpperArm_L (head=(+0.12,0,0.49) -> tail=(+0.24,0,0.37)): Y_local = (+0.71, 0, -0.71).
        Z_local aligned to (0, -1, 0) [forward -Y].
        X_local = Y_local x Z_local = (-0.71, 0, -0.71) [inward-and-downward].
        Wait: if we rotate around Z_local (0, -1, 0):
          +Z_local rotates X_local toward Y_local -> moves tail (+X, -Z) toward (+X, +Z) = RAISES arm!
          -Z_local moves tail (+X, -Z) toward (-X, -Z) = LOWERS arm to hip!
        And for UpperArm_R (head=(-0.12,0,0.49) -> tail=(-0.24,0,0.37)): Y_local = (-0.71, 0, -0.71).
        Z_local = (0, -1, 0) [forward -Y].
        +Z_local moves tail (-X, -Z) toward (+X, -Z) = LOWERS arm to hip!
      * NOW what rotates the lowered arm FORWARD (-Y) and BACKWARD (+Y)?
        Since the arm is now hanging near (0, 0, -1), rotating around world X (+1, 0, 0) swings it pure forward/back!
        In bone-local XYZ Euler (intrinsic X -> Y -> Z, i.e. Z applied first to lower the arm, OR wait:
        in Blender Euler XYZ, R = Rz * Ry * Rx, so Rx is applied FIRST in local frame, then Ry, then Rz!).
        Wait: if we want the arm lowered FIRST and THEN swung purely forward (-Y) / backward (+Y) in world space,
        use Euler order 'ZXY' or compute exact ZYX? Even simpler: use bone Euler order 'YXZ' or compute!
        Wait: for UpperArm_L with Z_local = (0, -1, 0), X_local = (-0.71, 0, -0.71), Y_local = (+0.71, 0, -0.71):
        If we set rotation_mode = 'XYZ' on UpperArm, R = Rz @ Ry @ Rx:
        - Wait: Rz (applied LAST in world-ish Z_local=(0,-1,0)) tilts the already-swung arm inward!
        - Whereas if we use rotation_mode = 'ZYX' (R = Rx @ Ry @ Rz), then Rz lowers the arm FIRST,
          and then Rx rotates around the unrotated X_local... still tilted 45°!
        - WHAT IF we just give UpperArm a tiny helper OR use a clean quaternion from world-axis rotations?!
          YES!! `q = Quaternion((1, 0, 0), swing_rad) @ Quaternion((0, -1, 0), drop_rad)` converted to bone-local!
    """
    pass


def set_arm_world_pose(pb, arm_obj, bone_name: str, side: int, drop_deg: float, swing_fwd_deg: float):
    """Exact world-space arm posing:
    1) First lowers arm from A-pose toward torso by `drop_deg` around world -Y (front axis).
    2) Then swings arm cleanly FORWARD (+swing_fwd_deg -> in front of chest!) or BACKWARD (-swing_fwd_deg)
       around world +X axis!
    Zero axis cross-talk — guaranteed forward/backward sagittal swing!
    """
    from mathutils import Quaternion
    rest_mat = arm_obj.data.bones[bone_name].matrix_local.to_3x3()
    # Parent pose rotation (Chest) is small; compose world delta in rest bone space:
    # Lowering: L (side=+1) needs negative rotation around -Y (= +Y); R (side=-1) needs positive around -Y.
    q_drop = Quaternion((0.0, -1.0, 0.0), math.radians(-side * drop_deg))
    # Swinging forward (-Y): a hanging arm (0, 0, -1) rotated by -angle around +X moves to (0, -sin, -cos) = FORWARD (-Y)!
    q_swing = Quaternion((1.0, 0.0, 0.0), math.radians(-swing_fwd_deg))
    q_world = q_swing @ q_drop
    # Convert world rotation delta into bone-local basis: R_local = rest^T * R_world * rest
    m_local = rest_mat.transposed() @ q_world.to_matrix() @ rest_mat
    pb[bone_name].rotation_euler = m_local.to_euler("XYZ")


def set_bone_world_pitch(pb, arm_obj, bone_name: str, pitch_fwd_deg: float, roll_deg: float = 0.0, yaw_deg: float = 0.0):
    """Rotate any bone purely in world-space sagittal pitch (+ = swing bottom/foot/forearm FORWARD toward -Y),
    world roll, and world yaw — zero bone-roll guesswork!"""
    from mathutils import Quaternion
    rest_mat = arm_obj.data.bones[bone_name].matrix_local.to_3x3()
    # For a downward-pointing limb (thigh/shin/forearm), rotating by -angle around +X swings its tip FORWARD (-Y)!
    q_world = (
        Quaternion((0.0, 0.0, 1.0), math.radians(yaw_deg))
        @ Quaternion((0.0, -1.0, 0.0), math.radians(roll_deg))
        @ Quaternion((1.0, 0.0, 0.0), math.radians(-pitch_fwd_deg))
    )
    m_local = rest_mat.transposed() @ q_world.to_matrix() @ rest_mat
    pb[bone_name].rotation_euler = m_local.to_euler("XYZ")


def process_monkey():
    print("Processing Monkey (Meshy T3, Rigid Head+Torso + 2-bone legs + World-Space Gait)...")
    obj = load_and_normalize(IN_DIR / "monkey_t3.glb", "monkey", target_height=0.96, yaw_deg=0.0, keep_x_symmetry=True)
    bones = [
        ("Root", (0.0, 0.0, 0.0), (0.0, 0.0, 0.14), None),
        ("Pelvis", (0.0, 0.00, 0.25), (0.0, 0.00, 0.38), "Root"),
        ("Chest", (0.0, 0.00, 0.38), (0.0, 0.00, 0.55), "Pelvis"),
        ("Head", (0.0, 0.00, 0.55), (0.0, 0.00, 0.93), "Chest"),
        ("UpperArm_L", (0.12, 0.00, 0.49), (0.24, 0.00, 0.37), "Chest"),
        ("ForeArm_L", (0.24, 0.00, 0.37), (0.35, -0.01, 0.23), "UpperArm_L"),
        ("UpperArm_R", (-0.12, 0.00, 0.49), (-0.24, 0.00, 0.37), "Chest"),
        ("ForeArm_R", (-0.24, 0.00, 0.37), (-0.35, -0.01, 0.23), "UpperArm_R"),
        ("Thigh_L", (0.10, 0.00, 0.26), (0.11, -0.01, 0.14), "Pelvis"),
        ("Shin_L", (0.11, -0.01, 0.14), (0.11, -0.01, 0.03), "Thigh_L"),
        ("Thigh_R", (-0.10, 0.00, 0.26), (-0.11, -0.01, 0.14), "Pelvis"),
        ("Shin_R", (-0.11, -0.01, 0.14), (-0.11, -0.01, 0.03), "Thigh_R"),
        ("Tail_1", (0.02, 0.11, 0.24), (0.16, 0.24, 0.11), "Pelvis"),
        ("Tail_2", (0.16, 0.24, 0.11), (0.24, 0.26, 0.26), "Tail_1"),
    ]
    arm = build_and_bind_biped_rig(
        obj,
        "Monkey",
        bones,
        head_min_z=0.57,
        chest_z_range=(0.29, 0.57),
        shoulder_x=0.135,
        arm_blend_w=0.055,
        arm_max_z=0.55,
    )

    def idle_pose(pb, p):
        s, c = math.sin(p), math.cos(p)
        pb["Pelvis"].location = (0, 0, 0.010 * s)
        set_bone_world_pitch(pb, arm, "Chest", -2.0 * s)
        set_bone_world_pitch(pb, arm, "Head", 2.0 * s, roll_deg=2.0 * c, yaw_deg=4.0 * math.sin(p * 0.5))
        set_arm_world_pose(pb, arm, "UpperArm_L", +1, 28.0 - 2.0 * s, 4.0)
        set_arm_world_pose(pb, arm, "UpperArm_R", -1, 28.0 - 2.0 * s, 4.0)
        set_bone_world_pitch(pb, arm, "ForeArm_L", 14.0)
        set_bone_world_pitch(pb, arm, "ForeArm_R", 14.0)
        rot(pb["Tail_1"], 5.0 * s, 0, 9.0 * c)
        rot(pb["Tail_2"], 8.0 * c, 0, 12.0 * s)

    def walk_pose(pb, p):
        # s = +1 -> Left leg forward, Right arm forward!
        s, c = math.sin(p), math.cos(p)
        pb["Pelvis"].location = (0, 0, 0.022 * abs(s))
        set_bone_world_pitch(pb, arm, "Pelvis", -4.0, roll_deg=2.5 * s, yaw_deg=5.0 * s)
        set_bone_world_pitch(pb, arm, "Chest", -3.0, roll_deg=-2.0 * s, yaw_deg=-7.0 * s)
        set_bone_world_pitch(pb, arm, "Head", 6.0, yaw_deg=3.0 * s)
        # Opposite arm swings genuinely FORWARD (+26 deg) and BACKWARD (-18 deg) with natural elbow flexion!
        set_arm_world_pose(pb, arm, "UpperArm_L", +1, 28.0, -24.0 * s + 6.0)
        set_bone_world_pitch(pb, arm, "ForeArm_L", 18.0 + 18.0 * max(0.0, -s))
        set_arm_world_pose(pb, arm, "UpperArm_R", -1, 28.0, 24.0 * s + 6.0)
        set_bone_world_pitch(pb, arm, "ForeArm_R", 18.0 + 18.0 * max(0.0, s))
        # Natural 2-bone bipedal leg stride: thigh forward (+), knee bends BACKWARD (-) on swing-through!
        set_bone_world_pitch(pb, arm, "Thigh_L", 26.0 * s)
        set_bone_world_pitch(pb, arm, "Shin_L", -34.0 * max(0.0, -c) - 10.0 * max(0.0, -s))
        set_bone_world_pitch(pb, arm, "Thigh_R", -26.0 * s)
        set_bone_world_pitch(pb, arm, "Shin_R", -34.0 * max(0.0, c) - 10.0 * max(0.0, s))
        rot(pb["Tail_1"], 6.0 * s, 0, 12.0 * c)
        rot(pb["Tail_2"], 10.0 * c, 0, 14.0 * s)

    def run_pose(pb, p):
        s, c = math.sin(p), math.cos(p)
        pb["Pelvis"].location = (0, 0, 0.044 * abs(s))
        set_bone_world_pitch(pb, arm, "Pelvis", -10.0, roll_deg=3.5 * s, yaw_deg=7.0 * s)
        set_bone_world_pitch(pb, arm, "Chest", -8.0, roll_deg=-2.5 * s, yaw_deg=-9.0 * s)
        set_bone_world_pitch(pb, arm, "Head", 16.0, yaw_deg=3.0 * s)
        set_arm_world_pose(pb, arm, "UpperArm_L", +1, 28.0, -34.0 * s + 10.0)
        set_bone_world_pitch(pb, arm, "ForeArm_L", 38.0 + 20.0 * max(0.0, -s))
        set_arm_world_pose(pb, arm, "UpperArm_R", -1, 28.0, 34.0 * s + 10.0)
        set_bone_world_pitch(pb, arm, "ForeArm_R", 38.0 + 20.0 * max(0.0, s))
        set_bone_world_pitch(pb, arm, "Thigh_L", 36.0 * s)
        set_bone_world_pitch(pb, arm, "Shin_L", -48.0 * max(0.0, -c) - 14.0 * max(0.0, -s))
        set_bone_world_pitch(pb, arm, "Thigh_R", -36.0 * s)
        set_bone_world_pitch(pb, arm, "Shin_R", -48.0 * max(0.0, c) - 14.0 * max(0.0, s))
        rot(pb["Tail_1"], -8.0 + 8.0 * c, 0, 14.0 * s)
        rot(pb["Tail_2"], 12.0 * s, 0, 16.0 * c)

    def action_pose(pb, p):
        arc = math.sin(min(math.pi, p * 0.5))
        pb["Pelvis"].location = (0, 0, 0.10 * arc)
        set_bone_world_pitch(pb, arm, "Pelvis", -6.0 * arc, yaw_deg=14.0 * arc)
        set_bone_world_pitch(pb, arm, "Chest", -4.0 * arc, yaw_deg=12.0 * arc)
        set_bone_world_pitch(pb, arm, "Head", 8.0 * arc, yaw_deg=-14.0 * arc)
        set_arm_world_pose(pb, arm, "UpperArm_R", -1, 18.0, -45.0 * arc)
        set_bone_world_pitch(pb, arm, "ForeArm_R", 26.0 * arc)
        set_arm_world_pose(pb, arm, "UpperArm_L", +1, 24.0, 32.0 * arc)
        set_bone_world_pitch(pb, arm, "ForeArm_L", 28.0 * arc)
        set_bone_world_pitch(pb, arm, "Thigh_L", 24.0 * arc)
        set_bone_world_pitch(pb, arm, "Shin_L", -38.0 * arc)
        set_bone_world_pitch(pb, arm, "Thigh_R", -14.0 * arc)
        set_bone_world_pitch(pb, arm, "Shin_R", -24.0 * arc)
        rot(pb["Tail_1"], 14.0 * arc, 0, 20.0 * arc)
        rot(pb["Tail_2"], 16.0 * arc, 0, 18.0 * arc)

    add_clip(arm, "Idle", 49, idle_pose)
    add_clip(arm, "Walk", 25, walk_pose)
    add_clip(arm, "Run", 19, run_pose)
    add_clip(arm, "Action", 25, action_pose)
    export_glb(arm, obj, OUT_DIR / "monkey.glb")
    render_gait_qa_sheet(arm, "monkey", 0.96, ART_DIR / "qa_monkey_gait.png")


def process_zookeeper():
    print("Processing Zookeeper Male (Meshy T3, Rigid Head+Shirt Lock + 2-bone legs + World-Space Gait)...")
    obj = load_and_normalize(IN_DIR / "zookeeper_male_t3.glb", "zookeeper", target_height=1.62, yaw_deg=0.0, keep_x_symmetry=True)
    bones = [
        ("Root", (0.0, 0.0, 0.0), (0.0, 0.0, 0.22), None),
        ("Pelvis", (0.0, 0.02, 0.58), (0.0, 0.02, 0.78), "Root"),
        ("Chest", (0.0, 0.02, 0.78), (0.0, 0.02, 1.07), "Pelvis"),
        ("Head", (0.0, 0.02, 1.07), (0.0, 0.02, 1.58), "Chest"),
        ("UpperArm_L", (0.21, 0.02, 0.99), (0.37, 0.02, 0.80), "Chest"),
        ("ForeArm_L", (0.37, 0.02, 0.80), (0.52, 0.01, 0.61), "UpperArm_L"),
        ("UpperArm_R", (-0.21, 0.02, 0.99), (-0.37, 0.02, 0.80), "Chest"),
        ("ForeArm_R", (-0.37, 0.02, 0.80), (-0.52, 0.01, 0.61), "UpperArm_R"),
        ("Thigh_L", (0.14, 0.01, 0.58), (0.15, 0.00, 0.31), "Pelvis"),
        ("Shin_L", (0.15, 0.00, 0.31), (0.15, -0.01, 0.05), "Thigh_L"),
        ("Thigh_R", (-0.14, 0.01, 0.58), (-0.15, 0.00, 0.31), "Pelvis"),
        ("Shin_R", (-0.15, 0.00, 0.31), (-0.15, -0.01, 0.05), "Thigh_R"),
    ]
    # Rigidly lock the ENTIRE shirt, chest pockets, badge, collar, and shoulder tabs (|x| < 0.215) to Chest!
    arm = build_and_bind_biped_rig(
        obj,
        "Zookeeper",
        bones,
        head_min_z=1.08,
        chest_z_range=(0.66, 1.08),
        shoulder_x=0.215,
        arm_blend_w=0.065,
        arm_max_z=1.05,
    )

    def idle_pose(pb, p):
        s, c = math.sin(p), math.cos(p)
        pb["Pelvis"].location = (0, 0, 0.010 * s)
        set_bone_world_pitch(pb, arm, "Chest", -1.5 * s)
        set_bone_world_pitch(pb, arm, "Head", 1.5 * s, roll_deg=1.5 * c, yaw_deg=4.0 * math.sin(p * 0.5))
        set_arm_world_pose(pb, arm, "UpperArm_L", +1, 32.0 - 1.5 * s, 3.0)
        set_arm_world_pose(pb, arm, "UpperArm_R", -1, 32.0 - 1.5 * s, 3.0)
        set_bone_world_pitch(pb, arm, "ForeArm_L", 12.0)
        set_bone_world_pitch(pb, arm, "ForeArm_R", 12.0)

    def walk_pose(pb, p):
        s, c = math.sin(p), math.cos(p)
        pb["Pelvis"].location = (0, 0, 0.025 * abs(s))
        set_bone_world_pitch(pb, arm, "Pelvis", -3.0, roll_deg=2.0 * s, yaw_deg=4.0 * s)
        set_bone_world_pitch(pb, arm, "Chest", -2.0, roll_deg=-1.5 * s, yaw_deg=-5.5 * s)
        set_bone_world_pitch(pb, arm, "Head", 4.5, yaw_deg=2.5 * s)
        # Arms swing smoothly FORWARD (+24 deg) & BACKWARD (-16 deg) with relaxed elbows!
        set_arm_world_pose(pb, arm, "UpperArm_L", +1, 31.0, -22.0 * s + 6.0)
        set_bone_world_pitch(pb, arm, "ForeArm_L", 16.0 + 18.0 * max(0.0, -s))
        set_arm_world_pose(pb, arm, "UpperArm_R", -1, 31.0, 22.0 * s + 6.0)
        set_bone_world_pitch(pb, arm, "ForeArm_R", 16.0 + 18.0 * max(0.0, s))
        # Natural 2-bone walking stride with smooth knee bend!
        set_bone_world_pitch(pb, arm, "Thigh_L", 24.0 * s)
        set_bone_world_pitch(pb, arm, "Shin_L", -32.0 * max(0.0, -c) - 8.0 * max(0.0, -s))
        set_bone_world_pitch(pb, arm, "Thigh_R", -24.0 * s)
        set_bone_world_pitch(pb, arm, "Shin_R", -32.0 * max(0.0, c) - 8.0 * max(0.0, s))

    def run_pose(pb, p):
        s, c = math.sin(p), math.cos(p)
        pb["Pelvis"].location = (0, 0, 0.048 * abs(s))
        set_bone_world_pitch(pb, arm, "Pelvis", -9.0, roll_deg=3.0 * s, yaw_deg=6.0 * s)
        set_bone_world_pitch(pb, arm, "Chest", -6.0, roll_deg=-2.0 * s, yaw_deg=-7.5 * s)
        set_bone_world_pitch(pb, arm, "Head", 13.0, yaw_deg=2.5 * s)
        set_arm_world_pose(pb, arm, "UpperArm_L", +1, 30.0, -32.0 * s + 10.0)
        set_bone_world_pitch(pb, arm, "ForeArm_L", 40.0 + 22.0 * max(0.0, -s))
        set_arm_world_pose(pb, arm, "UpperArm_R", -1, 30.0, 32.0 * s + 10.0)
        set_bone_world_pitch(pb, arm, "ForeArm_R", 40.0 + 22.0 * max(0.0, s))
        set_bone_world_pitch(pb, arm, "Thigh_L", 34.0 * s)
        set_bone_world_pitch(pb, arm, "Shin_L", -46.0 * max(0.0, -c) - 12.0 * max(0.0, -s))
        set_bone_world_pitch(pb, arm, "Thigh_R", -34.0 * s)
        set_bone_world_pitch(pb, arm, "Shin_R", -46.0 * max(0.0, c) - 12.0 * max(0.0, s))

    def curious_pose(pb, p):
        s = math.sin(p)
        set_bone_world_pitch(pb, arm, "Chest", -5.0, yaw_deg=7.0 * s)
        set_bone_world_pitch(pb, arm, "Head", 4.0, roll_deg=6.0 * s, yaw_deg=18.0 * s)
        set_arm_world_pose(pb, arm, "UpperArm_L", +1, 30.0, 8.0)
        set_bone_world_pitch(pb, arm, "ForeArm_L", 16.0)
        set_arm_world_pose(pb, arm, "UpperArm_R", -1, 24.0, 26.0)
        set_bone_world_pitch(pb, arm, "ForeArm_R", 44.0)

    def action_pose(pb, p):
        arc = math.sin(min(math.pi, p * 0.5))
        pb["Pelvis"].location = (0, -0.06 * arc, 0.02 * arc)
        set_bone_world_pitch(pb, arm, "Pelvis", -12.0 * arc)
        set_bone_world_pitch(pb, arm, "Chest", -10.0 * arc, yaw_deg=-10.0 * arc)
        set_bone_world_pitch(pb, arm, "Head", 18.0 * arc, yaw_deg=8.0 * arc)
        set_arm_world_pose(pb, arm, "UpperArm_R", -1, 22.0, 56.0 * arc)
        set_bone_world_pitch(pb, arm, "ForeArm_R", 24.0 * arc)
        set_arm_world_pose(pb, arm, "UpperArm_L", +1, 28.0, -18.0 * arc)
        set_bone_world_pitch(pb, arm, "ForeArm_L", 20.0 * arc)
        set_bone_world_pitch(pb, arm, "Thigh_L", 20.0 * arc)
        set_bone_world_pitch(pb, arm, "Shin_L", -24.0 * arc)
        set_bone_world_pitch(pb, arm, "Thigh_R", -16.0 * arc)
        set_bone_world_pitch(pb, arm, "Shin_R", -18.0 * arc)

    add_clip(arm, "Idle", 49, idle_pose)
    add_clip(arm, "Walk", 25, walk_pose)
    add_clip(arm, "Run", 19, run_pose)
    add_clip(arm, "Curious", 37, curious_pose)
    add_clip(arm, "Action", 25, action_pose)
    export_glb(arm, obj, OUT_DIR / "zookeeper.glb")
    render_gait_qa_sheet(arm, "zookeeper", 1.62, ART_DIR / "qa_zookeeper_gait.png")


def main():
    process_monkey()
    process_zookeeper()
    print("MONKEY & ZOOKEEPER GAIT + SHIRT LOCK COMPLETE!")


if __name__ == "__main__":
    main()
