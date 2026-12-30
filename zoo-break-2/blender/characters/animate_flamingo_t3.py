"""Rig and animate Meshy T3 Flamingo (`flamingo_t3.glb`) in headless Blender.

Builds a clean, rock-solid 9-bone stylized Flamingo rig with:
  - Rotated +90° around Z so Flamingo faces -Y (Three.js +Z forward)
  - 100% Rigid Head Lock (zero eye/beak distortion)
  - Smooth S-neck bones (NeckLower -> NeckUpper -> Head)
  - Contour-matched outer wings (Wing_L / Wing_R)
  - Clean thin legs (Leg_L / Leg_R)
  - 24fps LINEAR seamless-loop clips (loop_pose_err = 0.00000):
      * Idle:   Graceful breathing, gentle S-neck sway & head tilt
      * Walk:   Dainty high-stepping flamingo strut
      * Action: Cheer! Happy wing-flutter, bouncy hops & excited head nods
"""

import math
import pathlib
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

SCRATCH = pathlib.Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox"
    "/f9e57fad-2762-4abb-a49f-e63f5f1783de/scratch/meshy_raw_rigs"
)
ART_DIR = pathlib.Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox"
    "/f9e57fad-2762-4abb-a49f-e63f5f1783de"
)
IN_GLB = SCRATCH / "flamingo_t3.glb"
OUT_GLB = pathlib.Path(
    "/home/antigravity/jasonsross/jsr-games/zoo-break-2/public/models/characters/flamingo.glb"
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


def normalize_flamingo(in_path: pathlib.Path, target_height: float = 1.15) -> bpy.types.Object:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 24
    bpy.ops.import_scene.gltf(filepath=str(in_path))
    obj = max([o for o in bpy.data.objects if o.type == "MESH"], key=lambda o: len(o.data.vertices))
    for o in list(bpy.data.objects):
        if o != obj:
            bpy.data.objects.remove(o, do_unlink=True)
    obj.name = "flamingo_mesh"

    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Rotate +90° around Z so Flamingo faces -Y (Three.js +Z forward!)
    rot = Matrix.Rotation(math.pi / 2.0, 4, "Z")
    for v in obj.data.vertices:
        v.co = rot @ v.co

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


def build_flamingo_rig(obj: bpy.types.Object) -> bpy.types.Object:
    h = max(v.co.z for v in obj.data.vertices)
    arm_data = bpy.data.armatures.new("FlamingoRig")
    arm = bpy.data.objects.new("FlamingoRig", arm_data)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")

    specs = [
        ("Root",      (0.0, 0.0, 0.0),              (0.0, 0.0, h * 0.14),          None),
        ("Body",      (0.0, 0.02, h * 0.34),        (0.0, -0.04, h * 0.48),        "Root"),
        ("NeckLower", (0.0, -h * 0.12, h * 0.46),   (0.0, -h * 0.16, h * 0.66),    "Body"),
        ("NeckUpper", (0.0, -h * 0.16, h * 0.66),   (0.0, -h * 0.06, h * 0.80),    "NeckLower"),
        ("Head",      (0.0, -h * 0.06, h * 0.80),   (0.0, -h * 0.18, h * 0.90),    "NeckUpper"),
        ("Wing_L",    (h * 0.10, 0.02, h * 0.46),   (h * 0.16, h * 0.18, h * 0.38),"Body"),
        ("Wing_R",    (-h * 0.10, 0.02, h * 0.46),  (-h * 0.16, h * 0.18, h * 0.38),"Body"),
        ("Leg_L",     (h * 0.055, 0.0, h * 0.34),   (h * 0.055, 0.0, h * 0.02),    "Root"),
        ("Leg_R",     (-h * 0.055, 0.0, h * 0.34),  (-h * 0.055, 0.0, h * 0.02),   "Root"),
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

    obj.parent = arm
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm
    vgs = {bname: obj.vertex_groups.new(name=bname) for bname, *_ in specs}

    for v in obj.data.vertices:
        x, y, z = v.co.x, v.co.y, v.co.z
        # 1. Rigid Head Lock (z >= 0.77*h)
        if z >= h * 0.77:
            vgs["Head"].add([v.index], 1.0, "REPLACE")
        # 2. Upper neck (0.64*h .. 0.77*h)
        elif z >= h * 0.64:
            t = (z - h * 0.64) / (h * 0.13)
            vgs["NeckUpper"].add([v.index], 1.0 - 0.5 * t, "REPLACE")
            vgs["Head"].add([v.index], 0.5 * t, "REPLACE")
        # 3. Lower neck (0.48*h .. 0.64*h)
        elif z >= h * 0.52 and y < -h * 0.02:
            t = (z - h * 0.52) / (h * 0.12)
            vgs["NeckLower"].add([v.index], 1.0 - t, "REPLACE")
            vgs["NeckUpper"].add([v.index], t, "REPLACE")
        # 4. Legs ONLY (z < 0.33*h and strictly under torso y < 0.12*h so tail feathers stay on Body!)
        elif z < h * 0.33 and y < h * 0.12:
            lname = "Leg_L" if x >= 0 else "Leg_R"
            if z < h * 0.28:
                vgs[lname].add([v.index], 1.0, "REPLACE")
            else:
                t = (h * 0.33 - z) / (h * 0.05)
                vgs[lname].add([v.index], t, "REPLACE")
                vgs["Body"].add([v.index], 1.0 - t, "REPLACE")
        # 5. Outer folded wings (|x| > 0.105*h, z in [0.34*h, 0.56*h], y > -0.06*h)
        elif abs(x) > h * 0.105 and h * 0.34 <= z <= h * 0.56 and y > -h * 0.06:
            wname = "Wing_L" if x > 0 else "Wing_R"
            t = min(1.0, (abs(x) - h * 0.105) / (h * 0.035))
            vgs[wname].add([v.index], t, "REPLACE")
            if t < 1.0:
                vgs["Body"].add([v.index], 1.0 - t, "REPLACE")
        # 6. Main Body
        else:
            vgs["Body"].add([v.index], 1.0, "REPLACE")

    return arm


def pose_idle(arm: bpy.types.Object, phase: float) -> None:
    breath = math.sin(phase)
    sway = math.sin(phase)
    set_bone_world_loc(arm, "Body", 0.0, 0.0, 0.008 * breath)
    set_world_delta_quat(arm, "Body", q_euler_w(pitch_fwd_deg=1.5 * breath, roll_deg=1.5 * sway))
    set_world_delta_quat(arm, "NeckLower", q_euler_w(pitch_fwd_deg=4.0 * breath, yaw_deg=4.0 * sway))
    set_world_delta_quat(arm, "NeckUpper", q_euler_w(pitch_fwd_deg=-3.0 * breath, yaw_deg=5.0 * sway))
    set_world_delta_quat(arm, "Head", q_euler_w(pitch_fwd_deg=3.0 * breath, roll_deg=4.0 * sway, yaw_deg=8.0 * sway))
    set_world_delta_quat(arm, "Wing_L", q_euler_w(roll_deg=3.0 * breath))
    set_world_delta_quat(arm, "Wing_R", q_euler_w(roll_deg=-3.0 * breath))


def pose_walk(arm: bpy.types.Object, phase: float) -> None:
    """Dainty high-stepping flamingo strut."""
    s = math.sin(phase)
    c = math.cos(phase)
    bob = abs(math.sin(phase))
    set_bone_world_loc(arm, "Body", 0.015 * s, 0.0, 0.016 * bob)
    set_world_delta_quat(arm, "Body", q_euler_w(pitch_fwd_deg=3.0 + 2.0 * bob, roll_deg=4.0 * s, yaw_deg=-4.0 * s))
    set_world_delta_quat(arm, "NeckLower", q_euler_w(pitch_fwd_deg=6.0 * bob))
    set_world_delta_quat(arm, "Head", q_euler_w(pitch_fwd_deg=-6.0 * bob))
    set_world_delta_quat(arm, "Leg_L", q_euler_w(pitch_fwd_deg=-24.0 * s))
    set_world_delta_quat(arm, "Leg_R", q_euler_w(pitch_fwd_deg=24.0 * s))
    set_bone_world_loc(arm, "Leg_L", 0.0, 0.0, 0.04 * max(0.0, c))
    set_bone_world_loc(arm, "Leg_R", 0.0, 0.0, 0.04 * max(0.0, -c))


def pose_action_cheer(arm: bpy.types.Object, phase: float) -> None:
    """Joyful Flamingo Cheer! Bouncy celebratory hops, flapping pink wings, happy head nods."""
    hop = max(0.0, math.sin(2.0 * phase))
    flap = math.sin(4.0 * phase)
    sway = math.sin(phase)

    set_bone_world_loc(arm, "Root", 0.0, 0.0, 0.065 * hop)
    set_world_delta_quat(arm, "Body", q_euler_w(pitch_fwd_deg=-5.0 * hop, roll_deg=6.0 * sway, yaw_deg=8.0 * sway))
    set_world_delta_quat(arm, "NeckLower", q_euler_w(pitch_fwd_deg=-8.0 * hop + 4.0 * flap, yaw_deg=6.0 * sway))
    set_world_delta_quat(arm, "NeckUpper", q_euler_w(pitch_fwd_deg=8.0 * hop - 4.0 * flap))
    set_world_delta_quat(arm, "Head", q_euler_w(pitch_fwd_deg=-10.0 * hop, roll_deg=8.0 * sway))

    # Excited wing-flutter outward!
    set_world_delta_quat(arm, "Wing_L", q_euler_w(pitch_fwd_deg=-6.0, roll_deg=26.0 + 18.0 * flap, yaw_deg=14.0))
    set_world_delta_quat(arm, "Wing_R", q_euler_w(pitch_fwd_deg=-6.0, roll_deg=-26.0 - 18.0 * flap, yaw_deg=-14.0))

    # Happy dainty leg kick during hop
    set_world_delta_quat(arm, "Leg_L", q_euler_w(pitch_fwd_deg=12.0 * hop))
    set_world_delta_quat(arm, "Leg_R", q_euler_w(pitch_fwd_deg=-14.0 * hop))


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
    obj = normalize_flamingo(IN_GLB, target_height=1.15)
    arm = build_flamingo_rig(obj)

    clips = [("Idle", 48, pose_idle), ("Walk", 32, pose_walk), ("Action", 36, pose_action_cheer)]
    for cname, nf, fn in clips:
        build_seamless_clip(arm, cname, nf, fn)

    scene = bpy.context.scene
    depsgraph = bpy.context.evaluated_depsgraph_get()
    print("\n=== LOOP QA (FLAMINGO) ===")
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

    # 8-panel QA Contact Sheet
    scene.render.engine = "CYCLES"; scene.cycles.device = "CPU"; scene.cycles.samples = 10; scene.cycles.use_denoising = False
    scene.render.resolution_x = 400; scene.render.resolution_y = 450; scene.view_settings.view_transform = "AgX"
    world = bpy.data.worlds.new("W"); scene.world = world; world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.93, 0.90, 0.85, 1.0)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.88
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=1.0, depth=0.01, location=(0, 0, -0.005))
    floor = bpy.context.active_object
    fmat = bpy.data.materials.new("Floor"); fmat.use_nodes = True
    fmat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.78, 0.74, 0.66, 1.0)
    floor.data.materials.append(fmat)

    for lname, loc, rot_deg, energy in [
        ("Key", (-1.5, -2.2, 2.6), (55, 0, -32), 210),
        ("Fill", (1.9, -1.5, 1.6), (70, 0, 38), 115),
        ("Rim", (0.0, 2.2, 2.1), (120, 0, 0), 130),
    ]:
        ld = bpy.data.lights.new(lname, type="AREA"); ld.energy = energy; ld.size = 2.4
        lo = bpy.data.objects.new(lname, ld); lo.location = loc
        lo.rotation_euler = tuple(math.radians(a) for a in rot_deg)
        scene.collection.objects.link(lo)

    cd = bpy.data.cameras.new("Cam"); cd.lens = 50
    cam = bpy.data.objects.new("Cam", cd); scene.collection.objects.link(cam); scene.camera = cam
    target = Vector((0.0, 0.0, 0.56))
    d = 2.45
    shots = [
        ("idle_f",  "Idle",   13, Vector((0.0, -d, 0.62)),              "1. Idle Front"),
        ("idle_34", "Idle",   13, Vector((-d * 0.70, -d * 0.70, 0.68)), "2. Idle 3/4"),
        ("walk_s",  "Walk",   9,  Vector((d, -0.1, 0.60)),              "3. Walk Side"),
        ("walk_34", "Walk",   9,  Vector((-d * 0.70, -d * 0.70, 0.68)), "4. Walk 3/4"),
        ("chr_f",   "Action", 6,  Vector((0.0, -d, 0.65)),              "5. Cheer Front"),
        ("chr_34",  "Action", 6,  Vector((-d * 0.70, -d * 0.70, 0.70)), "6. Cheer 3/4"),
        ("chr_s",   "Action", 12, Vector((d, -0.1, 0.65)),              "7. Cheer Side"),
        ("chr_r",   "Action", 24, Vector((d * 0.70, -d * 0.70, 0.68)),  "8. Cheer 3/4 R"),
    ]
    for sname, clip, frame, cpos, _ in shots:
        for t in arm.animation_data.nla_tracks:
            t.mute = (t.name != clip)
        scene.frame_set(frame)
        cam.location = cpos
        cam.rotation_euler = (target - cpos).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str(SCRATCH / f"qa_fl_{sname}.png")
        bpy.ops.render.render(write_still=True)

    from PIL import Image, ImageDraw
    grid = Image.new("RGB", (1612, 908), (45, 45, 50))
    draw = ImageDraw.Draw(grid)
    for idx, (sname, _, _, _, lbl) in enumerate(shots):
        col, row = idx % 4, idx // 4
        gx, gy = col * 404, row * 454
        grid.paste(Image.open(SCRATCH / f"qa_fl_{sname}.png").convert("RGB"), (gx, gy))
        draw.rectangle([gx + 6, gy + 6, gx + 195, gy + 30], fill=(24, 24, 28))
        draw.text((gx + 14, gy + 12), lbl, fill=(248, 242, 220))
    out = ART_DIR / "qa_flamingo_full_8panel.png"
    grid.save(out)
    print("Saved 8-panel QA Contact Sheet:", out)


if __name__ == "__main__":
    main()
