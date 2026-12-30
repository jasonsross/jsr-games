"""Transfer the finished Zookeeper 28-bone Mixamo rig + all 5 animations (Idle, Walk, Run, Curious, Action)
onto all 7 newly generated Meshy T3 keeper meshes via Blender Data Transfer + rigid head-hair lock.

Also supports `--turnarounds-only` to render 4-angle raw T3 turnarounds before rigging.
"""

import math
import pathlib
import sys
import bpy
import numpy as np
from mathutils import Vector
from PIL import Image, ImageDraw

SCRATCH = pathlib.Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox"
    "/f9e57fad-2762-4abb-a49f-e63f5f1783de/scratch/meshy_raw_rigs"
)
ART_DIR = pathlib.Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox"
    "/f9e57fad-2762-4abb-a49f-e63f5f1783de"
)
OUT_DIR = pathlib.Path("/home/antigravity/jasonsross/jsr-games/zoo-break-2/public/models/characters")
REF_ZK_GLB = OUT_DIR / "zookeeper.glb"

KEEPERS = [
    ("zookeeper_male_2",   "Zookeeper Male 2"),
    ("zookeeper_male_3",   "Zookeeper Male 3"),
    ("zookeeper_male_4",   "Zookeeper Male 4"),
    ("zookeeper_female",   "Zookeeper Female 1"),
    ("zookeeper_female_2", "Zookeeper Female 2"),
    ("zookeeper_female_3", "Zookeeper Female 3"),
    ("zookeeper_female_4", "Zookeeper Female 4"),
]


def setup_render_scene(span: float, mid_z: float, min_z: float, res=(400, 450), samples: int = 10):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = False
    scene.render.resolution_x, scene.render.resolution_y = res
    scene.view_settings.view_transform = "AgX"

    world = bpy.data.worlds.new("W")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.93, 0.90, 0.85, 1.0)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.88

    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=span * 1.1, depth=0.01, location=(0, 0, min_z - 0.005))
    floor = bpy.context.active_object
    fmat = bpy.data.materials.new("Floor")
    fmat.use_nodes = True
    fmat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.78, 0.74, 0.66, 1.0)
    floor.data.materials.append(fmat)

    d = span * 2.4
    target = Vector((0.0, 0.0, mid_z))
    for lname, loc, energy in [
        ("Key",  (-d * 0.8, -d * 1.1, mid_z + d * 1.0), 210 * span),
        ("Fill", ( d * 1.0, -d * 0.7, mid_z + d * 0.6), 115 * span),
        ("Rim",  ( 0.0,      d * 1.1, mid_z + d * 0.8), 130 * span),
    ]:
        ld = bpy.data.lights.new(lname, type="AREA")
        ld.energy = energy
        ld.size = span * 2.2
        lo = bpy.data.objects.new(lname, ld)
        lo.location = loc
        lo.rotation_euler = (target - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(lo)

    cd = bpy.data.cameras.new("Cam")
    cd.lens = 50
    cam = bpy.data.objects.new("Cam", cd)
    scene.collection.objects.link(cam)
    scene.camera = cam
    return cam, target, d


def render_raw_turnaround(stem: str, label: str) -> None:
    raw_glb = SCRATCH / f"{stem}_t3.glb"
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(raw_glb))
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
    min_z, max_z = min(v.z for v in pts), max(v.z for v in pts)
    mid_z = 0.5 * (min_z + max_z)
    h = max_z - min_z
    span = max(max(v.x for v in pts) - min(v.x for v in pts), max(v.y for v in pts) - min(v.y for v in pts), h)

    cam, target, d = setup_render_scene(span, mid_z, min_z, res=(380, 420), samples=10)
    angles = [
        ("front", Vector((0.0, -d, mid_z + span * 0.06)),           "Front"),
        ("34",    Vector((-d * 0.72, -d * 0.72, mid_z + span * 0.1)), "3/4"),
        ("side",  Vector((d, 0.0, mid_z + span * 0.06)),            "Side"),
        ("back",  Vector((0.0, d, mid_z + span * 0.06)),            "Back"),
    ]
    grid = Image.new("RGB", (380 * 4 + 12, 420), (40, 40, 46))
    draw = ImageDraw.Draw(grid)
    for idx, (aname, cpos, albl) in enumerate(angles):
        cam.location = cpos
        cam.rotation_euler = (target - cpos).to_track_quat("-Z", "Y").to_euler()
        out_p = SCRATCH / f"ta_{stem}_{aname}.png"
        bpy.context.scene.render.filepath = str(out_p)
        bpy.ops.render.render(write_still=True)
        gx = idx * 384
        grid.paste(Image.open(out_p).convert("RGB"), (gx, 0))
        draw.rectangle([gx + 6, 6, gx + 170, 28], fill=(24, 24, 28))
        draw.text((gx + 12, 10), f"{label} - {albl}", fill=(248, 242, 220))
    out_sheet = ART_DIR / f"{stem}_t3_turnaround.png"
    grid.save(out_sheet)
    print(f"Saved raw turnaround: {out_sheet.name} ({len(meshes)} mesh(es), faces={sum(len(m.data.polygons) for m in meshes)})")


def transfer_rig_for_keeper(stem: str, label: str) -> None:
    raw_glb = SCRATCH / f"{stem}_t3.glb"
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # 1. Import finished reference Zookeeper (28-bone Mixamo armature + 5 baked NLA clips)
    bpy.ops.import_scene.gltf(filepath=str(REF_ZK_GLB))
    arm = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
    ref_mesh = max([o for o in bpy.data.objects if o.type == "MESH"], key=lambda o: len(o.data.vertices))

    # Put armature in exact REST pose during alignment & Data Transfer!
    # Clear imported active action (glTF importer assigns Walk as active action, overriding NLA tracks!)
    arm.animation_data.action = None
    arm.data.pose_position = "REST"
    for t in arm.animation_data.nla_tracks:
        t.mute = True
    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()

    ref_xs = [v.co.x for v in ref_mesh.data.vertices]
    ref_ys = [v.co.y for v in ref_mesh.data.vertices]
    ref_zs = [v.co.z for v in ref_mesh.data.vertices]
    ref_h = max(ref_zs) - min(ref_zs)            # 1.000
    ref_min_z = min(ref_zs)                      # 0.000
    ref_mid_x = 0.5 * (min(ref_xs) + max(ref_xs))
    ref_mid_y = 0.5 * (min(ref_ys) + max(ref_ys))

    # 2. Import raw Meshy T3 keeper mesh
    existing = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(raw_glb))
    new_objs = [o for o in bpy.data.objects if o not in existing]
    new_meshes = [o for o in new_objs if o.type == "MESH"]
    new_mesh = max(new_meshes, key=lambda o: len(o.data.vertices))
    for o in new_objs:
        if o != new_mesh:
            bpy.data.objects.remove(o, do_unlink=True)

    # Bake any parent/object transform into vertices cleanly
    bpy.ops.object.select_all(action="DESELECT")
    new_mesh.select_set(True)
    bpy.context.view_layer.objects.active = new_mesh
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # 3. Align new keeper mesh to reference Zookeeper height (female-2's twin Afro puffs add ~8% above skull)
    nxs = [v.co.x for v in new_mesh.data.vertices]
    nys = [v.co.y for v in new_mesh.data.vertices]
    nzs = [v.co.z for v in new_mesh.data.vertices]
    n_h = max(nzs) - min(nzs)
    target_h = ref_h * (1.075 if stem == "zookeeper_female_2" else 1.000)
    scale = target_h / n_h
    n_mid_x = 0.5 * (min(nxs) + max(nxs))
    n_mid_y = 0.5 * (min(nys) + max(nys))
    n_min_z = min(nzs)

    for v in new_mesh.data.vertices:
        v.co.x = (v.co.x - n_mid_x) * scale + ref_mid_x
        v.co.y = (v.co.y - n_mid_y) * scale + ref_mid_y
        v.co.z = (v.co.z - n_min_z) * scale + ref_min_z
    new_mesh.data.update()

    aligned_max_z = max(v.co.z for v in new_mesh.data.vertices)
    print(f"[{stem}] REST-aligned (scale={scale:.4f}): max_z={aligned_max_z:.3f} (ref={ref_h:.3f})")

    # 4. Transfer all 28 Mixamo vertex groups from REST-pose Zookeeper via DATA_TRANSFER (POLYINTERP_NEAREST)
    for vg in ref_mesh.vertex_groups:
        if vg.name not in new_mesh.vertex_groups:
            new_mesh.vertex_groups.new(name=vg.name)

    dt = new_mesh.modifiers.new(name="TransferWeights", type="DATA_TRANSFER")
    dt.object = ref_mesh
    dt.use_vert_data = True
    dt.data_types_verts = {"VGROUP_WEIGHTS"}
    dt.vert_mapping = "POLYINTERP_NEAREST"
    bpy.ops.object.select_all(action="DESELECT")
    new_mesh.select_set(True)
    bpy.context.view_layer.objects.active = new_mesh
    bpy.ops.object.modifier_apply(modifier=dt.name)

    # 5. Clean rigid head-hair lock + strict limb/side separation so zero boot-to-boot or hand-to-pocket cross-talk can occur
    vg_head = new_mesh.vertex_groups.get("mixamorig:Head")
    arm_vgs = [vg for vg in new_mesh.vertex_groups if any(k in vg.name for k in ("Shoulder", "Arm", "Hand"))]
    leg_l_vgs = [vg for vg in new_mesh.vertex_groups if "Left" in vg.name and any(k in vg.name for k in ("Leg", "Foot", "Toe"))]
    leg_r_vgs = [vg for vg in new_mesh.vertex_groups if "Right" in vg.name and any(k in vg.name for k in ("Leg", "Foot", "Toe"))]
    hips_leg_vgs = [vg for vg in new_mesh.vertex_groups if any(k in vg.name for k in ("Hips", "Leg", "Foot", "Toe"))]

    head_lock_idx = []
    torso_leg_idx = []
    left_side_leg_idx = []
    right_side_leg_idx = []
    outer_arm_idx = []
    for v in new_mesh.data.vertices:
        x, y, z = v.co.x, v.co.y, v.co.z
        if z > 0.68 or (z > 0.56 and y > 0.055 and abs(x) < 0.11):
            head_lock_idx.append(v.index)
        if z < 0.44 and abs(x) < 0.135:
            torso_leg_idx.append(v.index)
            if x > 0.008:
                left_side_leg_idx.append(v.index)   # character's Left leg is +X in Blender (-Y facing)
            elif x < -0.008:
                right_side_leg_idx.append(v.index)  # character's Right leg is -X in Blender (-Y facing)
        if abs(x) > 0.155 and z < 0.66:
            outer_arm_idx.append(v.index)

    if vg_head and head_lock_idx:
        for vg in new_mesh.vertex_groups:
            vg.remove(head_lock_idx)
        vg_head.add(head_lock_idx, 1.0, "REPLACE")
    for vg in arm_vgs:
        vg.remove(torso_leg_idx)
    for vg in leg_r_vgs:
        vg.remove(left_side_leg_idx)
    for vg in leg_l_vgs:
        vg.remove(right_side_leg_idx)
    for vg in hips_leg_vgs:
        vg.remove(outer_arm_idx)

    # Normalize & limit to 4 bone influences per vertex (glTF standard)
    bpy.ops.object.mode_set(mode="WEIGHT_PAINT")
    bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
    bpy.ops.object.mode_set(mode="OBJECT")

    # 6. Bind new_mesh to the finished Zookeeper armature, remove ref_mesh, and restore POSE mode!
    new_mesh.parent = arm
    arm_mod = new_mesh.modifiers.new(name="Armature", type="ARMATURE")
    arm_mod.object = arm
    bpy.data.objects.remove(ref_mesh, do_unlink=True)
    arm.data.pose_position = "POSE"
    ref_span_x = max(ref_xs) - min(ref_xs)

    # 7. Unmute all 5 NLA tracks & export canonical GLB
    for t in arm.animation_data.nla_tracks:
        t.mute = False

    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    new_mesh.select_set(True)
    bpy.context.view_layer.objects.active = arm
    out_glb = OUT_DIR / f"{stem}.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(out_glb),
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
    print(f"Exported {out_glb.name} ({out_glb.stat().st_size / 1024:.1f} KB)")

    # 8. Render 8-panel QA Contact Sheet (Idle, Walk, Run, Curious, Action + Face Close-Up)
    bpy.context.view_layer.update()
    span = max(ref_span_x, aligned_max_z)
    mid_z = 0.5 * aligned_max_z
    cam, target, d = setup_render_scene(span, mid_z, 0.0, res=(400, 450), samples=10)

    shots = [
        ("idle_f",  "Idle",    13, Vector((0.0, -d, mid_z + span * 0.06)),              "1. Idle Front"),
        ("walk_34", "Walk",    12, Vector((-d * 0.72, -d * 0.72, mid_z + span * 0.10)), "2. Walk 3/4"),
        ("walk_s",  "Walk",    12, Vector((d, -0.05, mid_z + span * 0.06)),             "3. Walk Side"),
        ("run_34",  "Run",     6,  Vector((-d * 0.72, -d * 0.72, mid_z + span * 0.10)), "4. Run 3/4"),
        ("cur_f",   "Curious", 12, Vector((0.0, -d, mid_z + span * 0.06)),              "5. Curious Front"),
        ("act_34",  "Action",  12, Vector((-d * 0.72, -d * 0.72, mid_z + span * 0.10)), "6. Action Lunge 3/4"),
        ("act_s",   "Action",  12, Vector((d, -0.05, mid_z + span * 0.06)),             "7. Action Side"),
        ("face_cu", "Idle",    1,  Vector((-d * 0.25, -d * 0.55, aligned_max_z * 0.78)), "8. Face & Hair CU"),
    ]
    grid = Image.new("RGB", (1612, 908), (45, 45, 50))
    draw = ImageDraw.Draw(grid)
    for idx, (sname, clip, frame, cpos, lbl) in enumerate(shots):
        for t in arm.animation_data.nla_tracks:
            t.mute = (t.name != clip)
        bpy.context.scene.frame_set(frame)
        cam.location = cpos
        tgt = Vector((0.0, 0.0, aligned_max_z * 0.76)) if sname == "face_cu" else target
        cam.rotation_euler = (tgt - cpos).to_track_quat("-Z", "Y").to_euler()
        out_p = SCRATCH / f"qa_{stem}_{sname}.png"
        bpy.context.scene.render.filepath = str(out_p)
        bpy.ops.render.render(write_still=True)
        col, row = idx % 4, idx // 4
        gx, gy = col * 404, row * 454
        grid.paste(Image.open(out_p).convert("RGB"), (gx, gy))
        draw.rectangle([gx + 6, gy + 6, gx + 210, gy + 30], fill=(24, 24, 28))
        draw.text((gx + 14, gy + 12), f"{lbl}", fill=(248, 242, 220))
    out_sheet = ART_DIR / f"qa_{stem}_full_8panel.png"
    grid.save(out_sheet)
    print("Saved 8-panel QA Contact Sheet:", out_sheet)


def main() -> None:
    turnarounds_only = "--turnarounds-only" in sys.argv
    only_filter = [a for a in sys.argv[sys.argv.index("--") + 1 :] if not a.startswith("--")] if "--" in sys.argv else []
    targets = [k for k in KEEPERS if not only_filter or k[0] in only_filter]
    for stem, label in targets:
        if turnarounds_only:
            render_raw_turnaround(stem, label)
        else:
            transfer_rig_for_keeper(stem, label)


if __name__ == "__main__":
    main()
