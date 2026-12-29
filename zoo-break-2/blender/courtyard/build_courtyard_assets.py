"""Build Option C storybook courtyard modular .glb assets in headless Blender 4.0.

Exports clean, beveled, Cycles-AO-baked modular GLBs matched to `option-c-zoo-ref.jpg`:
- fountain.glb        (3-tier carved sandstone plaza fountain)
- bridge.glb          (arched wooden plank footbridge with curved rails & balusters)
- gate_pillar.glb     (warm terracotta brick pier with sandstone cap & carved stone orb finial)
- gate_leaf.glb       (ornate wrought-iron gate door with C-scrolls, hinged cleanly at X=0)
- bench.glb           (curved wooden slat park bench with wrought-iron legs)
- lamp.glb            (Victorian park lamp with glowing lantern housing)
- flower_barrel.glb   (wooden stave barrel with iron bands & blooming storybook flowers)
- golden_key.glb      (hero sparkling storybook golden key)
- banana_peel.glb     (cute 3-petal curved yellow banana peel for Monkey's ability)
- hay_feeder.glb      (wooden slatted giraffe paddock hay trough with fresh leafy browse)
"""

from __future__ import annotations

import math
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
CHAR_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "characters"))
for p in (SCRIPT_DIR, CHAR_DIR):
    if p not in sys.path:
        sys.path.insert(0, p)

import bpy
import bmesh
from mathutils import Euler, Vector

from common import (
    add_subsurf,
    bake_character_textures,
    clear_scene,
    create_cylinder,
    create_lofted_limb,
    create_rounded_box,
    create_sculpted_ellipsoid,
    ensure_collection,
    hex_to_linear,
    join_meshes,
    link_object,
    make_storybook_material,
    set_smooth,
)


def create_torus(
    name: str,
    major_r: float,
    minor_r: float,
    loc: tuple[float, float, float] = (0.0, 0.0, 0.0),
    rot: tuple[float, float, float] = (0.0, 0.0, 0.0),
    maj_seg: int = 32,
    min_seg: int = 12,
    col=None,
    mat=None,
) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    rings = []
    for i in range(maj_seg):
        th = 2.0 * math.pi * i / maj_seg
        ct, st = math.cos(th), math.sin(th)
        ring = []
        for j in range(min_seg):
            ph = 2.0 * math.pi * j / min_seg
            r = major_r + minor_r * math.cos(ph)
            ring.append(bm.verts.new(Vector((r * ct, r * st, minor_r * math.sin(ph)))))
        rings.append(ring)
    for i in range(maj_seg):
        ra, rb = rings[i], rings[(i + 1) % maj_seg]
        for j in range(min_seg):
            jn = (j + 1) % min_seg
            bm.faces.new((ra[j], rb[j], rb[jn], ra[jn]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = Vector(loc)
    obj.rotation_euler = Euler(rot, "XYZ")
    link_object(obj, col)
    set_smooth(obj)
    if mat:
        obj.data.materials.append(mat)
    return obj


def export_static_glb(obj: bpy.types.Object, filepath: str) -> None:
    os.makedirs(os.path.dirname(filepath), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_animations=False,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_yup=True,
    )


def bake_and_export(parts: list[bpy.types.Object], name: str, bake_dir: str, out_dir: str, albedo_size: int = 512, samples: int = 24) -> None:
    joined = join_meshes(parts, name)
    bake_character_textures(joined, bake_dir, name.lower(), albedo_size=albedo_size, rough_size=256, samples=samples)
    export_static_glb(joined, os.path.join(out_dir, f"{name.lower()}.glb"))
    print(f"Exported {name.lower()}.glb")


# ---------------------------------------------------------------------------
# 1. Carved 3-Tier Storybook Sandstone Fountain
# ---------------------------------------------------------------------------

def build_fountain(bake_dir: str, out_dir: str) -> None:
    clear_scene()
    col = ensure_collection("Fountain")
    parts: list[bpy.types.Object] = []

    mat_stone = make_storybook_material("Fountain_Stone", "#CFC4B0", shadow_hex="#7A6D5C", highlight_hex="#EAE1D0", roughness=0.82, noise_scale=12.0, ao_strength=0.62)
    mat_stone_warm = make_storybook_material("Fountain_StoneWarm", "#C2B59E", shadow_hex="#6D6150", highlight_hex="#E0D5C2", roughness=0.84, noise_scale=14.0, ao_strength=0.64)
    mat_basin_inner = make_storybook_material("Fountain_Inner", "#89A39E", shadow_hex="#47605E", highlight_hex="#AAC2BC", roughness=0.65, ao_strength=0.58)

    # Stepped circular outer plinth & molded basin rim (r = 2.15m)
    parts.append(create_cylinder("BaseStep", (0, 0, 0.09), 2.26, 2.20, 0.18, vertices=32, bevel_ends=0.04, col=col, mat=mat_stone_warm))
    # Outer basin wall built as a smooth thick ring + interior pool floor
    parts.append(create_cylinder("BasinFloor", (0, 0, 0.22), 2.04, 2.04, 0.14, vertices=32, col=col, mat=mat_basin_inner))
    # Segmented storybook curved curb blocks around the rim!
    segs = 14
    for i in range(segs):
        ang = 2.0 * math.pi * i / segs
        cx = math.cos(ang) * 1.98
        cy = math.sin(ang) * 1.98
        blk = create_rounded_box(
            f"CurbWall_{i}",
            location=(cx, cy, 0.42),
            size=(0.34, 0.92, 0.48),
            rotation=(0.0, 0.0, ang),
            bevel_width=0.045,
            col=col,
            mat=mat_stone if i % 2 == 0 else mat_stone_warm,
        )
        parts.append(blk)

    # Molded top lip coping torus around basin rim
    parts.append(create_torus("RimLip", 1.98, 0.16, loc=(0, 0, 0.67), maj_seg=36, min_seg=12, col=col, mat=mat_stone))

    # Central sculpted pedestal column
    ped = create_lofted_limb(
        "Pedestal",
        rings=[
            (Vector((0, 0, 0.24)), 0.56, 0.56),
            (Vector((0, 0, 0.45)), 0.48, 0.48),
            (Vector((0, 0, 0.72)), 0.34, 0.34),
            (Vector((0, 0, 1.04)), 0.28, 0.28),
            (Vector((0, 0, 1.24)), 0.44, 0.44),
        ],
        segments=24,
        cap_start=False,
        cap_end=False,
        col=col,
        mat=mat_stone_warm,
        up_hint=Vector((0, 1, 0)),
    )
    add_subsurf(ped, levels=1)
    parts.append(ped)

    # Tier 2 scalloped middle bowl (z ~ 1.24..1.52, r = 1.06m)
    bowl1 = create_lofted_limb(
        "Bowl1",
        rings=[
            (Vector((0, 0, 1.20)), 0.42, 0.42),
            (Vector((0, 0, 1.32)), 0.88, 0.88),
            (Vector((0, 0, 1.46)), 1.08, 1.08),
            (Vector((0, 0, 1.52)), 1.02, 1.02),
            (Vector((0, 0, 1.42)), 0.88, 0.88),
            (Vector((0, 0, 1.36)), 0.30, 0.30),
        ],
        segments=28,
        cap_start=False,
        cap_end=True,
        cap_end_scale=0.1,
        col=col,
        mat=mat_stone,
        up_hint=Vector((0, 1, 0)),
    )
    add_subsurf(bowl1, levels=1)
    parts.append(bowl1)

    # Upper stem + Tier 3 top bowl (z ~ 1.98, r = 0.54m) + finial spout
    stem2 = create_lofted_limb(
        "Stem2",
        rings=[
            (Vector((0, 0, 1.38)), 0.24, 0.24),
            (Vector((0, 0, 1.66)), 0.18, 0.18),
            (Vector((0, 0, 1.92)), 0.26, 0.26),
        ],
        segments=20,
        col=col,
        mat=mat_stone_warm,
        up_hint=Vector((0, 1, 0)),
    )
    parts.append(stem2)

    bowl2 = create_lofted_limb(
        "Bowl2",
        rings=[
            (Vector((0, 0, 1.88)), 0.24, 0.24),
            (Vector((0, 0, 1.98)), 0.50, 0.50),
            (Vector((0, 0, 2.08)), 0.56, 0.56),
            (Vector((0, 0, 2.12)), 0.50, 0.50),
            (Vector((0, 0, 2.04)), 0.42, 0.42),
            (Vector((0, 0, 2.00)), 0.16, 0.16),
        ],
        segments=24,
        cap_start=False,
        cap_end=True,
        cap_end_scale=0.1,
        col=col,
        mat=mat_stone,
        up_hint=Vector((0, 1, 0)),
    )
    add_subsurf(bowl2, levels=1)
    parts.append(bowl2)

    finial = create_sculpted_ellipsoid("SpoutFinial", (0, 0, 2.24), (0.14, 0.14, 0.20), col=col, mat=mat_stone)
    parts.append(finial)

    bake_and_export(parts, "fountain", bake_dir, out_dir, albedo_size=1024, samples=28)


# ---------------------------------------------------------------------------
# 2. Arched Wooden Plank Footbridge (spanning the reflective pond!)
# ---------------------------------------------------------------------------

def build_bridge(bake_dir: str, out_dir: str) -> None:
    clear_scene()
    col = ensure_collection("Bridge")
    parts: list[bpy.types.Object] = []

    mat_wood_deck = make_storybook_material("Bridge_WoodDeck", "#B57944", shadow_hex="#633C1C", highlight_hex="#D69A60", roughness=0.80, noise_scale=16.0, ao_strength=0.58)
    mat_wood_rail = make_storybook_material("Bridge_WoodRail", "#9A6234", shadow_hex="#502E14", highlight_hex="#BF834C", roughness=0.78, noise_scale=18.0, ao_strength=0.58)
    mat_iron = make_storybook_material("Bridge_Bolt", "#3E4148", roughness=0.48, metallic=0.5, ao_strength=0.40)

    span = 4.6
    width = 2.15
    arch_h = 0.56

    def arch_z(x: float) -> float:
        u = x / (span * 0.5)  # -1..1
        return arch_h * max(0.0, 1.0 - u * u)

    def arch_slope(x: float) -> float:
        u = x / (span * 0.5)
        dz_dx = arch_h * (-2.0 * u) / (span * 0.5)
        return math.atan(dz_dx)

    # 15 beveled wooden deck planks following the gentle storybook arch
    n_planks = 15
    for i in range(n_planks):
        t = (i + 0.5) / n_planks
        px = (t - 0.5) * span
        pz = arch_z(px)
        ang = arch_slope(px)
        plank = create_rounded_box(
            f"Plank_{i}",
            location=(px, 0.0, pz + 0.05),
            size=(span / n_planks - 0.032, width, 0.10),
            rotation=(0.0, -ang, 0.0),
            bevel_width=0.018,
            col=col,
            mat=mat_wood_deck if i % 2 == 0 else mat_wood_rail,
        )
        parts.append(plank)

    # Two arched side timber stringer beams + curved handrails + posts + vertical balusters
    for side in (-1, 1):
        sy = side * (width * 0.5 + 0.04)
        beam_rings = []
        rail_rings = []
        mid_rings = []
        for k in range(13):
            u = (k / 12.0) * 2.0 - 1.0
            bx = u * (span * 0.5 + 0.12)
            bz = arch_z(max(-span * 0.5, min(span * 0.5, bx)))
            beam_rings.append((Vector((bx, sy, bz - 0.05)), 0.09, 0.12))
            rail_rings.append((Vector((bx, sy, bz + 0.78)), 0.055, 0.055))
            mid_rings.append((Vector((bx, sy, bz + 0.42)), 0.038, 0.038))

        parts.append(create_lofted_limb(f"Beam_{side}", beam_rings, segments=10, col=col, mat=mat_wood_rail))
        parts.append(create_lofted_limb(f"TopRail_{side}", rail_rings, segments=10, col=col, mat=mat_wood_deck))
        parts.append(create_lofted_limb(f"MidRail_{side}", mid_rings, segments=8, col=col, mat=mat_wood_rail))

        # Sturdy end & middle posts with domed storybook caps
        for pi, px in enumerate((-span * 0.48, -span * 0.16, span * 0.16, span * 0.48)):
            pz = arch_z(px)
            is_end = pi in (0, 3)
            ph = 0.92 if is_end else 0.80
            pw = 0.15 if is_end else 0.10
            post = create_rounded_box(
                f"Post_{side}_{pi}",
                location=(px, sy, pz + ph * 0.46),
                size=(pw, pw, ph),
                bevel_width=0.02,
                col=col,
                mat=mat_wood_rail,
            )
            parts.append(post)
            if is_end:
                cap = create_sculpted_ellipsoid(f"PostCap_{side}_{pi}", (px, sy, pz + ph * 0.95), (0.095, 0.095, 0.055), col=col, mat=mat_wood_deck)
                parts.append(cap)

        # Intermediate balusters
        for bi in range(1, 10):
            if bi in (3, 6):
                continue
            bx = ((bi / 10.0) - 0.5) * span * 0.94
            bz = arch_z(bx)
            bal = create_rounded_box(f"Baluster_{side}_{bi}", (bx, sy, bz + 0.42), (0.055, 0.055, 0.72), bevel_width=0.01, col=col, mat=mat_wood_rail)
            parts.append(bal)

    bake_and_export(parts, "bridge", bake_dir, out_dir, albedo_size=1024, samples=24)


# ---------------------------------------------------------------------------
# 3. Brick Gate Pillar with Stone Orb Finial & Ornate Wrought-Iron Gate Leaf
# ---------------------------------------------------------------------------

def build_gate_pillar(bake_dir: str, out_dir: str) -> None:
    clear_scene()
    col = ensure_collection("GatePillar")
    parts: list[bpy.types.Object] = []

    mat_brick = make_storybook_material("Pillar_Brick", "#BA6545", shadow_hex="#6B321E", highlight_hex="#D98562", roughness=0.84, noise_scale=18.0, ao_strength=0.60)
    mat_brick2 = make_storybook_material("Pillar_BrickAlt", "#A8573B", shadow_hex="#5E2B19", highlight_hex="#C97655", roughness=0.86, noise_scale=20.0, ao_strength=0.62)
    mat_stone = make_storybook_material("Pillar_Stone", "#DED4C0", shadow_hex="#8E826E", highlight_hex="#F5EEDC", roughness=0.78, noise_scale=12.0, ao_strength=0.56)

    # Stepped sandstone base plinth
    parts.append(create_rounded_box("PlinthBase", (0, 0, 0.14), (1.08, 1.08, 0.28), bevel_width=0.035, col=col, mat=mat_stone))
    # Main brick column core
    parts.append(create_rounded_box("BrickCore", (0, 0, 1.24), (0.86, 0.86, 1.98), bevel_width=0.03, col=col, mat=mat_brick))
    # Sculpted protruding corner quoin bricks for rich tactile Option C silhouette!
    for rz in range(7):
        z = 0.42 + rz * 0.26
        for sx in (-1, 1):
            for sy in (-1, 1):
                long_x = (rz % 2 == 0)
                bx = sx * (0.43 if long_x else 0.44)
                by = sy * (0.44 if long_x else 0.43)
                parts.append(
                    create_rounded_box(
                        f"BrickQuoin_{rz}_{sx}_{sy}",
                        (bx * 0.92, by * 0.92, z),
                        (0.24 if long_x else 0.18, 0.18 if long_x else 0.24, 0.18),
                        bevel_width=0.022,
                        col=col,
                        mat=mat_brick if (rz + sx) % 2 == 0 else mat_brick2,
                    )
                )

    # Molded sandstone cornice cap + neck + classic carved stone orb finial!
    parts.append(create_rounded_box("CapLower", (0, 0, 2.26), (1.06, 1.06, 0.16), bevel_width=0.03, col=col, mat=mat_stone))
    parts.append(create_rounded_box("CapUpper", (0, 0, 2.38), (0.88, 0.88, 0.10), bevel_width=0.025, col=col, mat=mat_stone))
    parts.append(create_cylinder("OrbNeck", (0, 0, 2.48), 0.18, 0.14, 0.12, col=col, mat=mat_stone))
    orb = create_sculpted_ellipsoid("StoneOrb", (0, 0, 2.74), (0.28, 0.28, 0.28), u_segments=26, v_rings=18, col=col, mat=mat_stone)
    parts.append(orb)

    bake_and_export(parts, "gate_pillar", bake_dir, out_dir, albedo_size=512, samples=24)


def build_gate_leaf(bake_dir: str, out_dir: str) -> None:
    """Single wrought-iron gate door leaf hinged at X=0 extending to X=+1.75m."""
    clear_scene()
    col = ensure_collection("GateLeaf")
    parts: list[bpy.types.Object] = []

    mat_iron = make_storybook_material("Gate_Iron", "#363A42", shadow_hex="#181A1F", highlight_hex="#5A606D", roughness=0.46, metallic=0.68, ao_strength=0.48)
    mat_gold = make_storybook_material("Gate_Gold", "#E6B442", shadow_hex="#8C6216", highlight_hex="#FDE38D", roughness=0.28, metallic=0.78, ao_strength=0.30)

    w = 1.72
    h_edge = 1.78
    h_center = 2.36  # Rises gracefully toward center arch!

    def arch_top_z(x: float) -> float:
        t = x / w  # 0 at hinge, 1 at center meeting edge
        return h_edge + (h_center - h_edge) * math.sin(t * math.pi * 0.5) ** 1.25

    # Hinge post & center meeting stile
    parts.append(create_rounded_box("HingePost", (0.04, 0, h_edge * 0.5 + 0.08), (0.08, 0.08, h_edge + 0.08), bevel_width=0.014, col=col, mat=mat_iron))
    parts.append(create_rounded_box("CenterPost", (w - 0.04, 0, h_center * 0.5 + 0.06), (0.08, 0.08, h_center + 0.08), bevel_width=0.014, col=col, mat=mat_iron))

    # Bottom & mid horizontal bars
    for rz in (0.20, 0.62, 1.56):
        parts.append(create_rounded_box(f"Rail_{rz}", (w * 0.5, 0, rz), (w, 0.065, 0.065), bevel_width=0.01, col=col, mat=mat_iron))

    # Sweeping arched top rail
    top_rings = []
    for k in range(11):
        x = (k / 10.0) * w
        top_rings.append((Vector((x, 0.0, arch_top_z(x))), 0.042, 0.042))
    parts.append(create_lofted_limb("ArchTopRail", top_rings, segments=10, col=col, mat=mat_iron))

    # Vertical iron pickets with decorative spear finials
    for i in range(1, 7):
        px = (i / 7.0) * w
        pz_top = arch_top_z(px)
        parts.append(create_cylinder(f"Picket_{i}", (px, 0, pz_top * 0.5 + 0.06), 0.024, 0.024, pz_top - 0.12, vertices=10, col=col, mat=mat_iron))
        parts.append(create_sculpted_ellipsoid(f"Spear_{i}", (px, 0, pz_top + 0.10), (0.040, 0.026, 0.088), col=col, mat=mat_iron))

    # Decorative wrought-iron scrollwork rings & golden lock medallion
    for sx, sz, sr in ((0.42, 1.12, 0.22), (0.86, 1.12, 0.24), (1.30, 1.12, 0.22), (1.28, 1.78, 0.18), (0.64, 0.41, 0.13), (1.20, 0.41, 0.13)):
        parts.append(create_torus(f"Scroll_{sx}_{sz}", sr, 0.024, loc=(sx, 0, sz), rot=(math.radians(90.0), 0, 0), maj_seg=24, min_seg=8, col=col, mat=mat_iron))

    # Golden decorative crest & keyhole lock plate near center edge
    parts.append(create_sculpted_ellipsoid("LockMedallion", (w - 0.14, 0, 1.12), (0.11, 0.055, 0.14), col=col, mat=mat_gold))
    parts.append(create_sculpted_ellipsoid("CenterFinialGold", (w - 0.04, 0, h_center + 0.18), (0.065, 0.065, 0.10), col=col, mat=mat_gold))

    bake_and_export(parts, "gate_leaf", bake_dir, out_dir, albedo_size=512, samples=20)


# ---------------------------------------------------------------------------
# 4. Park Bench, Victorian Lamp, Flower Barrel, Hay Feeder, Golden Key, Banana Peel
# ---------------------------------------------------------------------------

def build_bench(bake_dir: str, out_dir: str) -> None:
    clear_scene()
    col = ensure_collection("Bench")
    parts: list[bpy.types.Object] = []

    mat_wood = make_storybook_material("Bench_Wood", "#AC6E3C", shadow_hex="#5A3316", highlight_hex="#CE9058", roughness=0.76, ao_strength=0.56)
    mat_iron = make_storybook_material("Bench_Iron", "#363A42", shadow_hex="#181A1F", highlight_hex="#5B616E", roughness=0.48, metallic=0.6, ao_strength=0.45)

    # Seat & backrest slats
    for i, sy in enumerate((-0.18, 0.0, 0.18)):
        parts.append(create_rounded_box(f"Seat_{i}", (0, sy, 0.44), (1.76, 0.14, 0.055), bevel_width=0.014, col=col, mat=mat_wood))
    for i, (sy, sz) in enumerate(((0.27, 0.66), (0.31, 0.84))):
        parts.append(create_rounded_box(f"Back_{i}", (0, sy, sz), (1.76, 0.055, 0.14), rotation=(math.radians(-14.0), 0, 0), bevel_width=0.014, col=col, mat=mat_wood))

    # Wrought-iron end frames & armrests
    for side in (-1, 1):
        lx = side * 0.72
        parts.append(create_rounded_box(f"LegF_{side}", (lx, -0.20, 0.24), (0.07, 0.07, 0.48), bevel_width=0.015, col=col, mat=mat_iron))
        parts.append(create_rounded_box(f"LegB_{side}", (lx, 0.24, 0.45), (0.07, 0.07, 0.90), rotation=(math.radians(-10.0), 0, 0), bevel_width=0.015, col=col, mat=mat_iron))
        parts.append(create_rounded_box(f"SideBar_{side}", (lx, 0.02, 0.40), (0.06, 0.50, 0.06), bevel_width=0.012, col=col, mat=mat_iron))
        parts.append(create_rounded_box(f"Arm_{side}", (lx, -0.02, 0.62), (0.075, 0.46, 0.055), bevel_width=0.015, col=col, mat=mat_iron))

    bake_and_export(parts, "bench", bake_dir, out_dir, albedo_size=512, samples=20)


def build_lamp(bake_dir: str, out_dir: str) -> None:
    clear_scene()
    col = ensure_collection("Lamp")
    parts: list[bpy.types.Object] = []

    mat_iron = make_storybook_material("Lamp_Iron", "#343940", shadow_hex="#181A1E", highlight_hex="#5A626D", roughness=0.45, metallic=0.65, ao_strength=0.46)
    mat_glow = bpy.data.materials.new("Lamp_GlowGlass")
    mat_glow.use_nodes = True
    bsdf = mat_glow.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = hex_to_linear("#FFF1BA")
    bsdf.inputs["Roughness"].default_value = 0.22
    bsdf.inputs["Emission Color"].default_value = hex_to_linear("#FFCF68")
    bsdf.inputs["Emission Strength"].default_value = 2.4

    # Victorian fluted base & post
    post = create_lofted_limb(
        "LampPost",
        rings=[
            (Vector((0, 0, 0.02)), 0.22, 0.22),
            (Vector((0, 0, 0.20)), 0.17, 0.17),
            (Vector((0, 0, 0.56)), 0.11, 0.11),
            (Vector((0, 0, 0.72)), 0.14, 0.14),
            (Vector((0, 0, 0.84)), 0.075, 0.075),
            (Vector((0, 0, 2.38)), 0.058, 0.058),
            (Vector((0, 0, 2.48)), 0.12, 0.12),
        ],
        segments=16,
        cap_start_scale=0.2,
        col=col,
        mat=mat_iron,
        up_hint=Vector((0, 1, 0)),
    )
    parts.append(post)

    # Glowing hexagonal lantern core
    parts.append(create_cylinder("LanternGlass", (0, 0, 2.74), 0.15, 0.21, 0.42, vertices=6, col=col, mat=mat_glow))
    # Lantern hood cap + finial + corner ribs
    parts.append(create_cylinder("LanternRoof", (0, 0, 3.06), 0.28, 0.05, 0.24, vertices=6, bevel_ends=0.02, col=col, mat=mat_iron))
    parts.append(create_sculpted_ellipsoid("LanternFinial", (0, 0, 3.24), (0.048, 0.048, 0.085), col=col, mat=mat_iron))
    for i in range(6):
        ang = i * math.pi / 3.0
        parts.append(create_lofted_limb(
            f"LanternRib_{i}",
            [(Vector((math.cos(ang) * 0.16, math.sin(ang) * 0.16, 2.52)), 0.018, 0.018),
             (Vector((math.cos(ang) * 0.22, math.sin(ang) * 0.22, 2.95)), 0.018, 0.018)],
            segments=6,
            col=col,
            mat=mat_iron,
        ))

    # Keep LanternGlass unbaked so its warm Emission stays intact in Three.js!
    # Join iron parts only, bake them, then export both iron + glowing glass together.
    iron_parts = [p for p in parts if p.name != "LanternGlass"]
    glass_part = [p for p in parts if p.name == "LanternGlass"][0]
    iron_mesh = join_meshes(iron_parts, "Lamp_IronMesh")
    bake_character_textures(iron_mesh, bake_dir, "lamp_iron", albedo_size=512, rough_size=256, samples=20)
    final_lamp = join_meshes([iron_mesh, glass_part], "lamp")
    export_static_glb(final_lamp, os.path.join(out_dir, "lamp.glb"))
    print("Exported lamp.glb")


def build_flower_barrel(bake_dir: str, out_dir: str) -> None:
    clear_scene()
    col = ensure_collection("FlowerBarrel")
    parts: list[bpy.types.Object] = []

    mat_wood = make_storybook_material("Barrel_Wood", "#9B6235", shadow_hex="#522E13", highlight_hex="#BF834D", roughness=0.80, noise_scale=20.0, ao_strength=0.58)
    mat_iron = make_storybook_material("Barrel_Band", "#3A3E46", roughness=0.50, metallic=0.55, ao_strength=0.42)
    mat_leaf = make_storybook_material("Barrel_Leaf", "#5A943E", shadow_hex="#2E561C", highlight_hex="#84BF58", roughness=0.80, ao_strength=0.52)
    mat_f1 = make_storybook_material("Flower_Pink", "#F28BA4", shadow_hex="#B54965", highlight_hex="#FFC2D2", roughness=0.68, ao_strength=0.35)
    mat_f2 = make_storybook_material("Flower_Yellow", "#F7CA48", shadow_hex="#B88218", highlight_hex="#FFEE9A", roughness=0.68, ao_strength=0.35)
    mat_f3 = make_storybook_material("Flower_Cream", "#FAF5E8", shadow_hex="#B8AE98", highlight_hex="#FFFFFF", roughness=0.70, ao_strength=0.35)

    barrel = create_lofted_limb(
        "BarrelBody",
        rings=[
            (Vector((0, 0, 0.02)), 0.30, 0.30),
            (Vector((0, 0, 0.30)), 0.36, 0.36),
            (Vector((0, 0, 0.62)), 0.32, 0.32),
        ],
        segments=18,
        cap_start_scale=0.2,
        cap_end_scale=0.2,
        col=col,
        mat=mat_wood,
        up_hint=Vector((0, 1, 0)),
    )
    add_subsurf(barrel, levels=1)
    parts.append(barrel)

    for hz, hr in ((0.14, 0.335), (0.48, 0.348)):
        parts.append(create_torus(f"Band_{hz}", hr, 0.022, loc=(0, 0, hz), maj_seg=24, min_seg=8, col=col, mat=mat_iron))

    # Plush foliage bush mound + bright flower blooms
    parts.append(create_sculpted_ellipsoid("FoliageMound", (0, 0, 0.68), (0.35, 0.35, 0.18), col=col, mat=mat_leaf))
    flower_mats = (mat_f1, mat_f2, mat_f3)
    for i in range(11):
        ang = i * 2.39996  # Golden angle spiral!
        r = 0.06 + 0.23 * math.sqrt(i / 11.0)
        fx = math.cos(ang) * r
        fy = math.sin(ang) * r
        fz = 0.80 + (1.0 - r / 0.30) * 0.10
        parts.append(create_sculpted_ellipsoid(f"Bloom_{i}", (fx, fy, fz), (0.075, 0.075, 0.055), col=col, mat=flower_mats[i % 3]))

    bake_and_export(parts, "flower_barrel", bake_dir, out_dir, albedo_size=512, samples=20)


def build_hay_feeder(bake_dir: str, out_dir: str) -> None:
    clear_scene()
    col = ensure_collection("HayFeeder")
    parts: list[bpy.types.Object] = []

    mat_wood = make_storybook_material("Feeder_Wood", "#9B6235", shadow_hex="#522E13", highlight_hex="#BD824E", roughness=0.80, ao_strength=0.56)
    mat_hay = make_storybook_material("Feeder_Browse", "#74A842", shadow_hex="#3E681E", highlight_hex="#A4D164", roughness=0.86, noise_scale=28.0, ao_strength=0.52)

    # 4 corner legs + slatted trough bin
    for sx in (-0.52, 0.52):
        for sy in (-0.38, 0.38):
            parts.append(create_rounded_box(f"Leg_{sx}_{sy}", (sx, sy, 0.62), (0.10, 0.10, 1.24), bevel_width=0.015, col=col, mat=mat_wood))
    parts.append(create_rounded_box("TroughBox", (0, 0, 1.05), (1.16, 0.86, 0.48), bevel_width=0.03, col=col, mat=mat_wood))
    # Plush mound of green leafy browse inside!
    for i, (ox, oy, oz, rx, ry, rz) in enumerate(((0, 0, 1.32, 0.50, 0.36, 0.18), (-0.24, 0.10, 1.36, 0.26, 0.22, 0.14), (0.24, -0.08, 1.36, 0.26, 0.22, 0.14))):
        parts.append(create_sculpted_ellipsoid(f"Browse_{i}", (ox, oy, oz), (rx, ry, rz), col=col, mat=mat_hay))

    bake_and_export(parts, "hay_feeder", bake_dir, out_dir, albedo_size=512, samples=20)


def build_golden_key(bake_dir: str, out_dir: str) -> None:
    clear_scene()
    col = ensure_collection("GoldenKey")
    parts: list[bpy.types.Object] = []

    mat_gold = bpy.data.materials.new("Hero_GoldenKeyMat")
    mat_gold.use_nodes = True
    bsdf = mat_gold.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = hex_to_linear("#FFCA3A")
    bsdf.inputs["Metallic"].default_value = 0.78
    bsdf.inputs["Roughness"].default_value = 0.22
    bsdf.inputs["Emission Color"].default_value = hex_to_linear("#FFB31A")
    bsdf.inputs["Emission Strength"].default_value = 0.35

    # Ornate bow ring + decorative collar + shaft + double notched teeth (centered near origin)
    parts.append(create_torus("KeyBow", 0.22, 0.068, loc=(-0.38, 0, 0), maj_seg=28, min_seg=12, col=col, mat=mat_gold))
    parts.append(create_sculpted_ellipsoid("KeyCollar", (-0.12, 0, 0), (0.07, 0.095, 0.095), col=col, mat=mat_gold))
    parts.append(create_cylinder("KeyShaft", (0.20, 0, 0), 0.055, 0.052, 0.68, rotation=(0, math.radians(90.0), 0), bevel_ends=0.015, col=col, mat=mat_gold))
    parts.append(create_rounded_box("KeyTooth1", (0.34, -0.11, 0), (0.10, 0.16, 0.075), bevel_width=0.018, col=col, mat=mat_gold))
    parts.append(create_rounded_box("KeyTooth2", (0.48, -0.13, 0), (0.11, 0.20, 0.075), bevel_width=0.018, col=col, mat=mat_gold))

    key_mesh = join_meshes(parts, "golden_key")
    export_static_glb(key_mesh, os.path.join(out_dir, "golden_key.glb"))
    print("Exported golden_key.glb")


def build_banana_peel(bake_dir: str, out_dir: str) -> None:
    clear_scene()
    col = ensure_collection("BananaPeel")
    parts: list[bpy.types.Object] = []

    mat_yellow = make_storybook_material("Peel_Yellow", "#FCD038", shadow_hex="#C68E12", highlight_hex="#FFF08E", roughness=0.45, ao_strength=0.35)
    mat_stem = make_storybook_material("Peel_Stem", "#5E3C1E", roughness=0.72, ao_strength=0.35)

    # Central dark stem crown
    parts.append(create_cylinder("PeelStem", (0, 0, 0.24), 0.042, 0.028, 0.10, bevel_ends=0.008, col=col, mat=mat_stem))
    # 3 playful curved yellow peel petals splayed flat onto ground
    for i in range(3):
        ang = i * (2.0 * math.pi / 3.0)
        ca, sa = math.cos(ang), math.sin(ang)
        rings = [
            (Vector((ca * 0.03, sa * 0.03, 0.21)), 0.055, 0.020),
            (Vector((ca * 0.14, sa * 0.14, 0.16)), 0.072, 0.020),
            (Vector((ca * 0.28, sa * 0.28, 0.06)), 0.068, 0.018),
            (Vector((ca * 0.40, sa * 0.40, 0.03)), 0.040, 0.014),
            (Vector((ca * 0.46, sa * 0.46, 0.05)), 0.018, 0.010),
        ]
        petal = create_lofted_limb(f"Petal_{i}", rings, segments=12, col=col, mat=mat_yellow, up_hint=Vector((0, 0, 1)))
        add_subsurf(petal, levels=1)
        parts.append(petal)

    bake_and_export(parts, "banana_peel", bake_dir, out_dir, albedo_size=256, samples=16)


def main() -> None:
    repo_root = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
    bake_dir = os.path.join(repo_root, "blender", "courtyard", "_bakes")
    out_dir = os.path.join(repo_root, "public", "models", "courtyard")
    os.makedirs(bake_dir, exist_ok=True)
    os.makedirs(out_dir, exist_ok=True)

    build_fountain(bake_dir, out_dir)
    build_bridge(bake_dir, out_dir)
    build_gate_pillar(bake_dir, out_dir)
    build_gate_leaf(bake_dir, out_dir)
    build_bench(bake_dir, out_dir)
    build_lamp(bake_dir, out_dir)
    build_flower_barrel(bake_dir, out_dir)
    build_hay_feeder(bake_dir, out_dir)
    build_golden_key(bake_dir, out_dir)
    build_banana_peel(bake_dir, out_dir)
    print("All 10 Option C courtyard modular GLB assets exported cleanly!")


if __name__ == "__main__":
    main()
