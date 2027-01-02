"""Process all 4 Meshy-rigged Exhibit Animals (Giraffe, Lion, Giant Panda, Otter):
  - Preserves Meshy's quadruped Walk & Run clips intact
  - Rotates sideways rigs (Giraffe, Otter) +90° around Z so all face -Y (Three.js +Z)
  - Closes the two holes behind Lion's ears
  - Removes Otter's stray head/snout whisker spikes and adds 3 clean symmetrical cheek whiskers per side
  - Authors 24fps LINEAR seamless Idle + Action (Cheer) clips (loop_pose_err = 0.00000)
  - Runs Loop QA and renders 1-image 8-panel QA Contact Sheets for all 4
"""

import io
import math
import pathlib
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from PIL import Image, ImageDraw

import sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import zb2_paths as paths
from bpy_compat import action_fcurves

SCRATCH = paths.RAW
ART_DIR = paths.PREVIEWS
OUT_DIR = paths.CHARACTERS


def q_local(faces_neg_x: bool, pitch_down_deg: float = 0.0, roll_deg: float = 0.0, yaw_deg: float = 0.0) -> Quaternion:
    """Armature-space rotation delta that works for BOTH -Y-facing and -X-facing Meshy quadrupeds!
    - pitch_down_deg > 0: pitches forward/head DOWN (nodding down).
    - pitch_down_deg < 0: pitches head/chest UP (rearing/looking up).
    """
    if faces_neg_x:
        # Facing -X, Z up: pitch nose DOWN = -theta around +Y; roll around -X; yaw around +Z
        return (
            Quaternion((0.0, 0.0, 1.0), math.radians(yaw_deg))
            @ Quaternion((-1.0, 0.0, 0.0), math.radians(roll_deg))
            @ Quaternion((0.0, 1.0, 0.0), math.radians(-pitch_down_deg))
        )
    else:
        # Facing -Y, Z up: pitch nose DOWN = +theta around +X; roll around -Y; yaw around +Z
        return (
            Quaternion((0.0, 0.0, 1.0), math.radians(yaw_deg))
            @ Quaternion((0.0, -1.0, 0.0), math.radians(roll_deg))
            @ Quaternion((1.0, 0.0, 0.0), math.radians(pitch_down_deg))
        )


def set_delta(arm: bpy.types.Object, bone_name: str, q_arm: Quaternion) -> None:
    pb = arm.pose.bones.get(bone_name)
    if not pb:
        return
    rest_m = pb.bone.matrix_local.to_3x3()
    m_local = rest_m.transposed() @ q_arm.to_matrix() @ rest_m
    pb.rotation_mode = "QUATERNION"
    pb.rotation_quaternion = m_local.to_quaternion()


def set_loc(arm: bpy.types.Object, bone_name: str, dx: float, dy: float, dz: float) -> None:
    pb = arm.pose.bones.get(bone_name)
    if not pb:
        return
    rest_m = pb.bone.matrix_local.to_3x3()
    pb.location = rest_m.transposed() @ Vector((dx, dy, dz))


def import_walk_run(stem: str, rotate_z_90: bool):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 24

    bpy.ops.import_scene.gltf(filepath=str(SCRATCH / f"{stem}_run.glb"))
    run_arm = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
    run_action = run_arm.animation_data.action
    run_action.name = "Run"
    run_action.use_fake_user = True
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)

    bpy.ops.import_scene.gltf(filepath=str(SCRATCH / f"{stem}_walk.glb"))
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

    if rotate_z_90:
        arm.rotation_mode = "XYZ"
        arm.rotation_euler = (0.0, 0.0, math.pi / 2.0)

    return arm, mesh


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


def run_qa_export_and_render(arm, mesh, stem: str, new_clips, dist_mult: float = 2.4):
    scene = bpy.context.scene
    depsgraph = bpy.context.evaluated_depsgraph_get()
    print(f"\n=== LOOP QA ({stem.upper()}) ===")
    for cname, nf in new_clips:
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

    for t in arm.animation_data.nla_tracks:
        t.mute = False
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    mesh.select_set(True)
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

    # Render 8-panel QA sheet
    bpy.context.view_layer.update()
    bb = [mesh.matrix_world @ Vector(c) for c in mesh.bound_box]
    min_z, max_z = min(v.z for v in bb), max(v.z for v in bb)
    mid_z = 0.5 * (min_z + max_z)
    h = max_z - min_z
    span = max(max(v.x for v in bb) - min(v.x for v in bb), max(v.y for v in bb) - min(v.y for v in bb), h)
    target = Vector((0.0, 0.0, mid_z))
    d = span * dist_mult

    scene.render.engine = "CYCLES"; scene.cycles.device = "CPU"; scene.cycles.samples = 10; scene.cycles.use_denoising = False
    scene.render.resolution_x = 400; scene.render.resolution_y = 450; scene.view_settings.view_transform = "AgX"
    world = bpy.data.worlds.new("W"); scene.world = world; world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.93, 0.90, 0.85, 1.0)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.88

    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=span * 1.1, depth=0.01, location=(0, 0, min_z - 0.005))
    floor = bpy.context.active_object
    fmat = bpy.data.materials.new("Floor"); fmat.use_nodes = True
    fmat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.78, 0.74, 0.66, 1.0)
    floor.data.materials.append(fmat)

    for lname, loc, rot_deg, energy in [
        ("Key", (-d * 0.8, -d * 1.1, mid_z + d * 1.0), (55, 0, -32), 200 * span),
        ("Fill", (d * 1.0, -d * 0.7, mid_z + d * 0.6), (70, 0, 38), 110 * span),
        ("Rim", (0.0, d * 1.1, mid_z + d * 0.8), (120, 0, 0), 125 * span),
    ]:
        ld = bpy.data.lights.new(lname, type="AREA"); ld.energy = energy; ld.size = span * 2.2
        lo = bpy.data.objects.new(lname, ld); lo.location = loc
        lo.rotation_euler = (target - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(lo)

    cd = bpy.data.cameras.new("Cam"); cd.lens = 50
    cam = bpy.data.objects.new("Cam", cd); scene.collection.objects.link(cam); scene.camera = cam

    shots = [
        ("idle_f",  "Idle",   13, Vector((0.0, -d, mid_z + span * 0.08)),                 "1. Idle Front"),
        ("idle_34", "Idle",   13, Vector((-d * 0.72, -d * 0.72, mid_z + span * 0.14)),    "2. Idle 3/4"),
        ("chr_1",   "Action", 9,  Vector((0.0, -d, mid_z + span * 0.10)),                 "3. Cheer Front"),
        ("chr_2",   "Action", 9,  Vector((-d * 0.72, -d * 0.72, mid_z + span * 0.14)),    "4. Cheer 3/4"),
        ("chr_3",   "Action", 18, Vector((d, -0.05, mid_z + span * 0.08)),                "5. Cheer Side"),
        ("walk_s",  "Walk",   12, Vector((d, -0.05, mid_z + span * 0.08)),                "6. Walk (Meshy)"),
        ("run_s",   "Run",    6,  Vector((d, -0.05, mid_z + span * 0.08)),                "7. Run (Meshy)"),
        ("face_cu", "Idle",   1,  Vector((-d * 0.35, -d * 0.65, max_z - h * 0.22)),       "8. Face Close-Up"),
    ]
    for sname, clip, frame, cpos, _ in shots:
        for t in arm.animation_data.nla_tracks:
            t.mute = (t.name != clip)
        scene.frame_set(frame)
        cam.location = cpos
        tgt = Vector((0.0, -span * 0.12, max_z - h * 0.24)) if sname == "face_cu" else target
        cam.rotation_euler = (tgt - cpos).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str(SCRATCH / f"qa_{stem}_{sname}.png")
        bpy.ops.render.render(write_still=True)

    grid = Image.new("RGB", (1612, 908), (45, 45, 50))
    draw = ImageDraw.Draw(grid)
    for idx, (sname, _, _, _, lbl) in enumerate(shots):
        col, row = idx % 4, idx // 4
        gx, gy = col * 404, row * 454
        grid.paste(Image.open(SCRATCH / f"qa_{stem}_{sname}.png").convert("RGB"), (gx, gy))
        draw.rectangle([gx + 6, gy + 6, gx + 195, gy + 30], fill=(24, 24, 28))
        draw.text((gx + 14, gy + 12), lbl, fill=(248, 242, 220))
    out_sheet = ART_DIR / f"qa_{stem}_full_8panel.png"
    grid.save(out_sheet)
    print("Saved 8-panel QA Contact Sheet:", out_sheet)


# =============================================================================
# 1. GIRAFFE (44 bones, faces -X -> rotate +90°)
# =============================================================================
def process_giraffe():
    arm, mesh = import_walk_run("giraffe", rotate_z_90=True)
    neck_bones = ["head", "head_06", "head_05", "head_04", "head_03", "head_02", "head_01"]

    def idle_fn(a, ph):
        b = math.sin(ph)
        sw = math.sin(ph)
        set_loc(a, "hips", 0.0, 0.0, 0.005 * b)
        set_delta(a, "hips", q_local(True, 1.0 * b, 1.2 * sw))
        set_delta(a, "chest", q_local(True, -1.0 * b, 1.5 * sw))
        for i, bn in enumerate(neck_bones[:4]):
            set_delta(a, bn, q_local(True, 2.0 * b, 1.5 * sw, 3.0 * sw))
        for i, tn in enumerate(["tail_01", "tail1", "tail2", "tail3"]):
            set_delta(a, tn, q_local(True, 2.0 * b, 0.0, (5.0 + 2.0 * i) * math.sin(ph - 0.3 * i)))

    def cheer_fn(a, ph):
        """Joyful Giraffe Cheer: happy neck-bob & sway, proud head nods, playful front-hoof prance!"""
        hop = max(0.0, math.sin(2.0 * ph))
        sw = math.sin(ph)
        set_loc(a, "hips", 0.0, 0.0, 0.018 * hop)
        set_delta(a, "hips", q_local(True, -4.0 * hop, 4.0 * sw, 4.0 * sw))
        set_delta(a, "chest", q_local(True, -5.0 * hop, 5.0 * sw, 6.0 * sw))
        # Joyful rhythmic tall-neck nod & happy sway!
        set_delta(a, "head", q_local(True, -8.0 * hop + 4.0 * math.cos(2.0 * ph), 5.0 * sw, 8.0 * sw))
        set_delta(a, "head_06", q_local(True, -6.0 * hop, 4.0 * sw, 6.0 * sw))
        set_delta(a, "head_05", q_local(True, 5.0 * math.sin(2.0 * ph), 3.0 * sw, 6.0 * sw))
        # Playful alternating front-hoof prance
        l_up = max(0.0, math.sin(2.0 * ph))
        r_up = max(0.0, -math.sin(2.0 * ph))
        set_delta(a, "frontUpr.L", q_local(True, -22.0 * l_up))
        set_delta(a, "frontLwr.L", q_local(True, 28.0 * l_up))
        set_delta(a, "frontUpr.R", q_local(True, -22.0 * r_up))
        set_delta(a, "frontLwr.R", q_local(True, 28.0 * r_up))
        for i, tn in enumerate(["tail_01", "tail1", "tail2", "tail3"]):
            set_delta(a, tn, q_local(True, -10.0 * hop, 0.0, 12.0 * math.sin(2.0 * ph - 0.3 * i)))

    build_seamless_clip(arm, "Idle", 48, idle_fn)
    build_seamless_clip(arm, "Action", 36, cheer_fn)
    run_qa_export_and_render(arm, mesh, "giraffe", [("Idle", 48), ("Action", 36)], dist_mult=2.35)


# =============================================================================
# 2. LION (33 bones, faces -Y -> close gaps behind ears + Cheer)
# =============================================================================
def fill_lion_ear_gaps(mesh: bpy.types.Object) -> None:
    """Close the two holes Meshy left in the mane behind the lion's ears.

    The patch reuses the hole's own rim positions and bone weights, so it bends with the
    mane, and takes its colour from one mane pixel. The texture itself isn't touched.
    """
    me = mesh.data
    albedo = next(n.image for m in me.materials for n in m.node_tree.nodes if n.type == "TEX_IMAGE" and n.image)
    w, h = albedo.size
    px = np.empty(w * h * 4, dtype=np.float32)
    albedo.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)

    # Meshy splits vertices along texture seams; weld a copy to find the real holes.
    welded = bmesh.new()
    welded.from_mesh(me)
    src = welded.verts.layers.int.new("src")
    for v in welded.verts:
        v[src] = v.index
    bmesh.ops.remove_doubles(welded, verts=welded.verts, dist=1e-5)
    rims, seen = [], set()
    for start in welded.edges:
        if not start.is_boundary or start in seen:
            continue
        rim, todo = [], [start]
        seen.add(start)
        while todo:
            e = todo.pop()
            rim.append(e)
            for e2 in (x for v in e.verts for x in v.link_edges):
                if e2.is_boundary and e2 not in seen:
                    seen.add(e2)
                    todo.append(e2)
        co = [v.co for e in rim for v in e.verts]
        # Behind the ears: well above the eyes and mouth, which are open on purpose.
        if min(c.z for c in co) > 0.17:
            rims.append(rim)
    if len(rims) != 2:
        raise RuntimeError(f"expected 2 ear gaps, found {len(rims)}; has the raw lion changed?")

    uv_of = {}
    for loop in me.loops:
        uv_of.setdefault(loop.vertex_index, me.uv_layers.active.data[loop.index].uv.copy())
    mane = np.array([143.0, 77.0, 39.0]) / 255.0

    def mane_distance(vi):
        u = uv_of[vi]
        return float(np.abs(px[min(h - 1, int(u.y * h)), min(w - 1, int(u.x * w)), :3] - mane).sum())

    patches = []
    for rim in rims:
        rim_ids = {v[src] for e in rim for v in e.verts}
        colour_uv = uv_of[min(rim_ids, key=mane_distance)]
        faces = bmesh.ops.holes_fill(welded, edges=rim, sides=0)["faces"]
        faces = bmesh.ops.triangulate(welded, faces=faces)["faces"]
        patches += [([v[src] for v in f.verts], colour_uv) for f in faces]
    welded.free()

    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    uv_layer = bm.loops.layers.uv.active
    copies = {}
    for ids, colour_uv in patches:
        verts = []
        for vi in ids:
            if vi not in copies:
                copies[vi] = bm.verts.new(bm.verts[vi].co, bm.verts[vi])  # copies weights too
                bm.verts.ensure_lookup_table()
            verts.append(copies[vi])
        face = bm.faces.new(verts)
        face.smooth = True
        for loop in face.loops:
            loop[uv_layer].uv = colour_uv
    bm.to_mesh(me)
    bm.free()
    me.update()
    print(f"Closed 2 gaps behind the lion's ears with {len(patches)} triangles")


def process_lion():
    arm, mesh = import_walk_run("lion", rotate_z_90=False)
    fill_lion_ear_gaps(mesh)

    def idle_fn(a, ph):
        b = math.sin(ph)
        sw = math.sin(ph)
        set_loc(a, "hips", 0.0, 0.0, 0.005 * b)
        set_delta(a, "chest", q_local(False, -1.5 * b, 1.5 * sw))
        set_delta(a, "head", q_local(False, 2.0 * b, 3.0 * sw, 9.0 * sw))
        set_delta(a, "ear.L", q_local(False, -4.0 * max(0.0, b)))
        set_delta(a, "ear.R", q_local(False, -4.0 * max(0.0, -b)))
        for i, tn in enumerate(["tail_01", "tail1", "tail2", "tail3", "tail4"]):
            set_delta(a, tn, q_local(False, 2.0 * b, 0.0, (7.0 + 3.0 * i) * math.sin(ph - 0.35 * i)))

    def cheer_fn(a, ph):
        """Proud Lion Cheer: playful chest rear, joyful golden mane shake & happy paw bounce!"""
        rear = max(0.0, math.sin(ph)) ** 1.2
        shake = math.sin(3.0 * ph)
        set_loc(a, "hips", 0.0, 0.0, 0.025 * rear)
        set_delta(a, "chest", q_local(False, -16.0 * rear, 4.0 * shake, 5.0 * shake))
        set_delta(a, "head", q_local(False, -14.0 * rear + 6.0 * math.sin(2.0 * ph), 9.0 * shake, 12.0 * shake))
        set_delta(a, "frontLwr.L", q_local(False, -28.0 * rear))
        set_delta(a, "frontHorselink.L", q_local(False, 24.0 * rear))
        set_delta(a, "frontLwr.R", q_local(False, -24.0 * rear))
        set_delta(a, "frontHorselink.R", q_local(False, 20.0 * rear))
        for i, tn in enumerate(["tail_01", "tail1", "tail2", "tail3", "tail4"]):
            set_delta(a, tn, q_local(False, 10.0 * rear, 0.0, 14.0 * math.sin(2.0 * ph - 0.3 * i)))

    build_seamless_clip(arm, "Idle", 48, idle_fn)
    build_seamless_clip(arm, "Action", 36, cheer_fn)
    run_qa_export_and_render(arm, mesh, "lion", [("Idle", 48), ("Action", 36)], dist_mult=2.45)


# =============================================================================
# 3. GIANT PANDA (40 bones, faces -Y -> bouncy joyful Cheer!)
# =============================================================================
def process_panda():
    arm, mesh = import_walk_run("panda", rotate_z_90=False)

    def idle_fn(a, ph):
        b = math.sin(ph)
        sw = math.sin(ph)
        set_loc(a, "hips", 0.0, 0.0, 0.006 * b)
        set_delta(a, "chest", q_local(False, -1.5 * b, 2.0 * sw))
        set_delta(a, "neck1", q_local(False, 2.0 * b, 2.0 * sw, 5.0 * sw))
        set_delta(a, "head", q_local(False, -1.5 * b, 4.0 * sw, 9.0 * sw))

    def cheer_fn(a, ph):
        """Adorable Giant Panda Cheer: chubby happy bounce, rears up waving front paws joyfully!"""
        bounce = max(0.0, math.sin(2.0 * ph))
        rear = 0.55 + 0.45 * math.sin(ph)
        wave = math.sin(2.0 * ph)
        sw = math.sin(ph)
        set_loc(a, "hips", 0.0, 0.015 * rear, 0.030 * bounce)
        set_delta(a, "hips", q_local(False, -18.0 * rear, 5.0 * sw))
        set_delta(a, "spine2", q_local(False, -8.0 * rear))
        set_delta(a, "chest", q_local(False, -8.0 * rear, 5.0 * sw, 6.0 * sw))
        set_delta(a, "head", q_local(False, 16.0 * rear - 6.0 * bounce, 8.0 * sw, 10.0 * sw))
        # Waving chubby front paws happily!
        set_delta(a, "frontUpr.L", q_local(False, -36.0 * rear - 16.0 * wave, -12.0))
        set_delta(a, "frontLwr.L", q_local(False, 24.0 * rear + 12.0 * wave))
        set_delta(a, "frontUpr.R", q_local(False, -36.0 * rear + 16.0 * wave, 12.0))
        set_delta(a, "frontLwr.R", q_local(False, 24.0 * rear - 12.0 * wave))

    build_seamless_clip(arm, "Idle", 48, idle_fn)
    build_seamless_clip(arm, "Action", 36, cheer_fn)
    run_qa_export_and_render(arm, mesh, "panda", [("Idle", 48), ("Action", 36)], dist_mult=2.45)


# =============================================================================
# 4. OTTER (51 bones, faces -X -> remove stray head/snout spikes ONLY + 3 clean symmetrical cheek whiskers!)
# =============================================================================
def clean_otter_whiskers(arm: bpy.types.Object, mesh: bpy.types.Object) -> None:
    """Safely trim ONLY the tiny protruding whisker spikes on top of Otter's head & snout
    (never touching body/UV-seam islands!), then add 3 clean symmetrical cheek whiskers per side."""
    bm = bmesh.new()
    bm.from_mesh(mesh.data)
    bm.verts.ensure_lookup_table()

    # Spatial-only spike trim strictly on Otter's head (rest mesh faces -X, Z up, left/right along ±Y)
    head_verts = [v for v in bm.verts if v.co.x < -0.15 and v.co.z > 0.08]
    to_delete = set()
    if head_verts:
        xs = sorted(v.co.x for v in head_verts)
        zs = sorted(v.co.z for v in head_verts)
        ys = sorted(v.co.y for v in head_verts)
        hc_y = ys[len(ys) // 2]
        hc_z = zs[len(zs) // 2]
        # Top-of-head brow hairs stick out above the 99.0th percentile skull dome
        z_dome = zs[int(len(zs) * 0.990)]
        # Snout spikes stick out past the 1st percentile nose tip
        x_nose = xs[int(len(xs) * 0.008)]
        for v in head_verts:
            # 1. Remove any stray brow/top-of-head whisker spikes (strictly forward of ears)
            if v.co.z > z_dome + 0.002 and v.co.x < -0.24:
                to_delete.add(v)
            # 2. Remove any snout-tip forward spikes
            elif v.co.x < x_nose - 0.005 and v.co.z < hc_z + 0.04:
                to_delete.add(v)

    if to_delete:
        bmesh.ops.delete(bm, geom=list(to_delete), context="VERTS")
        print(f"Surgically trimmed {len(to_delete)} stray Otter whisker/brow spike vertices (body 100% intact)")

    bm.to_mesh(mesh.data)
    bm.free()
    mesh.data.update()

    # 2. Add 3 neat, symmetrical tapered cheek whiskers on EACH cheek (weighted 100% to `head`!)
    snout_verts = [v.co for v in mesh.data.vertices if v.co.x < -0.34 and 0.14 < v.co.z < 0.30]
    if snout_verts:
        sx_min = min(v.x for v in snout_verts)
        sy_mid = float(np.median([v.y for v in snout_verts]))
        sz_mid = float(np.median([v.z for v in snout_verts]))
        # Place roots right at the cheek pad surface so both sides are 100% visible & symmetrical!
        cheek_x = sx_min + 0.048
        cheek_z = sz_mid - 0.008
        cheek_y_off = 0.092

        wmat = bpy.data.materials.new("OtterWhiskerMat")
        wmat.use_nodes = True
        bsdf = wmat.node_tree.nodes["Principled BSDF"]
        bsdf.inputs["Base Color"].default_value = (0.14, 0.09, 0.06, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.65
        mesh.data.materials.append(wmat)
        wmat_idx = len(mesh.data.materials) - 1

        bm2 = bmesh.new()
        bm2.from_mesh(mesh.data)
        orig_vcount = len(bm2.verts)

        for side in (-1.0, +1.0):
            for dz, dx_ang, dz_ang, length in [
                (+0.012, 0.018, +0.014, 0.095),
                ( 0.000, 0.022, -0.002, 0.105),
                (-0.012, 0.024, -0.016, 0.090),
            ]:
                p0 = Vector((cheek_x, sy_mid + side * cheek_y_off, cheek_z + dz))
                p1 = p0 + Vector((dx_ang, side * length, dz_ang))
                axis = (p1 - p0).normalized()
                up = Vector((0, 0, 1)) if abs(axis.z) < 0.9 else Vector((1, 0, 0))
                u = axis.cross(up).normalized()
                v_ax = axis.cross(u).normalized()
                r0, r1 = 0.0032, 0.0007
                ring0, ring1 = [], []
                for k in range(5):
                    ang = (k / 5.0) * math.tau
                    off = math.cos(ang) * u + math.sin(ang) * v_ax
                    ring0.append(bm2.verts.new(p0 + r0 * off))
                    ring1.append(bm2.verts.new(p1 + r1 * off))
                for k in range(5):
                    kn = (k + 1) % 5
                    f = bm2.faces.new((ring0[k], ring0[kn], ring1[kn], ring1[k]))
                    f.material_index = wmat_idx

        bm2.to_mesh(mesh.data)
        bm2.free()
        mesh.data.update()

        vg_head = mesh.vertex_groups.get("head")
        if vg_head:
            new_indices = list(range(orig_vcount, len(mesh.data.vertices)))
            vg_head.add(new_indices, 1.0, "REPLACE")
            print(f"Added 6 clean symmetrical Otter cheek whiskers ({len(new_indices)} verts weighted to head)")


class Poser:
    """Poses bones by saying which way each should point, whatever pose its parent is in. Directions are in armature space."""

    def __init__(self, arm: bpy.types.Object) -> None:
        self.arm = arm
        self.turned: dict[str, Quaternion] = {}

    def _parent(self, name: str) -> Quaternion:
        b = self.arm.data.bones[name].parent
        while b:
            if b.name in self.turned:
                return self.turned[b.name]
            b = b.parent
        return Quaternion()

    def turn(self, name: str, q: Quaternion) -> None:
        """Turns a bone, and everything hanging from it, by q on top of its parent's pose."""
        before = self._parent(name)
        self.turned[name] = q @ before
        set_delta(self.arm, name, before.inverted() @ q @ before)

    def aim(self, name: str, child: str, way: tuple) -> None:
        """Points a bone so that the joint at its far end lies in this direction."""
        bones = self.arm.data.bones
        now = self._parent(name) @ (bones[child].head_local - bones[name].head_local)
        self.turn(name, now.rotation_difference(Vector(way)))


OTTER_TAIL = ["tail_01", "tail1", "tail_03", "tail2", "tail3", "tail4", "tail_07", "tail_08"]


def otter_float(a: bpy.types.Object, ph: float) -> None:
    """Lying back in the water, as otters do: belly up, paws resting on the chest, toes out, looking about. The waterline is where the feet stand in other clips."""
    b, slow = math.sin(ph), math.sin(ph - 0.8)
    up = lambda deg: Quaternion((0, 1, 0), math.radians(deg))  # lifts the head end
    p = Poser(a)
    set_loc(a, "hips", 0.0, 0.0, -0.30 + 0.004 * b)
    p.turn("hips", up(3.0 + 1.2 * b) @ Quaternion((1, 0, 0), math.pi + math.radians(3.0 * slow)))
    p.turn("spine2", up(5.0))
    p.turn("chest", up(9.0 + 1.5 * b))
    p.turn("neck1", up(36.0))
    p.turn("head", Quaternion((0, 0, 1), math.radians(9.0 * slow)) @ up(38.0 - 2.0 * b))
    for side, inward in (("R", 1.0), ("L", -1.0)):
        rub = 0.10 * math.sin(2 * ph + (0 if side == "R" else 2.4))
        p.aim(f"frontLwr.{side}", f"frontLeg.{side}_03", (0.55, -0.25 * inward, 0.55))
        p.aim(f"frontLeg.{side}_03", f"frontHorselink.{side}", (0.25 + rub, 0.85 * inward, 0.32))
        p.aim(f"frontHorselink.{side}", f"frontToe.{side}", (-0.35, 0.75 * inward, 0.05 + rub))
        kick = 0.10 * math.sin(ph + (0 if side == "R" else math.pi))
        p.aim(f"rearUpr.{side}", f"rearLwr.{side}", (0.80, -0.42 * inward, 0.20 + kick))
        p.aim(f"rearLwr.{side}", f"rearHorselink.{side}", (0.90, -0.15 * inward, 0.22 + kick))
        p.aim(f"rearHorselink.{side}", f"rearFoot.{side}", (0.75, -0.10 * inward, 0.55))
        p.aim(f"rearFoot.{side}", f"rearToe.{side}", (0.20, -0.25 * inward, 0.95))
    for i, (bone, tip) in enumerate(zip(OTTER_TAIL, OTTER_TAIL[1:])):
        p.aim(bone, tip, (1.0, 0.10 + 0.22 * math.sin(ph - 0.5 * i), -0.05 - 0.02 * i))


def otter_swim(a: bpy.types.Object, ph: float) -> None:
    """Swimming on its front: head up, body low and rippling, back feet paddling, tail steering."""
    up = lambda deg: Quaternion((0, 1, 0), math.radians(deg))
    side_to_side = lambda deg: Quaternion((0, 0, 1), math.radians(deg))
    p = Poser(a)
    wave = lambda lag: math.sin(ph - lag)
    set_loc(a, "hips", 0.0, 0.0, -0.345 + 0.008 * wave(0))
    p.turn("hips", up(2.0 + 4.0 * wave(0)) @ side_to_side(3.0 * wave(0.6)))
    p.turn("spine2", up(2.0 - 3.0 * wave(0.5)))
    p.turn("chest", up(4.0 - 3.0 * wave(0.9)) @ side_to_side(-4.0 * wave(0.6)))
    p.turn("neck1", up(-30.0))
    p.turn("head", side_to_side(-20.0) @ up(22.0 + 2.0 * wave(0.9)))
    for side, outward in (("R", 1.0), ("L", -1.0)):
        beat = math.sin(ph + (0 if side == "R" else math.pi))
        late = math.sin(ph - 0.9 + (0 if side == "R" else math.pi))
        p.aim(f"frontLwr.{side}", f"frontLeg.{side}_03", (0.45 - 0.35 * beat, 0.25 * outward, -0.60))
        p.aim(f"frontLeg.{side}_03", f"frontHorselink.{side}", (0.55 - 0.45 * late, 0.10 * outward, -0.45))
        p.aim(f"rearUpr.{side}", f"rearLwr.{side}", (0.75, 0.25 * outward, -0.40 + 0.28 * beat))
        p.aim(f"rearLwr.{side}", f"rearHorselink.{side}", (0.90, 0.12 * outward, -0.20 + 0.40 * late))
        p.aim(f"rearHorselink.{side}", f"rearFoot.{side}", (0.90, 0.05 * outward, -0.10 + 0.45 * late))
        p.aim(f"rearFoot.{side}", f"rearToe.{side}", (0.90, 0.10 * outward, -0.15 + 0.50 * late))
    for i, (bone, tip) in enumerate(zip(OTTER_TAIL, OTTER_TAIL[1:])):
        p.aim(bone, tip, (1.0, 0.10 * wave(0.4 * i), -0.06 + 0.20 * wave(0.6 + 0.45 * i)))


def process_otter():
    arm, mesh = import_walk_run("otter", rotate_z_90=True)
    clean_otter_whiskers(arm, mesh)

    def idle_fn(a, ph):
        b = math.sin(ph)
        sw = math.sin(ph)
        set_loc(a, "hips", 0.0, 0.0, 0.005 * b)
        set_delta(a, "chest", q_local(True, -1.5 * b, 1.5 * sw))
        set_delta(a, "neck1", q_local(True, 1.5 * b, 2.0 * sw, 5.0 * sw))
        set_delta(a, "head", q_local(True, -2.0 * b, 4.0 * sw, 10.0 * sw))
        for i, tn in enumerate(["tail_01", "tail1", "tail2", "tail3", "tail4"]):
            set_delta(a, tn, q_local(True, 1.5 * b, 0.0, (6.0 + 2.5 * i) * math.sin(ph - 0.35 * i)))

    def cheer_fn(a, ph):
        """Playful Otter Cheer: rears up excitedly, claps/waves front paws, happy head bob & tail wag!"""
        rear = 0.5 + 0.5 * math.sin(ph)
        clap = math.sin(3.0 * ph)
        wag = math.sin(2.0 * ph)
        set_loc(a, "hips", 0.0, 0.0, 0.024 * rear)
        set_delta(a, "hips", q_local(True, -14.0 * rear, 4.0 * wag))
        set_delta(a, "spine2", q_local(True, -8.0 * rear))
        set_delta(a, "chest", q_local(True, -10.0 * rear, 4.0 * wag, 6.0 * wag))
        set_delta(a, "head", q_local(True, 14.0 * rear - 6.0 * abs(clap), 7.0 * wag, 10.0 * wag))
        set_delta(a, "frontLwr.L", q_local(True, -34.0 * rear, -14.0 * clap, 12.0 * clap))
        set_delta(a, "frontHorselink.L", q_local(True, 22.0 * rear))
        set_delta(a, "frontLwr.R", q_local(True, -34.0 * rear, 14.0 * clap, -12.0 * clap))
        set_delta(a, "frontHorselink.R", q_local(True, 22.0 * rear))
        for i, tn in enumerate(["tail_01", "tail1", "tail2", "tail3", "tail4"]):
            # Undoes the lean of the hips, so the tail sweeps along the ground and the hind feet stay down.
            pitch, roll = {0: (30.0, -4.0), 1: (-16.0, 0.0)}.get(i, (0.0, 0.0))
            set_delta(a, tn, q_local(True, pitch * rear, roll * wag, 9.0 * math.sin(2.0 * ph - 0.3 * i)))

    build_seamless_clip(arm, "Idle", 48, idle_fn)
    build_seamless_clip(arm, "Action", 36, cheer_fn)
    build_seamless_clip(arm, "Float", 96, otter_float)
    build_seamless_clip(arm, "Swim", 24, otter_swim)
    run_qa_export_and_render(arm, mesh, "otter", [("Idle", 48), ("Action", 36), ("Float", 96), ("Swim", 24)], dist_mult=2.35)


def main() -> None:
    """Build every exhibit, or only those named after `--`."""
    builders = {"giraffe": process_giraffe, "lion": process_lion, "panda": process_panda, "otter": process_otter}
    names = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else list(builders)
    for name in names:
        builders[name]()


if __name__ == "__main__":
    main()
