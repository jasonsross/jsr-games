"""Normalize, principal-axis align, ground, scale, export, and render 4-angle studio turnarounds
for all 4 Meshy T3 Hero Props:
  - fountain.glb (circular diameter 4.45 m, Z_min = 0.00 m)
  - bridge.glb   (long axis auto-aligned to X, length 4.95 m, Z_min = -0.10 m)
  - bench.glb    (long axis auto-aligned to X, backrest on +Y, width 1.78 m, Z_min = 0.00 m)
  - lamp.glb     (height 3.30 m, Z_min = 0.00 m)
"""

import math
import pathlib
import bpy
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image, ImageDraw

SCRATCH = pathlib.Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox"
    "/f9e57fad-2762-4abb-a49f-e63f5f1783de/scratch/props_refs"
)
ART_DIR = pathlib.Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox"
    "/f9e57fad-2762-4abb-a49f-e63f5f1783de"
)
OUT_DIR = pathlib.Path("/home/antigravity/jasonsross/jsr-games/zoo-break-2/public/models/courtyard")

# (stem, label, fit_axis ('X' or 'Z'), target_size, tuck_z, align_long_x, backrest_plus_y)
ASSETS = [
    ("fountain", "Carved Stone Fountain", "X", 4.45,  0.00, False, False),
    ("bridge",   "Arched Wooden Bridge",  "X", 4.95, -0.10, True,  False),
    ("bench",    "Storybook Park Bench",  "X", 1.78,  0.00, True,  True),
    ("lamp",     "Victorian Park Lamp",   "Z", 3.30,  0.00, False, False),
]


def process_prop(stem: str, label: str, fit_axis: str, target_size: float, tuck_z: float, align_long_x: bool, backrest_plus_y: bool) -> None:
    raw_glb = SCRATCH / f"{stem}_t3.glb"
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(raw_glb))

    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    mesh = max(meshes, key=lambda o: len(o.data.vertices))
    for o in list(bpy.data.objects):
        if o != mesh:
            bpy.data.objects.remove(o, do_unlink=True)

    bpy.ops.object.select_all(action="DESELECT")
    mesh.select_set(True)
    bpy.context.view_layer.objects.active = mesh
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # 1. Optional 2D PCA principal-axis alignment so Bridge & Bench long axes align cleanly to world X!
    if align_long_x:
        xy = np.array([[v.co.x, v.co.y] for v in mesh.data.vertices], dtype=np.float64)
        xy_c = xy - xy.mean(axis=0)
        cov = np.cov(xy_c.T)
        eigvals, eigvecs = np.linalg.eigh(cov)
        major = eigvecs[:, int(np.argmax(eigvals))]
        ang = math.atan2(major[1], major[0])
        rot = Matrix.Rotation(-ang, 4, "Z")
        for v in mesh.data.vertices:
            v.co = rot @ v.co
        # For bench: ensure the taller backrest sits on +Y (so the bench faces -Y in Blender = +Z in Three.js)
        if backrest_plus_y:
            zs = [v.co.z for v in mesh.data.vertices]
            z_top_thresh = min(zs) + 0.65 * (max(zs) - min(zs))
            top_y_mean = float(np.mean([v.co.y for v in mesh.data.vertices if v.co.z > z_top_thresh]))
            if top_y_mean < 0.0:
                rot180 = Matrix.Rotation(math.pi, 4, "Z")
                for v in mesh.data.vertices:
                    v.co = rot180 @ v.co
        mesh.data.update()

    # 2. Scale & ground cleanly to exact courtyard world dimensions
    xs = [v.co.x for v in mesh.data.vertices]
    ys = [v.co.y for v in mesh.data.vertices]
    zs = [v.co.z for v in mesh.data.vertices]
    cur_w = max(xs) - min(xs)
    cur_h = max(zs) - min(zs)
    scale = target_size / (cur_w if fit_axis == "X" else cur_h)
    mid_x = 0.5 * (min(xs) + max(xs))
    mid_y = 0.5 * (min(ys) + max(ys))
    min_z = min(zs)

    for v in mesh.data.vertices:
        v.co.x = (v.co.x - mid_x) * scale
        v.co.y = (v.co.y - mid_y) * scale
        v.co.z = (v.co.z - min_z) * scale + tuck_z
    mesh.data.update()

    # Keep stonework/wood painterly matte (slightly sleeker on wrought-iron lamp/bench)
    for mat in mesh.data.materials:
        if mat and mat.use_nodes:
            for n in mat.node_tree.nodes:
                if n.type == "BSDF_PRINCIPLED":
                    if not n.inputs["Roughness"].is_linked:
                        min_r = 0.60 if stem in ("lamp", "bench") else 0.78
                        n.inputs["Roughness"].default_value = max(min_r, n.inputs["Roughness"].default_value)

    out_glb = OUT_DIR / f"{stem}.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(out_glb),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_image_format="AUTO",
    )
    xs2 = [v.co.x for v in mesh.data.vertices]
    ys2 = [v.co.y for v in mesh.data.vertices]
    zs2 = [v.co.z for v in mesh.data.vertices]
    print(
        f"Exported {out_glb.name} ({out_glb.stat().st_size / 1024:.1f} KB, faces={len(mesh.data.polygons)}, "
        f"size={max(xs2)-min(xs2):.2f}x{max(ys2)-min(ys2):.2f}x{max(zs2)-min(zs2):.2f}m)"
    )

    # 3. Render 4-angle studio turnaround
    bpy.context.view_layer.update()
    pts = [mesh.matrix_world @ Vector(c) for c in mesh.bound_box]
    min_z2, max_z2 = min(v.z for v in pts), max(v.z for v in pts)
    mid_z = 0.5 * (min_z2 + max_z2)
    span = max(max(v.x for v in pts) - min(v.x for v in pts), max(v.y for v in pts) - min(v.y for v in pts), max_z2 - min_z2)
    target = Vector((0.0, 0.0, mid_z))
    d = span * 2.25

    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 10
    scene.cycles.use_denoising = False
    scene.render.resolution_x, scene.render.resolution_y = 380, 420
    scene.view_settings.view_transform = "AgX"

    world = bpy.data.worlds.new("W")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.93, 0.90, 0.85, 1.0)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.88

    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=span * 1.1, depth=span * 0.02, location=(0, 0, -span * 0.01))
    floor = bpy.context.active_object
    fmat = bpy.data.materials.new("Floor")
    fmat.use_nodes = True
    fmat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.78, 0.74, 0.66, 1.0)
    floor.data.materials.append(fmat)

    for lname, loc, energy in [
        ("Key",  (-d * 0.8, -d * 1.1, mid_z + d * 1.0), 210 * span * span),
        ("Fill", ( d * 1.0, -d * 0.7, mid_z + d * 0.6), 115 * span * span),
        ("Rim",  ( 0.0,      d * 1.1, mid_z + d * 0.8), 130 * span * span),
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

    angles = [
        ("front", Vector((0.0, -d, mid_z + span * 0.22)),              "Front"),
        ("34",    Vector((-d * 0.72, -d * 0.72, mid_z + span * 0.34)), "Iso 3/4"),
        ("side",  Vector((d, 0.0, mid_z + span * 0.22)),               "Side"),
        ("back",  Vector((0.0, d, mid_z + span * 0.22)),               "Back"),
    ]
    grid = Image.new("RGB", (380 * 4 + 12, 420), (40, 40, 46))
    draw = ImageDraw.Draw(grid)
    for idx, (aname, cpos, albl) in enumerate(angles):
        cam.location = cpos
        cam.rotation_euler = (target - cpos).to_track_quat("-Z", "Y").to_euler()
        out_p = SCRATCH / f"ta_{stem}_{aname}.png"
        scene.render.filepath = str(out_p)
        bpy.ops.render.render(write_still=True)
        gx = idx * 384
        grid.paste(Image.open(out_p).convert("RGB"), (gx, 0))
        draw.rectangle([gx + 6, 6, gx + 210, 28], fill=(24, 24, 28))
        draw.text((gx + 12, 10), f"{label} - {albl}", fill=(248, 242, 220))
    out_sheet = ART_DIR / f"{stem}_t3_turnaround.png"
    grid.save(out_sheet)
    print(f"Saved turnaround: {out_sheet.name}")


def main() -> None:
    for cfg in ASSETS:
        process_prop(*cfg)


if __name__ == "__main__":
    main()
