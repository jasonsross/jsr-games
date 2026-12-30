"""Rig and animate Meshy T3 Penguin (`penguin_t3.glb`) in headless Blender.

Meshy's check_rigging declines birds (`unsupported_body_type`), so we build a clean,
rock-solid 8-bone stylized Penguin rig with:
  - 100% Rigid Head Lock (zero eye/beak bulging!)
  - Smooth flipper hinges (Flipper_L / Flipper_R)
  - Clean webbed-foot waddle hinges (Foot_L / Foot_R)
  - 24fps LINEAR seamless-loop clips (loop_pose_err = 0.00000):
      * Idle:   Cute penguin breathing, subtle flipper rest & curious head glance
      * Walk:   Classic side-to-side penguin waddle with alternating feet & balancing flippers
      * Run:    Energetic fast penguin scamper with forward lean & flapping flippers
      * Action: Signature Belly Slide! Dives smoothly onto belly with flippers swept back & feet kicking!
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
IN_GLB = SCRATCH / "penguin_t3.glb"
OUT_GLB = pathlib.Path(
    "/home/antigravity/jasonsross/jsr-games/zoo-break-2/public/models/characters/penguin.glb"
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


def normalize_penguin(in_path: pathlib.Path, target_height: float = 0.78) -> bpy.types.Object:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 24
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
        # 3. Webbed Feet ONLY (front/bottom feet, excluding rear tail stub y > 0.07*h)
        elif z < h * 0.088 and y < h * 0.075:
            fname = "Foot_L" if x >= 0 else "Foot_R"
            if z < h * 0.062:
                vgs[fname].add([v.index], 1.0, "REPLACE")
            else:
                t = (h * 0.088 - z) / (h * 0.026)
                vgs[fname].add([v.index], t, "REPLACE")
                vgs["Body"].add([v.index], 1.0 - t, "REPLACE")
        # 4. Main Body (belly + back + tail stub)
        else:
            vgs["Body"].add([v.index], 1.0, "REPLACE")

    return arm


def pose_idle(arm: bpy.types.Object, phase: float) -> None:
    breath = math.sin(phase)
    sway = math.sin(phase)
    set_bone_world_loc(arm, "Body", 0.0, 0.0, 0.004 * breath)
    set_world_delta_quat(arm, "Body", q_euler_w(pitch_fwd_deg=1.5 * breath, roll_deg=2.2 * sway))
    set_world_delta_quat(arm, "Head", q_euler_w(pitch_fwd_deg=-2.0 * breath, roll_deg=4.0 * sway, yaw_deg=12.0 * sway))
    # Gentle relaxed flipper breathing
    set_world_delta_quat(arm, "Flipper_L", q_euler_w(pitch_fwd_deg=3.0 * breath, roll_deg=-4.0 - 3.0 * breath))
    set_world_delta_quat(arm, "Flipper_R", q_euler_w(pitch_fwd_deg=3.0 * breath, roll_deg=4.0 + 3.0 * breath))


def pose_walk(arm: bpy.types.Object, phase: float) -> None:
    """Classic adorable penguin side-to-side waddle!"""
    s = math.sin(phase)
    c = math.cos(phase)
    bob = abs(math.sin(phase))

    set_bone_world_loc(arm, "Body", 0.022 * s, 0.0, 0.014 * bob)
    set_world_delta_quat(arm, "Body", q_euler_w(pitch_fwd_deg=5.0 + 2.0 * bob, roll_deg=11.0 * s, yaw_deg=-9.0 * s))
    set_world_delta_quat(arm, "Head", q_euler_w(pitch_fwd_deg=-3.0, roll_deg=-5.0 * s, yaw_deg=5.0 * s))

    # Flippers balance outward & swing gently opposite the waddle
    set_world_delta_quat(arm, "Flipper_L", q_euler_w(pitch_fwd_deg=-10.0 * s, roll_deg=12.0 + 6.0 * s))
    set_world_delta_quat(arm, "Flipper_R", q_euler_w(pitch_fwd_deg=10.0 * s, roll_deg=-12.0 + 6.0 * s))

    # Alternating webbed feet step forward & lift cleanly
    l_lift = max(0.0, c)
    r_lift = max(0.0, -c)
    set_bone_world_loc(arm, "Foot_L", 0.0, -0.045 * s, 0.028 * l_lift)
    set_bone_world_loc(arm, "Foot_R", 0.0, 0.045 * s, 0.028 * r_lift)
    set_world_delta_quat(arm, "Foot_L", q_euler_w(pitch_fwd_deg=-18.0 * l_lift))
    set_world_delta_quat(arm, "Foot_R", q_euler_w(pitch_fwd_deg=-18.0 * r_lift))


def pose_run(arm: bpy.types.Object, phase: float) -> None:
    """Fast energetic penguin scamper with forward lean & happy flapping flippers!"""
    s = math.sin(phase)
    c = math.cos(phase)
    bob = abs(math.sin(phase))

    set_bone_world_loc(arm, "Body", 0.026 * s, 0.0, 0.028 * bob)
    set_world_delta_quat(arm, "Body", q_euler_w(pitch_fwd_deg=16.0 + 4.0 * bob, roll_deg=14.0 * s, yaw_deg=-11.0 * s))
    set_world_delta_quat(arm, "Head", q_euler_w(pitch_fwd_deg=-10.0, roll_deg=-6.0 * s, yaw_deg=6.0 * s))

    # Flippers flap excitedly out & back
    flap = math.sin(2.0 * phase)
    set_world_delta_quat(arm, "Flipper_L", q_euler_w(pitch_fwd_deg=14.0 - 12.0 * s, roll_deg=26.0 + 18.0 * flap))
    set_world_delta_quat(arm, "Flipper_R", q_euler_w(pitch_fwd_deg=14.0 + 12.0 * s, roll_deg=-26.0 - 18.0 * flap))

    l_lift = max(0.0, c)
    r_lift = max(0.0, -c)
    set_bone_world_loc(arm, "Foot_L", 0.0, -0.065 * s, 0.042 * l_lift)
    set_bone_world_loc(arm, "Foot_R", 0.0, 0.065 * s, 0.042 * r_lift)
    set_world_delta_quat(arm, "Foot_L", q_euler_w(pitch_fwd_deg=-26.0 * l_lift))
    set_world_delta_quat(arm, "Foot_R", q_euler_w(pitch_fwd_deg=-26.0 * r_lift))


def pose_action_belly_slide(arm: bpy.types.Object, phase: float) -> None:
    """Signature Penguin Belly Slide!
    Horizontal belly-glide posture (pitched ~78° forward close to the ground),
    head lifted joyfully looking forward, flippers swept back like wings, webbed feet paddling!
    """
    kick = math.sin(2.0 * phase)
    carve = math.sin(phase)

    # Drop whole root low to ground & pitch horizontal onto belly!
    set_bone_world_loc(arm, "Root", 0.015 * carve, 0.0, 0.14 + 0.012 * abs(kick))
    set_world_delta_quat(arm, "Root", q_euler_w(pitch_fwd_deg=76.0, roll_deg=7.0 * carve, yaw_deg=4.0 * carve))
    # Lift head upward so penguin looks straight ahead while sliding!
    set_world_delta_quat(arm, "Head", q_euler_w(pitch_fwd_deg=-58.0, roll_deg=-4.0 * carve))

    # Flippers swept smoothly back & slightly out like hydroplane wings
    set_world_delta_quat(arm, "Flipper_L", q_euler_w(pitch_fwd_deg=24.0, roll_deg=22.0 + 6.0 * carve))
    set_world_delta_quat(arm, "Flipper_R", q_euler_w(pitch_fwd_deg=24.0, roll_deg=-22.0 + 6.0 * carve))

    # Webbed feet paddle playfully behind!
    set_world_delta_quat(arm, "Foot_L", q_euler_w(pitch_fwd_deg=35.0 + 22.0 * kick))
    set_world_delta_quat(arm, "Foot_R", q_euler_w(pitch_fwd_deg=35.0 - 22.0 * kick))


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
    obj = normalize_penguin(IN_GLB, target_height=0.78)
    arm = build_penguin_rig(obj)

    clips = [
        ("Idle",   48, pose_idle),
        ("Walk",   28, pose_walk),
        ("Run",    20, pose_run),
        ("Action", 24, pose_action_belly_slide),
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

    # Render 8-panel QA Contact Sheet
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

    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=0.95, depth=0.01, location=(0, 0, -0.005))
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

    target = Vector((0.0, 0.0, 0.36))
    d = 1.85
    shots = [
        ("idle_f",  "Idle",   13, Vector((0.0, -d, 0.42)),             "1. Idle Front"),
        ("walk_l",  "Walk",   8,  Vector((0.0, -d, 0.42)),             "2. Walk Waddle L"),
        ("walk_r",  "Walk",   22, Vector((-d * 0.65, -d * 0.75, 0.48)),"3. Walk Waddle 3/4"),
        ("run_s",   "Run",    6,  Vector((d, -0.1, 0.40)),             "4. Run Scamper Side"),
        ("run_34",  "Run",    11, Vector((-d * 0.70, -d * 0.70, 0.48)),"5. Run Flap 3/4"),
        ("slide_s", "Action", 7,  Vector((d, -0.1, 0.30)),             "6. Belly Slide Side"),
        ("slide_f", "Action", 7,  Vector((0.0, -d, 0.34)),             "7. Belly Slide Front"),
        ("slide34", "Action", 13, Vector((-d * 0.72, -d * 0.72, 0.36)),"8. Belly Slide 3/4"),
    ]
    for sname, clip, frame, cpos, _ in shots:
        for t in arm.animation_data.nla_tracks:
            t.mute = (t.name != clip)
        scene.frame_set(frame)
        cam.location = cpos
        cam.rotation_euler = (target - cpos).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str(SCRATCH / f"qa_pg_{sname}.png")
        bpy.ops.render.render(write_still=True)

    from PIL import Image, ImageDraw
    grid = Image.new("RGB", (1612, 908), (45, 45, 50))
    draw = ImageDraw.Draw(grid)
    for idx, (sname, _, _, _, lbl) in enumerate(shots):
        col, row = idx % 4, idx // 4
        gx, gy = col * 404, row * 454
        im = Image.open(SCRATCH / f"qa_pg_{sname}.png").convert("RGB")
        grid.paste(im, (gx, gy))
        draw.rectangle([gx + 6, gy + 6, gx + 205, gy + 30], fill=(24, 24, 28))
        draw.text((gx + 14, gy + 12), lbl, fill=(248, 242, 220))
    out_sheet = ART_DIR / "qa_penguin_full_8panel.png"
    grid.save(out_sheet)
    print("Saved 8-panel QA Contact Sheet:", out_sheet)


if __name__ == "__main__":
    main()
