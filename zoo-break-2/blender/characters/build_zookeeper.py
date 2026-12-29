"""Build Option C storybook-stylized Zookeeper (.glb) in headless Blender 4.0 — Pass 3.

Matches `option-c-zoo-ref.jpg`:
- Chunky storybook-chibi proportions (~3.4 heads tall, ~1.46m total = ~1.58x Penguin)
- Shorter (+22% tighter), chunkier (+18% thicker) legs & arms + wider friendly head (+10%)
- Snug curved safari pith helmet with rich chestnut leather band & voluminous hair nape/bangs
- Visible expressive warm-brown eyebrows, warm deeper peach skin tone (#EBB58B), glossy eyes with lid rim
- Continuous sloped shirt shoulders flowing smoothly into cuffed short sleeves + continuous wrap-around V-neck collar
- Clear color separation: sunlit tan helmet, warm sand-khaki shirt, distinctly darker warm olive-khaki cargo shorts, rich saddle-brown belt + bright brass buckle, unified chunky chestnut lace-up hiking boots
- Scaled-down (-18%) butterfly catcher net angled cleanly back ~32 deg over/beside his right shoulder!
"""

from __future__ import annotations

import math
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import bpy
import bmesh
from mathutils import Euler, Vector

from common import (
    add_pose_action,
    add_storybook_eye,
    add_subsurf,
    bind_mesh_to_armature,
    bake_character_textures,
    clear_scene,
    create_armature,
    create_cylinder,
    create_lofted_limb,
    create_rounded_box,
    create_sculpted_ellipsoid,
    ensure_collection,
    export_glb,
    hex_to_linear,
    join_meshes,
    link_object,
    make_storybook_material,
    set_part_bone,
    set_smooth,
)


def make_keeper_face_material(hc_z: float) -> bpy.types.Material:
    mat = bpy.data.materials.new(name="Keeper_FaceMat")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.62
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.36

    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tex_coord.outputs["Object"], sep.inputs["Vector"])

    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 14.0
    noise.inputs["Detail"].default_value = 3.0
    nt.links.new(tex_coord.outputs["Object"], noise.inputs["Vector"])

    def mnode(op: str, a=None, b=None, clamp: bool = False):
        n = nt.nodes.new("ShaderNodeMath")
        n.operation = op
        n.use_clamp = clamp
        if isinstance(a, (int, float)):
            n.inputs[0].default_value = float(a)
        elif a is not None:
            nt.links.new(a, n.inputs[0])
        if isinstance(b, (int, float)):
            n.inputs[1].default_value = float(b)
        elif b is not None:
            nt.links.new(b, n.inputs[1])
        return n.outputs["Value"]

    def mrange(val, fmin, fmax, tmin=0.0, tmax=1.0):
        n = nt.nodes.new("ShaderNodeMapRange")
        n.interpolation_type = "SMOOTHSTEP"
        n.clamp = True
        n.inputs["From Min"].default_value = fmin
        n.inputs["From Max"].default_value = fmax
        n.inputs["To Min"].default_value = tmin
        n.inputs["To Max"].default_value = tmax
        nt.links.new(val, n.inputs["Value"])
        return n.outputs["Result"]

    def mix_rgba(fac, ca, cb):
        n = nt.nodes.new("ShaderNodeMix")
        n.data_type = "RGBA"
        n.clamp_factor = True
        if isinstance(fac, (int, float)):
            n.inputs["Factor"].default_value = float(fac)
        else:
            nt.links.new(fac, n.inputs["Factor"])
        if isinstance(ca, tuple):
            n.inputs["A"].default_value = ca
        else:
            nt.links.new(ca, n.inputs["A"])
        if isinstance(cb, tuple):
            n.inputs["B"].default_value = cb
        else:
            nt.links.new(cb, n.inputs["B"])
        return n.outputs["Result"]

    def mask_ellip(cx, cy, cz, rx, ry, rz):
        dx = mnode("DIVIDE", mnode("SUBTRACT", sep.outputs["X"], cx), rx)
        dy = mnode("DIVIDE", mnode("SUBTRACT", sep.outputs["Y"], cy), ry)
        dz = mnode("DIVIDE", mnode("SUBTRACT", sep.outputs["Z"], cz), rz)
        d = mnode("SQRT", mnode("ADD", mnode("ADD", mnode("MULTIPLY", dx, dx), mnode("MULTIPLY", dy, dy)), mnode("MULTIPLY", dz, dz)))
        return mrange(d, 0.12, 1.0, 1.0, 0.0)

    # Richer warm peach skin tone (separates cleanly from khaki shirt!)
    skin_base = hex_to_linear("#EEB78D")
    skin_warm = hex_to_linear("#DD9E71")
    blush = hex_to_linear("#EA8474")
    ao_sepia = hex_to_linear("#783E22")

    col = mix_rgba(mnode("MULTIPLY", noise.outputs["Fac"], 0.25), skin_warm, skin_base)
    bl_l = mask_ellip(0.105, -0.155, hc_z - 0.042, 0.056, 0.088, 0.040)
    bl_r = mask_ellip(-0.105, -0.155, hc_z - 0.042, 0.056, 0.088, 0.040)
    bl_m = mnode("MAXIMUM", bl_l, bl_r, clamp=True)
    col = mix_rgba(mnode("MULTIPLY", bl_m, 0.50), col, blush)

    geom = nt.nodes.new("ShaderNodeNewGeometry")
    sep_n = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(geom.outputs["Normal"], sep_n.inputs["Vector"])
    under_fac = mrange(sep_n.outputs["Z"], -0.25, -0.95, 0.0, 0.16)
    col = mix_rgba(under_fac, col, ao_sepia)

    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 32
    ao.inputs["Distance"].default_value = 0.22
    ao_inv = mnode("SUBTRACT", 1.0, mrange(ao.outputs["AO"], 0.24, 0.92, 0.0, 1.0))
    col = mix_rgba(mnode("MULTIPLY", ao_inv, 0.44), col, ao_sepia)

    nt.links.new(col, bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_woven_net_material() -> bpy.types.Material:
    mat = bpy.data.materials.new(name="Keeper_NetMeshMat")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.88

    tc = nt.nodes.new("ShaderNodeTexCoord")
    rot = nt.nodes.new("ShaderNodeMapping")
    rot.inputs["Rotation"].default_value = (0.0, 0.0, math.radians(45.0))
    nt.links.new(tc.outputs["Object"], rot.inputs["Vector"])

    w1 = nt.nodes.new("ShaderNodeTexWave")
    w1.wave_type = "BANDS"
    w1.bands_direction = "X"
    w1.inputs["Scale"].default_value = 20.0
    nt.links.new(rot.outputs["Vector"], w1.inputs["Vector"])

    w2 = nt.nodes.new("ShaderNodeTexWave")
    w2.wave_type = "BANDS"
    w2.bands_direction = "Z"
    w2.inputs["Scale"].default_value = 20.0
    nt.links.new(rot.outputs["Vector"], w2.inputs["Vector"])

    mx = nt.nodes.new("ShaderNodeMath")
    mx.operation = "MAXIMUM"
    nt.links.new(w1.outputs["Fac"], mx.inputs[0])
    nt.links.new(w2.outputs["Fac"], mx.inputs[1])

    mr = nt.nodes.new("ShaderNodeMapRange")
    mr.inputs["From Min"].default_value = 0.72
    mr.inputs["From Max"].default_value = 0.92
    mr.clamp = True
    nt.links.new(mx.outputs["Value"], mr.inputs["Value"])

    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs["A"].default_value = hex_to_linear("#BDB6A8")
    mix.inputs["B"].default_value = hex_to_linear("#FAF6EE")
    nt.links.new(mr.outputs["Result"], mix.inputs["Factor"])

    nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def create_torus_ring(
    name: str,
    major_radius: float,
    minor_radius: float,
    major_seg: int = 28,
    minor_seg: int = 12,
    location: tuple[float, float, float] = (0.0, 0.0, 0.0),
    rotation: tuple[float, float, float] = (0.0, 0.0, 0.0),
    col: bpy.types.Collection | None = None,
    mat: bpy.types.Material | None = None,
) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    rings = []
    for i in range(major_seg):
        theta = 2.0 * math.pi * i / major_seg
        ct, st = math.cos(theta), math.sin(theta)
        ring = []
        for j in range(minor_seg):
            phi = 2.0 * math.pi * j / minor_seg
            cp, sp = math.cos(phi), math.sin(phi)
            r = major_radius + minor_radius * cp
            ring.append(bm.verts.new(Vector((r * ct, r * st, minor_radius * sp))))
        rings.append(ring)

    for i in range(major_seg):
        ra = rings[i]
        rb = rings[(i + 1) % major_seg]
        for j in range(minor_seg):
            jn = (j + 1) % minor_seg
            bm.faces.new((ra[j], rb[j], rb[jn], ra[jn]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = Vector(location)
    obj.rotation_euler = Euler(rotation, "XYZ")
    link_object(obj, col)
    set_smooth(obj)
    if mat:
        obj.data.materials.append(mat)
    return obj


def build_zookeeper(
    bake_dir: str,
    export_path: str,
    collection_name: str = "Zookeeper",
) -> tuple[bpy.types.Object, bpy.types.Object]:
    col = ensure_collection(collection_name)
    parts: list[bpy.types.Object] = []

    def add_part(obj: bpy.types.Object, bone_name: str) -> None:
        set_part_bone(obj, bone_name)
        parts.append(obj)

    # Chunky chibi proportions (~3.4 heads tall, total height ~1.46m = ~1.58x Penguin!)
    hc = Vector((0.0, 0.0, 1.135))

    mat_face = make_keeper_face_material(hc.z)
    mat_skin = make_storybook_material("Keeper_Skin", "#EBB58B", shadow_hex="#A76B45", highlight_hex="#F8D2B0", roughness=0.62, ao_strength=0.44, bump_strength=0.01)
    mat_hair = make_storybook_material("Keeper_Hair", "#4D2C18", shadow_hex="#221107", highlight_hex="#73472B", roughness=0.84, noise_scale=28.0, ao_strength=0.52)
    mat_helmet = make_storybook_material("Keeper_Helmet", "#D8BC7E", shadow_hex="#876A36", highlight_hex="#EED9A4", roughness=0.78, noise_scale=20.0, ao_strength=0.48)
    mat_hatband = make_storybook_material("Keeper_Hatband", "#683E20", shadow_hex="#331B0B", highlight_hex="#8A5934", roughness=0.66, ao_strength=0.48)
    mat_shirt = make_storybook_material("Keeper_Shirt", "#D4BE8C", shadow_hex="#847044", highlight_hex="#E9D8AE", roughness=0.88, noise_scale=24.0, ao_strength=0.52)
    mat_shirt_trim = make_storybook_material("Keeper_ShirtTrim", "#C0A672", shadow_hex="#725D36", highlight_hex="#D9C392", roughness=0.88, ao_strength=0.52)
    # Distinctly darker warm olive-khaki shorts for crisp separation from shirt!
    mat_shorts = make_storybook_material("Keeper_Shorts", "#96814E", shadow_hex="#554726", highlight_hex="#B49E68", roughness=0.90, noise_scale=22.0, ao_strength=0.56)
    mat_belt = make_storybook_material("Keeper_Belt", "#663B1D", shadow_hex="#2E1608", highlight_hex="#885430", roughness=0.58, ao_strength=0.50)
    mat_brass = make_storybook_material("Keeper_Brass", "#E6B442", shadow_hex="#8E6216", highlight_hex="#FEE38E", roughness=0.28, metallic=0.72, ao_strength=0.32, bump_strength=0.0)
    mat_sock = make_storybook_material("Keeper_Sock", "#EFE6D0", shadow_hex="#AEA286", highlight_hex="#FCF7EA", roughness=0.90, ao_strength=0.46)
    mat_boot = make_storybook_material("Keeper_Boot", "#683C20", shadow_hex="#30190B", highlight_hex="#8A5636", roughness=0.56, ao_strength=0.54)
    mat_lace = make_storybook_material("Keeper_Lace", "#3E2312", roughness=0.70, ao_strength=0.40)
    mat_sole = make_storybook_material("Keeper_Sole", "#311C10", shadow_hex="#180D06", highlight_hex="#4A2D1C", roughness=0.76, ao_strength=0.46)
    mat_wood = make_storybook_material("Keeper_Wood", "#8C5629", shadow_hex="#4C2B11", highlight_hex="#B27642", roughness=0.60, noise_scale=16.0, ao_strength=0.46)
    mat_hoop = make_storybook_material("Keeper_Hoop", "#BAA074", shadow_hex="#735E3C", highlight_hex="#DAC59E", roughness=0.42, metallic=0.35, ao_strength=0.36)
    mat_net = make_woven_net_material()
    mat_mouth = make_storybook_material("Keeper_Mouth", "#6E3524", roughness=0.54, ao_strength=0.25, bump_strength=0.0)

    # 1. Wider (+10%) Warm Friendly Chibi Head (`Head`)
    def deform_head(p: Vector) -> Vector:
        x, y, z = p.x, p.y, p.z
        if z < 0.02:
            x *= 1.0 + 0.10 * math.exp(-((z + 0.045) / 0.080) ** 2)
        if z < -0.11:
            chin = (-z - 0.11) / 0.065
            x *= max(0.76, 1.0 - 0.16 * chin)
        return Vector((x, y, z))

    head = create_sculpted_ellipsoid(
        "Keeper_Head",
        location=tuple(hc),
        radii=(0.184, 0.172, 0.176),
        u_segments=34,
        v_rings=24,
        deform=deform_head,
        col=col,
        mat=mat_face,
    )
    add_subsurf(head, levels=1)
    add_part(head, "Head")

    for side, tag in ((1, "L"), (-1, "R")):
        add_part(
            create_sculpted_ellipsoid(
                f"Keeper_Ear_{tag}",
                location=(side * 0.186, 0.008, hc.z - 0.012),
                radii=(0.034, 0.026, 0.046),
                rotation=(0.0, 0.0, side * math.radians(-12.0)),
                col=col,
                mat=mat_skin,
            ),
            "Head",
        )

    # Voluminous sculpted hair nape, sideburns, and chunky front bangs peeking under helmet
    hair_nape = create_sculpted_ellipsoid(
        "Keeper_HairBack",
        location=(0.0, 0.036, hc.z + 0.020),
        radii=(0.188, 0.174, 0.148),
        u_segments=28,
        v_rings=18,
        col=col,
        mat=mat_hair,
    )
    add_subsurf(hair_nape, levels=1)
    add_part(hair_nape, "Head")

    # Sculpted nape hair fullness at back bottom rim
    for k, hx in enumerate((-0.10, -0.035, 0.035, 0.10)):
        add_part(
            create_sculpted_ellipsoid(
                f"Keeper_NapeLock_{k}",
                location=(hx, 0.155 - abs(hx) * 0.25, hc.z - 0.048),
                radii=(0.048, 0.042, 0.046),
                col=col,
                mat=mat_hair,
            ),
            "Head",
        )

    for side, tag in ((1, "L"), (-1, "R")):
        add_part(
            create_sculpted_ellipsoid(
                f"Keeper_Sideburn_{tag}",
                location=(side * 0.172, -0.028, hc.z + 0.014),
                radii=(0.034, 0.048, 0.056),
                col=col,
                mat=mat_hair,
            ),
            "Head",
        )

    # Chunky front hair bangs high enough that expressive eyebrows stay 100% visible below!
    for idx, (bx, bz, rx, rz) in enumerate(((-0.088, hc.z + 0.088, 0.052, 0.036), (-0.015, hc.z + 0.095, 0.062, 0.036), (0.072, hc.z + 0.088, 0.054, 0.036))):
        add_part(
            create_sculpted_ellipsoid(
                f"Keeper_Bang_{idx}",
                location=(bx, -0.152, bz),
                radii=(rx, 0.042, rz),
                rotation=(math.radians(16.0), 0.0, 0.0),
                col=col,
                mat=mat_hair,
            ),
            "Head",
        )

    # Expressive glossy eyes (with lid rim!) + CLEARLY VISIBLE warm-brown eyebrows!
    for side, tag in ((1, "L"), (-1, "R")):
        for ep in add_storybook_eye(
            prefix=f"Keeper_Eye_{tag}",
            center=(side * 0.068, -0.156, hc.z - 0.002),
            radius=0.042,
            iris_hex="#462715",
            pupil_hex="#120906",
            sclera_hex="#FCF9F2",
            lid_hex="#3A2012",
            yaw_deg=side * 10.0,
            pitch_deg=-2.0,
            col=col,
            with_iris_ring=True,
            with_upper_lid=True,
        ):
            add_part(ep, "Head")

        # Expressive friendly-determined eyebrows clearly visible below bangs
        add_part(
            create_lofted_limb(
                f"Keeper_Brow_{tag}",
                rings=[
                    (Vector((side * 0.028, -0.172, hc.z + 0.050)), 0.013, 0.009),
                    (Vector((side * 0.068, -0.165, hc.z + 0.058)), 0.014, 0.010),
                    (Vector((side * 0.106, -0.145, hc.z + 0.048)), 0.011, 0.008),
                ],
                segments=10,
                col=col,
                mat=mat_hair,
            ),
            "Head",
        )

    add_part(
        create_sculpted_ellipsoid(
            "Keeper_Nose",
            location=(0.0, -0.180, hc.z - 0.036),
            radii=(0.026, 0.026, 0.021),
            col=col,
            mat=mat_skin,
        ),
        "Head",
    )

    smile_rings = []
    for k in range(7):
        u = (k / 6.0) * 2.0 - 1.0
        sx = u * 0.060
        sy = -0.166 + (u * u) * 0.024
        sz = hc.z - 0.088 + (u * u) * 0.020
        smile_rings.append((Vector((sx, sy, sz)), 0.0075 if abs(u) < 0.75 else 0.0048, 0.006))
    add_part(create_lofted_limb("Keeper_Smile", rings=smile_rings, segments=10, col=col, mat=mat_mouth), "Head")

    # 2. Snugger Curved Pith Safari Helmet seated naturally over forehead
    helmet_z = hc.z + 0.104

    def deform_helmet_dome(p: Vector) -> Vector:
        z = p.z if p.z >= 0 else p.z * 0.16
        return Vector((p.x, p.y * 1.10, z))

    dome = create_sculpted_ellipsoid(
        "Keeper_HelmetDome",
        location=(0.0, 0.005, helmet_z),
        radii=(0.214, 0.226, 0.175),
        u_segments=34,
        v_rings=20,
        deform=deform_helmet_dome,
        col=col,
        mat=mat_helmet,
    )
    add_subsurf(dome, levels=1)
    add_part(dome, "Head")

    def deform_brim(p: Vector) -> Vector:
        r = math.hypot(p.x, p.y)
        # Classic pith helmet gentle downward curve at front (-Y) and back (+Y)
        dip = -0.048 * max(0.0, (r - 0.16) / 0.15) * (0.55 + 0.65 * (p.y * p.y) / (r * r + 1e-5))
        return Vector((p.x, p.y, p.z + dip))

    brim = create_sculpted_ellipsoid(
        "Keeper_HelmetBrim",
        location=(0.0, 0.002, helmet_z + 0.004),
        radii=(0.278, 0.320, 0.024),
        u_segments=36,
        v_rings=14,
        deform=deform_brim,
        col=col,
        mat=mat_helmet,
    )
    add_subsurf(brim, levels=1)
    add_part(brim, "Head")

    hatband = create_torus_ring(
        "Keeper_Hatband",
        major_radius=0.215,
        minor_radius=0.025,
        major_seg=32,
        minor_seg=12,
        location=(0.0, 0.005, helmet_z + 0.024),
        col=col,
        mat=mat_hatband,
    )
    hatband.scale = Vector((1.0, 1.08, 0.98))
    add_part(hatband, "Head")

    add_part(
        create_sculpted_ellipsoid(
            "Keeper_HelmetTopBtn",
            location=(0.0, 0.005, helmet_z + 0.178),
            radii=(0.032, 0.032, 0.017),
            col=col,
            mat=mat_helmet,
        ),
        "Head",
    )

    # 3. Neck, Continuous Sloped Safari Torso & Continuous Wrap-Around Folded V-Neck Collar (`Torso`)
    add_part(create_cylinder("Keeper_Neck", (0.0, 0.0, 0.945), 0.072, 0.068, 0.10, col=col, mat=mat_skin), "Torso")

    # Chunky friendly safari torso with softly tapered fullness & wide shoulder yoke
    torso = create_lofted_limb(
        "Keeper_Torso",
        rings=[
            (Vector((0.0,  0.000, 0.560)), 0.194, 0.148),
            (Vector((0.0, -0.006, 0.655)), 0.208, 0.156),
            (Vector((0.0, -0.008, 0.775)), 0.218, 0.156),
            (Vector((0.0, -0.004, 0.878)), 0.212, 0.144),
            (Vector((0.0,  0.000, 0.930)), 0.128, 0.104),
        ],
        segments=30,
        col=col,
        mat=mat_shirt,
        up_hint=Vector((0.0, -1.0, 0.0)),
    )
    add_subsurf(torso, levels=1)
    add_part(torso, "Torso")

    # Continuous wrap-around folded V-neck safari collar!
    collar_rings = []
    for k in range(11):
        ang = math.radians(-145.0 + k * 29.0)  # wraps around back & sides to front V-opening!
        cx = math.sin(ang) * 0.104
        cy = math.cos(ang) * 0.098
        # Dip forward into crisp V-opening at front (-Y)
        front_dip = max(0.0, -math.cos(ang))
        cz = 0.932 - 0.032 * front_dip
        r_c = 0.024 + 0.006 * front_dip
        collar_rings.append((Vector((cx, cy, cz)), r_c, 0.018))
    collar = create_lofted_limb("Keeper_CollarWrap", rings=collar_rings, segments=12, col=col, mat=mat_shirt_trim)
    add_subsurf(collar, levels=1)
    add_part(collar, "Torso")

    # Center placket + dark wood buttons + beveled chest pockets
    add_part(
        create_rounded_box(
            "Keeper_Placket",
            location=(0.0, -0.150, 0.755),
            size=(0.044, 0.022, 0.270),
            bevel_width=0.006,
            col=col,
            mat=mat_shirt_trim,
        ),
        "Torso",
    )

    for bi, bz in enumerate((0.840, 0.765, 0.690)):
        add_part(
            create_sculpted_ellipsoid(
                f"Keeper_ShirtBtn_{bi}",
                location=(0.0, -0.164, bz),
                radii=(0.012, 0.007, 0.012),
                col=col,
                mat=mat_hatband,
            ),
            "Torso",
        )

    for side, tag in ((1, "L"), (-1, "R")):
        add_part(
            create_rounded_box(
                f"Keeper_Pocket_{tag}",
                location=(side * 0.102, -0.144, 0.785),
                size=(0.078, 0.026, 0.080),
                rotation=(0.0, 0.0, side * math.radians(-14.0)),
                bevel_width=0.009,
                col=col,
                mat=mat_shirt_trim,
            ),
            "Torso",
        )
        add_part(
            create_sculpted_ellipsoid(
                f"Keeper_PktBtn_{tag}",
                location=(side * 0.105, -0.160, 0.806),
                radii=(0.0095, 0.006, 0.0095),
                col=col,
                mat=mat_brass,
            ),
            "Torso",
        )

    # 4. Thick Saddle-Brown Belt + Bright Brass Buckle + Pelvis (`Pelvis`)
    belt = create_lofted_limb(
        "Keeper_Belt",
        rings=[
            (Vector((0.0, -0.004, 0.556)), 0.208, 0.158),
            (Vector((0.0, -0.004, 0.612)), 0.210, 0.160),
        ],
        segments=30,
        cap_start=False,
        cap_end=False,
        col=col,
        mat=mat_belt,
        up_hint=Vector((0.0, -1.0, 0.0)),
    )
    add_subsurf(belt, levels=1)
    add_part(belt, "Pelvis")

    add_part(
        create_rounded_box(
            "Keeper_Buckle",
            location=(0.0, -0.166, 0.584),
            size=(0.074, 0.028, 0.064),
            bevel_width=0.009,
            col=col,
            mat=mat_brass,
        ),
        "Pelvis",
    )

    add_part(
        create_sculpted_ellipsoid(
            "Keeper_Pelvis",
            location=(0.0, 0.0, 0.505),
            radii=(0.202, 0.154, 0.095),
            u_segments=24,
            v_rings=14,
            col=col,
            mat=mat_shorts,
        ),
        "Pelvis",
    )

    # 5. Shorter (-22%), Chunkier (+18%) Olive-Khaki Cargo Shorts, Legs, Folded Socks & Unified Chunky Hiking Boots!
    for side, tag in ((1, "L"), (-1, "R")):
        lx = side * 0.104
        leg_bone = f"Leg.{tag}"

        # Wider cuffed dark olive-khaki shorts legs
        short_leg = create_lofted_limb(
            f"Keeper_ShortLeg_{tag}",
            rings=[
                (Vector((lx,  0.000, 0.525)), 0.112, 0.112),
                (Vector((lx, -0.003, 0.435)), 0.110, 0.110),
                (Vector((lx, -0.005, 0.352)), 0.112, 0.112),
            ],
            segments=20,
            col=col,
            mat=mat_shorts,
        )
        add_subsurf(short_leg, levels=1)
        add_part(short_leg, leg_bone)

        add_part(
            create_rounded_box(
                f"Keeper_CargoPkt_{tag}",
                location=(lx + side * 0.102, 0.0, 0.415),
                size=(0.032, 0.082, 0.082),
                bevel_width=0.010,
                col=col,
                mat=mat_shorts,
            ),
            leg_bone,
        )

        # Short sturdy bare knee/calf (eliminating the lanky Playmobil shin gap!)
        add_part(
            create_lofted_limb(
                f"Keeper_Calf_{tag}",
                rings=[
                    (Vector((lx, -0.004, 0.375)), 0.074, 0.074),
                    (Vector((lx, -0.002, 0.280)), 0.068, 0.068),
                    (Vector((lx,  0.000, 0.210)), 0.064, 0.064),
                ],
                segments=18,
                col=col,
                mat=mat_skin,
            ),
            leg_bone,
        )

        # Short folded cream crew sock hugging boot top
        sock = create_lofted_limb(
            f"Keeper_Sock_{tag}",
            rings=[
                (Vector((lx, 0.0, 0.175)), 0.074, 0.074),
                (Vector((lx, 0.0, 0.228)), 0.078, 0.078),
            ],
            segments=18,
            cap_end_scale=0.35,
            col=col,
            mat=mat_sock,
        )
        add_subsurf(sock, levels=1)
        add_part(sock, leg_bone)

        # Unified chunky chestnut hiking boot (smooth continuous ankle-to-toe loft + laces + treaded sole!)
        boot_upper = create_lofted_limb(
            f"Keeper_BootUpper_{tag}",
            rings=[
                (Vector((lx,  0.002, 0.185)), 0.084, 0.082),
                (Vector((lx, -0.004, 0.125)), 0.086, 0.090),
                (Vector((lx, -0.032, 0.068)), 0.088, 0.118),
                (Vector((lx, -0.044, 0.038)), 0.086, 0.126),
            ],
            segments=24,
            cap_start_scale=0.35,
            cap_end_scale=0.25,
            col=col,
            mat=mat_boot,
            up_hint=Vector((0.0, -1.0, 0.0)),
        )
        add_subsurf(boot_upper, levels=1)
        add_part(boot_upper, leg_bone)

        # Subtle front boot lace straps
        for li, (ly, lz) in enumerate(((-0.084, 0.140), (-0.092, 0.112))):
            add_part(
                create_rounded_box(
                    f"Keeper_BootLace_{tag}_{li}",
                    location=(lx, ly, lz),
                    size=(0.048, 0.014, 0.012),
                    bevel_width=0.004,
                    col=col,
                    mat=mat_lace,
                ),
                leg_bone,
            )

        # Thick grounded dark treaded boot sole
        add_part(
            create_sculpted_ellipsoid(
                f"Keeper_BootSole_{tag}",
                location=(lx, -0.042, 0.022),
                radii=(0.090, 0.134, 0.023),
                u_segments=24,
                v_rings=10,
                col=col,
                mat=mat_sole,
            ),
            leg_bone,
        )

    # 6. Continuous Sloped Shoulders + Chunkier (+18%) Short-Sleeve Arms & Hands
    # Left arm
    sh_l = Vector((0.182, -0.004, 0.858))
    elb_l = Vector((0.268, -0.012, 0.722))
    wri_l = Vector((0.258, -0.068, 0.585))

    # Seamless sloped shoulder dome bridging torso into sleeve (zero hard vertical crease!)
    sh_cap_l = create_sculpted_ellipsoid(
        "Keeper_ShoulderCap_L",
        location=(0.172, -0.004, 0.858),
        radii=(0.094, 0.090, 0.082),
        rotation=(0.0, math.radians(16.0), 0.0),
        col=col,
        mat=mat_shirt,
    )
    add_subsurf(sh_cap_l, levels=1)
    add_part(sh_cap_l, "Arm.L")

    sleeve_l = create_lofted_limb(
        "Keeper_Sleeve_L",
        rings=[
            (sh_l, 0.084, 0.080),
            (sh_l.lerp(elb_l, 0.52), 0.082, 0.078),
            (sh_l.lerp(elb_l, 0.84), 0.086, 0.082),
        ],
        segments=20,
        col=col,
        mat=mat_shirt,
    )
    add_subsurf(sleeve_l, levels=1)
    add_part(sleeve_l, "Arm.L")

    arm_l = create_lofted_limb(
        "Keeper_Arm_L",
        rings=[
            (sh_l.lerp(elb_l, 0.65), 0.060, 0.058),
            (elb_l, 0.056, 0.054),
            (wri_l, 0.048, 0.046),
        ],
        segments=18,
        col=col,
        mat=mat_skin,
    )
    add_subsurf(arm_l, levels=1)
    add_part(arm_l, "Arm.L")

    hand_l_pos = wri_l + Vector((-0.005, -0.022, -0.032))
    add_part(
        create_sculpted_ellipsoid(
            "Keeper_Hand_L",
            location=tuple(hand_l_pos),
            radii=(0.050, 0.052, 0.052),
            col=col,
            mat=mat_skin,
        ),
        "Arm.L",
    )
    add_part(
        create_sculpted_ellipsoid(
            "Keeper_Thumb_L",
            location=tuple(hand_l_pos + Vector((-0.032, -0.024, 0.006))),
            radii=(0.018, 0.024, 0.018),
            col=col,
            mat=mat_skin,
        ),
        "Arm.L",
    )

    # Right arm + Iconic Catcher Net angled gracefully back ~32 deg over/beside right shoulder!
    sh_r = Vector((-0.182, -0.004, 0.858))
    elb_r = Vector((-0.278, -0.018, 0.732))
    wri_r = Vector((-0.285, -0.135, 0.722))

    sh_cap_r = create_sculpted_ellipsoid(
        "Keeper_ShoulderCap_R",
        location=(-0.172, -0.004, 0.858),
        radii=(0.094, 0.090, 0.082),
        rotation=(0.0, math.radians(-16.0), 0.0),
        col=col,
        mat=mat_shirt,
    )
    add_subsurf(sh_cap_r, levels=1)
    add_part(sh_cap_r, "Arm.R")

    sleeve_r = create_lofted_limb(
        "Keeper_Sleeve_R",
        rings=[
            (sh_r, 0.084, 0.080),
            (sh_r.lerp(elb_r, 0.52), 0.082, 0.078),
            (sh_r.lerp(elb_r, 0.84), 0.086, 0.082),
        ],
        segments=20,
        col=col,
        mat=mat_shirt,
    )
    add_subsurf(sleeve_r, levels=1)
    add_part(sleeve_r, "Arm.R")

    arm_r = create_lofted_limb(
        "Keeper_Arm_R",
        rings=[
            (sh_r.lerp(elb_r, 0.65), 0.060, 0.058),
            (elb_r, 0.056, 0.054),
            (wri_r, 0.048, 0.046),
        ],
        segments=18,
        col=col,
        mat=mat_skin,
    )
    add_subsurf(arm_r, levels=1)
    add_part(arm_r, "Arm.R")

    hand_r_pos = wri_r + Vector((0.0, -0.032, 0.002))
    add_part(
        create_sculpted_ellipsoid(
            "Keeper_Hand_R",
            location=tuple(hand_r_pos),
            radii=(0.052, 0.054, 0.050),
            col=col,
            mat=mat_skin,
        ),
        "Arm.R",
    )
    add_part(
        create_sculpted_ellipsoid(
            "Keeper_Thumb_R",
            location=tuple(hand_r_pos + Vector((0.034, -0.018, 0.022))),
            radii=(0.018, 0.024, 0.018),
            col=col,
            mat=mat_skin,
        ),
        "Arm.R",
    )

    # 7. Re-Scaled (-18%) Butterfly Catcher Net Angled Back Over/Beside Right Shoulder (zero hat crowding!)
    pole_bot = hand_r_pos + Vector((0.045, -0.175, -0.145))
    pole_top = hand_r_pos + Vector((-0.205,  0.345,  0.415))
    pole_dir = (pole_top - pole_bot).normalized()

    add_part(
        create_lofted_limb(
            "Keeper_NetPole",
            rings=[
                (pole_bot, 0.022, 0.022),
                (hand_r_pos, 0.021, 0.021),
                (pole_top, 0.019, 0.019),
            ],
            segments=14,
            col=col,
            mat=mat_wood,
        ),
        "Arm.R",
    )

    hoop_radius = 0.148
    hoop_center = pole_top + pole_dir * (hoop_radius * 0.96)
    hoop_rot = Euler((math.radians(46.0), math.radians(26.0), math.radians(16.0)), "XYZ")
    add_part(
        create_torus_ring(
            "Keeper_NetHoop",
            major_radius=hoop_radius,
            minor_radius=0.014,
            major_seg=32,
            minor_seg=10,
            location=tuple(hoop_center),
            rotation=(hoop_rot.x, hoop_rot.y, hoop_rot.z),
            col=col,
            mat=mat_hoop,
        ),
        "Arm.R",
    )

    hoop_mat = hoop_rot.to_matrix()
    bag_axis = hoop_mat @ Vector((0.0, 0.0, -1.0))
    gravity_droop = Vector((0.0, 0.0, -1.0))
    b0 = hoop_center
    b1 = hoop_center + bag_axis * 0.10 + gravity_droop * 0.06
    b2 = hoop_center + bag_axis * 0.17 + gravity_droop * 0.16
    b3 = hoop_center + bag_axis * 0.20 + gravity_droop * 0.26

    net_bag = create_lofted_limb(
        "Keeper_NetBag",
        rings=[
            (b0, hoop_radius * 0.96, hoop_radius * 0.96),
            (b1, hoop_radius * 0.78, hoop_radius * 0.76),
            (b2, hoop_radius * 0.48, hoop_radius * 0.46),
            (b3, 0.028, 0.026),
        ],
        segments=24,
        cap_start=False,
        cap_end=True,
        col=col,
        mat=mat_net,
        up_hint=pole_dir,
    )
    add_subsurf(net_bag, levels=1)
    add_part(net_bag, "Arm.R")

    # Join & bake smooth 44-sample Cycles painterly shading + warm AO
    mesh_obj = join_meshes(parts, "Zookeeper_Mesh")
    bake_character_textures(mesh_obj, bake_dir, "zookeeper", albedo_size=1024, rough_size=512, samples=44)

    arm_obj = create_armature(
        "Zookeeper_Armature",
        bone_defs=[
            ("Root", (0.0, 0.0, 0.0), (0.0, 0.0, 0.50), None),
            ("Pelvis", (0.0, 0.0, 0.50), (0.0, 0.0, 0.61), "Root"),
            ("Torso", (0.0, 0.0, 0.61), (0.0, 0.0, 0.94), "Pelvis"),
            ("Head", (0.0, 0.0, 0.94), (0.0, 0.0, 1.44), "Torso"),
            ("Arm.L", (0.182, -0.004, 0.858), (0.258, -0.068, 0.585), "Torso"),
            ("Arm.R", (-0.182, -0.004, 0.858), (-0.285, -0.135, 0.722), "Torso"),
            ("Leg.L", (0.104, 0.0, 0.505), (0.104, -0.02, 0.03), "Pelvis"),
            ("Leg.R", (-0.104, 0.0, 0.505), (-0.104, -0.02, 0.03), "Pelvis"),
        ],
        col=col,
    )
    bind_mesh_to_armature(mesh_obj, arm_obj)

    add_pose_action(
        arm_obj,
        "Idle",
        frame_end=48,
        keyframes={
            1: {"Torso": ((0, 0, 0.0), (0, 0, 0)), "Head": (None, (0, 0, 0)), "Arm.L": (None, (0, 0, 0)), "Arm.R": (None, (0, 0, 0))},
            16: {"Torso": ((0, 0, 0.012), (2, 0, 0)), "Head": (None, (-2, 0, 10)), "Arm.L": (None, (3, 0, 3)), "Arm.R": (None, (-4, 0, -2))},
            32: {"Torso": ((0, 0, 0.004), (-1, 0, 0)), "Head": (None, (1, 0, -10)), "Arm.L": (None, (-2, 0, 1)), "Arm.R": (None, (3, 0, 2))},
            48: {"Torso": ((0, 0, 0.0), (0, 0, 0)), "Head": (None, (0, 0, 0)), "Arm.L": (None, (0, 0, 0)), "Arm.R": (None, (0, 0, 0))},
        },
    )

    add_pose_action(
        arm_obj,
        "Walk",
        frame_end=24,
        keyframes={
            1: {"Pelvis": ((0, 0, 0.0), (0, 0, 0)), "Torso": (None, (4, 0, 0)), "Arm.L": (None, (0, 0, 0)), "Arm.R": (None, (0, 0, 0)), "Leg.L": (None, (0, 0, 0)), "Leg.R": (None, (0, 0, 0))},
            6: {"Pelvis": ((0, 0, 0.028), (0, -3, -4)), "Torso": (None, (6, 3, 5)), "Head": (None, (-3, 0, -3)), "Arm.L": (None, (-26, 0, 0)), "Arm.R": (None, (8, 0, 0)), "Leg.L": (None, (24, 0, 0)), "Leg.R": (None, (-24, 0, 0))},
            12: {"Pelvis": ((0, 0, 0.0), (0, 0, 0)), "Torso": (None, (4, 0, 0)), "Head": (None, (-2, 0, 0)), "Arm.L": (None, (0, 0, 0)), "Arm.R": (None, (0, 0, 0)), "Leg.L": (None, (0, 0, 0)), "Leg.R": (None, (0, 0, 0))},
            18: {"Pelvis": ((0, 0, 0.028), (0, 3, 4)), "Torso": (None, (6, -3, -5)), "Head": (None, (-3, 0, 3)), "Arm.L": (None, (26, 0, 0)), "Arm.R": (None, (-8, 0, 0)), "Leg.L": (None, (-24, 0, 0)), "Leg.R": (None, (24, 0, 0))},
            24: {"Pelvis": ((0, 0, 0.0), (0, 0, 0)), "Torso": (None, (4, 0, 0)), "Arm.L": (None, (0, 0, 0)), "Arm.R": (None, (0, 0, 0)), "Leg.L": (None, (0, 0, 0)), "Leg.R": (None, (0, 0, 0))},
        },
    )

    add_pose_action(
        arm_obj,
        "Run",
        frame_end=16,
        keyframes={
            1: {"Pelvis": ((0, 0, 0.01), (8, 0, 0)), "Torso": (None, (14, 0, 0)), "Head": (None, (-14, 0, 0)), "Arm.R": (None, (-36, 0, 8))},
            4: {"Pelvis": ((0, 0, 0.045), (10, -5, -7)), "Torso": (None, (16, 4, 8)), "Head": (None, (-16, 0, -5)), "Arm.L": (None, (-42, 0, -8)), "Arm.R": (None, (-46, 0, 12)), "Leg.L": (None, (38, 0, 0)), "Leg.R": (None, (-34, 0, 0))},
            8: {"Pelvis": ((0, 0, 0.01), (8, 0, 0)), "Torso": (None, (14, 0, 0)), "Head": (None, (-14, 0, 0)), "Arm.L": (None, (0, 0, 0)), "Arm.R": (None, (-36, 0, 8)), "Leg.L": (None, (0, 0, 0)), "Leg.R": (None, (0, 0, 0))},
            12: {"Pelvis": ((0, 0, 0.045), (10, 5, 7)), "Torso": (None, (16, -4, -8)), "Head": (None, (-16, 0, 5)), "Arm.L": (None, (40, 0, -8)), "Arm.R": (None, (-28, 0, 5)), "Leg.L": (None, (-34, 0, 0)), "Leg.R": (None, (38, 0, 0))},
            16: {"Pelvis": ((0, 0, 0.01), (8, 0, 0)), "Torso": (None, (14, 0, 0)), "Head": (None, (-14, 0, 0)), "Arm.R": (None, (-36, 0, 8))},
        },
    )

    add_pose_action(
        arm_obj,
        "Curious",
        frame_end=30,
        keyframes={
            1: {"Torso": ((0, 0, 0.0), (0, 0, 0)), "Head": (None, (0, 0, 0)), "Arm.R": (None, (0, 0, 0))},
            8: {"Torso": ((0, 0, 0.02), (16, 0, 0)), "Head": (None, (-10, 6, 22)), "Arm.L": (None, (-18, 0, 12)), "Arm.R": (None, (-22, 0, 6))},
            20: {"Torso": ((0, 0, 0.02), (16, 0, 0)), "Head": (None, (-10, -6, -22)), "Arm.L": (None, (-12, 0, 10)), "Arm.R": (None, (-18, 0, -6))},
            30: {"Torso": ((0, 0, 0.0), (0, 0, 0)), "Head": (None, (0, 0, 0)), "Arm.L": (None, (0, 0, 0)), "Arm.R": (None, (0, 0, 0))},
        },
    )

    add_pose_action(
        arm_obj,
        "Action",
        frame_end=24,
        keyframes={
            1: {"Pelvis": ((0, 0, 0), (0, 0, 0)), "Torso": (None, (0, 0, 0)), "Head": (None, (0, 0, 0))},
            6: {"Pelvis": ((0, 0, -0.02), (6, 12, 0)), "Torso": (None, (10, 14, 15)), "Head": (None, (12, -16, 20)), "Arm.L": (None, (-25, 0, 38)), "Arm.R": (None, (18, 0, -30))},
            12: {"Pelvis": ((0, 0, -0.02), (-8, 0, 0)), "Torso": (None, (-10, -8, -10)), "Head": (None, (-12, 12, -18)), "Arm.L": (None, (20, 0, 26)), "Arm.R": (None, (-22, 0, -24))},
            18: {"Pelvis": ((0, 0, -0.02), (6, -12, 0)), "Torso": (None, (10, -14, -15)), "Head": (None, (12, 16, -20)), "Arm.L": (None, (-18, 0, 32)), "Arm.R": (None, (22, 0, -34))},
            24: {"Pelvis": ((0, 0, 0), (0, 0, 0)), "Torso": (None, (0, 0, 0)), "Head": (None, (0, 0, 0)), "Arm.L": (None, (0, 0, 0)), "Arm.R": (None, (0, 0, 0))},
        },
    )

    export_glb(arm_obj, mesh_obj, export_path)
    return arm_obj, mesh_obj


def main() -> None:
    repo_root = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
    bake_dir = os.path.join(repo_root, "blender", "characters", "_bakes")
    glb_path = os.path.join(repo_root, "public", "models", "characters", "zookeeper.glb")
    clear_scene()
    build_zookeeper(bake_dir, glb_path)
    print(f"Exported {glb_path}")


if __name__ == "__main__":
    main()
