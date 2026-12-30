"""Process the Meshy T3 Preview Elephant GLB (14.8k tris — no decimation needed):
- Foot-center at (0,0), ground Z=0, scale to 1.38m height
- Shorten tail to ~half length and remove the mid-tail bend while keeping the tufted tip crisp
- Adjust roughnessFactor 1.0 -> 0.72 for warm storybook courtyard lighting
- Rig with tailored 13-bone Elephant armature (ears, 2-bone trunk, shortened tail, 4 columnar legs)
- Animate Idle, Walk, Run, and Action (Trumpet Charge)
- Export to zoo-break-2/public/models/characters/elephant.glb + render visual verification sheet
"""

from __future__ import annotations

import math
import pathlib
import bpy
import bmesh
from mathutils import Euler, Vector

SCRATCH = pathlib.Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/f9e57fad-2762-4abb-a49f-e63f5f1783de/scratch"
)
OUT_GLB = pathlib.Path("/home/antigravity/jasonsross/jsr-games/zoo-break-2/public/models/characters/elephant.glb")

# Measured centerline Z along the original tail shaft (at height=1.38m)
ORIG_TAIL_CURVE = [
    (0.54, 0.700),
    (0.60, 0.695),
    (0.66, 0.655),
    (0.72, 0.618),
    (0.78, 0.588),
    (0.84, 0.548),
    (0.90, 0.480),
    (0.96, 0.402),
    (1.01, 0.340),
]


def interp_orig_tail_z(y: float) -> float:
    if y <= ORIG_TAIL_CURVE[0][0]:
        return ORIG_TAIL_CURVE[0][1]
    for i in range(len(ORIG_TAIL_CURVE) - 1):
        y0, z0 = ORIG_TAIL_CURVE[i]
        y1, z1 = ORIG_TAIL_CURVE[i + 1]
        if y <= y1:
            t = (y - y0) / max(1e-6, y1 - y0)
            return z0 + (z1 - z0) * t
    return ORIG_TAIL_CURVE[-1][1]


def shorten_and_straighten_tail(obj: bpy.types.Object) -> None:
    """Shorten Elephant tail past Y=0.54 to ~half length and remove the bend, preserving tuft shape."""
    y_root = 0.54
    z_root = 0.700
    y_tuft_orig = 1.01
    z_tuft_orig = 0.340

    # Target shortened straight tail: shaft runs Y = 0.54 -> 0.74 (42% length), Z = 0.70 -> 0.44 (straight!)
    y_tuft_new = 0.740
    z_tuft_new = 0.445
    shaft_len_orig = y_tuft_orig - y_root
    tuft_scale = 0.85

    for v in obj.data.vertices:
        y = v.co.y
        if y <= y_root:
            continue
        # Only affect tail vertices near the midline (|x| < 0.14) so rear rump cheeks aren't touched
        if abs(v.co.x) > 0.14:
            continue

        if y < y_tuft_orig:
            u = (y - y_root) / shaft_len_orig  # 0..1 along tail shaft
            z_old_c = interp_orig_tail_z(y)
            dz = v.co.z - z_old_c
            # Smoothly blend from rump root into straight gentle diagonal slope (zero bend!)
            y_new = y_root + u * (y_tuft_new - y_root)
            z_new_c = z_root + u * (z_tuft_new - z_root)
            v.co.y = y_new
            v.co.z = z_new_c + dz
        else:
            # Rigidly re-attach tufted tip at (y_tuft_new, z_tuft_new) with slight scale & gentle straight tilt
            dy = (y - y_tuft_orig) * tuft_scale
            dz = (v.co.z - z_tuft_orig) * tuft_scale
            v.co.x = v.co.x * tuft_scale
            v.co.y = y_tuft_new + dy * 0.85
            v.co.z = z_tuft_new + dz

    obj.data.update()


def rot(pb, rx_deg=0.0, ry_deg=0.0, rz_deg=0.0):
    pb.rotation_euler = Euler((math.radians(rx_deg), math.radians(ry_deg), math.radians(rz_deg)), "XYZ")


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


def main() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(SCRATCH / "elephant.glb"))

    obj = [o for o in bpy.context.scene.objects if o.type == "MESH"][0]
    obj.name = "elephant"

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Scale to 1.38m height, foot-center at (0,0), ground Z=0
    zs = [v.co.z for v in obj.data.vertices]
    min_z, max_z = min(zs), max(zs)
    sc = 1.38 / (max_z - min_z)
    foot_pts = [v.co for v in obj.data.vertices if (v.co.z - min_z) * sc < 0.08]
    fx = sum(p.x for p in foot_pts) / len(foot_pts)
    fy = sum(p.y for p in foot_pts) / len(foot_pts)
    for v in obj.data.vertices:
        v.co.x = (v.co.x - fx) * sc
        v.co.y = (v.co.y - fy) * sc
        v.co.z = (v.co.z - min_z) * sc
    obj.data.update()

    # Shorten & straighten tail cleanly before rigging!
    shorten_and_straighten_tail(obj)

    # Weld UV-seam duplicate verts (preserving loop UVs) so bone-heat skinning is 100% manifold
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0004)
    bm.to_mesh(obj.data)
    bm.free()

    for p in obj.data.polygons:
        p.use_smooth = True

    # Tune roughnessFactor 1.0 -> 0.72 so Elephant catches warm golden afternoon sunlight nicely
    for mat in obj.data.materials:
        if mat and mat.use_nodes:
            for n in mat.node_tree.nodes:
                if n.type == "BSDF_PRINCIPLED":
                    n.inputs["Roughness"].default_value = 0.72
                    if "Specular IOR Level" in n.inputs:
                        n.inputs["Specular IOR Level"].default_value = 0.34

    xs = [v.co.x for v in obj.data.vertices]
    ys = [v.co.y for v in obj.data.vertices]
    zs = [v.co.z for v in obj.data.vertices]
    print(f"Elephant processed: tris={len(obj.data.polygons)} X=[{min(xs):+.3f},{max(xs):+.3f}] Y=[{min(ys):+.3f},{max(ys):+.3f}] Z=[{min(zs):+.3f},{max(zs):+.3f}]")

    # Build tailored 13-bone Elephant armature matching exact measured landmarks + shortened tail!
    bones = [
        ("Root", (0.0, 0.0, 0.0), (0.0, 0.0, 0.20), None),
        ("Pelvis", (0.0, 0.28, 0.56), (0.0, 0.02, 0.62), "Root"),
        ("Chest", (0.0, 0.02, 0.62), (0.0, -0.24, 0.70), "Pelvis"),
        ("Head", (0.0, -0.26, 0.74), (0.0, -0.34, 1.28), "Chest"),
        ("Ear_L", (0.28, -0.20, 0.96), (0.68, -0.10, 1.02), "Head"),
        ("Ear_R", (-0.28, -0.20, 0.96), (-0.68, -0.10, 1.02), "Head"),
        ("Trunk_1", (0.0, -0.50, 0.74), (0.0, -0.84, 0.68), "Head"),
        ("Trunk_2", (0.0, -0.84, 0.68), (0.0, -1.20, 1.04), "Trunk_1"),
        ("Tail", (0.0, 0.54, 0.68), (0.0, 0.84, 0.36), "Pelvis"),
        ("Leg_FL", (0.19, -0.23, 0.46), (0.19, -0.23, 0.04), "Chest"),
        ("Leg_FR", (-0.19, -0.23, 0.46), (-0.19, -0.23, 0.04), "Chest"),
        ("Leg_BL", (0.20, 0.31, 0.46), (0.20, 0.31, 0.04), "Pelvis"),
        ("Leg_BR", (-0.20, 0.31, 0.46), (-0.20, 0.31, 0.04), "Pelvis"),
    ]
    arm_data = bpy.data.armatures.new("Elephant_ArmData")
    arm = bpy.data.objects.new("Elephant_Rig", arm_data)
    bpy.context.scene.collection.objects.link(arm)

    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    ebones = {}
    for bname, head, tail, pname in bones:
        eb = arm_data.edit_bones.new(bname)
        eb.head = Vector(head)
        eb.tail = Vector(tail)
        eb.use_deform = (bname != "Root")
        if pname and pname in ebones:
            eb.parent = ebones[pname]
            eb.use_connect = False
        ebones[bname] = eb
    bpy.ops.object.mode_set(mode="OBJECT")

    # Bind with automatic bone-heat weights
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")

    # Fallback check + normalize + 4-bone limit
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

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj

    # RIGID HEAD & CLEAN EAR/LIMB ISOLATION:
    # Prevents Ear_L/Ear_R or Trunk/Chest weights from ever bleeding into the eyes, cheeks, or skull!
    vg_map = {vg.name: vg for vg in obj.vertex_groups}
    head_vg = vg_map["Head"]
    ear_l_vg = vg_map["Ear_L"]
    ear_r_vg = vg_map["Ear_R"]
    trunk1_vg = vg_map["Trunk_1"]
    trunk2_vg = vg_map["Trunk_2"]

    for v in obj.data.vertices:
        x, y, z = v.co.x, v.co.y, v.co.z
        # 1. Rigid skull, forehead, eyes, cheeks, mouth, and tusks: 100% locked to Head!
        if z > 0.62 and y < -0.10 and y > -0.58 and abs(x) < 0.30:
            for vg in obj.vertex_groups:
                vg.remove([v.index])
            head_vg.add([v.index], 1.0, "REPLACE")
            continue

        # 2. Outer ear flaps only (|x| >= 0.30): smooth blend from 0 at ear root (|x|=0.30) to 1 at |x|=0.46
        if z > 0.60 and abs(x) >= 0.30 and y < 0.12:
            ear_t = max(0.0, min(1.0, (abs(x) - 0.30) / 0.16))
            for vg in obj.vertex_groups:
                vg.remove([v.index])
            head_vg.add([v.index], 1.0 - ear_t, "REPLACE")
            if x > 0:
                ear_l_vg.add([v.index], ear_t, "REPLACE")
            else:
                ear_r_vg.add([v.index], ear_t, "REPLACE")
            continue

        # 3. Never allow Ear_L / Ear_R to influence ANY vertex inside |x| < 0.30 (zero eye/cheek pull!)
        if abs(x) < 0.30:
            ear_l_vg.remove([v.index])
            ear_r_vg.remove([v.index])

        # 4. Keep trunk weights strictly on the trunk (y <= -0.52) so trunk wag never pulls cheeks/eyes
        if y > -0.52:
            trunk1_vg.remove([v.index])
            trunk2_vg.remove([v.index])

    bpy.ops.object.vertex_group_normalize_all(group_select_mode="BONE_DEFORM", lock_active=False)
    bpy.ops.object.vertex_group_limit_total(group_select_mode="BONE_DEFORM", limit=4)
    print(f"Elephant weighted (rigid head/eyes locked): {len(obj.vertex_groups)} groups, fallback_verts={unweighted}")

    # Clean, simple, natural storybook animations (no frantic wobble or facial distortion!)
    def idle_pose(pb, p):
        s, c = math.sin(p), math.cos(p)
        pb["Pelvis"].location = (0, 0, 0.010 * s)
        rot(pb["Head"], 1.8 * s, 0, 2.0 * c)
        rot(pb["Ear_L"], 0, 0, 5.5 * s)
        rot(pb["Ear_R"], 0, 0, -5.5 * s)
        rot(pb["Trunk_1"], 4.0 * c, 0, 3.5 * s)
        rot(pb["Trunk_2"], 6.0 * s, 0, 4.5 * c)
        rot(pb["Tail"], 0, 0, 10.0 * s)

    def walk_pose(pb, p):
        s, c = math.sin(p), math.cos(p)
        pb["Pelvis"].location = (0, 0, 0.022 * abs(s))
        rot(pb["Pelvis"], 1.8 * c, 2.5 * s, 0)
        rot(pb["Head"], -2.0 * c, -1.8 * s, 0)
        rot(pb["Ear_L"], 0, 0, 7.0 * abs(s))
        rot(pb["Ear_R"], 0, 0, -7.0 * abs(s))
        rot(pb["Trunk_1"], 4.0 * s, 0, 3.0 * c)
        rot(pb["Trunk_2"], 5.0 * c, 0, 4.0 * s)
        rot(pb["Leg_FL"], 16.0 * s, 0, 0)
        rot(pb["Leg_BR"], 16.0 * s, 0, 0)
        rot(pb["Leg_FR"], -16.0 * s, 0, 0)
        rot(pb["Leg_BL"], -16.0 * s, 0, 0)
        rot(pb["Tail"], 0, 0, 10.0 * c)

    def run_pose(pb, p):
        s, c = math.sin(p), math.cos(p)
        pb["Pelvis"].location = (0, 0, 0.038 * abs(s))
        rot(pb["Pelvis"], 3.5 * c, 3.5 * s, 0)
        rot(pb["Head"], -3.5 * c, 0, 0)
        rot(pb["Ear_L"], 0, 0, 10.0 * abs(s) + 3.0)
        rot(pb["Ear_R"], 0, 0, -10.0 * abs(s) - 3.0)
        rot(pb["Trunk_1"], -6.0 + 5.0 * c, 0, 0)
        rot(pb["Trunk_2"], -8.0 + 6.0 * s, 0, 0)
        rot(pb["Leg_FL"], 22.0 * s, 0, 0)
        rot(pb["Leg_BR"], 22.0 * s, 0, 0)
        rot(pb["Leg_FR"], -22.0 * s, 0, 0)
        rot(pb["Leg_BL"], -22.0 * s, 0, 0)
        rot(pb["Tail"], 3.0 * s, 0, 12.0 * c)

    def action_pose(pb, p):
        s = math.sin(p * 2.0)
        pb["Pelvis"].location = (0, 0, 0.038 * abs(s))
        rot(pb["Pelvis"], 4.0, 0, 0)
        rot(pb["Head"], -8.0, 0, 0)
        rot(pb["Ear_L"], 0, 0, 14.0 + 5.0 * s)
        rot(pb["Ear_R"], 0, 0, -14.0 - 5.0 * s)
        rot(pb["Trunk_1"], -14.0 + 4.0 * s, 0, 0)
        rot(pb["Trunk_2"], -16.0 - 5.0 * s, 0, 0)
        rot(pb["Leg_FL"], 22.0 * s, 0, 0)
        rot(pb["Leg_BR"], 22.0 * s, 0, 0)
        rot(pb["Leg_FR"], -22.0 * s, 0, 0)
        rot(pb["Leg_BL"], -22.0 * s, 0, 0)

    add_clip(arm, "Idle", 49, idle_pose)
    add_clip(arm, "Walk", 25, walk_pose)
    add_clip(arm, "Run", 19, run_pose)
    add_clip(arm, "Action", 25, action_pose)

    # Export clean GLB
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
    print(f"Exported {OUT_GLB} ({OUT_GLB.stat().st_size / 1024:.1f} KB)")

    # Render 4-panel verification sheet: Side Rest (fixed tail!), Back Rest, 3/4 Walk, 3/4 Action!
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 12
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 640
    scene.render.resolution_y = 640
    scene.view_settings.view_transform = "AgX"

    world = bpy.data.worlds.new("W")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.93, 0.90, 0.85, 1.0)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.85

    def add_area(name, loc, rot_deg, energy, size):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy = energy
        ld.size = size
        o = bpy.data.objects.new(name, ld)
        o.location = loc
        o.rotation_euler = tuple(math.radians(a) for a in rot_deg)
        scene.collection.objects.link(o)

    add_area("Key", (-2.0, -3.0, 2.5), (55, 0, -32), 260, 2.4)
    add_area("Fill", (2.4, -2.4, 1.5), (70, 0, 38), 140, 2.8)
    add_area("Rim", (0.0, 3.0, 2.0), (120, 0, 0), 180, 2.4)

    cam_d = bpy.data.cameras.new("Cam")
    cam_d.lens = 50
    cam = bpy.data.objects.new("Cam", cam_d)
    scene.collection.objects.link(cam)
    scene.camera = cam

    center = Vector((0.0, -0.1, 0.65))
    shots = [
        ("side_rest", "Idle", 1, Vector((3.2, 0.0, 0.72)), "Side (Fixed Tail)"),
        ("back_rest", "Idle", 1, Vector((0.0, 3.2, 0.72)), "Back (Fixed Tail)"),
        ("walk_34", "Walk", 7, Vector((-2.3, -2.4, 1.15)), "Walk Mid-Stride"),
        ("action_34", "Action", 13, Vector((-2.3, -2.4, 1.15)), "Action Trumpet"),
    ]
    for sname, clip, frame, cpos, _ in shots:
        for t in arm.animation_data.nla_tracks:
            t.mute = (t.name != clip)
        scene.frame_set(frame)
        cam.location = cpos
        cam.rotation_euler = (center - cpos).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str(SCRATCH / f"ele_fix_{sname}.png")
        bpy.ops.render.render(write_still=True)

    from PIL import Image, ImageDraw
    grid = Image.new("RGB", (1284, 1284), (60, 60, 64))
    draw = ImageDraw.Draw(grid)
    coords = [(0, 0), (644, 0), (0, 644), (644, 644)]
    for (sname, _, _, _, lbl), (gx, gy) in zip(shots, coords):
        im = Image.open(SCRATCH / f"ele_fix_{sname}.png").convert("RGB")
        grid.paste(im, (gx, gy))
        draw.rectangle([gx + 8, gy + 8, gx + 195, gy + 34], fill=(30, 30, 34))
        draw.text((gx + 16, gy + 15), lbl, fill=(245, 240, 220))
    out_img = SCRATCH.parent / "elephant_tail_and_rig_check.png"
    grid.save(out_img)
    print("Saved verification sheet:", out_img)


if __name__ == "__main__":
    main()
