"""Build sculpted Option C storybook foliage & park architecture GLBs matched to option-c-zoo-ref.jpg.

Exports to zoo-break-2/public/models/courtyard/:
  - tree_oak.glb          : Flared trunk, roots, forked branches, 48 scalloped leaf-rosette clusters w/ Cycles AO
  - bush_round.glb        : Multi-rosette sculpted leafy shrub w/ sunlit leaf tips & deep AO crevices
  - bush_flowering.glb    : Leafy shrub accented with sculpted 5-petal storybook blossoms
  - flower_bed.glb        : Stone-edged garden planter bed packed with foliage & colorful blooms
  - boardwalk_exhibit.glb : Elevated plank boardwalk w/ slatted wooden railings, stairs, stone pillars & glass frames
  - pond_basin.glb        : Real sunken sculpted pond bowl w/ mossy shoreline rocks & depth-tinted bed
"""

from __future__ import annotations

import math
import pathlib
import random
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

REPO_ROOT = pathlib.Path("/home/antigravity/jasonsross/jsr-games/zoo-break-2")
OUT_DIR = REPO_ROOT / "public" / "models" / "courtyard"
TEX_DIR = REPO_ROOT / "public" / "textures"
BAKE_DIR = REPO_ROOT / "blender" / "courtyard" / "_bakes"
OUT_DIR.mkdir(parents=True, exist_ok=True)
BAKE_DIR.mkdir(parents=True, exist_ok=True)


def reset_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 16
    scene.cycles.use_denoising = False
    scene.view_settings.view_transform = "Standard"

    world = bpy.data.worlds.new("BakeWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (1.0, 0.98, 0.94, 1.0)
    bg.inputs[1].default_value = 1.0


def set_smooth(obj: bpy.types.Object) -> None:
    for p in obj.data.polygons:
        p.use_smooth = True


def join_and_bake_glb(
    objs: list[bpy.types.Object],
    name: str,
    res: int = 1024,
    roughness: float = 0.78,
    bake_samples: int = 14,
) -> pathlib.Path:
    """Join parts, Smart UV unwrap, bake Cycles Diffuse Color + AO into a clean PBR material, export GLB."""
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    merged = bpy.context.active_object
    merged.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    set_smooth(merged)

    # Smart UV unwrap onto clean UVMap
    while len(merged.data.uv_layers) > 0:
        merged.data.uv_layers.remove(merged.data.uv_layers[0])
    uv_layer = merged.data.uv_layers.new(name="UVMap")
    merged.data.uv_layers.active = uv_layer

    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.018)
    bpy.ops.object.mode_set(mode="OBJECT")

    bake_img = bpy.data.images.new(f"{name}_albedo", width=res, height=res, alpha=False)
    bake_img.colorspace_settings.name = "sRGB"

    # Add bake target image node to every material on merged object
    for mat in merged.data.materials:
        if mat and mat.use_nodes:
            nt = mat.node_tree
            t = nt.nodes.new("ShaderNodeTexImage")
            t.image = bake_img
            nt.nodes.active = t

    scene = bpy.context.scene
    scene.cycles.samples = bake_samples
    scene.render.bake.use_selected_to_active = False
    scene.render.bake.use_pass_direct = False
    scene.render.bake.use_pass_indirect = False
    scene.render.bake.use_pass_color = True
    bpy.ops.object.bake(type="DIFFUSE", margin=6, use_clear=True)

    img_path = BAKE_DIR / f"{name}_albedo.png"
    bake_img.filepath_raw = str(img_path)
    bake_img.file_format = "PNG"
    bake_img.save()

    # Assign final single baked PBR material
    final_mat = bpy.data.materials.new(f"{name}_PBR")
    final_mat.use_nodes = True
    nt = final_mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = roughness
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.28
    tex = nt.nodes.new("ShaderNodeTexImage")
    loaded = bpy.data.images.load(str(img_path))
    loaded.colorspace_settings.name = "sRGB"
    tex.image = loaded
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])

    merged.data.materials.clear()
    merged.data.materials.append(final_mat)

    out_path = OUT_DIR / f"{name}.glb"
    bpy.ops.object.select_all(action="DESELECT")
    merged.select_set(True)
    bpy.context.view_layer.objects.active = merged
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_image_format="AUTO",
    )
    print(f"  Exported {out_path.name} ({len(merged.data.polygons)} polys, {out_path.stat().st_size // 1024} KB)")
    return out_path


def make_foliage_shader(name: str, z_min: float, z_max: float, ao_dist: float = 0.55) -> bpy.types.Material:
    """Rich storybook leaf-cluster shader: warm sunlit yellow-green tops, lush mid-green, deep AO crevices."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.80

    geom = nt.nodes.new("ShaderNodeNewGeometry")
    sep_pos = nt.nodes.new("ShaderNodeSeparateXYZ")
    sep_nrm = nt.nodes.new("ShaderNodeSeparateXYZ")

    # Height factor 0..1
    map_z = nt.nodes.new("ShaderNodeMapRange")
    map_z.inputs["From Min"].default_value = z_min
    map_z.inputs["From Max"].default_value = z_max

    # Combine height + upward normal + painterly noise for dappled sunlit leaf tips!
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 6.5
    noise.inputs["Detail"].default_value = 5.0

    # sun_fac = 0.50*height + 0.35*(normal.z*0.5+0.5) + 0.25*(noise - 0.5)
    nrm_remap = nt.nodes.new("ShaderNodeMapRange")
    nrm_remap.inputs["From Min"].default_value = -0.6
    nrm_remap.inputs["From Max"].default_value = 0.9

    mix_hn = nt.nodes.new("ShaderNodeMath")
    mix_hn.operation = "MULTIPLY_ADD"
    mix_hn.inputs[1].default_value = 0.55

    mul_nrm = nt.nodes.new("ShaderNodeMath")
    mul_nrm.operation = "MULTIPLY"
    mul_nrm.inputs[1].default_value = 0.45

    add_noise = nt.nodes.new("ShaderNodeMath")
    add_noise.operation = "ADD"

    noise_shift = nt.nodes.new("ShaderNodeMapRange")
    noise_shift.inputs["From Min"].default_value = 0.0
    noise_shift.inputs["From Max"].default_value = 1.0
    noise_shift.inputs["To Min"].default_value = -0.14
    noise_shift.inputs["To Max"].default_value = 0.14

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.18
    ramp.color_ramp.elements[0].color = (0.11, 0.28, 0.07, 1.0)  # deep shaded leaf interior
    e1 = ramp.color_ramp.elements.new(0.52)
    e1.color = (0.24, 0.48, 0.11, 1.0)  # vibrant storybook leaf green
    e2 = ramp.color_ramp.elements.new(0.80)
    e2.color = (0.42, 0.65, 0.17, 1.0)  # warm sunlit golden-green
    ramp.color_ramp.elements[-1].position = 0.96
    ramp.color_ramp.elements[-1].color = (0.58, 0.78, 0.24, 1.0)  # sunlit crown highlights

    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 16
    ao.inputs["Distance"].default_value = ao_dist
    ao_ramp = nt.nodes.new("ShaderNodeValToRGB")
    ao_ramp.color_ramp.elements[0].position = 0.15
    ao_ramp.color_ramp.elements[0].color = (0.34, 0.46, 0.28, 1.0)
    ao_ramp.color_ramp.elements[1].position = 0.92
    ao_ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)

    mix_ao = nt.nodes.new("ShaderNodeMix")
    mix_ao.data_type = "RGBA"
    mix_ao.blend_type = "MULTIPLY"
    mix_ao.inputs["Factor"].default_value = 0.78

    nt.links.new(geom.outputs["Position"], sep_pos.inputs["Vector"])
    nt.links.new(geom.outputs["Normal"], sep_nrm.inputs["Vector"])
    nt.links.new(geom.outputs["Position"], noise.inputs["Vector"])

    nt.links.new(sep_pos.outputs["Z"], map_z.inputs["Value"])
    nt.links.new(sep_nrm.outputs["Z"], nrm_remap.inputs["Value"])
    nt.links.new(nrm_remap.outputs["Result"], mul_nrm.inputs[0])

    nt.links.new(map_z.outputs["Result"], mix_hn.inputs[0])
    nt.links.new(mul_nrm.outputs["Value"], mix_hn.inputs[2])

    nt.links.new(noise.outputs["Fac"], noise_shift.inputs["Value"])
    nt.links.new(mix_hn.outputs["Value"], add_noise.inputs[0])
    nt.links.new(noise_shift.outputs["Result"], add_noise.inputs[1])
    nt.links.new(add_noise.outputs["Value"], ramp.inputs["Fac"])

    nt.links.new(ao.outputs["AO"], ao_ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], mix_ao.inputs["A"])
    nt.links.new(ao_ramp.outputs["Color"], mix_ao.inputs["B"])
    nt.links.new(mix_ao.outputs["Result"], bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_bark_shader(name: str = "Bark") -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.88

    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (6.0, 6.0, 1.4)
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 3.2
    noise.inputs["Detail"].default_value = 6.0
    noise.inputs["Distortion"].default_value = 0.45

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = (0.16, 0.08, 0.04, 1.0)
    mid = ramp.color_ramp.elements.new(0.55)
    mid.color = (0.31, 0.17, 0.08, 1.0)
    ramp.color_ramp.elements[-1].position = 0.85
    ramp.color_ramp.elements[-1].color = (0.43, 0.25, 0.12, 1.0)

    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 16
    ao.inputs["Distance"].default_value = 0.65
    mix_ao = nt.nodes.new("ShaderNodeMix")
    mix_ao.data_type = "RGBA"
    mix_ao.blend_type = "MULTIPLY"
    mix_ao.inputs["Factor"].default_value = 0.62

    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    nt.links.new(mp.outputs["Vector"], noise.inputs["Vector"])
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], mix_ao.inputs["A"])
    nt.links.new(ao.outputs["Color"], mix_ao.inputs["B"])
    nt.links.new(mix_ao.outputs["Result"], bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_flat_ao_shader(name: str, base_rgb: tuple, dark_rgb: tuple, ao_dist: float = 0.35, noise_scale: float = 8.0) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.80

    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = noise_scale
    noise.inputs["Detail"].default_value = 4.0

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = (*dark_rgb, 1.0)
    ramp.color_ramp.elements[1].position = 0.78
    ramp.color_ramp.elements[1].color = (*base_rgb, 1.0)

    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 16
    ao.inputs["Distance"].default_value = ao_dist

    mix_ao = nt.nodes.new("ShaderNodeMix")
    mix_ao.data_type = "RGBA"
    mix_ao.blend_type = "MULTIPLY"
    mix_ao.inputs["Factor"].default_value = 0.62

    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], mix_ao.inputs["A"])
    nt.links.new(ao.outputs["Color"], mix_ao.inputs["B"])
    nt.links.new(mix_ao.outputs["Result"], bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def create_leaf_rosette(
    center: Vector,
    radius: float,
    tilt_dir: Vector,
    mat: bpy.types.Material,
    rng: random.Random,
    petals: int = 5,
) -> bpy.types.Object:
    """Create a plump scalloped storybook leaf-clump rosette (looks like layered sculpted foliage, never bare spheres!)."""
    bm = bmesh.new()

    # Build a small core bud + overlapping plump teardrop leaves fanning outward
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=radius * 0.42)

    base_yaw = rng.uniform(0, math.tau)
    for i in range(petals):
        ang = base_yaw + (i / petals) * math.tau + rng.uniform(-0.14, 0.14)
        # Leaf lobe made from a stretched icosphere with tapered tip
        ret = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.0)
        verts = ret["verts"]
        lx = radius * rng.uniform(0.68, 0.85)
        ly = radius * rng.uniform(0.42, 0.54)
        lz = radius * rng.uniform(0.24, 0.34)
        pitch = rng.uniform(0.18, 0.42)  # slightly cupped/drooping at outer edge
        rot_m = Euler((0.0, pitch, ang), "XYZ").to_matrix().to_4x4()
        for v in verts:
            # Taper outer +X tip slightly like a rounded oak/storybook leaf
            taper = 1.0 - 0.32 * max(0.0, v.co.x)
            p = Vector((v.co.x * lx + radius * 0.44, v.co.y * ly * taper, v.co.z * lz * taper))
            # Gentle downward arch toward leaf tip
            p.z -= 0.14 * radius * max(0.0, v.co.x) ** 2
            v.co = rot_m @ p

    # Orient rosette slightly outward along tilt_dir
    up = Vector((0, 0, 1))
    n_dir = tilt_dir.normalized() if tilt_dir.length > 1e-4 else up
    q = up.rotation_difference(n_dir.lerp(up, 0.42).normalized())
    bmesh.ops.transform(bm, matrix=Matrix.Translation(center) @ q.to_matrix().to_4x4(), verts=bm.verts)

    mesh = bpy.data.meshes.new("LeafRosette")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("LeafRosette", mesh)
    obj.data.materials.append(mat)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def build_tree_oak() -> None:
    print("Building sculpted tree_oak.glb...")
    reset_scene()
    rng = random.Random(701)
    bark_mat = make_bark_shader("OakBark")
    leaf_mat = make_foliage_shader("OakFoliage", z_min=1.9, z_max=4.35, ao_dist=0.72)

    parts = []

    # 1. Organic tapered trunk with flared root base (lofted rings)
    bm = bmesh.new()
    rings = [
        (0.00, 0.56, 0.00, 0.00, 0.16),
        (0.28, 0.38, 0.02, -0.01, 0.10),
        (0.85, 0.28, 0.04, -0.02, 0.04),
        (1.55, 0.25, 0.03, 0.01, 0.03),
        (2.15, 0.23, 0.00, 0.02, 0.03),
        (2.65, 0.16, -0.02, 0.00, 0.02),
    ]
    segs = 14
    prev_ring = None
    for z, rad, ox, oy, fluting in rings:
        ring = []
        for s in range(segs):
            a = (s / segs) * math.tau
            r = rad * (1.0 + fluting * math.cos(a * 5.0))
            v = bm.verts.new((ox + math.cos(a) * r, oy + math.sin(a) * r, z))
            ring.append(v)
        if prev_ring is not None:
            for s in range(segs):
                sn = (s + 1) % segs
                bm.faces.new((prev_ring[s], prev_ring[sn], ring[sn], ring[s]))
        prev_ring = ring
    bm.faces.new(prev_ring)
    trunk_mesh = bpy.data.meshes.new("Trunk")
    bm.to_mesh(trunk_mesh)
    bm.free()
    trunk = bpy.data.objects.new("Trunk", trunk_mesh)
    trunk.data.materials.append(bark_mat)
    bpy.context.scene.collection.objects.link(trunk)
    parts.append(trunk)

    # 2. 5 flared buttress roots + 4 forked upper branches
    for i in range(5):
        a = (i / 5) * math.tau + rng.uniform(-0.18, 0.18)
        bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=0.16, radius2=0.05, depth=0.72)
        rt = bpy.context.active_object
        rt.location = (math.cos(a) * 0.42, math.sin(a) * 0.42, 0.14)
        rt.rotation_euler = (math.sin(a) * 1.15, -math.cos(a) * 1.15, a)
        rt.data.materials.append(bark_mat)
        parts.append(rt)

    for i in range(4):
        a = (i / 4) * math.tau + 0.4
        bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=0.14, radius2=0.07, depth=1.15)
        br = bpy.context.active_object
        br.location = (math.cos(a) * 0.42, math.sin(a) * 0.42, 2.38)
        br.rotation_euler = (-math.sin(a) * 0.68, math.cos(a) * 0.68, a)
        br.data.materials.append(bark_mat)
        parts.append(br)

    # 3. Layered tiered storybook canopy built from 42 scalloped leaf rosettes!
    tiers = [
        # (z, ring_radius, count, rosette_radius)
        (2.45, 1.08, 12, 0.56),
        (2.92, 1.14, 12, 0.54),
        (3.42, 0.86, 10, 0.50),
        (3.84, 0.48, 6, 0.46),
        (4.12, 0.08, 2, 0.44),
    ]
    canopy_center = Vector((0.0, 0.0, 2.85))
    for tz, r_ring, count, ros_r in tiers:
        for i in range(count):
            a = (i / count) * math.tau + tz * 0.9 + rng.uniform(-0.18, 0.18)
            rr = r_ring * rng.uniform(0.86, 1.08)
            pos = Vector((math.cos(a) * rr, math.sin(a) * rr, tz + rng.uniform(-0.12, 0.12)))
            tilt = pos - canopy_center
            ros = create_leaf_rosette(pos, ros_r * rng.uniform(0.90, 1.12), tilt, leaf_mat, rng, petals=5)
            parts.append(ros)

    join_and_bake_glb(parts, "tree_oak", res=1024, roughness=0.82, bake_samples=14)


def build_bush(with_flowers: bool = False) -> None:
    name = "bush_flowering" if with_flowers else "bush_round"
    print(f"Building sculpted {name}.glb...")
    reset_scene()
    rng = random.Random(802 if with_flowers else 801)
    leaf_mat = make_foliage_shader(f"{name}_Leaf", z_min=0.05, z_max=0.92, ao_dist=0.38)
    parts = []

    # Dense sculpted leaf-rosette dome (22 overlapping clusters!)
    center = Vector((0.0, 0.0, 0.25))
    tiers = [
        (0.20, 0.44, 9, 0.30),
        (0.45, 0.36, 8, 0.28),
        (0.68, 0.18, 4, 0.26),
        (0.78, 0.02, 1, 0.24),
    ]
    for tz, r_ring, count, ros_r in tiers:
        for i in range(count):
            a = (i / count) * math.tau + tz * 2.1 + rng.uniform(-0.18, 0.18)
            rr = r_ring * rng.uniform(0.88, 1.08)
            pos = Vector((math.cos(a) * rr, math.sin(a) * rr, tz + rng.uniform(-0.04, 0.04)))
            parts.append(create_leaf_rosette(pos, ros_r * rng.uniform(0.92, 1.10), pos - center, leaf_mat, rng, petals=5))

    if with_flowers:
        petal_mats = [
            make_flat_ao_shader("PetalYellow", (0.99, 0.86, 0.28), (0.92, 0.72, 0.16), ao_dist=0.01),
            make_flat_ao_shader("PetalPink", (0.98, 0.62, 0.74), (0.88, 0.44, 0.56), ao_dist=0.01),
            make_flat_ao_shader("PetalCream", (0.99, 0.97, 0.89), (0.92, 0.88, 0.78), ao_dist=0.01),
            make_flat_ao_shader("PetalCoral", (0.98, 0.64, 0.38), (0.88, 0.48, 0.24), ao_dist=0.01),
        ]
        center_mat = make_flat_ao_shader("FlowerCenter", (0.96, 0.68, 0.14), (0.84, 0.52, 0.08), ao_dist=0.01)

        for i in range(14):
            a = (i / 14) * math.tau + rng.uniform(-0.18, 0.18)
            elev = rng.uniform(0.30, 0.84)
            rad = 0.64 * math.cos((elev - 0.20) * 1.55)
            pos = Vector((math.cos(a) * rad, math.sin(a) * rad, elev))
            pmat = petal_mats[i % len(petal_mats)]
            nrm = (pos - Vector((0, 0, 0.22))).normalized()
            q = Vector((0, 0, 1)).rotation_difference(nrm)

            # Single plump sculpted blossom dome + warm golden center (no overlapping self-occluding spheres!)
            bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.075, location=pos)
            fo = bpy.context.active_object
            fo.scale = (1.15, 1.15, 0.55)
            fo.rotation_euler = q.to_euler()
            bpy.ops.object.transform_apply(scale=True, rotation=True)
            fo.data.materials.append(pmat)
            parts.append(fo)

            bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.032, location=pos + nrm * 0.036)
            co = bpy.context.active_object
            co.data.materials.append(center_mat)
            parts.append(co)

    join_and_bake_glb(parts, name, res=512, roughness=0.82, bake_samples=14)


def build_flower_bed() -> None:
    """Raised cream-stone edged rectangular flowerbed packed with lush leaves & blooms (matching option-c-zoo-ref.jpg)."""
    print("Building sculpted flower_bed.glb...")
    reset_scene()
    rng = random.Random(850)
    stone_mat = make_flat_ao_shader("BedStone", (0.85, 0.80, 0.70), (0.68, 0.62, 0.52), ao_dist=0.25)
    soil_mat = make_flat_ao_shader("BedSoil", (0.28, 0.20, 0.12), (0.16, 0.11, 0.06), ao_dist=0.20)
    leaf_mat = make_foliage_shader("BedLeaf", z_min=0.14, z_max=0.48, ao_dist=0.25)
    petal_mats = [
        make_flat_ao_shader("BedYel", (0.98, 0.82, 0.22), (0.84, 0.64, 0.12), ao_dist=0.10),
        make_flat_ao_shader("BedPnk", (0.96, 0.52, 0.64), (0.78, 0.34, 0.45), ao_dist=0.10),
        make_flat_ao_shader("BedWht", (0.98, 0.96, 0.88), (0.84, 0.80, 0.70), ao_dist=0.10),
        make_flat_ao_shader("BedOrg", (0.97, 0.54, 0.24), (0.80, 0.38, 0.14), ao_dist=0.10),
    ]

    parts = []
    # Stone curb rectangle 3.2m x 0.95m
    W, D = 3.2, 0.95
    curb_segs = [
        # Front & back rows of beveled stone curb blocks
        (-W * 0.5 + (i + 0.5) * (W / 6), sgn * D * 0.46, W / 6 - 0.02, 0.16)
        for sgn in (-1, 1)
        for i in range(6)
    ] + [
        (sgn * W * 0.48, -D * 0.5 + (i + 0.5) * (D / 2), 0.16, D / 2 - 0.02)
        for sgn in (-1, 1)
        for i in range(2)
    ]
    for cx, cy, bw, bd in curb_segs:
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(cx, cy, 0.11))
        o = bpy.context.active_object
        o.scale = (bw, bd, 0.22)
        bpy.ops.object.transform_apply(scale=True)
        bev = o.modifiers.new("Bevel", type="BEVEL")
        bev.width = 0.025
        bev.segments = 2
        bpy.ops.object.modifier_apply(modifier=bev.name)
        o.data.materials.append(stone_mat)
        parts.append(o)

    # Mound of rich dark soil
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0, 0.10))
    soil = bpy.context.active_object
    soil.scale = (W - 0.22, D - 0.22, 0.18)
    bpy.ops.object.transform_apply(scale=True)
    soil.data.materials.append(soil_mat)
    parts.append(soil)

    # Leafy clusters + blossoms across the bed
    for i in range(16):
        fx = -W * 0.40 + (i / 15) * (W * 0.80) + rng.uniform(-0.08, 0.08)
        fy = rng.uniform(-D * 0.24, D * 0.24)
        parts.append(create_leaf_rosette(Vector((fx, fy, 0.22)), rng.uniform(0.18, 0.24), Vector((0, 0, 1)), leaf_mat, rng, petals=5))
        for _ in range(2):
            bx = fx + rng.uniform(-0.14, 0.14)
            by = fy + rng.uniform(-0.12, 0.12)
            bz = rng.uniform(0.30, 0.40)
            bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=rng.uniform(0.055, 0.075), location=(bx, by, bz))
            bl = bpy.context.active_object
            bl.scale = (1.1, 1.1, 0.65)
            bpy.ops.object.transform_apply(scale=True)
            bl.data.materials.append(petal_mats[rng.randint(0, len(petal_mats) - 1)])
            parts.append(bl)

    join_and_bake_glb(parts, "flower_bed", res=512, roughness=0.80, bake_samples=14)


def build_boardwalk_exhibit() -> None:
    """Build the NW elevated wooden boardwalk w/ slatted wooden railings, stairs, beveled stone exhibit walls,
    stone viewing pillars, and wooden glass window frames (coordinates aligned to CourtyardBuilder!).

    Note: Blender (X, Y, Z) exports to Three.js (X, Z, -Y).
    Target Three.js boardwalk region: X in [-9.6, -5.8], Z in [-7.6, 3.4], deck top Y = 0.42.
    -> In Blender: X in [-9.6, -5.8], Y in [-3.4, +7.6], deck top Z = 0.42!
    """
    print("Building boardwalk_exhibit.glb...")
    reset_scene()
    wood_mat = make_flat_ao_shader("BoardwalkWood", (0.64, 0.39, 0.19), (0.44, 0.24, 0.10), ao_dist=0.38, noise_scale=9.0)
    dark_wood_mat = make_flat_ao_shader("RailWood", (0.50, 0.28, 0.13), (0.32, 0.16, 0.07), ao_dist=0.32, noise_scale=10.0)
    stone_mat = make_flat_ao_shader("ExhibitStone", (0.78, 0.73, 0.63), (0.58, 0.53, 0.44), ao_dist=0.45, noise_scale=6.5)
    cap_mat = make_flat_ao_shader("StoneCap", (0.88, 0.84, 0.75), (0.72, 0.67, 0.58), ao_dist=0.30, noise_scale=8.0)

    parts = []
    min_x, max_x = -9.6, -5.8
    min_y, max_y = -3.4, 7.6  # Three.js Z = [-7.6, +3.4]
    deck_z = 0.42

    def add_bevel_box(loc, dims, mat, bev_w=0.018):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
        o = bpy.context.active_object
        o.scale = dims
        bpy.ops.object.transform_apply(scale=True)
        if bev_w > 0:
            b = o.modifiers.new("Bevel", type="BEVEL")
            b.width = bev_w
            b.segments = 1
            bpy.ops.object.modifier_apply(modifier=b.name)
        o.data.materials.append(mat)
        parts.append(o)

    # 1. Individual beveled wooden deck planks spanning X from min_x to max_x!
    n_planks = 36
    plank_w = (max_y - min_y) / n_planks
    for i in range(n_planks):
        py = min_y + (i + 0.5) * plank_w
        add_bevel_box(((min_x + max_x) * 0.5, py, deck_z - 0.035), (max_x - min_x, plank_w - 0.022, 0.07), wood_mat, 0.010)

    # Side fascia beams & sturdy timber support legs underneath deck
    add_bevel_box((max_x - 0.08, (min_y + max_y) * 0.5, deck_z - 0.14), (0.16, max_y - min_y, 0.22), dark_wood_mat, 0.015)
    add_bevel_box(((min_x + max_x) * 0.5, min_y + 0.08, deck_z - 0.14), (max_x - min_x, 0.16, 0.22), dark_wood_mat, 0.015)
    add_bevel_box(((min_x + max_x) * 0.5, max_y - 0.08, deck_z - 0.14), (max_x - min_x, 0.16, 0.22), dark_wood_mat, 0.015)
    for py in [min_y + 0.18, min_y + 2.6, min_y + 5.2, min_y + 8.0, max_y - 0.18]:
        add_bevel_box((max_x - 0.14, py, deck_z * 0.5), (0.20, 0.20, deck_z), dark_wood_mat, 0.015)
        add_bevel_box((min_x + 0.14, py, deck_z * 0.5), (0.20, 0.20, deck_z), dark_wood_mat, 0.015)

    # 2. Slatted wooden balustrade railing along East edge (max_x) with a wide stair opening at Y in [-0.6, +1.8]!
    stair_y0, stair_y1 = -0.6, 1.8

    def add_railing_run(x0, y0, x1, y1, post_spacing=1.5):
        p0 = Vector((x0, y0, 0))
        p1 = Vector((x1, y1, 0))
        diff = p1 - p0
        length = diff.length
        if length < 0.2:
            return
        ang = math.atan2(diff.y, diff.x)
        mid = (p0 + p1) * 0.5
        # Top & bottom horizontal rails
        for rz in (deck_z + 0.68, deck_z + 0.14):
            bpy.ops.mesh.primitive_cube_add(size=1.0, location=(mid.x, mid.y, rz))
            r = bpy.context.active_object
            r.scale = (length, 0.09, 0.08)
            r.rotation_euler = (0, 0, ang)
            bpy.ops.object.transform_apply(scale=True, rotation=True)
            r.data.materials.append(dark_wood_mat)
            parts.append(r)
        # Main posts
        n_posts = max(2, int(round(length / post_spacing)) + 1)
        for i in range(n_posts):
            t = i / (n_posts - 1)
            pp = p0.lerp(p1, t)
            add_bevel_box((pp.x, pp.y, deck_z + 0.39), (0.14, 0.14, 0.78), dark_wood_mat, 0.012)
        # Vertical slats between posts
        n_slats = max(3, int(length / 0.26))
        for i in range(1, n_slats):
            t = i / n_slats
            pp = p0.lerp(p1, t)
            add_bevel_box((pp.x, pp.y, deck_z + 0.41), (0.055, 0.055, 0.50), wood_mat, 0.006)

    # Railing runs: South end, North end, East edge split by wide stairs!
    add_railing_run(min_x + 0.15, min_y + 0.10, max_x - 0.10, min_y + 0.10)
    add_railing_run(min_x + 0.15, max_y - 0.10, max_x - 0.10, max_y - 0.10)
    add_railing_run(max_x - 0.10, min_y + 0.10, max_x - 0.10, stair_y0)
    add_railing_run(max_x - 0.10, stair_y1, max_x - 0.10, max_y - 0.10)

    # 3. Wide welcoming wooden stairs stepping down to the cobblestone plaza (X = max_x .. max_x + 1.05)!
    n_steps = 3
    step_d = 0.34
    for s in range(n_steps):
        sx = max_x + (s + 0.5) * step_d
        sh = deck_z * (1.0 - (s + 1) / (n_steps + 0.2))
        add_bevel_box((sx, (stair_y0 + stair_y1) * 0.5, sh * 0.5), (step_d + 0.04, stair_y1 - stair_y0, sh), wood_mat, 0.014)
    # Stair side stringers
    for sy in (stair_y0 - 0.08, stair_y1 + 0.08):
        add_bevel_box((max_x + 0.52, sy, deck_z * 0.46), (1.06, 0.12, deck_z * 0.92), dark_wood_mat, 0.012)

    # 4. Chunky beveled ashlar stone wall + 5 carved stone viewing pillars along West edge (min_x) overlooking paddock!
    n_bays = 4
    bay_len = (max_y - min_y) / n_bays
    # Individual staggered beveled sandstone courses along base wall!
    courses = 3
    course_h = 0.26
    blocks_per_row = 12
    blk_len = (max_y - min_y) / blocks_per_row
    for c in range(courses):
        cz = (c + 0.5) * course_h
        stagger = (c % 2) * (blk_len * 0.35)
        for b in range(blocks_per_row):
            by = min_y + (b + 0.5) * blk_len + (stagger if b < blocks_per_row - 1 else 0.0)
            by = max(min_y + blk_len * 0.45, min(max_y - blk_len * 0.45, by))
            add_bevel_box((min_x - 0.22, by, cz), (0.52, blk_len * 0.93, course_h * 0.92), stone_mat, 0.022)
    # Continuous beveled sandstone coping ledge atop base wall
    add_bevel_box((min_x - 0.22, (min_y + max_y) * 0.5, 0.82), (0.62, max_y - min_y + 0.3, 0.12), cap_mat, 0.022)

    # 5 carved stone viewing pillars + wooden glass bay frames (glass panes added in Three.js for clean transmission!)
    for i in range(n_bays + 1):
        py = min_y + i * bay_len
        add_bevel_box((min_x - 0.22, py, 0.86), (0.56, 0.56, 1.72), stone_mat, 0.025)
        add_bevel_box((min_x - 0.22, py, 1.76), (0.66, 0.66, 0.12), cap_mat, 0.022)
        if i < n_bays:
            ymid = py + bay_len * 0.5
            # Wooden top & bottom window frame rails
            add_bevel_box((min_x - 0.22, ymid, 1.58), (0.18, bay_len - 0.48, 0.12), dark_wood_mat, 0.012)
            add_bevel_box((min_x - 0.22, ymid, 0.92), (0.18, bay_len - 0.48, 0.10), dark_wood_mat, 0.012)

    # 5. Chunky beveled sandstone paddock perimeter walls (North, South, West back wall enclosing the giraffe/animal yard!)
    def add_stone_wall_segment(p0: Vector, p1: Vector, height: float = 1.25):
        diff = p1 - p0
        length = diff.length
        ang = math.atan2(diff.y, diff.x)
        n_blk = max(3, int(length / 0.85))
        bw = length / n_blk
        n_rows = 4
        bh = height / n_rows
        for r in range(n_rows):
            cz = (r + 0.5) * bh
            for i in range(n_blk):
                t = (i + 0.5) / n_blk
                pos = p0.lerp(p1, t)
                bpy.ops.mesh.primitive_cube_add(size=1.0, location=(pos.x, pos.y, cz))
                o = bpy.context.active_object
                o.scale = (bw * 0.94, 0.54, bh * 0.92)
                o.rotation_euler = (0, 0, ang)
                bpy.ops.object.transform_apply(scale=True, rotation=True)
                bev = o.modifiers.new("Bevel", type="BEVEL")
                bev.width = 0.024
                bev.segments = 1
                bpy.ops.object.modifier_apply(modifier=bev.name)
                o.data.materials.append(stone_mat)
                parts.append(o)
        # Coping capstones
        mid = p0.lerp(p1, 0.5)
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(mid.x, mid.y, height + 0.06))
        cap = bpy.context.active_object
        cap.scale = (length + 0.18, 0.64, 0.13)
        cap.rotation_euler = (0, 0, ang)
        bpy.ops.object.transform_apply(scale=True, rotation=True)
        bev = cap.modifiers.new("Bevel", type="BEVEL")
        bev.width = 0.022
        bev.segments = 1
        bpy.ops.object.modifier_apply(modifier=bev.name)
        cap.data.materials.append(cap_mat)
        parts.append(cap)

    add_stone_wall_segment(Vector((min_x - 0.22, max_y, 0)), Vector((-16.2, max_y, 0)), 1.25)
    add_stone_wall_segment(Vector((min_x - 0.22, min_y, 0)), Vector((-16.2, min_y, 0)), 1.25)
    add_stone_wall_segment(Vector((-16.2, min_y, 0)), Vector((-16.2, max_y, 0)), 1.32)

    join_and_bake_glb(parts, "boardwalk_exhibit", res=1024, roughness=0.80, bake_samples=16)


def build_pond_basin() -> None:
    """Build a real sunken rocky pond basin with sculpted mossy boulders & depth-tinted underwater floor!
    Positioned centered at (0, 0, 0) so CourtyardBuilder places it cleanly at POND_CENTER (6.6, 0, 5.7).
    """
    print("Building sunken pond_basin.glb...")
    reset_scene()
    rng = random.Random(909)
    bank_mat = make_flat_ao_shader("PondBank", (0.48, 0.39, 0.26), (0.14, 0.24, 0.26), ao_dist=0.55, noise_scale=4.5)
    rock_mat = make_flat_ao_shader("PondRock", (0.64, 0.62, 0.56), (0.38, 0.40, 0.34), ao_dist=0.40, noise_scale=6.0)

    # Custom shader for the basin floor: earthy pebbles around rim -> deep cool teal underwater!
    basin_mat = bpy.data.materials.new("PondBasinFloor")
    basin_mat.use_nodes = True
    nt = basin_mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.85

    geom = nt.nodes.new("ShaderNodeNewGeometry")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    map_z = nt.nodes.new("ShaderNodeMapRange")
    map_z.inputs["From Min"].default_value = -0.62
    map_z.inputs["From Max"].default_value = 0.04

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.05
    ramp.color_ramp.elements[0].color = (0.07, 0.20, 0.24, 1.0)  # deep cool teal bed
    e1 = ramp.color_ramp.elements.new(0.55)
    e1.color = (0.18, 0.36, 0.34, 1.0)  # shallow turquoise pebble shelf
    ramp.color_ramp.elements[-1].position = 0.94
    ramp.color_ramp.elements[-1].color = (0.50, 0.42, 0.28, 1.0)  # warm earthy shoreline bank

    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 16
    ao.inputs["Distance"].default_value = 0.65
    mix_ao = nt.nodes.new("ShaderNodeMix")
    mix_ao.data_type = "RGBA"
    mix_ao.blend_type = "MULTIPLY"
    mix_ao.inputs["Factor"].default_value = 0.55

    nt.links.new(geom.outputs["Position"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], map_z.inputs["Value"])
    nt.links.new(map_z.outputs["Result"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], mix_ao.inputs["A"])
    nt.links.new(ao.outputs["Color"], mix_ao.inputs["B"])
    nt.links.new(mix_ao.outputs["Result"], bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    parts = []
    # Elliptical sunken bowl RX=4.7, RY=3.4 (in Three.js XZ, matching POND_RX/POND_RZ)
    rx, ry = 4.75, 3.45
    rings = 10
    segs = 36
    bm = bmesh.new()
    center_v = bm.verts.new((0.0, 0.0, -0.66))
    ring_verts = []
    for ri in range(1, rings + 1):
        t = ri / rings
        # Smooth sculpted bowl profile rising gently to +0.05 shoreline rim then feathering to -0.02
        if t < 0.84:
            u = t / 0.84
            z = -0.66 + 0.70 * (u ** 1.65)
        else:
            u = (t - 0.84) / 0.16
            z = 0.04 * (1.0 - u) - 0.02 * u
        cur = []
        for s in range(segs):
            a = (s / segs) * math.tau
            wob = 1.0 + 0.05 * math.sin(a * 3.0 + 0.5) + 0.03 * math.cos(a * 5.0)
            px = math.cos(a) * rx * t * wob
            py = math.sin(a) * ry * t * wob
            cur.append(bm.verts.new((px, py, z)))
        ring_verts.append(cur)

    for s in range(segs):
        sn = (s + 1) % segs
        bm.faces.new((center_v, ring_verts[0][s], ring_verts[0][sn]))
    for ri in range(len(ring_verts) - 1):
        r0, r1 = ring_verts[ri], ring_verts[ri + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))

    bm_mesh = bpy.data.meshes.new("PondBowl")
    bm.to_mesh(bm_mesh)
    bm.free()
    bowl = bpy.data.objects.new("PondBowl", bm_mesh)
    bowl.data.materials.append(basin_mat)
    bpy.context.scene.collection.objects.link(bowl)
    parts.append(bowl)

    # Sculpted rounded mossy boulders tucked around the pond bank (skipping the arched bridge landing zones!)
    # Bridge spans along local angle ~ -0.58 rad; keep rocks nicely placed on the scenic banks
    rock_angles = [0.25, 0.58, 1.05, 1.48, 1.92, 2.35, 3.35, 3.78, 4.25, 4.75, 5.15, 5.75]
    for a in rock_angles:
        wob = 1.0 + 0.05 * math.sin(a * 3.0 + 0.5)
        px = math.cos(a) * rx * 0.84 * wob
        py = math.sin(a) * ry * 0.84 * wob
        rad = rng.uniform(0.32, 0.56)
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=rad, location=(px, py, 0.02))
        rk = bpy.context.active_object
        rk.scale = (rng.uniform(1.0, 1.35), rng.uniform(0.85, 1.2), rng.uniform(0.48, 0.72))
        rk.rotation_euler = (rng.uniform(-0.15, 0.15), rng.uniform(-0.15, 0.15), rng.uniform(0, math.tau))
        bpy.ops.object.transform_apply(scale=True, rotation=True)
        rk.data.materials.append(rock_mat)
        parts.append(rk)

    join_and_bake_glb(parts, "pond_basin", res=1024, roughness=0.84, bake_samples=14)


def main() -> None:
    build_tree_oak()
    build_bush(with_flowers=False)
    build_bush(with_flowers=True)
    build_flower_bed()
    build_boardwalk_exhibit()
    build_pond_basin()
    print("ALL STORYBOOK PARK KIT GLBS BUILT SUCCESSFULLY!")


if __name__ == "__main__":
    main()
