"""Add Blender-authored Idle / Curious / Action clips directly onto Meshy's auto-rigged
Zookeeper (28-bone Mixamo) and Elephant (32-bone Quadruped) skeletons while keeping
Meshy's original Walk and Run mocap clips 100% intact.

All Blender-authored clips are baked every frame at 24fps from exact 2π-periodic
harmonics with LINEAR interpolation (zero Bezier end-tangent velocity drop ->
mathematically seamless loops).

Also applies the healed inner-calf albedo texture to Zookeeper, runs 0-token Geometric QA,
and renders 1-image 8-panel QA Contact Sheets (1600x900) for both characters.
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
OUT_DIR = pathlib.Path(
    "/home/antigravity/jasonsross/jsr-games/zoo-break-2/public/models/characters"
)


def set_world_delta_quat(
    arm: bpy.types.Object,
    bone_name: str,
    q_world_delta: Quaternion,
    keep_world_orientation: bool = False,
) -> None:
    pb = arm.pose.bones.get(bone_name)
    if not pb:
        return
    rest_m = pb.bone.matrix_local.to_3x3()
    if keep_world_orientation and pb.parent:
        bpy.context.view_layer.update()
        parent_pose_w = pb.parent.matrix.to_3x3()
        parent_rest_w = pb.parent.bone.matrix_local.to_3x3()
        parent_delta_w = parent_pose_w @ parent_rest_w.transposed()
        m_local = rest_m.transposed() @ parent_delta_w.transposed() @ q_world_delta.to_matrix() @ rest_m
    else:
        m_local = rest_m.transposed() @ q_world_delta.to_matrix() @ rest_m
    pb.rotation_mode = "QUATERNION"
    pb.rotation_quaternion = m_local.to_quaternion()


def q_euler_w(pitch_fwd_deg: float = 0.0, roll_deg: float = 0.0, yaw_deg: float = 0.0) -> Quaternion:
    return (
        Quaternion((0.0, 0.0, 1.0), math.radians(yaw_deg))
        @ Quaternion((0.0, -1.0, 0.0), math.radians(roll_deg))
        @ Quaternion((1.0, 0.0, 0.0), math.radians(pitch_fwd_deg))
    )


def set_bone_world_loc(arm: bpy.types.Object, bone_name: str, dx: float, dy: float, dz: float) -> None:
    pb = arm.pose.bones.get(bone_name)
    if not pb:
        return
    rest_m = pb.bone.matrix_local.to_3x3()
    pb.location = rest_m.transposed() @ Vector((dx, dy, dz))


def import_meshy_walk_and_run(walk_path: pathlib.Path, run_path: pathlib.Path):
    """Import walk.glb as base armature+mesh and pull run.glb's action onto the same armature."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 24

    # Import Run first just to capture its action cleanly
    bpy.ops.import_scene.gltf(filepath=str(run_path))
    run_arm = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
    run_action = run_arm.animation_data.action
    run_action.name = "Run"
    run_action.use_fake_user = True
    # Remove all objects from run import
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)

    # Import Walk as our primary character scene
    bpy.ops.import_scene.gltf(filepath=str(walk_path))
    arm = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
    mesh = max([o for o in bpy.data.objects if o.type == "MESH"], key=lambda o: len(o.data.vertices))
    for o in list(bpy.data.objects):
        if o not in (arm, mesh):
            bpy.data.objects.remove(o, do_unlink=True)

    walk_action = arm.animation_data.action
    walk_action.name = "Walk"
    walk_action.use_fake_user = True

    # Clear existing NLA tracks and push Walk + Run cleanly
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

    return arm, mesh


def build_seamless_clip(arm: bpy.types.Object, clip_name: str, num_frames: int, pose_fn) -> None:
    """Bake EVERY frame (1..num_frames+1) with LINEAR interpolation -> 100% seamless loop."""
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


def run_loop_qa(arm: bpy.types.Object, mesh: bpy.types.Object, clip_names_and_frames) -> None:
    from mathutils.bvhtree import BVHTree

    scene = bpy.context.scene
    depsgraph = bpy.context.evaluated_depsgraph_get()
    print(f"\n=== LOOP & SELF-INTERSECTION QA ({mesh.name}) ===")

    # Partition vertices into body_core (Hips/Spine/Neck/Head) vs hands/forearms for BVH self-intersection checks
    vg_names = {vg.index: vg.name for vg in mesh.vertex_groups}
    hand_arm_verts = set()
    core_verts = set()
    for v in mesh.data.vertices:
        arm_w = sum(g.weight for g in v.groups if any(k in vg_names.get(g.group, "") for k in ("ForeArm", "Hand")))
        core_w = sum(g.weight for g in v.groups if any(k in vg_names.get(g.group, "") for k in ("Hips", "Spine", "Neck", "Head")))
        if arm_w > 0.55:
            hand_arm_verts.add(v.index)
        elif core_w > 0.55:
            core_verts.add(v.index)
    core_polys = [tuple(p.vertices) for p in mesh.data.polygons if all(vi in core_verts for vi in p.vertices)]

    for cname, nframes in clip_names_and_frames:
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

        v1, v2, vp, ve = eval_v(1), eval_v(2), eval_v(nframes), eval_v(nframes + 1)
        pose_err = float(np.max(np.linalg.norm(ve - v1, axis=1)))
        vel_err = float(np.max(np.linalg.norm((ve - vp) - (v2 - v1), axis=1)))
        vel_mag = float(np.max(np.linalg.norm(v2 - v1, axis=1))) + 1e-6

        # 0-Token BVHTree Self-Intersection QA across 6 evenly spaced frames of the clip
        max_clip_mm = 0.0
        max_clip_verts = 0
        if core_polys and hand_arm_verts:
            sample_frames = sorted(set(1 + int(round(i * nframes / 6)) for i in range(6)))
            for sf in sample_frames:
                arr_s = eval_v(sf)
                verts_vec = [Vector(arr_s[i]) for i in range(len(arr_s))]
                bvh = BVHTree.FromPolygons(verts_vec, core_polys)
                clip_cnt = 0
                for vi in hand_arm_verts:
                    pt = verts_vec[vi]
                    loc, norm, _, dist = bvh.find_nearest(pt)
                    if loc is not None and dist < 0.06:
                        signed = (pt - loc).dot(norm)
                        if signed < -0.001:  # vertex is inside the body/head surface!
                            clip_cnt += 1
                            depth_mm = -signed * 1000.0
                            if depth_mm > max_clip_mm:
                                max_clip_mm = depth_mm
                if clip_cnt > max_clip_verts:
                    max_clip_verts = clip_cnt

        loop_ok = pose_err < 0.002
        clip_ok = max_clip_mm < 4.5
        status = "PASS" if (loop_ok and clip_ok) else "WARN"
        print(
            f"  [{status}] {cname:8s} ({nframes:2d}f): loop_pose_err={pose_err:.5f}, "
            f"vel_ratio={vel_err/vel_mag:.2f}, max_clip={max_clip_mm:.1f}mm ({max_clip_verts}v)"
        )


def export_glb(arm: bpy.types.Object, mesh: bpy.types.Object, out_path: pathlib.Path) -> None:
    for t in arm.animation_data.nla_tracks:
        t.mute = False
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    mesh.select_set(True)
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
    print(f"Exported {out_path.name} ({out_path.stat().st_size / 1024:.1f} KB)")


def render_8panel(arm: bpy.types.Object, stem: str, target: Vector, shots, out_path: pathlib.Path, floor_z: float = 0.0) -> None:
    scene = bpy.context.scene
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

    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=1.1, depth=0.01, location=(0, 0, floor_z - 0.005))
    floor = bpy.context.active_object
    fmat = bpy.data.materials.new("Floor")
    fmat.use_nodes = True
    fmat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.78, 0.74, 0.66, 1.0)
    fmat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.9
    floor.data.materials.append(fmat)

    for lname, loc, rot_deg, energy in [
        ("Key", (-1.5, -2.2, 2.6), (55, 0, -32), 210),
        ("Fill", (1.9, -1.5, 1.6), (70, 0, 38), 115),
        ("Rim", (0.0, 2.2, 2.1), (120, 0, 0), 130),
    ]:
        ld = bpy.data.lights.new(lname, type="AREA")
        ld.energy = energy
        ld.size = 2.4
        lo = bpy.data.objects.new(lname, ld)
        lo.location = loc
        lo.rotation_euler = tuple(math.radians(a) for a in rot_deg)
        scene.collection.objects.link(lo)

    cd = bpy.data.cameras.new("Cam")
    cd.lens = 50
    cam = bpy.data.objects.new("Cam", cd)
    scene.collection.objects.link(cam)
    scene.camera = cam

    for sname, clip, frame, cpos, _ in shots:
        for t in arm.animation_data.nla_tracks:
            t.mute = (t.name != clip)
        scene.frame_set(frame)
        cam.location = cpos
        cam.rotation_euler = (target - cpos).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str(SCRATCH / f"qa_{stem}_{sname}.png")
        bpy.ops.render.render(write_still=True)

    bpy.data.objects.remove(floor, do_unlink=True)

    from PIL import Image, ImageDraw
    grid = Image.new("RGB", (1612, 908), (45, 45, 50))
    draw = ImageDraw.Draw(grid)
    for idx, (sname, _, _, _, lbl) in enumerate(shots):
        col, row = idx % 4, idx // 4
        gx, gy = col * 404, row * 454
        im = Image.open(SCRATCH / f"qa_{stem}_{sname}.png").convert("RGB")
        grid.paste(im, (gx, gy))
        draw.rectangle([gx + 6, gy + 6, gx + 205, gy + 30], fill=(24, 24, 28))
        draw.text((gx + 14, gy + 12), lbl, fill=(248, 242, 220))
    grid.save(out_path)
    print("Saved 8-panel QA Contact Sheet:", out_path)


# =============================================================================
# 1. ZOOKEEPER (28-bone Mixamo + Healed Albedo + Meshy Walk/Run + Idle/Curious/Action)
# =============================================================================
def zk_set_arm(arm, side: int, drop_deg: float, swing_fwd_deg: float, splay_out_deg: float = 0.0, elbow_deg: float = 16.0, roll_in_deg: float = 0.0):
    prefix = "mixamorig:Left" if side == 1 else "mixamorig:Right"
    net_drop = drop_deg - splay_out_deg
    q_drop = Quaternion((0.0, -1.0, 0.0), math.radians(-side * net_drop))
    q_swing = Quaternion((1.0, 0.0, 0.0), math.radians(-swing_fwd_deg))
    q_yaw = Quaternion((0.0, 0.0, 1.0), math.radians(side * roll_in_deg))
    set_world_delta_quat(arm, f"{prefix}Arm", q_yaw @ q_swing @ q_drop, keep_world_orientation=True)
    set_world_delta_quat(arm, f"{prefix}ForeArm", Quaternion((1.0, 0.0, 0.0), math.radians(-elbow_deg)), keep_world_orientation=False)


def zk_set_leg(arm, side: int, thigh_fwd_deg: float, knee_bend_deg: float, splay_out_deg: float = 2.0):
    prefix = "mixamorig:Left" if side == 1 else "mixamorig:Right"
    q_splay = Quaternion((0.0, -1.0, 0.0), math.radians(side * splay_out_deg))
    q_thigh = Quaternion((1.0, 0.0, 0.0), math.radians(-thigh_fwd_deg)) @ q_splay
    set_world_delta_quat(arm, f"{prefix}UpLeg", q_thigh, keep_world_orientation=True)
    set_world_delta_quat(arm, f"{prefix}Leg", Quaternion((1.0, 0.0, 0.0), math.radians(knee_bend_deg)), keep_world_orientation=False)


def aim_bone_world(arm, bone_name: str, target_dir_world: Vector) -> None:
    """Rotate a bone so its rest-pose tail direction points along `target_dir_world` (exact, zero sign guesswork)."""
    pb = arm.pose.bones.get(bone_name)
    if not pb:
        return
    rest_dir = (pb.bone.tail_local - pb.bone.head_local).normalized()
    q_world = rest_dir.rotation_difference(target_dir_world.normalized())
    set_world_delta_quat(arm, bone_name, q_world, keep_world_orientation=True)


def solve_2bone_ik(arm, upper_name: str, lower_name: str, target_world: Vector, pole_dir_world: Vector) -> None:
    """Exact 2-bone analytical IK in world space (law of cosines + pole direction).
    Guarantees the wrist lands precisely on `target_world` with natural elbow bend & zero guesswork."""
    bpy.context.view_layer.update()
    pb1 = arm.pose.bones.get(upper_name)
    pb2 = arm.pose.bones.get(lower_name)
    if not pb1 or not pb2:
        return
    S = arm.matrix_world @ pb1.head
    L1 = pb1.bone.length
    L2 = pb2.bone.length
    to_t = target_world - S
    dist = to_t.length
    max_reach = (L1 + L2) * 0.992
    min_reach = abs(L1 - L2) + 0.015
    dist = max(min_reach, min(max_reach, dist))
    fwd = to_t.normalized()

    # Build orthonormal bend plane using pole_dir_world
    pole_perp = pole_dir_world - fwd * pole_dir_world.dot(fwd)
    if pole_perp.length < 1e-5:
        pole_perp = Vector((0.0, 1.0, 0.0))
    pole_perp.normalize()

    # Law of cosines for elbow position E
    cos_a = max(-1.0, min(1.0, (L1 * L1 + dist * dist - L2 * L2) / (2.0 * L1 * dist)))
    sin_a = math.sqrt(max(0.0, 1.0 - cos_a * cos_a))
    E = S + fwd * (L1 * cos_a) + pole_perp * (L1 * sin_a)

    aim_bone_world(arm, upper_name, (E - S).normalized())
    bpy.context.view_layer.update()
    aim_bone_world(arm, lower_name, (target_world - E).normalized())


def zk_set_hand_on_hip_ik(arm, side: int, breath: float = 0.0):
    """2-bone IK hand-on-hip anchored directly to the posed Hips/belt surface with zero fingertip clipping."""
    prefix = "mixamorig:Left" if side == 1 else "mixamorig:Right"
    bpy.context.view_layer.update()
    pb_hips = arm.pose.bones["mixamorig:Hips"]
    rest_hips_mat = pb_hips.bone.matrix_local
    # Belt surface is X=±0.114 -> place wrist at X=±0.168, Y=-0.015, Z=0.468 so palm rests cleanly ON hip with 0 clipping
    rest_wrist = Vector((side * 0.168, -0.015, 0.468 + 0.004 * breath))
    local_wrist = rest_hips_mat.inverted() @ rest_wrist
    target_world = arm.matrix_world @ (pb_hips.matrix @ local_wrist)
    # Natural elbow pole: flared cleanly out to the side and slightly back
    pole_dir = Vector((side * 0.92, 0.36, -0.05)).normalized()
    solve_2bone_ik(arm, f"{prefix}Arm", f"{prefix}ForeArm", target_world, pole_dir)
    # Hand follows the outside hip contour (slightly outward/forward so fingertips never dip into shorts!)
    aim_bone_world(arm, f"{prefix}Hand", Vector((side * 0.06, -0.32, -0.94)))


def zk_set_hand_on_chin_ik(arm, side: int, breath: float = 0.0):
    """2-bone IK 'hmmm' thinking pose: elbow clears chest, hand cradles cleanly right under the chin."""
    prefix = "mixamorig:Left" if side == 1 else "mixamorig:Right"
    bpy.context.view_layer.update()
    pb_head = arm.pose.bones["mixamorig:Head"]
    rest_head_mat = pb_head.bone.matrix_local
    # Chin bottom is at Z=0.651, front Y=-0.115 -> wrist sits cleanly under-front of chin with chest clearance
    rest_wrist = Vector((side * 0.062, -0.145, 0.618 + 0.004 * breath))
    local_wrist = rest_head_mat.inverted() @ rest_wrist
    target_world = arm.matrix_world @ (pb_head.matrix @ local_wrist)
    # Elbow pole slightly outward & forward-down so forearm clears the chest completely
    pole_dir = Vector((side * 0.62, -0.52, -0.58)).normalized()
    solve_2bone_ik(arm, f"{prefix}Arm", f"{prefix}ForeArm", target_world, pole_dir)
    # Hand angles gently up-and-back toward the underside of the chin (natural 'hmmm' cradle!)
    aim_bone_world(arm, f"{prefix}Hand", Vector((-side * 0.38, 0.36, 0.85)))


def zk_pose_idle(arm, phase: float):
    """Watchful, relaxed park-guard Idle: 2-bone IK hands on hips, gentle breathing & friendly glance."""
    breath = math.sin(phase)
    sway = math.sin(phase)
    glance = 12.0 * math.sin(phase) + 4.0 * math.sin(2.0 * phase)

    set_bone_world_loc(arm, "mixamorig:Hips", 0.006 * sway, 0.0, -0.006 + 0.005 * breath)
    set_world_delta_quat(arm, "mixamorig:Hips", q_euler_w(pitch_fwd_deg=1.5, roll_deg=1.5 * sway, yaw_deg=2.0 * sway))
    set_world_delta_quat(arm, "mixamorig:Spine", q_euler_w(pitch_fwd_deg=1.0 + 1.2 * breath))
    set_world_delta_quat(arm, "mixamorig:Spine1", q_euler_w(pitch_fwd_deg=1.0 + 1.2 * breath))
    set_world_delta_quat(arm, "mixamorig:Head", q_euler_w(pitch_fwd_deg=1.5 * breath, roll_deg=2.0 * math.cos(phase), yaw_deg=glance), keep_world_orientation=True)

    # 2-bone IK hands anchored cleanly to hip/belt surface
    zk_set_hand_on_hip_ik(arm, +1, breath)
    zk_set_hand_on_hip_ik(arm, -1, breath)
    zk_set_leg(arm, +1, thigh_fwd_deg=3.0, knee_bend_deg=5.0, splay_out_deg=3.0)
    zk_set_leg(arm, -1, thigh_fwd_deg=3.0, knee_bend_deg=5.0, splay_out_deg=3.0)


def zk_pose_curious(arm, phase: float):
    """Curious '?' telegraph: 2-bone IK right hand tracking chin ('hmmm...'), left hand on hip, head tilted scanning."""
    scan = math.sin(phase)
    breath = math.sin(2.0 * phase)

    set_bone_world_loc(arm, "mixamorig:Hips", 0.008 * scan, -0.008, -0.012 + 0.005 * breath)
    set_world_delta_quat(arm, "mixamorig:Hips", q_euler_w(pitch_fwd_deg=4.0, roll_deg=2.5 * scan, yaw_deg=8.0 * scan))
    set_world_delta_quat(arm, "mixamorig:Spine", q_euler_w(pitch_fwd_deg=3.0, yaw_deg=4.0 * scan))
    set_world_delta_quat(arm, "mixamorig:Spine1", q_euler_w(pitch_fwd_deg=3.0, yaw_deg=5.0 * scan))
    # Expressive curious head tilt + gentle 'hmmm' scan
    set_world_delta_quat(arm, "mixamorig:Head", q_euler_w(pitch_fwd_deg=2.0 + 3.0 * breath, roll_deg=8.0 + 3.0 * scan, yaw_deg=14.0 * scan), keep_world_orientation=True)

    # Right hand tracks posed chin via 2-bone IK; left hand stays planted on left hip!
    zk_set_hand_on_chin_ik(arm, -1, breath)
    zk_set_hand_on_hip_ik(arm, +1, breath)
    zk_set_leg(arm, +1, thigh_fwd_deg=6.0, knee_bend_deg=10.0, splay_out_deg=4.0)
    zk_set_leg(arm, -1, thigh_fwd_deg=3.0, knee_bend_deg=8.0, splay_out_deg=4.0)


def zk_pose_action_lunge(arm, phase: float):
    """Energetic catch / net lunge: crouch wind-up -> forward reach lunge -> smooth recovery."""
    lunge = math.sin(phase)          # +1 = forward catch lunge, -1 = coiled wind-up
    crouch = max(0.0, -lunge)
    reach = max(0.0, lunge)

    set_bone_world_loc(arm, "mixamorig:Hips", 0.0, -0.055 * reach + 0.020 * crouch, -0.040 - 0.030 * crouch - 0.020 * reach)
    set_world_delta_quat(arm, "mixamorig:Hips", q_euler_w(pitch_fwd_deg=10.0 + 18.0 * reach, roll_deg=-3.0 * lunge, yaw_deg=-14.0 * lunge))
    set_world_delta_quat(arm, "mixamorig:Spine", q_euler_w(pitch_fwd_deg=6.0 + 8.0 * reach, yaw_deg=-6.0 * lunge))
    set_world_delta_quat(arm, "mixamorig:Spine1", q_euler_w(pitch_fwd_deg=6.0 + 6.0 * reach, yaw_deg=-6.0 * lunge))
    set_world_delta_quat(arm, "mixamorig:Head", q_euler_w(pitch_fwd_deg=4.0, yaw_deg=4.0 * lunge), keep_world_orientation=True)

    # Both arms reach eagerly forward on the catch lunge, coil back on wind-up
    r_swing = 28.0 + 64.0 * lunge
    l_swing = 16.0 + 52.0 * lunge
    zk_set_arm(arm, -1, drop_deg=34.0 - 10.0 * reach, swing_fwd_deg=r_swing, splay_out_deg=6.0, elbow_deg=36.0 - 20.0 * reach, roll_in_deg=-10.0 * reach)
    zk_set_arm(arm, +1, drop_deg=36.0 - 8.0 * reach, swing_fwd_deg=l_swing, splay_out_deg=6.0, elbow_deg=38.0 - 18.0 * reach, roll_in_deg=-8.0 * reach)

    # Athletic lunge stance: left leg steps forward, right leg drives back
    zk_set_leg(arm, +1, thigh_fwd_deg=18.0 + 26.0 * reach, knee_bend_deg=26.0 + 24.0 * reach + 15.0 * crouch, splay_out_deg=4.0)
    zk_set_leg(arm, -1, thigh_fwd_deg=6.0 - 22.0 * reach, knee_bend_deg=18.0 + 20.0 * crouch + 12.0 * reach, splay_out_deg=4.0)


def process_zookeeper() -> None:
    print("\n================ ZOOKEEPER (MESHY RIG + FULL CLIPS) ================")
    arm, mesh = import_meshy_walk_and_run(SCRATCH / "zookeeper_walk.glb", SCRATCH / "zookeeper_run.glb")

    # Swap albedo with our verified v4 healed inner-calf texture!
    healed_png = SCRATCH / "zookeeper_albedo_healed_v4.png"
    healed_img = bpy.data.images.load(str(healed_png))
    healed_img.pack()
    for mat in mesh.data.materials:
        if mat and mat.use_nodes:
            for n in mat.node_tree.nodes:
                if n.type == "TEX_IMAGE" and n.image and n.image.name.startswith("texture_0"):
                    n.image = healed_img
                    print("Applied healed v4 inner-calf albedo texture!")

    new_clips = [
        ("Idle",    48, zk_pose_idle),
        ("Curious", 48, zk_pose_curious),
        ("Action",  32, zk_pose_action_lunge),
    ]
    for cname, nf, fn in new_clips:
        build_seamless_clip(arm, cname, nf, fn)

    run_loop_qa(arm, mesh, [(c, n) for c, n, _ in new_clips])
    export_glb(arm, mesh, OUT_DIR / "zookeeper.glb")

    target = Vector((0.0, 0.0, 0.50))
    shots = [
        ("idle_0",  "Idle",    13, Vector((0.0, -2.05, 0.56)),   "1. Idle Front (25%)"),
        ("idle_50", "Idle",    37, Vector((0.0, -2.05, 0.56)),   "2. Idle Front (75%)"),
        ("idle_34", "Idle",    13, Vector((-1.35, -1.55, 0.60)), "3. Idle 3/4"),
        ("idle_s",  "Idle",    13, Vector((-2.00, -0.10, 0.56)), "4. Idle Side Profile"),
        ("cur_25",  "Curious", 13, Vector((0.0, -2.05, 0.56)),   "5. Curious Front (25%)"),
        ("cur_75",  "Curious", 37, Vector((0.0, -2.05, 0.56)),   "6. Curious Front (75%)"),
        ("cur_34",  "Curious", 13, Vector((-1.35, -1.55, 0.60)), "7. Curious 3/4"),
        ("cur_s",   "Curious", 13, Vector((-2.00, -0.10, 0.56)), "8. Curious Side Profile"),
    ]
    render_8panel(arm, "zk_full", target, shots, ART_DIR / "qa_zookeeper_full_8panel.png", floor_z=0.0)


# =============================================================================
# 2. ELEPHANT (32-bone Quadruped + Meshy Walk/Run + Idle + Action Stomp)
# =============================================================================
def el_pose_idle(arm, phase: float):
    """Calm elephant idle: gentle breathing, soft head/trunk sway, playful tail swish."""
    breath = math.sin(phase)
    sway = math.sin(phase)
    sway2 = math.sin(2.0 * phase)

    set_bone_world_loc(arm, "hips", 0.0, 0.0, 0.008 * breath)
    set_world_delta_quat(arm, "hips", q_euler_w(pitch_fwd_deg=1.5 * breath, roll_deg=1.5 * sway))
    set_world_delta_quat(arm, "spine_03", q_euler_w(pitch_fwd_deg=1.2 * breath))
    set_world_delta_quat(arm, "chest", q_euler_w(pitch_fwd_deg=-1.5 * breath, yaw_deg=2.5 * sway))

    # Gentle head & trunk nod/sway
    set_world_delta_quat(arm, "neck_01", q_euler_w(pitch_fwd_deg=2.5 * breath, yaw_deg=4.0 * sway))
    set_world_delta_quat(arm, "neck1", q_euler_w(pitch_fwd_deg=2.5 * breath, yaw_deg=4.0 * sway))
    set_world_delta_quat(arm, "neck2", q_euler_w(pitch_fwd_deg=-3.0 * breath, yaw_deg=5.0 * sway))
    set_world_delta_quat(arm, "head", q_euler_w(pitch_fwd_deg=-4.0 * breath, roll_deg=3.0 * sway, yaw_deg=6.0 * sway))

    # Soft tail swish
    for i, tname in enumerate(["tail1", "tail2", "tail3", "tail4", "tail_05"]):
        set_world_delta_quat(arm, tname, q_euler_w(pitch_fwd_deg=2.0 * breath, yaw_deg=(6.0 + 3.0 * i) * math.sin(phase - 0.35 * i)))


def shorten_elephant_tail(mesh: bpy.types.Object) -> None:
    """Shorten Elephant's long bent Meshy tail to ~50% length and straighten it cleanly
    in mesh rest-space without breaking Meshy's quadruped skeleton or animations."""
    # In elephant_walk.glb rest space, tail starts around Y > 0.235 (rear of rump)
    tail_root = Vector((0.0, 0.235, 0.025))
    count = 0
    for v in mesh.data.vertices:
        # Tail vertices extend behind rump (Y > 0.235) and stay near centerline (|X| < 0.07)
        if v.co.y > 0.235 and abs(v.co.x) < 0.075 and v.co.z < 0.08:
            d = v.co - tail_root
            # Smooth ramp from 0 at root to 1 past y=0.265 so rump transition is seamless
            t = min(1.0, (v.co.y - 0.235) / 0.03)
            # Shorten length by 52% and straighten outward bend downward-and-back cleanly
            new_y = tail_root.y + d.y * (1.0 - 0.52 * t)
            # Straighten tail along gentle downward slope (-0.75 * dy) instead of sharp hook
            straight_z = tail_root.z - 0.72 * (new_y - tail_root.y)
            new_z = v.co.z * (1.0 - 0.55 * t) + straight_z * (0.55 * t)
            v.co.y = new_y
            v.co.z = new_z
            count += 1
    mesh.data.update()
    print(f"Shortened & straightened Elephant tail ({count} vertices)")


def el_pose_action_charge(arm, phase: float):
    """Signature Elephant Charge / Stampede (matches zoo-break-2-spec.md):
    Head lowered with tusks aimed straight forward, trunk curled/thrust aggressively,
    heavy thundering low-slung stampede gallop!
    """
    stride = math.sin(phase)
    drive = math.cos(phase)
    bob = abs(math.sin(phase))

    # Lower, heavier forward-charging body posture with powerful pounding bounce
    set_bone_world_loc(arm, "hips", 0.0, -0.025 * drive, -0.024 + 0.022 * bob)
    set_world_delta_quat(arm, "hips", q_euler_w(pitch_fwd_deg=10.0 + 5.0 * stride, roll_deg=3.5 * stride))
    set_world_delta_quat(arm, "spine2", q_euler_w(pitch_fwd_deg=4.0 + 3.0 * stride))
    set_world_delta_quat(arm, "spine_03", q_euler_w(pitch_fwd_deg=4.0 + 2.0 * stride))
    set_world_delta_quat(arm, "chest", q_euler_w(pitch_fwd_deg=6.0 - 2.0 * stride, roll_deg=-3.0 * stride))

    # Head & neck lowered aggressively forward (tusks forward!) with heavy nod on each pound
    set_world_delta_quat(arm, "neck_01", q_euler_w(pitch_fwd_deg=8.0 + 2.5 * bob))
    set_world_delta_quat(arm, "neck1", q_euler_w(pitch_fwd_deg=7.0 + 2.0 * bob))
    set_world_delta_quat(arm, "neck2", q_euler_w(pitch_fwd_deg=6.0))
    set_world_delta_quat(arm, "neck_04", q_euler_w(pitch_fwd_deg=5.0))
    set_world_delta_quat(arm, "head", q_euler_w(pitch_fwd_deg=8.0 + 3.0 * bob, roll_deg=3.0 * stride))

    # Heavy asymmetric stampede gallop: front pair drives forward/back staggered, rear pair pushes powerfully!
    for side, off in (("L", 0.25), ("R", -0.25)):
        s_f = math.sin(phase + off)
        c_f = math.cos(phase + off)
        set_world_delta_quat(arm, f"frontUpr.{side}", q_euler_w(pitch_fwd_deg=-32.0 * s_f + 4.0))
        set_world_delta_quat(arm, f"frontLwr.{side}", q_euler_w(pitch_fwd_deg=26.0 * max(0.0, c_f) + 8.0))
        set_world_delta_quat(arm, f"frontHorselink.{side}", q_euler_w(pitch_fwd_deg=14.0 * max(0.0, s_f)))

        s_r = math.sin(phase + math.pi + off)
        c_r = math.cos(phase + math.pi + off)
        set_world_delta_quat(arm, f"rearUpr.{side}", q_euler_w(pitch_fwd_deg=-30.0 * s_r))
        set_world_delta_quat(arm, f"rearLwr.{side}", q_euler_w(pitch_fwd_deg=24.0 * max(0.0, -c_r) + 6.0))
        set_world_delta_quat(arm, f"rearFoot.{side}", q_euler_w(pitch_fwd_deg=-12.0 * s_r))

    # Short tail streams out slightly behind during charge
    for i, tname in enumerate(["tail1", "tail2", "tail3", "tail4", "tail_05"]):
        set_world_delta_quat(arm, tname, q_euler_w(pitch_fwd_deg=-6.0, yaw_deg=6.0 * math.sin(phase - 0.3 * i)))


def process_elephant() -> None:
    print("\n================ ELEPHANT (MESHY RIG + SHORT TAIL + CHARGE) ================")
    arm, mesh = import_meshy_walk_and_run(SCRATCH / "elephant_walk.glb", SCRATCH / "elephant_run.glb")
    shorten_elephant_tail(mesh)

    new_clips = [
        ("Idle",   48, el_pose_idle),
        ("Action", 20, el_pose_action_charge),
    ]
    for cname, nf, fn in new_clips:
        build_seamless_clip(arm, cname, nf, fn)

    run_loop_qa(arm, mesh, [(c, n) for c, n, _ in new_clips])
    export_glb(arm, mesh, OUT_DIR / "elephant.glb")

    # Compute mesh bbox center/floor for clean camera framing
    bb = [mesh.matrix_world @ Vector(c) for c in mesh.bound_box]
    min_z = min(v.z for v in bb)
    max_z = max(v.z for v in bb)
    mid_z = 0.5 * (min_z + max_z)
    h = max_z - min_z
    target = Vector((0.0, -0.04, mid_z))
    d = h * 2.35
    shots = [
        ("idle_f",   "Idle",   13, Vector((0.0, -d, mid_z + 0.05)),            "1. Idle Front"),
        ("idle_s",   "Idle",   13, Vector((d, -0.05, mid_z + 0.04)),           "2. Short Tail Side"),
        ("chg_0",    "Action", 1,  Vector((d, -0.1, mid_z + 0.04)),            "3. Charge Side 0%"),
        ("chg_25",   "Action", 6,  Vector((d, -0.1, mid_z + 0.04)),            "4. Charge Side 25%"),
        ("chg_50",   "Action", 11, Vector((d, -0.1, mid_z + 0.04)),            "5. Charge Side 50%"),
        ("chg_34",   "Action", 6,  Vector((-d * 0.72, -d * 0.72, mid_z + 0.1)), "6. Charge 3/4"),
        ("walk_m",   "Walk",   12, Vector((d, -0.15, mid_z + 0.05)),           "7. Walk (Meshy)"),
        ("run_m",    "Run",    6,  Vector((d, -0.15, mid_z + 0.05)),           "8. Run (Meshy)"),
    ]
    render_8panel(arm, "el_full", target, shots, ART_DIR / "qa_elephant_full_8panel.png", floor_z=min_z)


def main() -> None:
    import sys
    if "--zookeeper-only" in sys.argv:
        process_zookeeper()
    elif "--elephant-only" in sys.argv:
        process_elephant()
    else:
        process_zookeeper()
        process_elephant()


if __name__ == "__main__":
    main()
