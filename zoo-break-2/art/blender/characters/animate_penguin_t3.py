"""Rig and animate Meshy T3 Penguin (`penguin_t3.glb`) in headless Blender.

Meshy's check_rigging declines birds (`unsupported_body_type`), so we build a clean,
rock-solid 8-bone stylized Penguin rig with:
  - 100% Rigid Head Lock (zero eye/beak bulging!)
  - Smooth flipper hinges (Flipper_L / Flipper_R)
  - Clean webbed-foot waddle hinges (Foot_L / Foot_R)
  - Seamless 60 fps clips: Idle, Walk (waddle), Run (flappy scamper), Swim (for the pond)
  - Action: belly slide, from standing to standing
"""

import math
import pathlib
import bpy
import numpy as np
from mathutils import Quaternion, Vector

import sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import zb2_paths as paths
from bpy_compat import action_fcurves
from limb_ik import step, turn

SCRATCH = paths.RAW
IN_GLB = SCRATCH / "penguin_t3.glb"
OUT_GLB = paths.CHARACTERS / "penguin.glb"
H = 0.78  # his height in this file
FPS = 60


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


def normalize_penguin(in_path: pathlib.Path, target_height: float = 0.78) -> bpy.types.Object:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS
    bpy.ops.import_scene.gltf(filepath=str(in_path))
    obj = max([o for o in bpy.data.objects if o.type == "MESH"], key=lambda o: len(o.data.vertices))
    for o in list(bpy.data.objects):
        if o != obj:
            bpy.data.objects.remove(o, do_unlink=True)
    obj.name = "penguin_mesh"

    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Normalize height to target_height, center X/Y, ground feet at Z=0
    verts = [v.co for v in obj.data.vertices]
    min_z, max_z = min(v.z for v in verts), max(v.z for v in verts)
    cx = 0.5 * (min(v.x for v in verts) + max(v.x for v in verts))
    cy = 0.5 * (min(v.y for v in verts) + max(v.y for v in verts))
    scale = target_height / max(max_z - min_z, 1e-4)
    for v in obj.data.vertices:
        v.co.x = (v.co.x - cx) * scale
        v.co.y = (v.co.y - cy) * scale
        v.co.z = (v.co.z - min_z) * scale
    obj.data.update()

    # Weld UV-seam doubles gently (preserving loop UVs) and set soft painterly roughness
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=0.0004)
    bpy.ops.object.mode_set(mode="OBJECT")

    for mat in obj.data.materials:
        if mat and mat.use_nodes:
            for n in mat.node_tree.nodes:
                if n.type == "BSDF_PRINCIPLED":
                    n.inputs["Roughness"].default_value = 0.72
    return obj


def build_penguin_rig(obj: bpy.types.Object) -> bpy.types.Object:
    h = max(v.co.z for v in obj.data.vertices)
    arm_data = bpy.data.armatures.new("PenguinRig")
    arm = bpy.data.objects.new("PenguinRig", arm_data)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")

    specs = [
        ("Root",      (0.0, 0.0, 0.0),          (0.0, 0.0, h * 0.14),    None),
        ("Body",      (0.0, 0.0, h * 0.14),     (0.0, 0.0, h * 0.60),    "Root"),
        ("Head",      (0.0, -0.01, h * 0.64),   (0.0, -0.01, h * 0.96),  "Body"),
        ("Flipper_L", (h * 0.22, 0.0, h * 0.56),(h * 0.42, 0.0, h * 0.34), "Body"),
        ("Flipper_R", (-h * 0.22, 0.0, h * 0.56),(-h * 0.42, 0.0, h * 0.34), "Body"),
        ("Foot_L",    (h * 0.12, 0.0, h * 0.09),(h * 0.13, -h * 0.12, h * 0.02), "Root"),
        ("Foot_R",    (-h * 0.12, 0.0, h * 0.09),(-h * 0.13, -h * 0.12, h * 0.02), "Root"),
    ]
    eb = arm_data.edit_bones
    created = {}
    for bname, hd, tl, par in specs:
        b = eb.new(bname)
        b.head = Vector(hd)
        b.tail = Vector(tl)
        if par:
            b.parent = created[par]
        created[bname] = b
    bpy.ops.object.mode_set(mode="OBJECT")

    # Parent mesh with explicit clean analytic vertex weights (zero bleed, 100% rigid head!)
    obj.parent = arm
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm
    vgs = {bname: obj.vertex_groups.new(name=bname) for bname, *_ in specs}

    for v in obj.data.vertices:
        x, y, z = v.co.x, v.co.y, v.co.z
        # 1. Rigid Head Lock (above neck line z >= 0.66*h)
        if z >= h * 0.66:
            vgs["Head"].add([v.index], 1.0, "REPLACE")
        elif z >= h * 0.60 and abs(x) < h * 0.24:
            t = (z - h * 0.60) / (h * 0.06)
            vgs["Head"].add([v.index], t, "REPLACE")
            vgs["Body"].add([v.index], 1.0 - t, "REPLACE")
        # 2. Flippers ONLY outside plump oval torso contour (including lower flipper tips down to z=0.20*h!)
        elif h * 0.20 <= z <= h * 0.63 and abs(x) > h * (0.285 + 0.08 * max(0.0, 0.48 - z / h)):
            fname = "Flipper_L" if x > 0 else "Flipper_R"
            edge_x = h * (0.285 + 0.08 * max(0.0, 0.48 - z / h))
            t = min(1.0, (abs(x) - edge_x) / (h * 0.040))
            vgs[fname].add([v.index], t, "REPLACE")
            if t < 1.0:
                vgs["Body"].add([v.index], 1.0 - t, "REPLACE")
        # 3. Webbed feet, easing into the skin above them so nothing tears when he steps.
        elif z < h * 0.24 and y < h * 0.11:
            up = min(1.0, max(0.0, (z / h - 0.065) / 0.175))
            hold = 1.0 - up * up * (3 - 2 * up)
            hold *= min(1.0, max(0.0, (h * 0.11 - y) / (h * 0.035)))
            left = min(1.0, max(0.0, 0.5 + x / (h * 0.05)))
            for name, w in (("Foot_L", hold * left), ("Foot_R", hold * (1 - left)), ("Body", 1 - hold)):
                if w > 0.001:
                    vgs[name].add([v.index], w, "REPLACE")
        # 4. Main Body (belly + back + tail stub)
        else:
            vgs["Body"].add([v.index], 1.0, "REPLACE")

    return arm


SPEED = dict(Walk=0.9, Run=3.3)  # body heights per second that the feet are made for


def put(arm, name, offset=(0.0, 0.0, 0.0), **angles) -> None:
    """Move and turn one bone. +pitch bows forward, +roll leans to his left, +yaw turns to his left."""
    set_bone_world_loc(arm, name, *offset)
    set_world_delta_quat(arm, name, turn(**angles).to_quaternion())


def flippers(arm, out_l, out_r, back_l=0.0, back_r=0.0) -> None:
    """`out` lifts a flipper away from his side, `back` swings it behind him."""
    put(arm, "Flipper_L", pitch=back_l, roll=-out_l)
    put(arm, "Flipper_R", pitch=back_r, roll=out_r)


def feet(arm, t, seconds, speed, duty, lift, toe) -> None:
    """Each foot stays planted while it is down, then swings forward with its toes up."""
    for name, at in (("Foot_L", 0.0), ("Foot_R", 0.5)):
        forward, up, planted, swing = step(t - at, duty, speed * seconds * duty, lift)
        if swing is None:
            tip = toe * max(0.0, planted - 0.6) / 0.4
        else:
            tip = toe * (1 - swing) ** 2 - toe * 0.9 * math.sin(math.pi * swing) * swing
        up += 0.25 * math.sin(math.radians(max(0.0, tip)))  # the heel lifts, the toes stay down
        put(arm, name, (0.0, -forward * H, up * H), pitch=tip)


def pose_idle(arm: bpy.types.Object, t: float) -> None:
    """Breathes, rocks a little and glances about."""
    a = math.tau * t
    breath, sway = math.sin(2 * a), math.sin(a)
    put(arm, "Body", (0.006 * H * sway, 0.0, 0.0), pitch=1.2 * breath, roll=2.0 * sway)
    put(arm, "Head", pitch=-1.5 * breath, roll=-3.0 * sway, yaw=16.0 * math.sin(a + 0.6))
    flippers(arm, 5 + 3 * breath, 5 + 3 * breath)


def pose_walk(arm: bpy.types.Object, t: float) -> None:
    """Waddle: tips over the planted foot while the other swings past, flippers out for balance."""
    a = math.tau * t
    over = math.cos(a - math.tau * 0.3)  # +1 over his left foot
    reach = math.cos(a)                  # +1 left foot in front
    put(arm, "Body", (0.035 * H * over, 0.0, 0.010 * H * math.cos(2 * a - math.tau * 0.6)),
        pitch=3, roll=11 * over, yaw=-13 * reach)
    put(arm, "Head", pitch=-2, roll=-8 * over, yaw=10 * reach)
    flippers(arm, 22 - 9 * over, 22 + 9 * over, 10 * reach, -10 * reach)
    feet(arm, t, 32 / FPS, SPEED["Walk"], 0.60, 0.055, 26)


def pose_run(arm: bpy.types.Object, t: float) -> None:
    """Panicky scamper: leaning forward, little hops, flippers flapping."""
    a = math.tau * t
    over = math.cos(a - math.tau * 0.15)
    hop = 0.5 - 0.5 * math.cos(2 * (a - math.tau * 0.15))
    put(arm, "Body", (0.018 * H * over, 0.0, (0.045 * hop - 0.005) * H), pitch=17 - 3 * hop, roll=7 * over, yaw=-11 * math.cos(a))
    put(arm, "Head", pitch=-13 + 3 * hop, roll=-5 * over, yaw=8 * math.cos(a))
    flap = math.cos(2 * (a - math.tau * 0.15))
    flippers(arm, 48 + 24 * flap, 48 + 24 * flap, 22, 22)
    feet(arm, t, 20 / FPS, SPEED["Run"], 0.30, 0.10, 38)


def prone(arm, amount, height, bob=0.0, roll=0.0, yaw=0.0) -> None:
    """Tip him forward onto his belly, with the middle of his body `height` above the ground."""
    pitch = 80 * amount
    middle = 0.42 * H
    a = math.radians(pitch)
    put(arm, "Root", (0.0, middle * math.sin(a), amount * (height * H - middle * math.cos(a)) + bob * H), pitch=pitch, roll=roll, yaw=yaw)


def pose_swim(arm: bpy.types.Object, t: float) -> None:
    """Floats on his belly, rowing with both flippers, feet kicking behind. The water is at 0.04 of his height."""
    a = math.tau * t
    stroke = 0.5 - 0.5 * math.cos(a)     # 0 flippers forward and out, 1 swept back to his sides
    kick = math.sin(2 * a)
    prone(arm, 1.0, 0.15, bob=0.012 * math.sin(a), roll=0.0, yaw=3 * math.sin(a))
    put(arm, "Body", pitch=-5 - 4 * math.sin(a), roll=3 * math.sin(a))
    put(arm, "Head", pitch=-55 + 4 * math.sin(a))
    flippers(arm, 88 - 62 * stroke, 88 - 62 * stroke, 18 * math.sin(a), 18 * math.sin(a))
    put(arm, "Foot_L", pitch=42 + 24 * kick)
    put(arm, "Foot_R", pitch=42 - 24 * kick)


def pose_belly_slide(arm: bpy.types.Object, t: float) -> None:
    """Dives onto his belly, glides with flippers swept back, and pops up again."""
    ease = lambda x: (lambda u: u * u * (3 - 2 * u))(min(1.0, max(0.0, x)))
    down = ease(t / 0.17) * (1 - ease((t - 0.76) / 0.24))
    carve = math.sin(math.tau * t)
    prone(arm, down, 0.26, bob=0.10 * math.sin(math.pi * min(1.0, t / 0.17)), roll=5 * carve * down)
    put(arm, "Head", pitch=-58 * down)
    flippers(arm, 6 + 26 * down, 6 + 26 * down, 20 * down, 20 * down)
    kick = math.sin(3 * math.tau * t)
    put(arm, "Foot_L", pitch=(45 + 16 * kick) * down)
    put(arm, "Foot_R", pitch=(45 - 16 * kick) * down)


def build_seamless_clip(arm: bpy.types.Object, clip_name: str, num_frames: int, pose_fn) -> None:
    action = bpy.data.actions.new(name=clip_name)
    action.use_fake_user = True
    if not arm.animation_data:
        arm.animation_data_create()
    arm.animation_data.action = action

    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"

    for f in range(1, num_frames + 2):
        phase = (f - 1) / num_frames
        for pb in arm.pose.bones:
            pb.location = (0.0, 0.0, 0.0)
            pb.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))
            pb.scale = (1.0, 1.0, 1.0)
        pose_fn(arm, phase)
        for pb in arm.pose.bones:
            pb.keyframe_insert(data_path="location", frame=f)
            pb.keyframe_insert(data_path="rotation_quaternion", frame=f)

    for fc in action_fcurves(action):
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
    obj = normalize_penguin(IN_GLB, target_height=0.78)
    arm = build_penguin_rig(obj)

    clips = [
        ("Idle",   150, pose_idle),
        ("Walk",   32, pose_walk),
        ("Run",    20, pose_run),
        ("Swim",   66, pose_swim),
        ("Action", 52, pose_belly_slide),
    ]
    for cname, nf, fn in clips:
        build_seamless_clip(arm, cname, nf, fn)

    # Loop QA
    scene = bpy.context.scene
    depsgraph = bpy.context.evaluated_depsgraph_get()
    print("\n=== LOOP QA (PENGUIN) ===")
    for cname, nf, _ in clips:
        for t in arm.animation_data.nla_tracks:
            t.mute = (t.name != cname)

        def eval_v(f):
            scene.frame_set(f)
            depsgraph.update()
            ev = obj.evaluated_get(depsgraph)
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
    obj.select_set(True)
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


if __name__ == "__main__":
    main()
