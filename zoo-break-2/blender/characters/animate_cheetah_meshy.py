"""Add seamless Blender-authored Idle & Sprint Action clips onto Meshy's 41-bone
quadruped Cheetah skeleton while preserving Meshy's Walk & Run clips intact.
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
    "/home/antigravity/jasonsross/jsr-games/zoo-break-2/public/models/characters/cheetah.glb"
)


def q_euler_w(pitch_fwd_deg: float = 0.0, roll_deg: float = 0.0, yaw_deg: float = 0.0) -> Quaternion:
    return (
        Quaternion((0.0, 0.0, 1.0), math.radians(yaw_deg))
        @ Quaternion((0.0, -1.0, 0.0), math.radians(roll_deg))
        @ Quaternion((1.0, 0.0, 0.0), math.radians(pitch_fwd_deg))
    )


def set_world_delta_quat(arm: bpy.types.Object, bone_name: str, q_world: Quaternion) -> None:
    pb = arm.pose.bones.get(bone_name)
    if not pb:
        return
    rest_m = pb.bone.matrix_local.to_3x3()
    m_local = rest_m.transposed() @ q_world.to_matrix() @ rest_m
    pb.rotation_mode = "QUATERNION"
    pb.rotation_quaternion = m_local.to_quaternion()


def set_bone_world_loc(arm: bpy.types.Object, bone_name: str, dx: float, dy: float, dz: float) -> None:
    pb = arm.pose.bones.get(bone_name)
    if not pb:
        return
    rest_m = pb.bone.matrix_local.to_3x3()
    pb.location = rest_m.transposed() @ Vector((dx, dy, dz))


def pose_idle(arm: bpy.types.Object, phase: float) -> None:
    """Alert graceful cheetah idle: calm breathing, watchful head scan, gentle ear twitch & tail swish."""
    breath = math.sin(phase)
    sway = math.sin(phase)
    ear_twitch = max(0.0, math.sin(2.0 * phase)) ** 3

    set_bone_world_loc(arm, "hips", 0.0, 0.0, 0.005 * breath)
    set_world_delta_quat(arm, "hips", q_euler_w(pitch_fwd_deg=1.5 * breath, roll_deg=1.2 * sway))
    set_world_delta_quat(arm, "spine_03", q_euler_w(pitch_fwd_deg=1.5 * breath))
    set_world_delta_quat(arm, "chest", q_euler_w(pitch_fwd_deg=-1.5 * breath, yaw_deg=2.5 * sway))
    set_world_delta_quat(arm, "neck_01", q_euler_w(pitch_fwd_deg=-2.0 * breath, yaw_deg=5.0 * sway))
    set_world_delta_quat(arm, "head", q_euler_w(pitch_fwd_deg=2.0 * breath, roll_deg=3.0 * sway, yaw_deg=9.0 * sway))
    set_world_delta_quat(arm, "ear.L", q_euler_w(pitch_fwd_deg=-6.0 * ear_twitch))
    set_world_delta_quat(arm, "ear.R", q_euler_w(pitch_fwd_deg=-4.0 * ear_twitch))

    # Graceful S-wave tail swish
    for i, tname in enumerate(["tail_01", "tail1", "tail2", "tail3", "tail4", "tail_06"]):
        set_world_delta_quat(
            arm, tname,
            q_euler_w(pitch_fwd_deg=2.5 * math.sin(phase - 0.35 * i), yaw_deg=(7.0 + 3.0 * i) * math.sin(phase - 0.4 * i)),
        )


def pose_action_sprint(arm: bpy.types.Object, phase: float) -> None:
    """Signature Cheetah Turbo Sprint!
    Low-slung, full-extension double-suspension cheetah gallop:
      - Dramatic spine extension (reaching out) & tight gather (tucking under)
      - Head stays low & locked forward on target, ears pinned back
      - Long tail streams straight behind as a high-speed rudder!
    """
    ext = math.sin(phase)        # +1 = full airborne extension, -1 = tight mid-air gather
    drive = math.cos(phase)

    # Low sleek horizontal sprint crouch + fast athletic bound
    set_bone_world_loc(arm, "hips", 0.0, -0.025 * drive, -0.036 + 0.032 * (0.5 + 0.5 * ext))
    set_world_delta_quat(arm, "hips", q_euler_w(pitch_fwd_deg=4.0 - 7.0 * ext, roll_deg=2.0 * drive))
    set_world_delta_quat(arm, "spine2", q_euler_w(pitch_fwd_deg=-4.5 * ext))
    set_world_delta_quat(arm, "spine_03", q_euler_w(pitch_fwd_deg=-4.5 * ext))
    set_world_delta_quat(arm, "spine_04", q_euler_w(pitch_fwd_deg=-3.5 * ext))
    set_world_delta_quat(arm, "chest", q_euler_w(pitch_fwd_deg=4.0 + 7.0 * ext))

    # Head low, sleek, aerodynamic, locked straight ahead; ears pinned back!
    set_world_delta_quat(arm, "neck_01", q_euler_w(pitch_fwd_deg=10.0 + 6.0 * ext))
    set_world_delta_quat(arm, "neck1", q_euler_w(pitch_fwd_deg=4.0 + 3.0 * ext))
    set_world_delta_quat(arm, "head", q_euler_w(pitch_fwd_deg=-10.0 - 2.0 * ext))
    set_world_delta_quat(arm, "ear.L", q_euler_w(pitch_fwd_deg=-16.0))
    set_world_delta_quat(arm, "ear.R", q_euler_w(pitch_fwd_deg=-16.0))

    # Front legs reach far forward on extension, sweep back tightly on gather
    for side, off in (("L", 0.22), ("R", -0.22)):
        s_f = math.sin(phase + off)
        c_f = math.cos(phase + off)
        set_world_delta_quat(arm, f"frontUpr.{side}", q_euler_w(pitch_fwd_deg=-44.0 * s_f + 4.0))
        set_world_delta_quat(arm, f"frontLwr.{side}", q_euler_w(pitch_fwd_deg=34.0 * max(0.0, -s_f) + 8.0))
        set_world_delta_quat(arm, f"frontHorselink.{side}", q_euler_w(pitch_fwd_deg=-18.0 * max(0.0, s_f) + 10.0 * max(0.0, -c_f)))

        # Rear legs kick far back on extension, tuck forward under chest on gather!
        s_r = math.sin(phase + off)
        c_r = math.cos(phase + off)
        set_world_delta_quat(arm, f"rearUpr.{side}", q_euler_w(pitch_fwd_deg=42.0 * s_r - 8.0))
        set_world_delta_quat(arm, f"rearLwr.{side}", q_euler_w(pitch_fwd_deg=-30.0 * max(0.0, s_r) + 26.0 * max(0.0, -s_r)))
        set_world_delta_quat(arm, f"rearHorselink.{side}", q_euler_w(pitch_fwd_deg=20.0 * s_r))
        set_world_delta_quat(arm, f"rearFoot.{side}", q_euler_w(pitch_fwd_deg=-14.0 * max(0.0, -c_r)))

    # Tail streams straight out horizontally behind (+X positive rotates backward tail UP!)
    for i, tname in enumerate(["tail_01", "tail1", "tail2", "tail3", "tail4", "tail_06"]):
        pitch = 16.0 if i == 0 else (10.0 if i == 1 else 4.0)
        set_world_delta_quat(arm, tname, q_euler_w(pitch_fwd_deg=pitch + 3.0 * ext, yaw_deg=5.0 * math.sin(phase - 0.3 * i)))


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

    # Capture Meshy Run action first
    bpy.ops.import_scene.gltf(filepath=str(SCRATCH / "cheetah_run.glb"))
    run_arm = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
    run_action = run_arm.animation_data.action
    run_action.name = "Run"
    run_action.use_fake_user = True
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)

    # Import Walk as primary scene
    bpy.ops.import_scene.gltf(filepath=str(SCRATCH / "cheetah_walk.glb"))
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

    new_clips = [("Idle", 48, pose_idle), ("Action", 16, pose_action_sprint)]
    for cname, nf, fn in new_clips:
        build_seamless_clip(arm, cname, nf, fn)

    # Loop QA
    scene = bpy.context.scene
    depsgraph = bpy.context.evaluated_depsgraph_get()
    print("\n=== LOOP QA (CHEETAH) ===")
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

        err = float(np.max(np.linalg.norm(eval_v(nf + 1) - eval_v(1), axis=1)))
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
    bb = [mesh.matrix_world @ Vector(c) for c in mesh.bound_box]
    min_z, max_z = min(v.z for v in bb), max(v.z for v in bb)
    mid_z = 0.5 * (min_z + max_z)
    h = max_z - min_z
    target = Vector((0.0, -0.02, mid_z))
    d = h * 2.8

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

    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=1.1, depth=0.01, location=(0, 0, min_z - 0.005))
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
        ("idle_f",  "Idle",   13, Vector((0.0, -d, mid_z + 0.04)),             "1. Idle Front"),
        ("idle_34", "Idle",   13, Vector((-d * 0.72, -d * 0.72, mid_z + 0.08)),"2. Idle 3/4"),
        ("spr_ext", "Action", 5,  Vector((d, -0.05, mid_z + 0.02)),            "3. Sprint Extend Side"),
        ("spr_tck", "Action", 13, Vector((d, -0.05, mid_z + 0.02)),            "4. Sprint Gather Side"),
        ("spr_34",  "Action", 5,  Vector((-d * 0.72, -d * 0.72, mid_z + 0.08)),"5. Sprint 3/4"),
        ("walk_s",  "Walk",   12, Vector((d, -0.05, mid_z + 0.04)),            "6. Walk Side (Meshy)"),
        ("run_s",   "Run",    6,  Vector((d, -0.05, mid_z + 0.04)),            "7. Run Side (Meshy)"),
        ("run_34",  "Run",    6,  Vector((-d * 0.72, -d * 0.72, mid_z + 0.08)),"8. Run 3/4 (Meshy)"),
    ]
    for sname, clip, frame, cpos, _ in shots:
        for t in arm.animation_data.nla_tracks:
            t.mute = (t.name != clip)
        scene.frame_set(frame)
        cam.location = cpos
        cam.rotation_euler = (target - cpos).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str(SCRATCH / f"qa_ct_{sname}.png")
        bpy.ops.render.render(write_still=True)

    from PIL import Image, ImageDraw
    grid = Image.new("RGB", (1612, 908), (45, 45, 50))
    draw = ImageDraw.Draw(grid)
    for idx, (sname, _, _, _, lbl) in enumerate(shots):
        col, row = idx % 4, idx // 4
        gx, gy = col * 404, row * 454
        im = Image.open(SCRATCH / f"qa_ct_{sname}.png").convert("RGB")
        grid.paste(im, (gx, gy))
        draw.rectangle([gx + 6, gy + 6, gx + 205, gy + 30], fill=(24, 24, 28))
        draw.text((gx + 14, gy + 12), lbl, fill=(248, 242, 220))
    out_sheet = ART_DIR / "qa_cheetah_full_8panel.png"
    grid.save(out_sheet)
    print("Saved 8-panel QA Contact Sheet:", out_sheet)


if __name__ == "__main__":
    main()
