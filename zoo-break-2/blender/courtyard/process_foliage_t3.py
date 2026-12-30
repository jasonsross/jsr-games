"""Normalize, ground, scale, export, and render 4-angle studio turnarounds for all 4 Meshy T3 Foliage assets:
  - tree_oak.glb        (target height 4.40 m, root tucked -0.05 m)
  - bush_round.glb      (target height 1.05 m, root tucked -0.04 m)
  - bush_flowering.glb  (target height 1.10 m, root tucked -0.04 m)
  - pond_rocks.glb      (target height 1.25 m, base tucked -0.04 m)
"""

import pathlib
import bpy
from mathutils import Vector
from PIL import Image, ImageDraw

SCRATCH = pathlib.Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox"
    "/f9e57fad-2762-4abb-a49f-e63f5f1783de/scratch/foliage_refs"
)
ART_DIR = pathlib.Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox"
    "/f9e57fad-2762-4abb-a49f-e63f5f1783de"
)
OUT_DIR = pathlib.Path("/home/antigravity/jasonsross/jsr-games/zoo-break-2/public/models/courtyard")

ASSETS = [
    ("tree_oak",       "Storybook Oak Tree",  4.40, -0.05),
    ("bush_round",     "Leafy Round Bush",    1.05, -0.04),
    ("bush_flowering", "Flowering Bush",      1.10, -0.04),
    ("pond_rocks",     "Pond Rocks & Reeds",  1.25, -0.04),
]


def process_asset(stem: str, label: str, target_h: float, tuck_z: float) -> None:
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

    xs = [v.co.x for v in mesh.data.vertices]
    ys = [v.co.y for v in mesh.data.vertices]
    zs = [v.co.z for v in mesh.data.vertices]
    cur_h = max(zs) - min(zs)
    scale = target_h / cur_h
    mid_x = 0.5 * (min(xs) + max(xs))
    mid_y = 0.5 * (min(ys) + max(ys))
    min_z = min(zs)

    for v in mesh.data.vertices:
        v.co.x = (v.co.x - mid_x) * scale
        v.co.y = (v.co.y - mid_y) * scale
        v.co.z = (v.co.z - min_z) * scale + tuck_z
    mesh.data.update()

    # Keep materials matte & painterly (roughness >= 0.78 so foliage never looks plasticky)
    for mat in mesh.data.materials:
        if mat and mat.use_nodes:
            for n in mat.node_tree.nodes:
                if n.type == "BSDF_PRINCIPLED":
                    if not n.inputs["Roughness"].is_linked:
                        n.inputs["Roughness"].default_value = max(0.80, n.inputs["Roughness"].default_value)

    out_glb = OUT_DIR / f"{stem}.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(out_glb),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_image_format="AUTO",
    )
    print(f"Exported {out_glb.name} ({out_glb.stat().st_size / 1024:.1f} KB, faces={len(mesh.data.polygons)}, h={target_h:.2f}m)")

    # Render 4-angle studio turnaround
    bpy.context.view_layer.update()
    pts = [mesh.matrix_world @ Vector(c) for c in mesh.bound_box]
    min_z2, max_z2 = min(v.z for v in pts), max(v.z for v in pts)
    mid_z = 0.5 * (min_z2 + max_z2)
    span = max(max(v.x for v in pts) - min(v.x for v in pts), max(v.y for v in pts) - min(v.y for v in pts), max_z2 - min_z2)
    target = Vector((0.0, 0.0, mid_z))
    d = span * 2.35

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
        ("front", Vector((0.0, -d, mid_z + span * 0.14)),           "Front"),
        ("34",    Vector((-d * 0.72, -d * 0.72, mid_z + span * 0.25)), "Iso 3/4"),
        ("side",  Vector((d, 0.0, mid_z + span * 0.14)),            "Side"),
        ("back",  Vector((0.0, d, mid_z + span * 0.14)),            "Back"),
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
        draw.rectangle([gx + 6, 6, gx + 195, 28], fill=(24, 24, 28))
        draw.text((gx + 12, 10), f"{label} - {albl}", fill=(248, 242, 220))
    out_sheet = ART_DIR / f"{stem}_t3_turnaround.png"
    grid.save(out_sheet)
    print(f"Saved turnaround: {out_sheet.name}")


def main() -> None:
    for stem, label, target_h, tuck_z in ASSETS:
        process_asset(stem, label, target_h, tuck_z)


if __name__ == "__main__":
    main()
