"""Clean, simple, rigid-head Blender rigging pipeline for Meshy T3 Batch 1:
  - monkey_t3.glb         -> public/models/characters/monkey.glb     (Idle, Walk, Run, Action)
  - chameleon_t3.glb      -> public/models/characters/chameleon.glb  (Idle, Walk, Run, Action)
  - zookeeper_male_t3.glb -> public/models/characters/zookeeper.glb  (Idle, Walk, Run, Curious, Action)

Zero decimation and zero UV rebaking — preserves Meshy T3's native quad topology & razor-sharp 2K texture.
Every character enforces a 100% rigid Head lock so eyes, cheeks, and skull never bulge or distort.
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

    # Center X symmetrically (or by feet for quadrupeds), center Y by feet, ground min Z = 0
    xs = [v.co.x for v in obj.data.vertices]
    cx = 0.5 * (min(xs) + max(xs)) if keep_x_symmetry else 0.0
    foot_pts = [v.co for v in obj.data.vertices if (v.co.z - min_z) * sc < 0.06]
    if not keep_x_symmetry and foot_pts:
        cx = sum(p.x for p in foot_pts) / len(foot_pts)
    # For Monkey, exclude tail tip from foot Y centroid
    foot_y_pts = [p for p in foot_pts if abs(p.y) < 0.16] or foot_pts
    cy = sum(p.y for p in foot_y_pts) / len(foot_y_pts)

    for v in obj.data.vertices:
        v.co.x = (v.co.x - cx) * sc
        v.co.y = (v.co.y - cy) * sc
        v.co.z = (v.co.z - min_z) * sc
    obj.data.update()

    # Weld UV-seam split vertices (loop UVs stay intact) so bone-heat skinning is 100% manifold
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0004)
    bm.to_mesh(obj.data)
    bm.free()

    for p in obj.data.polygons:
        p.use_smooth = True

    # Warm storybook roughness (0.72 instead of chalky 1.0)
    for mat in obj.data.materials:
        if mat and mat.use_nodes:
            for n in mat.node_tree.nodes:
                if n.type == "BSDF_PRINCIPLED":
                    n.inputs["Roughness"].default_value = 0.72
                    if "Specular IOR Level" in n.inputs:
                        n.inputs["Specular IOR Level"].default_value = 0.32

    return obj


def build_and_bind_rig(
    obj: bpy.types.Object,
    rig_name: str,
    bone_specs: list[tuple[str, tuple, tuple, str | None]],
    lock_head_fn,
) -> bpy.types.Object:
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

    # Rigid head lock — eyes, face, skull, and ears never distort!
    head_vg = vgroups["Head"]
    locked = 0
    for v in obj.data.vertices:
        if lock_head_fn(v.co):
            for vg in obj.vertex_groups:
                vg.remove([v.index])
            head_vg.add([v.index], 1.0, "REPLACE")
            locked += 1

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.vertex_group_normalize_all(group_select_mode="BONE_DEFORM", lock_active=False)
    bpy.ops.object.vertex_group_limit_total(group_select_mode="BONE_DEFORM", limit=4)
    print(f"  {rig_name}: tris={len(obj.data.polygons)}, groups={len(obj.vertex_groups)}, rigid_head_verts={locked}, fallback={unweighted}")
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


def render_pose_shot(arm: bpy.types.Object, clip: str, frame: int, cam_pos: Vector, target: Vector, out_png: pathlib.Path) -> None:
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 12
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 560
    scene.render.resolution_y = 560
    scene.view_settings.view_transform = "AgX"

    if not scene.world:
        w = bpy.data.worlds.new("W")
        scene.world = w
        w.use_nodes = True
        w.node_tree.nodes["Background"].inputs[0].default_value = (0.93, 0.90, 0.85, 1.0)
        w.node_tree.nodes["Background"].inputs[1].default_value = 0.85

        for lname, loc, rot_deg, energy, size in [
            ("Key", (-2.0, -3.0, 2.4), (55, 0, -32), 220, 2.4),
            ("Fill", (2.2, -2.2, 1.4), (70, 0, 38), 110, 2.6),
            ("Rim", (0.0, 2.8, 1.9), (120, 0, 0), 150, 2.2),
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
        co = bpy.data.objects.new("Cam", cd)
        scene.collection.objects.link(co)
        scene.camera = co

    for t in arm.animation_data.nla_tracks:
        t.mute = (t.name != clip)
    scene.frame_set(frame)
    cam = scene.camera
    cam.location = cam_pos
    cam.rotation_euler = (target - cam_pos).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = str(out_png)
    bpy.ops.render.render(write_still=True)


def process_monkey():
    print("Processing Monkey (Meshy T3)...")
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
        ("Leg_L", (0.11, 0.00, 0.26), (0.11, -0.01, 0.03), "Pelvis"),
        ("Leg_R", (-0.11, 0.00, 0.26), (-0.11, -0.01, 0.03), "Pelvis"),
        ("Tail_1", (0.02, 0.11, 0.24), (0.16, 0.24, 0.11), "Pelvis"),
        ("Tail_2", (0.16, 0.24, 0.11), (0.24, 0.26, 0.26), "Tail_1"),
    ]
    arm = build_and_bind_rig(obj, "Monkey", bones, lambda co: co.z > 0.57)

    def idle_pose(pb, p):
        s, c = math.sin(p), math.cos(p)
        pb["Pelvis"].location = (0, 0, 0.010 * s)
        rot(pb["Chest"], 1.8 * s, 0, 0)
        rot(pb["Head"], -1.8 * s, 1.8 * c, 3.5 * math.sin(p * 0.5))
        rot(pb["UpperArm_L"], 5.0, 0, 26.0 - 2.0 * s)
        rot(pb["UpperArm_R"], 5.0, 0, -26.0 + 2.0 * s)
        rot(pb["ForeArm_L"], 12.0, 0, 5.0)
        rot(pb["ForeArm_R"], 12.0, 0, -5.0)
        rot(pb["Tail_1"], 5.0 * s, 0, 9.0 * c)
        rot(pb["Tail_2"], 8.0 * c, 0, 12.0 * s)

    def walk_pose(pb, p):
        s, c = math.sin(p), math.cos(p)
        pb["Pelvis"].location = (0, 0, 0.024 * abs(s))
        rot(pb["Pelvis"], 3.5, 2.5 * s, 3.5 * s)
        rot(pb["Chest"], 2.5, -2.0 * s, -4.5 * s)
        rot(pb["Head"], -4.5, 0, 3.0 * s)
        rot(pb["UpperArm_L"], 22.0 * s, 0, 24.0)
        rot(pb["ForeArm_L"], 16.0 + 8.0 * max(0.0, s), 0, 4.0)
        rot(pb["UpperArm_R"], -22.0 * s, 0, -24.0)
        rot(pb["ForeArm_R"], 16.0 + 8.0 * max(0.0, -s), 0, -4.0)
        rot(pb["Leg_L"], -22.0 * s, 0, 0)
        rot(pb["Leg_R"], 22.0 * s, 0, 0)
        rot(pb["Tail_1"], 7.0 * s, 0, 12.0 * c)
        rot(pb["Tail_2"], 10.0 * c, 0, 14.0 * s)

    def run_pose(pb, p):
        s, c = math.sin(p), math.cos(p)
        pb["Pelvis"].location = (0, 0, 0.046 * abs(s))
        rot(pb["Pelvis"], 10.0, 3.5 * s, 5.0 * s)
        rot(pb["Chest"], 7.0, -2.5 * s, -6.5 * s)
        rot(pb["Head"], -13.0, 0, 3.0 * s)
        rot(pb["UpperArm_L"], 34.0 * s, 0, 24.0)
        rot(pb["ForeArm_L"], 30.0 + 10.0 * max(0.0, s), 0, 4.0)
        rot(pb["UpperArm_R"], -34.0 * s, 0, -24.0)
        rot(pb["ForeArm_R"], 30.0 + 10.0 * max(0.0, -s), 0, -4.0)
        rot(pb["Leg_L"], -30.0 * s, 0, 0)
        rot(pb["Leg_R"], 30.0 * s, 0, 0)
        rot(pb["Tail_1"], -8.0 + 8.0 * c, 0, 14.0 * s)
        rot(pb["Tail_2"], 12.0 * s, 0, 16.0 * c)

    def action_pose(pb, p):
        arc = math.sin(min(math.pi, p * 0.5))
        pb["Pelvis"].location = (0, 0, 0.10 * arc)
        rot(pb["Pelvis"], 5.0 * arc, 0, 14.0 * arc)
        rot(pb["Chest"], 4.0 * arc, 0, 12.0 * arc)
        rot(pb["Head"], -6.0 * arc, 0, -14.0 * arc)
        rot(pb["UpperArm_R"], -40.0 * arc, 0, -14.0)
        rot(pb["ForeArm_R"], 20.0 * arc, 0, 0)
        rot(pb["UpperArm_L"], 22.0 * arc, 0, 20.0)
        rot(pb["ForeArm_L"], 20.0 * arc, 0, 0)
        rot(pb["Leg_L"], -16.0 * arc, 0, 0)
        rot(pb["Leg_R"], 14.0 * arc, 0, 0)
        rot(pb["Tail_1"], 14.0 * arc, 0, 20.0 * arc)
        rot(pb["Tail_2"], 16.0 * arc, 0, 18.0 * arc)

    add_clip(arm, "Idle", 49, idle_pose)
    add_clip(arm, "Walk", 25, walk_pose)
    add_clip(arm, "Run", 19, run_pose)
    add_clip(arm, "Action", 25, action_pose)
    export_glb(arm, obj, OUT_DIR / "monkey.glb")

    render_pose_shot(arm, "Idle", 13, Vector((0.0, -2.1, 0.54)), Vector((0, 0, 0.48)), IN_DIR / "chk_monkey_idle.png")
    render_pose_shot(arm, "Walk", 7, Vector((-1.5, -1.7, 0.72)), Vector((0, 0, 0.48)), IN_DIR / "chk_monkey_walk.png")


def process_chameleon():
    print("Processing Chameleon (Meshy T3)...")
    obj = load_and_normalize(IN_DIR / "chameleon_t3.glb", "chameleon", target_height=0.56, yaw_deg=90.0, keep_x_symmetry=False)
    bones = [
        ("Root", (0.0, 0.0, 0.0), (0.0, 0.0, 0.10), None),
        ("Pelvis", (0.0, 0.15, 0.22), (0.0, 0.00, 0.24), "Root"),
        ("Chest", (0.0, 0.00, 0.24), (0.0, -0.14, 0.26), "Pelvis"),
        ("Head", (0.0, -0.15, 0.28), (0.0, -0.38, 0.36), "Chest"),
        ("Leg_FL", (0.11, -0.11, 0.19), (0.12, -0.13, 0.02), "Chest"),
        ("Leg_FR", (-0.11, -0.11, 0.19), (-0.12, -0.13, 0.02), "Chest"),
        ("Leg_BL", (0.11, 0.15, 0.19), (0.12, 0.16, 0.02), "Pelvis"),
        ("Leg_BR", (-0.11, 0.15, 0.19), (-0.12, 0.16, 0.02), "Pelvis"),
        ("Tail", (0.0, 0.24, 0.18), (0.0, 0.50, 0.18), "Pelvis"),
    ]
    arm = build_and_bind_rig(obj, "Chameleon", bones, lambda co: co.y < -0.15 and co.z > 0.16)

    def idle_pose(pb, p):
        s, c = math.sin(p), math.cos(p)
        pb["Pelvis"].location = (0, 0, 0.008 * s)
        rot(pb["Head"], 2.0 * s, 0, 7.0 * c)
        rot(pb["Tail"], 4.0 * c, 0, 8.0 * s)

    def walk_pose(pb, p):
        s, c = math.sin(p), math.cos(p)
        pb["Pelvis"].location = (0, 0, 0.015 * abs(s))
        rot(pb["Pelvis"], 0, 4.0 * s, 6.0 * s)
        rot(pb["Chest"], 0, -2.5 * s, -6.0 * s)
        rot(pb["Head"], 0, 0, 4.0 * s)
        rot(pb["Leg_FL"], 22.0 * s, 0, 0)
        rot(pb["Leg_BR"], 22.0 * s, 0, 0)
        rot(pb["Leg_FR"], -22.0 * s, 0, 0)
        rot(pb["Leg_BL"], -22.0 * s, 0, 0)
        rot(pb["Tail"], 4.0 * c, 0, 12.0 * s)

    def run_pose(pb, p):
        s, c = math.sin(p), math.cos(p)
        pb["Pelvis"].location = (0, 0, 0.024 * abs(s))
        rot(pb["Pelvis"], 3.0 * c, 5.0 * s, 8.0 * s)
        rot(pb["Chest"], -3.0 * c, 0, -8.0 * s)
        rot(pb["Head"], -3.0 * c, 0, 4.0 * s)
        rot(pb["Leg_FL"], 30.0 * s, 0, 0)
        rot(pb["Leg_BR"], 30.0 * s, 0, 0)
        rot(pb["Leg_FR"], -30.0 * s, 0, 0)
        rot(pb["Leg_BL"], -30.0 * s, 0, 0)
        rot(pb["Tail"], 6.0 * c, 0, 16.0 * s)

    def action_pose(pb, p):
        # Sneaky low Camo crouch + subtle shimmer sway!
        s = math.sin(p)
        pb["Pelvis"].location = (0, 0, -0.055)
        rot(pb["Chest"], 4.0, 0, 3.0 * s)
        rot(pb["Head"], -6.0, 0, 8.0 * s)
        rot(pb["Leg_FL"], -14.0, 0, -14.0)
        rot(pb["Leg_FR"], -14.0, 0, 14.0)
        rot(pb["Leg_BL"], 14.0, 0, -14.0)
        rot(pb["Leg_BR"], 14.0, 0, 14.0)
        rot(pb["Tail"], 8.0, 0, 6.0 * s)

    add_clip(arm, "Idle", 49, idle_pose)
    add_clip(arm, "Walk", 25, walk_pose)
    add_clip(arm, "Run", 19, run_pose)
    add_clip(arm, "Action", 25, action_pose)
    export_glb(arm, obj, OUT_DIR / "chameleon.glb")

    render_pose_shot(arm, "Idle", 13, Vector((-1.2, -1.3, 0.52)), Vector((0, 0.04, 0.25)), IN_DIR / "chk_cham_idle.png")
    render_pose_shot(arm, "Walk", 7, Vector((-1.2, -1.3, 0.52)), Vector((0, 0.04, 0.25)), IN_DIR / "chk_cham_walk.png")


def process_zookeeper():
    print("Processing Zookeeper Male (Meshy T3)...")
    obj = load_and_normalize(IN_DIR / "zookeeper_male_t3.glb", "zookeeper", target_height=1.62, yaw_deg=0.0, keep_x_symmetry=True)
    bones = [
        ("Root", (0.0, 0.0, 0.0), (0.0, 0.0, 0.22), None),
        ("Pelvis", (0.0, 0.02, 0.58), (0.0, 0.02, 0.78), "Root"),
        ("Chest", (0.0, 0.02, 0.78), (0.0, 0.02, 1.07), "Pelvis"),
        ("Head", (0.0, 0.02, 1.07), (0.0, 0.02, 1.58), "Chest"),
        ("UpperArm_L", (0.19, 0.02, 0.99), (0.37, 0.02, 0.80), "Chest"),
        ("ForeArm_L", (0.37, 0.02, 0.80), (0.52, 0.01, 0.61), "UpperArm_L"),
        ("UpperArm_R", (-0.19, 0.02, 0.99), (-0.37, 0.02, 0.80), "Chest"),
        ("ForeArm_R", (-0.37, 0.02, 0.80), (-0.52, 0.01, 0.61), "UpperArm_R"),
        ("Leg_L", (0.15, 0.01, 0.58), (0.15, -0.01, 0.06), "Pelvis"),
        ("Leg_R", (-0.15, 0.01, 0.58), (-0.15, -0.01, 0.06), "Pelvis"),
    ]
    arm = build_and_bind_rig(obj, "Zookeeper", bones, lambda co: co.z > 1.08)

    def idle_pose(pb, p):
        s, c = math.sin(p), math.cos(p)
        pb["Pelvis"].location = (0, 0, 0.012 * s)
        rot(pb["Chest"], 1.5 * s, 0, 0)
        rot(pb["Head"], -1.5 * s, 1.5 * c, 4.0 * math.sin(p * 0.5))
        rot(pb["UpperArm_L"], 5.0, 0, 30.0 - 2.0 * s)
        rot(pb["UpperArm_R"], 5.0, 0, -30.0 + 2.0 * s)
        rot(pb["ForeArm_L"], 10.0, 0, 5.0)
        rot(pb["ForeArm_R"], 10.0, 0, -5.0)

    def walk_pose(pb, p):
        s, c = math.sin(p), math.cos(p)
        pb["Pelvis"].location = (0, 0, 0.028 * abs(s))
        rot(pb["Pelvis"], 3.0, 2.5 * s, 3.0 * s)
        rot(pb["Chest"], 2.0, -2.0 * s, -4.5 * s)
        rot(pb["Head"], -3.5, 0, 2.5 * s)
        rot(pb["UpperArm_L"], 20.0 * s, 0, 28.0)
        rot(pb["ForeArm_L"], 14.0 + 8.0 * max(0.0, s), 0, 4.0)
        rot(pb["UpperArm_R"], -20.0 * s, 0, -28.0)
        rot(pb["ForeArm_R"], 14.0 + 8.0 * max(0.0, -s), 0, -4.0)
        rot(pb["Leg_L"], -20.0 * s, 0, 0)
        rot(pb["Leg_R"], 20.0 * s, 0, 0)

    def run_pose(pb, p):
        s, c = math.sin(p), math.cos(p)
        pb["Pelvis"].location = (0, 0, 0.052 * abs(s))
        rot(pb["Pelvis"], 10.0, 3.5 * s, 4.5 * s)
        rot(pb["Chest"], 6.0, -2.5 * s, -6.0 * s)
        rot(pb["Head"], -12.0, 0, 2.5 * s)
        rot(pb["UpperArm_L"], 32.0 * s, 0, 28.0)
        rot(pb["ForeArm_L"], 28.0 + 10.0 * max(0.0, s), 0, 4.0)
        rot(pb["UpperArm_R"], -32.0 * s, 0, -28.0)
        rot(pb["ForeArm_R"], 28.0 + 10.0 * max(0.0, -s), 0, -4.0)
        rot(pb["Leg_L"], -28.0 * s, 0, 0)
        rot(pb["Leg_R"], 28.0 * s, 0, 0)

    def curious_pose(pb, p):
        # Puzzled '?' look-around!
        s = math.sin(p)
        rot(pb["Chest"], 6.0, 0, 8.0 * s)
        rot(pb["Head"], -4.0, 8.0 * s, 18.0 * s)
        rot(pb["UpperArm_L"], 10.0, 0, 26.0)
        rot(pb["UpperArm_R"], 22.0, 0, -22.0)
        rot(pb["ForeArm_R"], 34.0, 0, -10.0)

    def action_pose(pb, p):
        # Playful forward catch lunge!
        arc = math.sin(min(math.pi, p * 0.5))
        pb["Pelvis"].location = (0, -0.06 * arc, 0.02 * arc)
        rot(pb["Pelvis"], 14.0 * arc, 0, 0)
        rot(pb["Chest"], 12.0 * arc, 0, -10.0 * arc)
        rot(pb["Head"], -16.0 * arc, 0, 8.0 * arc)
        rot(pb["UpperArm_R"], 48.0 * arc, 0, -18.0)
        rot(pb["ForeArm_R"], 24.0 * arc, 0, 0)
        rot(pb["UpperArm_L"], -16.0 * arc, 0, 24.0)
        rot(pb["Leg_L"], -16.0 * arc, 0, 0)
        rot(pb["Leg_R"], 14.0 * arc, 0, 0)

    add_clip(arm, "Idle", 49, idle_pose)
    add_clip(arm, "Walk", 25, walk_pose)
    add_clip(arm, "Run", 19, run_pose)
    add_clip(arm, "Curious", 37, curious_pose)
    add_clip(arm, "Action", 25, action_pose)
    export_glb(arm, obj, OUT_DIR / "zookeeper.glb")

    render_pose_shot(arm, "Idle", 13, Vector((0.0, -3.4, 0.90)), Vector((0, 0, 0.80)), IN_DIR / "chk_zk_idle.png")
    render_pose_shot(arm, "Walk", 7, Vector((-2.4, -2.7, 1.10)), Vector((0, 0, 0.80)), IN_DIR / "chk_zk_walk.png")


def main():
    process_monkey()
    process_chameleon()
    process_zookeeper()

    from PIL import Image, ImageDraw
    panels = [
        ("chk_monkey_idle.png", "Monkey Idle"),
        ("chk_monkey_walk.png", "Monkey Walk"),
        ("chk_cham_idle.png", "Chameleon Idle"),
        ("chk_cham_walk.png", "Chameleon Walk"),
        ("chk_zk_idle.png", "Zookeeper Idle"),
        ("chk_zk_walk.png", "Zookeeper Walk"),
    ]
    w, h = 560, 560
    grid = Image.new("RGB", (w * 3 + 8, h * 2 + 4), (55, 55, 60))
    draw = ImageDraw.Draw(grid)
    for idx, (fname, lbl) in enumerate(panels):
        col = idx // 2
        row = idx % 2
        gx = col * (w + 4)
        gy = row * (h + 4)
        im = Image.open(IN_DIR / fname).convert("RGB")
        grid.paste(im, (gx, gy))
        draw.rectangle([gx + 8, gy + 8, gx + 185, gy + 34], fill=(28, 28, 32))
        draw.text((gx + 16, gy + 15), lbl, fill=(245, 240, 220))
    out_sheet = ART_DIR / "t3_batch1_rig_check.png"
    grid.save(out_sheet)
    print("Saved 6-panel rig verification sheet:", out_sheet)


if __name__ == "__main__":
    main()
