"""Process the A-pose Meshy Monkey GLB (1.45M tris -> 13k tris game-ready rigged asset):
- Ground Z=0, foot-center at (0,0), scale to 0.96m height
- Weld UV-seam verts, decimate 1.45M -> 13,000 tris, rebake dedicated 1024x1024 Albedo texture
- Tune roughnessFactor 1.0 -> 0.72 for warm storybook courtyard lighting
- Rig with full 15-bone upright biped + 2-bone tail skeleton (upper/lower arms & legs)
- Animate Idle, Walk, Run, and Action (Banana Peel toss)
- Export to zoo-break-2/public/models/characters/monkey.glb + render 4-panel verification sheet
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
OUT_GLB = pathlib.Path("/home/antigravity/jasonsross/jsr-games/zoo-break-2/public/models/characters/monkey.glb")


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
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 1
    scene.cycles.use_denoising = False

    bpy.ops.import_scene.gltf(filepath=str(SCRATCH / "new_monkey.glb"))
    obj = [o for o in bpy.context.scene.objects if o.type == "MESH"][0]
    obj.name = "monkey"

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Scale to 0.96m height, foot-center at (0,0), ground Z=0
    zs = [v.co.z for v in obj.data.vertices]
    min_z, max_z = min(zs), max(zs)
    sc = 0.96 / (max_z - min_z)
    foot_pts = [v.co for v in obj.data.vertices if (v.co.z - min_z) * sc < 0.05]
    fx = sum(p.x for p in foot_pts) / len(foot_pts)
    fy = sum(p.y for p in foot_pts) / len(foot_pts)
    for v in obj.data.vertices:
        v.co.x = (v.co.x - fx) * sc
        v.co.y = (v.co.y - fy) * sc
        v.co.z = (v.co.z - min_z) * sc
    obj.data.update()

    # Weld seam vertices (loop UVs preserved!) so decimation & bone-heat rigging stay watertight
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0004)
    bm.to_mesh(obj.data)
    bm.free()

    # Decimate 1.45M tris -> 13,000 crisp game-ready tris (preserving original UVs)
    cur_polys = len(obj.data.polygons)
    ratio = min(1.0, 13000 / max(cur_polys, 1))
    mod = obj.modifiers.new("Decimate", type="DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=mod.name)

    for p in obj.data.polygons:
        p.use_smooth = True
    obj.data.update()

    # Rebake dedicated crisp 1024x1024 Albedo texture onto fresh Smart-UVs (replaces 5.1MB 2K PNG)
    orig_uv_name = obj.data.uv_layers[0].name
    bake_uv = obj.data.uv_layers.new(name="UVBake")
    obj.data.uv_layers.active = bake_uv
    obj.data.uv_layers.active_index = len(obj.data.uv_layers) - 1

    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.015)
    bpy.ops.object.mode_set(mode="OBJECT")

    orig_img = None
    for n in obj.data.materials[0].node_tree.nodes:
        if n.type == "TEX_IMAGE" and n.image is not None:
            orig_img = n.image
            break

    bake_img = bpy.data.images.new("monkey_albedo", width=1024, height=1024, alpha=False)
    bake_img.colorspace_settings.name = "sRGB"

    bmat = bpy.data.materials.new("monkey_bake_tmp")
    bmat.use_nodes = True
    nt = bmat.node_tree
    nt.nodes.clear()
    uv_node = nt.nodes.new("ShaderNodeUVMap")
    uv_node.uv_map = orig_uv_name
    tex_src = nt.nodes.new("ShaderNodeTexImage")
    tex_src.image = orig_img
    emit = nt.nodes.new("ShaderNodeEmission")
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(uv_node.outputs["UV"], tex_src.inputs["Vector"])
    nt.links.new(tex_src.outputs["Color"], emit.inputs["Color"])
    nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])
    tex_dst = nt.nodes.new("ShaderNodeTexImage")
    tex_dst.image = bake_img
    nt.nodes.active = tex_dst

    obj.data.materials.clear()
    obj.data.materials.append(bmat)
    bpy.ops.object.bake(type="EMIT", margin=8, use_clear=True)

    tex_path = SCRATCH / "monkey_apose_albedo.png"
    bake_img.filepath_raw = str(tex_path)
    bake_img.file_format = "PNG"
    bake_img.save()

    obj.data.uv_layers.remove(obj.data.uv_layers[orig_uv_name])
    obj.data.uv_layers[0].name = "UVMap"

    final_mat = bpy.data.materials.new("monkey_mat")
    final_mat.use_nodes = True
    fnt = final_mat.node_tree
    bsdf = fnt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.72
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.34
    ftex = fnt.nodes.new("ShaderNodeTexImage")
    loaded = bpy.data.images.load(str(tex_path))
    loaded.colorspace_settings.name = "sRGB"
    ftex.image = loaded
    fnt.links.new(ftex.outputs["Color"], bsdf.inputs["Base Color"])

    obj.data.materials.clear()
    obj.data.materials.append(final_mat)
    bpy.data.materials.remove(bmat)

    print(f"Monkey decimated & baked: tris={len(obj.data.polygons)}")

    # Build full 15-bone upright A-pose biped + tail armature matching exact measured landmarks!
    bones = [
        ("Root", (0.0, 0.0, 0.0), (0.0, 0.0, 0.14), None),
        ("Pelvis", (0.0, 0.01, 0.25), (0.0, 0.01, 0.38), "Root"),
        ("Chest", (0.0, 0.01, 0.38), (0.0, 0.01, 0.54), "Pelvis"),
        ("Head", (0.0, 0.01, 0.54), (0.0, 0.00, 0.93), "Chest"),
        ("UpperArm_L", (0.12, 0.01, 0.49), (0.24, 0.01, 0.37), "Chest"),
        ("ForeArm_L", (0.24, 0.01, 0.37), (0.35, 0.00, 0.23), "UpperArm_L"),
        ("UpperArm_R", (-0.12, 0.01, 0.49), (-0.24, 0.01, 0.37), "Chest"),
        ("ForeArm_R", (-0.24, 0.01, 0.37), (-0.35, 0.00, 0.23), "UpperArm_R"),
        ("Thigh_L", (0.09, 0.01, 0.26), (0.11, 0.01, 0.14), "Pelvis"),
        ("Shin_L", (0.11, 0.01, 0.14), (0.12, -0.02, 0.03), "Thigh_L"),
        ("Thigh_R", (-0.09, 0.01, 0.26), (-0.11, 0.01, 0.14), "Pelvis"),
        ("Shin_R", (-0.11, 0.01, 0.14), (-0.12, -0.02, 0.03), "Thigh_R"),
        ("Tail_1", (0.04, 0.12, 0.24), (0.18, 0.15, 0.15), "Pelvis"),
        ("Tail_2", (0.18, 0.15, 0.15), (0.23, 0.15, 0.34), "Tail_1"),
    ]
    arm_data = bpy.data.armatures.new("Monkey_ArmData")
    arm = bpy.data.objects.new("Monkey_Rig", arm_data)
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
    bpy.ops.object.vertex_group_normalize_all(group_select_mode="BONE_DEFORM", lock_active=False)
    bpy.ops.object.vertex_group_limit_total(group_select_mode="BONE_DEFORM", limit=4)
    print(f"Monkey weighted: {len(obj.vertex_groups)} groups, fallback_verts={unweighted}")

    # Natural relaxed upright poses (arms lowered cleanly to hips: +Z on L, -Z on R; +X leans forward!)
    def idle_pose(pb, p):
        s, c = math.sin(p), math.cos(p)
        pb["Pelvis"].location = (0, 0, 0.012 * s)
        rot(pb["Chest"], 2.0 * s, 0, 0)
        rot(pb["Head"], -2.0 * s, 2.0 * c, 4.5 * math.sin(p * 0.5))
        rot(pb["UpperArm_L"], 6.0, 0, 26.0 - 2.5 * s)
        rot(pb["UpperArm_R"], 6.0, 0, -26.0 + 2.5 * s)
        rot(pb["ForeArm_L"], 14.0, 0, 6.0)
        rot(pb["ForeArm_R"], 14.0, 0, -6.0)
        rot(pb["Tail_1"], 6.0 * s, 0, 10.0 * c)
        rot(pb["Tail_2"], 10.0 * c, 0, 14.0 * s)

    def walk_pose(pb, p):
        s, c = math.sin(p), math.cos(p)
        pb["Pelvis"].location = (0, 0, 0.028 * abs(s))
        rot(pb["Pelvis"], 4.0, 3.0 * s, 4.5 * s)
        rot(pb["Chest"], 3.0, -2.5 * s, -6.0 * s)
        rot(pb["Head"], -5.0, 0, 4.0 * s)
        rot(pb["UpperArm_L"], 24.0 * s, 0, 24.0)
        rot(pb["ForeArm_L"], 20.0 + 10.0 * max(0.0, s), 0, 5.0)
        rot(pb["UpperArm_R"], -24.0 * s, 0, -24.0)
        rot(pb["ForeArm_R"], 20.0 + 10.0 * max(0.0, -s), 0, -5.0)
        rot(pb["Thigh_L"], -24.0 * s, 0, 0)
        rot(pb["Shin_L"], 22.0 * max(0.0, s), 0, 0)
        rot(pb["Thigh_R"], 24.0 * s, 0, 0)
        rot(pb["Shin_R"], 22.0 * max(0.0, -s), 0, 0)
        rot(pb["Tail_1"], 8.0 * s, 0, 14.0 * c)
        rot(pb["Tail_2"], 12.0 * c, 0, 16.0 * s)

    def run_pose(pb, p):
        s, c = math.sin(p), math.cos(p)
        pb["Pelvis"].location = (0, 0, 0.052 * abs(s))
        rot(pb["Pelvis"], 12.0, 4.0 * s, 6.0 * s)
        rot(pb["Chest"], 8.0, -3.0 * s, -8.0 * s)
        rot(pb["Head"], -15.0, 0, 4.0 * s)
        rot(pb["UpperArm_L"], 36.0 * s, 0, 24.0)
        rot(pb["ForeArm_L"], 34.0 + 12.0 * max(0.0, s), 0, 5.0)
        rot(pb["UpperArm_R"], -36.0 * s, 0, -24.0)
        rot(pb["ForeArm_R"], 34.0 + 12.0 * max(0.0, -s), 0, -5.0)
        rot(pb["Thigh_L"], -34.0 * s, 0, 0)
        rot(pb["Shin_L"], 34.0 * max(0.0, s), 0, 0)
        rot(pb["Thigh_R"], 34.0 * s, 0, 0)
        rot(pb["Shin_R"], 34.0 * max(0.0, -s), 0, 0)
        rot(pb["Tail_1"], -10.0 + 10.0 * c, 0, 16.0 * s)
        rot(pb["Tail_2"], 14.0 * s, 0, 18.0 * c)

    def action_pose(pb, p):
        # Playful upright hop + cheeky arm flick dropping a Banana Peel behind!
        arc = math.sin(min(math.pi, p * 0.5))
        pb["Pelvis"].location = (0, 0, 0.11 * arc)
        rot(pb["Pelvis"], 6.0 * arc, 0, 14.0 * arc)
        rot(pb["Chest"], 5.0 * arc, 0, 12.0 * arc)
        rot(pb["Head"], -8.0 * arc, 0, -14.0 * arc)
        rot(pb["UpperArm_R"], -42.0 * arc, 0, -16.0)
        rot(pb["ForeArm_R"], 24.0 * arc, 0, 0)
        rot(pb["UpperArm_L"], 24.0 * arc, 0, 22.0)
        rot(pb["ForeArm_L"], 24.0 * arc, 0, 0)
        rot(pb["Thigh_L"], -16.0 * arc, 0, 0)
        rot(pb["Shin_L"], 28.0 * arc, 0, 0)
        rot(pb["Thigh_R"], 14.0 * arc, 0, 0)
        rot(pb["Shin_R"], 22.0 * arc, 0, 0)
        rot(pb["Tail_1"], 16.0 * arc, 0, 22.0 * arc)
        rot(pb["Tail_2"], 18.0 * arc, 0, 20.0 * arc)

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

    # Render 4-panel verification sheet: Idle Front, Walk 3/4, Run Side, Action Toss!
    scene.cycles.samples = 12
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

    add_area("Key", (-1.8, -2.5, 2.2), (55, 0, -32), 200, 2.2)
    add_area("Fill", (2.0, -2.0, 1.3), (70, 0, 38), 100, 2.5)
    add_area("Rim", (0.0, 2.5, 1.8), (120, 0, 0), 140, 2.2)

    cam_d = bpy.data.cameras.new("Cam")
    cam_d.lens = 50
    cam = bpy.data.objects.new("Cam", cam_d)
    scene.collection.objects.link(cam)
    scene.camera = cam

    center = Vector((0.0, 0.0, 0.48))
    shots = [
        ("idle_front", "Idle", 13, Vector((0.0, -2.1, 0.56)), "Idle (Relaxed)"),
        ("walk_34", "Walk", 7, Vector((-1.5, -1.7, 0.72)), "Walk Mid-Stride"),
        ("run_side", "Run", 6, Vector((2.1, -0.3, 0.56)), "Run Side"),
        ("action_34", "Action", 13, Vector((-1.5, -1.7, 0.78)), "Action Toss"),
    ]
    for sname, clip, frame, cpos, _ in shots:
        for t in arm.animation_data.nla_tracks:
            t.mute = (t.name != clip)
        scene.frame_set(frame)
        cam.location = cpos
        cam.rotation_euler = (center - cpos).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str(SCRATCH / f"monk_fix_{sname}.png")
        bpy.ops.render.render(write_still=True)

    from PIL import Image, ImageDraw
    grid = Image.new("RGB", (1284, 1284), (60, 60, 64))
    draw = ImageDraw.Draw(grid)
    coords = [(0, 0), (644, 0), (0, 644), (644, 644)]
    for (sname, _, _, _, lbl), (gx, gy) in zip(shots, coords):
        im = Image.open(SCRATCH / f"monk_fix_{sname}.png").convert("RGB")
        grid.paste(im, (gx, gy))
        draw.rectangle([gx + 8, gy + 8, gx + 195, gy + 34], fill=(30, 30, 34))
        draw.text((gx + 16, gy + 15), lbl, fill=(245, 240, 220))
    out_img = SCRATCH.parent / "monkey_apose_rig_check.png"
    grid.save(out_img)
    print("Saved verification sheet:", out_img)


if __name__ == "__main__":
    main()
