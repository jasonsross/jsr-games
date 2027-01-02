"""Build the eight keepers: one skeleton, one set of motions, each with his or her own hands and arms.

Male 1 came from Meshy rigged, with a walk and a run. The other seven came as plain models, so they
take his skeleton and skin weights. Then, for each keeper:
  keeper_hands.py    finds the fingers, adds finger bones, cleans the paint on the hands
  keeper_motions.py  adds the net and works out every motion for that keeper's own arms

  python build_keepers.py -- zookeeper_male_2        (one or more names; all eight if none)
"""

import pathlib
import sys

import bpy

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import keeper_hands
import keeper_motions
import zb2_paths as paths
from bpy_compat import action_fcurves

KEEPERS = ("zookeeper", "zookeeper_male_2", "zookeeper_male_3", "zookeeper_male_4",
           "zookeeper_female", "zookeeper_female_2", "zookeeper_female_3", "zookeeper_female_4")
CLIPS = ("Idle", "Curious", "Walk", "Run", "NetSwing", "HoldNet", "Slip", "Dizzy", "GetUp", "Stagger")
# Male 1's hands came out about a quarter bigger than everyone else's.
HAND_SIZE = {"zookeeper": 0.82}


def load_male_1():
    """His model, skeleton, and the poses of Meshy's walk and run."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = keeper_motions.FPS
    bpy.ops.import_scene.gltf(filepath=str(paths.RAW / "zookeeper_run.glb"))
    run = next(o for o in bpy.data.objects if o.type == "ARMATURE").animation_data.action
    run.use_fake_user = True
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.import_scene.gltf(filepath=str(paths.RAW / "zookeeper_walk.glb"))
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    mesh = max((o for o in bpy.data.objects if o.type == "MESH"), key=lambda o: len(o.data.vertices))
    for o in list(bpy.data.objects):
        if o not in (arm, mesh):
            bpy.data.objects.remove(o, do_unlink=True)
    walk = arm.animation_data.action
    for t in list(arm.animation_data.nla_tracks):
        arm.animation_data.nla_tracks.remove(t)
    meshy = {"Walk": keeper_motions.read_clip(arm, walk), "Run": keeper_motions.read_clip(arm, run)}
    for action in (walk, run):
        bpy.data.actions.remove(action)
    return arm, mesh, meshy


def repair_calf_paint(mesh):
    """Male 1's inner calves were painted wrongly; use the repaired texture."""
    image = bpy.data.images.load(str(paths.FIXES / "zookeeper_albedo.webp"))
    image.pack()
    for mat in mesh.data.materials:
        for n in mat.node_tree.nodes:
            if n.type == "TEX_IMAGE" and n.image and n.image.name.startswith("texture_0"):
                n.image = image


def dress(arm, ref_mesh, stem):
    """Put another keeper's model on Male 1's skeleton."""
    raw_glb = paths.RAW / f"{stem}_t3.glb"
    arm.data.pose_position = "REST"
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
    print(f"{stem}: scaled by {scale:.4f}, {aligned_max_z:.3f} tall")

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

    new_mesh.parent = arm
    new_mesh.modifiers.new(name="Armature", type="ARMATURE").object = arm
    bpy.data.objects.remove(ref_mesh, do_unlink=True)
    arm.data.pose_position = "POSE"
    return new_mesh


def make(stem):
    """A keeper ready to animate."""
    arm, mesh, meshy = load_male_1()
    if stem == "zookeeper":
        repair_calf_paint(mesh)
    else:
        mesh = dress(arm, mesh, stem)
    hands = keeper_hands.fit(arm, mesh, HAND_SIZE.get(stem, 1.0))
    net = keeper_motions.add_net(arm)
    return arm, mesh, net, keeper_motions.Keeper(arm, mesh, hands), meshy


def export(arm, objects, path):
    for action in bpy.data.actions:
        for fc in action_fcurves(action):
            for kp in fc.keyframe_points:
                kp.interpolation = "LINEAR"
    for t in arm.animation_data.nla_tracks:
        t.mute = False
    bpy.ops.object.select_all(action="DESELECT")
    for o in (arm, *objects):
        o.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.export_scene.gltf(
        filepath=str(path), export_format="GLB", use_selection=True, export_yup=True, export_apply=False,
        export_animations=True, export_animation_mode="NLA_TRACKS", export_nla_strips=True,
        export_skins=True, export_all_influences=False, export_image_format="AUTO")


def main():
    names = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else KEEPERS
    for stem in names:
        arm, mesh, net, keeper, meshy = make(stem)
        for clip in CLIPS:
            keeper_motions.bake(arm, keeper, clip, meshy)
            if keeper.worst > 0.012:
                print(f"{stem} {clip}: an arm or leg falls {keeper.worst * 100:.1f}% of his height short")
        export(arm, (mesh, net), paths.CHARACTERS / f"{stem}.glb")


if __name__ == "__main__":
    main()
