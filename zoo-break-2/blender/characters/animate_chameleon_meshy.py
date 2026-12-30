"""Add seamless Blender-authored Idle & Camo Action clips onto Meshy's 33-bone
quadruped Chameleon skeleton while preserving Meshy's Walk & Run clips intact.

Rotates the root armature +90° around Z so Chameleon faces -Y (Three.js +Z forward)
without altering bone-local Meshy animation curves.
"""

import math
import pathlib
import bpy
import numpy as np
from mathutils import Quaternion, Vector

SCRATCH = pathlib.Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox"
    "/f9e57fad-2762-4abb-a49f-e63f5f1783de/scratch/meshy_raw_rigs"
)
ART_DIR = pathlib.Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox"
    "/f9e57fad-2762-4abb-a49f-e63f5f1783de"
)
OUT_GLB = pathlib.Path(
    "/home/antigravity/jasonsross/jsr-games/zoo-break-2/public/models/characters/chameleon.glb"
)


def set_arm_local_delta_quat(arm: bpy.types.Object, bone_name: str, q_arm_delta: Quaternion) -> None:
    """Apply a clean armature-space rotation delta to a pose bone (armature rest faces -X, Z up)."""
    pb = arm.pose.bones.get(bone_name)
    if not pb:
        return
    rest_m = pb.bone.matrix_local.to_3x3()
    m_local = rest_m.transposed() @ q_arm_delta.to_matrix() @ rest_m
    pb.rotation_mode = "QUATERNION"
    pb.rotation_quaternion = m_local.to_quaternion()


def q_cham(pitch_down_deg: float = 0.0, roll_deg: float = 0.0, yaw_deg: float = 0.0) -> Quaternion:
    """Armature-local rotation for Chameleon whose rest mesh faces -X (Z up, -Y left, +Y right):
    - Pitching nose DOWN toward -Z = negative rotation around +Y (right-hand rule: (-1,0,0) rotated by -theta around +Y -> (-cos, 0, -sin))!
    - Rolling around -X (forward axis)
    - Yawing around +Z
    """
    return (
        Quaternion((0.0, 0.0, 1.0), math.radians(yaw_deg))
        @ Quaternion((-1.0, 0.0, 0.0), math.radians(roll_deg))
        @ Quaternion((0.0, 1.0, 0.0), math.radians(-pitch_down_deg))
    )


def set_bone_arm_loc(arm: bpy.types.Object, bone_name: str, dx: float, dy: float, dz: float) -> None:
    pb = arm.pose.bones.get(bone_name)
    if not pb:
        return
    rest_m = pb.bone.matrix_local.to_3x3()
    pb.location = rest_m.transposed() @ Vector((dx, dy, dz))


def pose_idle(arm: bpy.types.Object, phase: float) -> None:
    """Authentic chameleon leaf-sway idle: subtle front-back rocking + watchful head glance."""
    rock = math.sin(phase)
    breath = math.sin(2.0 * phase)
    glance = 14.0 * math.sin(phase) + 5.0 * math.sin(2.0 * phase)

    # Classic subtle chameleon forward-back leaf-mimic sway along -X
    set_bone_arm_loc(arm, "hips", -0.016 * rock, 0.0, 0.006 * breath)
    set_arm_local_delta_quat(arm, "hips", q_cham(pitch_down_deg=2.0 * rock, roll_deg=2.5 * rock))
    set_arm_local_delta_quat(arm, "spine2", q_cham(pitch_down_deg=-1.5 * rock, yaw_deg=3.0 * rock))
    set_arm_local_delta_quat(arm, "chest", q_cham(pitch_down_deg=-1.5 * rock, yaw_deg=3.0 * rock))
    set_arm_local_delta_quat(arm, "neck1", q_cham(pitch_down_deg=2.0 * breath, yaw_deg=0.4 * glance))
    set_arm_local_delta_quat(arm, "head", q_cham(pitch_down_deg=-2.0 * breath, roll_deg=4.0 * rock, yaw_deg=0.6 * glance))

    # Subtle curled-tail bob
    set_arm_local_delta_quat(arm, "tail_01", q_cham(pitch_down_deg=4.0 * rock, yaw_deg=4.0 * rock))
    set_arm_local_delta_quat(arm, "tail_03", q_cham(pitch_down_deg=3.0 * breath))


def pose_action_camo(arm: bpy.types.Object, phase: float) -> None:
    """Signature Chameleon Camo Stealth Crouch:
    Drops belly low to the ground, splays legs outward into a flat stealth freeze,
    tucks head low, and breathes ultra-subtly while camouflaged.
    """
    shimmer = math.sin(phase)
    crouch_pulse = 0.5 + 0.5 * math.sin(phase)

    # Low flattened stealth crouch (Z down, slight cautious sway)
    set_bone_arm_loc(arm, "hips", -0.010, 0.005 * shimmer, -0.072 - 0.010 * crouch_pulse)
    set_arm_local_delta_quat(arm, "hips", q_cham(pitch_down_deg=6.0, roll_deg=2.0 * shimmer))
    set_arm_local_delta_quat(arm, "spine2", q_cham(pitch_down_deg=-3.0))
    set_arm_local_delta_quat(arm, "spine_05", q_cham(pitch_down_deg=-3.0))
    set_arm_local_delta_quat(arm, "chest", q_cham(pitch_down_deg=4.0))
    set_arm_local_delta_quat(arm, "neck1", q_cham(pitch_down_deg=6.0, yaw_deg=6.0 * shimmer))
    set_arm_local_delta_quat(arm, "head", q_cham(pitch_down_deg=-8.0, roll_deg=2.0 * shimmer, yaw_deg=8.0 * shimmer))

    # Splay front and rear legs gently outward so feet stay grounded during low crouch
    set_arm_local_delta_quat(arm, "frontUpr.L", q_cham(pitch_down_deg=-18.0, roll_deg=-26.0))
    set_arm_local_delta_quat(arm, "frontLwr.L", q_cham(pitch_down_deg=18.0, roll_deg=24.0))
    set_arm_local_delta_quat(arm, "frontUpr.R", q_cham(pitch_down_deg=-18.0, roll_deg=26.0))
    set_arm_local_delta_quat(arm, "frontLwr.R", q_cham(pitch_down_deg=18.0, roll_deg=-24.0))

    set_arm_local_delta_quat(arm, "rearLwr.L", q_cham(pitch_down_deg=18.0, roll_deg=-26.0))
    set_arm_local_delta_quat(arm, "rearHorselink.L", q_cham(pitch_down_deg=-18.0, roll_deg=24.0))
    set_arm_local_delta_quat(arm, "rearLwr.R", q_cham(pitch_down_deg=18.0, roll_deg=26.0))
    set_arm_local_delta_quat(arm, "rearHorselink.R", q_cham(pitch_down_deg=-18.0, roll_deg=-24.0))

    # Curl tail slightly tighter in stealth
    set_arm_local_delta_quat(arm, "tail_01", q_cham(pitch_down_deg=-8.0))
    set_arm_local_delta_quat(arm, "tail_03", q_cham(pitch_down_deg=-6.0))


def build_seamless_clip(arm: bpy.types.Object, clip_name: str, num_frames: int, pose_fn) -> None:
    action = bpy.data.actions.new(name=clip_name)
    action.use_fake_user = True
    arm.animation_data.action = action

    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")

    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"

    for f in range(1, num_frames + 2):
        phase = ((f - 1) / num_frames) * math.tau
        for pb in arm.pose.bones:
            pb.location = (0.0, 0.0, 0.0)
            pb.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))
            pb.scale = (1.0, 1.0, 1.0)
        pose_fn(arm, phase)
        for pb in arm.pose.bones:
            pb.keyframe_insert(data_path="location", frame=f)
            pb.keyframe_insert(data_path="rotation_quaternion", frame=f)

    for fc in action.fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = "LINEAR"

    bpy.ops.object.mode_set(mode="OBJECT")
    tr = arm.animation_data.nla_tracks.new()
    tr.name = clip_name
    st = tr.strips.new(clip_name, 1, action)
    st.action_frame_start = 1
    st.action_frame_end = num_frames + 1
    arm.animation_data.action = None


def main() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 24

    # Grab Run action first
    bpy.ops.import_scene.gltf(filepath=str(SCRATCH / "chameleon_run.glb"))
    run_arm = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
    run_action = run_arm.animation_data.action
    run_action.name = "Run"
    run_action.use_fake_user = True
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)

    # Import Walk as primary scene
    bpy.ops.import_scene.gltf(filepath=str(SCRATCH / "chameleon_walk.glb"))
    arm = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
    mesh = max([o for o in bpy.data.objects if o.type == "MESH"], key=lambda o: len(o.data.vertices))
    for o in list(bpy.data.objects):
        if o not in (arm, mesh):
            bpy.data.objects.remove(o, do_unlink=True)

    walk_action = arm.animation_data.action
    walk_action.name = "Walk"
    walk_action.use_fake_user = True
    for t in list(arm.animation_data.nla_tracks):
        arm.animation_data.nla_tracks.remove(t)
    arm.animation_data.action = None

    for act in (walk_action, run_action):
        tr = arm.animation_data.nla_tracks.new()
        tr.name = act.name
        f0, f1 = act.frame_range
        st = tr.strips.new(act.name, int(round(f0)), act)
        st.action_frame_start = f0
        st.action_frame_end = f1

    # Rotate root armature +90° around Z so Chameleon faces -Y (Three.js +Z forward)!
    arm.rotation_mode = "XYZ"
    arm.rotation_euler = (0.0, 0.0, math.pi / 2.0)

    # Add seamless Idle & Camo Action clips
    new_clips = [("Idle", 48, pose_idle), ("Action", 48, pose_action_camo)]
    for cname, nf, fn in new_clips:
        build_seamless_clip(arm, cname, nf, fn)

    # Loop QA
    scene = bpy.context.scene
    depsgraph = bpy.context.evaluated_depsgraph_get()
    print("\n=== LOOP QA (CHAMELEON) ===")
    for cname, nf, _ in new_clips:
        for t in arm.animation_data.nla_tracks:
            t.mute = (t.name != cname)

        def eval_v(f):
            scene.frame_set(f)
            depsgraph.update()
            ev = mesh.evaluated_get(depsgraph)
            em = ev.to_mesh()
            arr = np.array([v.co[:] for v in em.vertices], dtype=np.float32)
            ev.to_mesh_clear()
            return arr

        v1, ve = eval_v(1), eval_v(nf + 1)
        err = float(np.max(np.linalg.norm(ve - v1, axis=1)))
        print(f"  [{'PASS' if err < 0.002 else 'WARN'}] {cname:8s} ({nf:2d}f): loop_pose_err={err:.5f}")

    # Export GLB
    for t in arm.animation_data.nla_tracks:
        t.mute = False
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    mesh.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.export_scene.gltf(
        filepath=str(OUT_GLB),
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
    print(f"Exported {OUT_GLB.name} ({OUT_GLB.stat().st_size / 1024:.1f} KB)")

    # Render 8-panel QA Contact Sheet
    bpy.context.view_layer.update()
    bb = [mesh.matrix_world @ Vector(c) for c in mesh.bound_box]
    min_z, max_z = min(v.z for v in bb), max(v.z for v in bb)
    mid_z = 0.5 * (min_z + max_z)
    h = max_z - min_z
    target = Vector((0.0, 0.0, mid_z))
    d = h * 2.6

    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 10
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 400
    scene.render.resolution_y = 450
    scene.view_settings.view_transform = "AgX"

    world = bpy.data.worlds.new("W")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.93, 0.90, 0.85, 1.0)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.88

    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=0.95, depth=0.01, location=(0, 0, min_z - 0.005))
    floor = bpy.context.active_object
    fmat = bpy.data.materials.new("Floor")
    fmat.use_nodes = True
    fmat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.78, 0.74, 0.66, 1.0)
    fmat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.9
    floor.data.materials.append(fmat)

    for lname, loc, rot_deg, energy in [
        ("Key", (-1.5, -2.0, 2.2), (55, 0, -32), 200),
        ("Fill", (1.8, -1.4, 1.4), (70, 0, 38), 110),
        ("Rim", (0.0, 2.0, 1.8), (120, 0, 0), 125),
    ]:
        ld = bpy.data.lights.new(lname, type="AREA")
        ld.energy = energy
        ld.size = 2.2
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
        ("idle_f",  "Idle",   13, Vector((0.0, -d, mid_z + 0.05)),             "1. Idle Front"),
        ("idle_34", "Idle",   13, Vector((-d * 0.72, -d * 0.72, mid_z + 0.1)), "2. Idle 3/4"),
        ("camo_s",  "Action", 13, Vector((d, -0.05, mid_z + 0.02)),            "3. Camo Crouch Side"),
        ("camo_34", "Action", 13, Vector((-d * 0.72, -d * 0.72, mid_z + 0.1)), "4. Camo Crouch 3/4"),
        ("walk_1",  "Walk",   6,  Vector((d, -0.05, mid_z + 0.04)),            "5. Walk Side (Meshy)"),
        ("walk_2",  "Walk",   16, Vector((-d * 0.72, -d * 0.72, mid_z + 0.1)), "6. Walk 3/4 (Meshy)"),
        ("run_1",   "Run",    4,  Vector((d, -0.05, mid_z + 0.04)),            "7. Run Side (Meshy)"),
        ("run_2",   "Run",    10, Vector((-d * 0.72, -d * 0.72, mid_z + 0.1)), "8. Run 3/4 (Meshy)"),
    ]
    for sname, clip, frame, cpos, _ in shots:
        for t in arm.animation_data.nla_tracks:
            t.mute = (t.name != clip)
        scene.frame_set(frame)
        cam.location = cpos
        cam.rotation_euler = (target - cpos).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str(SCRATCH / f"qa_ch_{sname}.png")
        bpy.ops.render.render(write_still=True)

    from PIL import Image, ImageDraw
    grid = Image.new("RGB", (1612, 908), (45, 45, 50))
    draw = ImageDraw.Draw(grid)
    for idx, (sname, _, _, _, lbl) in enumerate(shots):
        col, row = idx % 4, idx // 4
        gx, gy = col * 404, row * 454
        im = Image.open(SCRATCH / f"qa_ch_{sname}.png").convert("RGB")
        grid.paste(im, (gx, gy))
        draw.rectangle([gx + 6, gy + 6, gx + 205, gy + 30], fill=(24, 24, 28))
        draw.text((gx + 14, gy + 12), lbl, fill=(248, 242, 220))
    out_sheet = ART_DIR / "qa_chameleon_full_8panel.png"
    grid.save(out_sheet)
    print("Saved 8-panel QA Contact Sheet:", out_sheet)


if __name__ == "__main__":
    main()
