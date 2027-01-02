"""Bake seamless 1024x1024 Option C painterly Albedo + Normal maps from real 3D beveled geometry in Cycles.

Zero external image-generation quota used: builds actual 3D chamfered cobblestones, staggered bricks,
ashlar sandstone blocks, chamfered cedar planks, and painted grass/sand surfaces, then bakes crisp
tileable Diffuse + Tangent-Space Normal maps into zoo-break-2/public/textures/.
"""

from __future__ import annotations

import math
import pathlib
import random
import bpy
from mathutils import Vector

import sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import zb2_paths as paths

OUT_DIR = paths.TEXTURES
OUT_DIR.mkdir(parents=True, exist_ok=True)


def reset_scene(samples: int = 12) -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = False
    scene.view_settings.view_transform = "Standard"

    world = bpy.data.worlds.new("BakeWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (1.0, 0.98, 0.94, 1.0)
    bg.inputs[1].default_value = 1.0


def add_ortho_bake_setup(tile_size: float = 2.0):
    """Create a 2x2m flat target bake plane sitting slightly above the 3D relief tile."""
    bpy.ops.mesh.primitive_plane_add(size=tile_size, location=(0.0, 0.0, 0.14))
    target = bpy.context.active_object
    target.name = "BakeTarget"
    return target


def make_painterly_mat(name: str, col_a, col_b, col_c, scale=6.0, rough=0.78, ao_strength=0.35):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = rough
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.25

    texcoord = nt.nodes.new("ShaderNodeTexCoord")
    noise1 = nt.nodes.new("ShaderNodeTexNoise")
    noise1.inputs["Scale"].default_value = scale
    noise1.inputs["Detail"].default_value = 5.0
    noise1.inputs["Roughness"].default_value = 0.58

    noise2 = nt.nodes.new("ShaderNodeTexNoise")
    noise2.inputs["Scale"].default_value = scale * 3.2
    noise2.inputs["Detail"].default_value = 3.0

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = (*col_a, 1.0)
    e_mid = ramp.color_ramp.elements.new(0.55)
    e_mid.color = (*col_b, 1.0)
    ramp.color_ramp.elements[-1].position = 0.82
    ramp.color_ramp.elements[-1].color = (*col_c, 1.0)

    obj_info = nt.nodes.new("ShaderNodeObjectInfo")
    mix_rand = nt.nodes.new("ShaderNodeMix")
    mix_rand.data_type = "RGBA"
    mix_rand.blend_type = "SOFT_LIGHT"
    mix_rand.inputs["Factor"].default_value = 0.35

    rand_ramp = nt.nodes.new("ShaderNodeValToRGB")
    rand_ramp.color_ramp.elements[0].color = (0.72, 0.68, 0.62, 1.0)
    rand_ramp.color_ramp.elements[1].color = (1.0, 0.97, 0.92, 1.0)

    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 8
    ao.inputs["Distance"].default_value = 0.12

    mix_ao = nt.nodes.new("ShaderNodeMix")
    mix_ao.data_type = "RGBA"
    mix_ao.blend_type = "MULTIPLY"
    mix_ao.inputs["Factor"].default_value = ao_strength

    nt.links.new(texcoord.outputs["Object"], noise1.inputs["Vector"])
    nt.links.new(texcoord.outputs["Object"], noise2.inputs["Vector"])
    nt.links.new(noise1.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(obj_info.outputs["Random"], rand_ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], mix_rand.inputs["A"])
    nt.links.new(rand_ramp.outputs["Color"], mix_rand.inputs["B"])
    nt.links.new(mix_rand.outputs["Result"], mix_ao.inputs["A"])
    nt.links.new(ao.outputs["Color"], mix_ao.inputs["B"])
    nt.links.new(mix_ao.outputs["Result"], bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def bake_selected_to_target(
    sources: list[bpy.types.Object],
    target: bpy.types.Object,
    stem: str,
    res: int = 1024,
    bake_normal: bool = True,
) -> None:
    scene = bpy.context.scene
    mat = bpy.data.materials.new(f"{stem}_bake_mat")
    mat.use_nodes = True
    nt = mat.node_tree
    tex_node = nt.nodes.new("ShaderNodeTexImage")
    nt.nodes.active = tex_node
    target.data.materials.clear()
    target.data.materials.append(mat)

    def select_for_bake():
        bpy.ops.object.select_all(action="DESELECT")
        for s in sources:
            s.select_set(True)
        target.select_set(True)
        bpy.context.view_layer.objects.active = target

    # 1. Albedo + AO (combined diffuse with even world lighting -> rich warm painted shading + crevice AO!)
    img_col = bpy.data.images.new(f"{stem}_albedo", width=res, height=res, alpha=False)
    img_col.colorspace_settings.name = "sRGB"
    tex_node.image = img_col
    select_for_bake()

    scene.cycles.samples = 10
    scene.render.bake.use_selected_to_active = True
    scene.render.bake.cage_extrusion = 0.04
    scene.render.bake.max_ray_distance = 0.35
    scene.render.bake.use_pass_direct = False
    scene.render.bake.use_pass_indirect = False
    scene.render.bake.use_pass_color = True
    bpy.ops.object.bake(type="DIFFUSE", margin=4, use_clear=True)

    col_path = OUT_DIR / f"{stem}.png"
    img_col.filepath_raw = str(col_path)
    img_col.file_format = "PNG"
    img_col.save()
    print(f"  Baked {col_path.name} ({col_path.stat().st_size // 1024} KB)")

    # 2. Tangent-space Normal map from actual 3D bevel relief!
    if bake_normal:
        img_nrm = bpy.data.images.new(f"{stem}_normal", width=res, height=res, alpha=False)
        img_nrm.colorspace_settings.name = "Non-Color"
        tex_node.image = img_nrm
        select_for_bake()
        scene.cycles.samples = 2
        bpy.ops.object.bake(type="NORMAL", normal_space="TANGENT", margin=4, use_clear=True)

        nrm_path = OUT_DIR / f"{stem}_normal.png"
        img_nrm.filepath_raw = str(nrm_path)
        img_nrm.file_format = "PNG"
        img_nrm.save()
        print(f"  Baked {nrm_path.name} ({nrm_path.stat().st_size // 1024} KB)")


def add_tiled_bevel_box(
    sources: list,
    cx: float,
    cy: float,
    w: float,
    h: float,
    thickness: float,
    bevel_w: float,
    mat: bpy.types.Material,
    tile: float = 2.0,
    z_jitter: float = 0.008,
    rot_jitter: float = 0.015,
    rng: random.Random | None = None,
) -> None:
    """Place a beveled 3D block and wrap across tile borders so baked map is 100% seamless."""
    r = rng or random
    zj = r.uniform(-z_jitter, z_jitter)
    rj = r.uniform(-rot_jitter, rot_jitter)
    half = tile * 0.5

    # Wrap offsets so blocks crossing +/-half repeat identically on opposite edge
    ox_list = [0.0]
    if cx - w * 0.55 < -half:
        ox_list.append(tile)
    if cx + w * 0.55 > half:
        ox_list.append(-tile)

    oy_list = [0.0]
    if cy - h * 0.55 < -half:
        oy_list.append(tile)
    if cy + h * 0.55 > half:
        oy_list.append(-tile)

    for ox in ox_list:
        for oy in oy_list:
            bpy.ops.mesh.primitive_cube_add(size=1.0, location=(cx + ox, cy + oy, thickness * 0.5 + zj))
            o = bpy.context.active_object
            o.scale = (w, h, thickness)
            o.rotation_euler = (0.0, 0.0, rj)
            bpy.ops.object.transform_apply(scale=True, rotation=True)
            bev = o.modifiers.new("Bevel", type="BEVEL")
            bev.width = bevel_w
            bev.segments = 2
            bpy.ops.object.modifier_apply(modifier=bev.name)
            for p in o.data.polygons:
                p.use_smooth = True
            o.data.materials.append(mat)
            sources.append(o)


def bake_cobblestone():
    print("Baking 3D cobblestone...")
    reset_scene()
    rng = random.Random(101)
    sources = []

    # Warm sandy-olive mortar bed
    bpy.ops.mesh.primitive_plane_add(size=3.0, location=(0, 0, 0.01))
    bed = bpy.context.active_object
    bed.data.materials.append(
        make_painterly_mat("Mortar", (0.42, 0.37, 0.28), (0.50, 0.44, 0.34), (0.46, 0.43, 0.30), scale=12.0, ao_strength=0.45)
    )
    sources.append(bed)

    stone_mat = make_painterly_mat(
        "CobbleStone",
        (0.64, 0.56, 0.43),
        (0.78, 0.70, 0.56),
        (0.86, 0.79, 0.66),
        scale=8.0,
        ao_strength=0.50,
    )

    rows = 8
    cols = 6
    row_h = 2.0 / rows
    col_w = 2.0 / cols
    for r in range(rows):
        cy = -1.0 + (r + 0.5) * row_h
        stagger = (r % 2) * (col_w * 0.5)
        for c in range(cols):
            cx = -1.0 + ((c + 0.5) * col_w + stagger) % 2.0
            w = col_w * rng.uniform(0.86, 0.92)
            h = row_h * rng.uniform(0.84, 0.91)
            add_tiled_bevel_box(sources, cx, cy, w, h, 0.065, 0.024, stone_mat, z_jitter=0.009, rot_jitter=0.025, rng=rng)

    target = add_ortho_bake_setup(2.0)
    bake_selected_to_target(sources, target, "cobblestone", res=1024, bake_normal=True)


def bake_brick_wall():
    print("Baking 3D brick_wall...")
    reset_scene()
    rng = random.Random(202)
    sources = []

    bpy.ops.mesh.primitive_plane_add(size=3.0, location=(0, 0, 0.01))
    bed = bpy.context.active_object
    bed.data.materials.append(
        make_painterly_mat("BrickMortar", (0.68, 0.62, 0.52), (0.76, 0.70, 0.60), (0.82, 0.76, 0.66), scale=14.0, ao_strength=0.5)
    )
    sources.append(bed)

    brick_mat = make_painterly_mat(
        "TerracottaBrick",
        (0.56, 0.22, 0.12),
        (0.71, 0.31, 0.18),
        (0.80, 0.41, 0.24),
        scale=10.0,
        ao_strength=0.45,
    )

    rows = 10
    cols = 5
    row_h = 2.0 / rows
    col_w = 2.0 / cols
    for r in range(rows):
        cy = -1.0 + (r + 0.5) * row_h
        stagger = (r % 2) * (col_w * 0.5)
        for c in range(cols):
            cx = -1.0 + ((c + 0.5) * col_w + stagger) % 2.0
            add_tiled_bevel_box(
                sources, cx, cy, col_w * 0.91, row_h * 0.86, 0.055, 0.016, brick_mat, z_jitter=0.006, rot_jitter=0.008, rng=rng
            )

    target = add_ortho_bake_setup(2.0)
    bake_selected_to_target(sources, target, "brick_wall", res=1024, bake_normal=True)


def bake_stone_blocks():
    print("Baking 3D stone_blocks...")
    reset_scene()
    rng = random.Random(303)
    sources = []

    bpy.ops.mesh.primitive_plane_add(size=3.0, location=(0, 0, 0.01))
    bed = bpy.context.active_object
    bed.data.materials.append(
        make_painterly_mat("StoneMortar", (0.45, 0.42, 0.35), (0.54, 0.50, 0.43), (0.58, 0.54, 0.46), scale=12.0, ao_strength=0.55)
    )
    sources.append(bed)

    block_mat = make_painterly_mat(
        "AshlarStone",
        (0.68, 0.63, 0.53),
        (0.79, 0.74, 0.64),
        (0.88, 0.83, 0.74),
        scale=7.0,
        ao_strength=0.48,
    )

    rows = 6
    cols = 4
    row_h = 2.0 / rows
    col_w = 2.0 / cols
    for r in range(rows):
        cy = -1.0 + (r + 0.5) * row_h
        stagger = (r % 2) * (col_w * 0.45)
        for c in range(cols):
            cx = -1.0 + ((c + 0.5) * col_w + stagger) % 2.0
            add_tiled_bevel_box(
                sources, cx, cy, col_w * 0.92, row_h * 0.89, 0.075, 0.025, block_mat, z_jitter=0.010, rot_jitter=0.012, rng=rng
            )

    target = add_ortho_bake_setup(2.0)
    bake_selected_to_target(sources, target, "stone_blocks", res=1024, bake_normal=True)


def bake_wood_planks():
    print("Baking 3D wood_planks...")
    reset_scene()
    rng = random.Random(404)
    sources = []

    bpy.ops.mesh.primitive_plane_add(size=3.0, location=(0, 0, 0.01))
    bed = bpy.context.active_object
    bed.data.materials.append(
        make_painterly_mat("PlankGap", (0.14, 0.08, 0.04), (0.18, 0.11, 0.06), (0.22, 0.13, 0.07), scale=12.0, ao_strength=0.6)
    )
    sources.append(bed)

    # Warm honey-cedar wood shader with elongated grain along X
    mat = bpy.data.materials.new("CedarWood")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.72

    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (1.6, 14.0, 1.0)
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 4.2
    noise.inputs["Detail"].default_value = 6.0
    noise.inputs["Distortion"].default_value = 0.55

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.22
    ramp.color_ramp.elements[0].color = (0.44, 0.23, 0.10, 1.0)
    mid = ramp.color_ramp.elements.new(0.55)
    mid.color = (0.62, 0.36, 0.17, 1.0)
    ramp.color_ramp.elements[-1].position = 0.86
    ramp.color_ramp.elements[-1].color = (0.74, 0.47, 0.24, 1.0)

    obj_info = nt.nodes.new("ShaderNodeObjectInfo")
    rand_ramp = nt.nodes.new("ShaderNodeValToRGB")
    rand_ramp.color_ramp.elements[0].color = (0.78, 0.73, 0.68, 1.0)
    rand_ramp.color_ramp.elements[1].color = (1.0, 0.96, 0.90, 1.0)

    mix_r = nt.nodes.new("ShaderNodeMix")
    mix_r.data_type = "RGBA"
    mix_r.blend_type = "MULTIPLY"
    mix_r.inputs["Factor"].default_value = 0.32

    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 8
    ao.inputs["Distance"].default_value = 0.08
    mix_ao = nt.nodes.new("ShaderNodeMix")
    mix_ao.data_type = "RGBA"
    mix_ao.blend_type = "MULTIPLY"
    mix_ao.inputs["Factor"].default_value = 0.45

    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    nt.links.new(mp.outputs["Vector"], noise.inputs["Vector"])
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(obj_info.outputs["Random"], rand_ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], mix_r.inputs["A"])
    nt.links.new(rand_ramp.outputs["Color"], mix_r.inputs["B"])
    nt.links.new(mix_r.outputs["Result"], mix_ao.inputs["A"])
    nt.links.new(ao.outputs["Color"], mix_ao.inputs["B"])
    nt.links.new(mix_ao.outputs["Result"], bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    # 8 horizontal cedar boards with realistic staggered end seams
    rows = 8
    row_h = 2.0 / rows
    for r in range(rows):
        cy = -1.0 + (r + 0.5) * row_h
        split_x = -0.55 + (r % 3) * 0.48 + rng.uniform(-0.1, 0.1)
        # Two planks per row wrapping seamlessly across +/-1.0
        w1 = 1.0 - split_x
        c1 = split_x + w1 * 0.5
        w2 = 2.0 - w1
        c2 = split_x - w2 * 0.5
        add_tiled_bevel_box(sources, c1, cy, w1 - 0.016, row_h * 0.93, 0.055, 0.012, mat, z_jitter=0.004, rot_jitter=0.002, rng=rng)
        add_tiled_bevel_box(sources, c2, cy, w2 - 0.016, row_h * 0.93, 0.055, 0.012, mat, z_jitter=0.004, rot_jitter=0.002, rng=rng)

    target = add_ortho_bake_setup(2.0)
    bake_selected_to_target(sources, target, "wood_planks", res=1024, bake_normal=True)


def bake_painted_ground_textures():
    """Generate lush painted Option C grass & warm savanna paddock sand seamlessly via Pillow + layered brushstrokes."""
    import numpy as np
    from PIL import Image, ImageDraw, ImageFilter

    print("Painting seamless grass & sand_paddock...")
    size = 1024
    rng = random.Random(505)

    # Seamless multi-octave periodic noise helper
    def periodic_noise(res: int, freq: int, seed: int) -> np.ndarray:
        r = np.random.default_rng(seed)
        grid = r.random((freq, freq), dtype=np.float32)
        ys = np.linspace(0, freq, res, endpoint=False)
        xs = np.linspace(0, freq, res, endpoint=False)
        y0 = np.floor(ys).astype(int) % freq
        x0 = np.floor(xs).astype(int) % freq
        y1 = (y0 + 1) % freq
        x1 = (x0 + 1) % freq
        fy = (ys - np.floor(ys))[:, None]
        fx = (xs - np.floor(xs))[None, :]
        # Smoothstep
        fy = fy * fy * (3 - 2 * fy)
        fx = fx * fx * (3 - 2 * fx)
        v00 = grid[np.ix_(y0, x0)]
        v10 = grid[np.ix_(y0, x1)]
        v01 = grid[np.ix_(y1, x0)]
        v11 = grid[np.ix_(y1, x1)]
        return (v00 * (1 - fx) + v10 * fx) * (1 - fy) + (v01 * (1 - fx) + v11 * fx) * fy

    # 1. Storybook Lush Painted Grass (matching option-c-zoo-ref.jpg warm golden-green lawns!)
    n = (
        0.50 * periodic_noise(size, 4, 11)
        + 0.30 * periodic_noise(size, 10, 22)
        + 0.20 * periodic_noise(size, 24, 33)
    )
    c_dark = np.array([92, 138, 54], dtype=np.float32)
    c_mid = np.array([124, 168, 68], dtype=np.float32)
    c_sun = np.array([152, 189, 82], dtype=np.float32)
    t1 = np.clip(n * 2.0, 0, 1)[..., None]
    t2 = np.clip((n - 0.5) * 2.0, 0, 1)[..., None]
    rgb = np.where(n[..., None] < 0.5, c_dark * (1 - t1) + c_mid * t1, c_mid * (1 - t2) + c_sun * t2)
    img = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), "RGB")
    draw = ImageDraw.Draw(img)

    # Painted wrapped grass tufts & tiny clover blades
    for _ in range(2800):
        x = rng.randint(0, size - 1)
        y = rng.randint(0, size - 1)
        shade = rng.choice([(82, 128, 48), (105, 152, 58), (146, 184, 78), (168, 200, 92)])
        blades = rng.randint(2, 4)
        for b in range(blades):
            ang = -math.pi * 0.5 + (b - (blades - 1) * 0.5) * 0.38 + rng.uniform(-0.15, 0.15)
            ln = rng.randint(8, 16)
            dx = int(math.cos(ang) * ln)
            dy = int(math.sin(ang) * ln)
            for ox in (-size, 0, size):
                for oy in (-size, 0, size):
                    px, py = x + ox, y + oy
                    if -20 <= px <= size + 20 and -20 <= py <= size + 20:
                        draw.line([(px, py), (px + dx, py + dy)], fill=shade, width=2)

    img = img.filter(ImageFilter.GaussianBlur(radius=0.5))
    grass_path = OUT_DIR / "grass.png"
    img.save(grass_path, optimize=True)
    print(f"  Painted {grass_path.name} ({grass_path.stat().st_size // 1024} KB)")

    # 2. Warm Savanna Exhibit Sand (with soft painted ripples & tiny pebbles)
    ns = (
        0.55 * periodic_noise(size, 4, 44)
        + 0.30 * periodic_noise(size, 12, 55)
        + 0.15 * periodic_noise(size, 32, 66)
    )
    s_dark = np.array([196, 162, 108], dtype=np.float32)
    s_light = np.array([232, 206, 152], dtype=np.float32)
    srgb = s_dark * (1 - ns[..., None]) + s_light * ns[..., None]
    simg = Image.fromarray(np.clip(srgb, 0, 255).astype(np.uint8), "RGB")
    sdraw = ImageDraw.Draw(simg)
    for _ in range(900):
        x = rng.randint(0, size - 1)
        y = rng.randint(0, size - 1)
        rad = rng.randint(2, 5)
        col = rng.choice([(178, 146, 98), (218, 190, 138), (164, 136, 92)])
        for ox in (-size, 0, size):
            for oy in (-size, 0, size):
                px, py = x + ox, y + oy
                if -10 <= px <= size + 10 and -10 <= py <= size + 10:
                    sdraw.ellipse([px - rad, py - rad, px + rad, py + rad], fill=col)
    simg = simg.filter(ImageFilter.GaussianBlur(radius=0.6))
    sand_path = OUT_DIR / "sand_paddock.png"
    simg.save(sand_path, optimize=True)
    print(f"  Painted {sand_path.name} ({sand_path.stat().st_size // 1024} KB)")


def main():
    bake_cobblestone()
    bake_brick_wall()
    bake_stone_blocks()
    bake_wood_planks()
    bake_painted_ground_textures()
    print("ALL 3D-RELIEF PAINTERLY TEXTURES BAKED!")


if __name__ == "__main__":
    main()
