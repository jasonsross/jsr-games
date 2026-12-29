"""Build Option C storybook-stylized Penguin (.glb) in headless Blender 4.0 — Pass 3.

Matches `option-c-animals-ref.jpg`:
- Smooth spherical dome head (zero apex pinch) + chubby pear belly with gentle neck tuck
- Deep rich midnight-slate plumage (#1D2533) with speckle-free 44-sample Cycles bake
- Generous white owl face mask, warm peachy-coral cheek blushes, 15% larger glossy eyes with upper lash rim
- Wide, soft-tipped two-tone beak (charcoal-slate upper bill + tangerine lower mandible + warm smile crease)
- Wide, saturated honey-marigold chest bib feathering into warm ivory belly
- Soft rounded-tip paddle flippers seamlessly tucked into shoulders
- Grounded 3-toed tangerine feet with webbing strictly BETWEEN toes (zero outer side flaps!)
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
from mathutils import Vector

from common import (
    add_camera_looking_at,
    add_pose_action,
    add_storybook_eye,
    add_subsurf,
    bind_mesh_to_armature,
    bake_character_textures,
    clear_scene,
    create_armature,
    create_lofted_limb,
    create_sculpted_ellipsoid,
    ensure_collection,
    export_glb,
    hex_to_linear,
    join_meshes,
    link_object,
    make_storybook_material,
    set_part_bone,
    set_part_bone_gradient,
    set_smooth,
    setup_studio_render,
)


def make_penguin_body_material() -> bpy.types.Material:
    """Seamless 3D-painted storybook plumage with deep midnight-slate back,
    wide crisp white face mask, rosy coral cheeks, rich wide honey-marigold
    chest bib, warm ivory belly, hemisphere shading, and smooth 32-sample AO."""
    mat = bpy.data.materials.new(name="Penguin_BodyPlumage")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.86
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.28

    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tex_coord.outputs["Object"], sep.inputs["Vector"])

    noise_fine = nt.nodes.new("ShaderNodeTexNoise")
    noise_fine.inputs["Scale"].default_value = 32.0
    noise_fine.inputs["Detail"].default_value = 5.0
    noise_fine.inputs["Roughness"].default_value = 0.58
    nt.links.new(tex_coord.outputs["Object"], noise_fine.inputs["Vector"])

    noise_soft = nt.nodes.new("ShaderNodeTexNoise")
    noise_soft.inputs["Scale"].default_value = 9.0
    noise_soft.inputs["Detail"].default_value = 3.0
    noise_soft.inputs["Roughness"].default_value = 0.50
    nt.links.new(tex_coord.outputs["Object"], noise_soft.inputs["Vector"])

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

    def mrange(val, fmin: float, fmax: float, tmin: float = 0.0, tmax: float = 1.0):
        n = nt.nodes.new("ShaderNodeMapRange")
        n.interpolation_type = "SMOOTHSTEP"
        n.clamp = True
        n.inputs["From Min"].default_value = fmin
        n.inputs["From Max"].default_value = fmax
        n.inputs["To Min"].default_value = tmin
        n.inputs["To Max"].default_value = tmax
        nt.links.new(val, n.inputs["Value"])
        return n.outputs["Result"]

    def mix_rgba(fac, col_a, col_b):
        n = nt.nodes.new("ShaderNodeMix")
        n.data_type = "RGBA"
        n.clamp_factor = True
        if isinstance(fac, (int, float)):
            n.inputs["Factor"].default_value = float(fac)
        else:
            nt.links.new(fac, n.inputs["Factor"])
        if isinstance(col_a, tuple):
            n.inputs["A"].default_value = col_a
        else:
            nt.links.new(col_a, n.inputs["A"])
        if isinstance(col_b, tuple):
            n.inputs["B"].default_value = col_b
        else:
            nt.links.new(col_b, n.inputs["B"])
        return n.outputs["Result"]

    def ellip_mask(cx: float, cy: float, cz: float, rx: float, ry: float, rz: float, e_in: float = 0.86, e_out: float = 1.01, jitter: float = 0.025):
        dx = mnode("DIVIDE", mnode("SUBTRACT", sep.outputs["X"], cx), rx)
        dy = mnode("DIVIDE", mnode("SUBTRACT", sep.outputs["Y"], cy), ry)
        dz = mnode("DIVIDE", mnode("SUBTRACT", sep.outputs["Z"], cz), rz)
        d = mnode("SQRT", mnode("ADD", mnode("ADD", mnode("MULTIPLY", dx, dx), mnode("MULTIPLY", dy, dy)), mnode("MULTIPLY", dz, dz)))
        if jitter > 0.0:
            d = mnode("ADD", d, mnode("MULTIPLY", mnode("SUBTRACT", noise_fine.outputs["Fac"], 0.5), jitter))
        return mrange(d, e_in, e_out, 1.0, 0.0)

    # Richer, deeper Option C palette matched to option-c-animals-ref.jpg
    navy_deep = hex_to_linear("#19202C")
    navy_mid = hex_to_linear("#2B364A")
    ivory_light = hex_to_linear("#FCF6EA")
    ivory_warm = hex_to_linear("#ECE1CE")
    bib_marigold = hex_to_linear("#F4A626")
    bib_honey = hex_to_linear("#FFD462")
    cheek_coral = hex_to_linear("#F5A08B")
    ao_sepia = hex_to_linear("#1B1416")

    # 1. Deep midnight-slate plumage
    navy_col = mix_rgba(mnode("MULTIPLY", noise_soft.outputs["Fac"], 0.45), navy_deep, navy_mid)

    # 2. Plump wide warm-ivory belly (clean crisp edge)
    belly_mask = ellip_mask(0.0, -0.22, 0.34, rx=0.278, ry=0.26, rz=0.315, e_in=0.86, e_out=1.01, jitter=0.03)
    front_gate = mrange(sep.outputs["Y"], 0.00, -0.08, 0.0, 1.0)
    belly_mask = mnode("MULTIPLY", belly_mask, front_gate, clamp=True)

    # 3. Generous wide owl/heart white face mask (extending nicely across cheeks)
    eye_l = ellip_mask(0.102, -0.172, 0.728, rx=0.132, ry=0.155, rz=0.128, e_in=0.86, e_out=1.01, jitter=0.02)
    eye_r = ellip_mask(-0.102, -0.172, 0.728, rx=0.132, ry=0.155, rz=0.128, e_in=0.86, e_out=1.01, jitter=0.02)
    chin_m = ellip_mask(0.0, -0.20, 0.628, rx=0.175, ry=0.175, rz=0.110, e_in=0.85, e_out=1.01, jitter=0.025)
    face_mask = mnode("MAXIMUM", mnode("MAXIMUM", eye_l, eye_r), chin_m, clamp=True)
    head_front = mrange(sep.outputs["Y"], -0.01, -0.09, 0.0, 1.0)
    face_mask = mnode("MULTIPLY", face_mask, head_front, clamp=True)

    white_mask = mnode("MAXIMUM", belly_mask, face_mask, clamp=True)
    ivory_col = mix_rgba(mnode("MULTIPLY", noise_soft.outputs["Fac"], 0.32), ivory_warm, ivory_light)
    col = mix_rgba(white_mask, navy_col, ivory_col)

    # 4. Wide saturated honey-marigold feathered collar bib spanning nearly flipper-to-flipper snug under chin!
    bib_raw = ellip_mask(0.0, -0.245, 0.578, rx=0.255, ry=0.22, rz=0.108, e_in=0.35, e_out=1.02, jitter=0.22)
    bib_mask = mnode("MULTIPLY", bib_raw, white_mask, clamp=True)
    bib_z = mrange(sep.outputs["Z"], 0.495, 0.635, 0.0, 1.0)
    bib_col = mix_rgba(bib_z, bib_honey, bib_marigold)
    col = mix_rgba(mnode("MULTIPLY", bib_mask, 0.94), col, bib_col)

    # 5. Warm peachy-coral cheek blushes clearly readable at isometric scale
    bl_l = ellip_mask(0.150, -0.165, 0.678, rx=0.064, ry=0.105, rz=0.048, e_in=0.12, e_out=1.0, jitter=0.03)
    bl_r = ellip_mask(-0.150, -0.165, 0.678, rx=0.064, ry=0.105, rz=0.048, e_in=0.12, e_out=1.0, jitter=0.03)
    blush_m = mnode("MULTIPLY", mnode("MAXIMUM", bl_l, bl_r), face_mask, clamp=True)
    col = mix_rgba(mnode("MULTIPLY", blush_m, 0.72), col, cheek_coral)

    # 6. Gentle underside shadow tint (Normal.Z) + clean 32-sample Cycles AO
    geom = nt.nodes.new("ShaderNodeNewGeometry")
    sep_n = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(geom.outputs["Normal"], sep_n.inputs["Vector"])
    under_fac = mrange(sep_n.outputs["Z"], -0.25, -0.95, 0.0, 0.16)
    col = mix_rgba(under_fac, col, ao_sepia)

    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 32
    ao.inputs["Distance"].default_value = 0.22
    ao_inv = mnode("SUBTRACT", 1.0, mrange(ao.outputs["AO"], 0.24, 0.92, 0.0, 1.0))
    col = mix_rgba(mnode("MULTIPLY", ao_inv, 0.40), col, ao_sepia)

    nt.links.new(col, bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_flipper_material(side: int) -> bpy.types.Material:
    """Deep midnight-slate dorsal flipper with warm cream underside edge."""
    mat = bpy.data.materials.new(name=f"Penguin_FlipperMat_{'L' if side > 0 else 'R'}")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.84

    geom = nt.nodes.new("ShaderNodeNewGeometry")
    sep_n = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(geom.outputs["Normal"], sep_n.inputs["Vector"])

    inward = nt.nodes.new("ShaderNodeMath")
    inward.operation = "MULTIPLY"
    inward.inputs[1].default_value = -float(side)
    nt.links.new(sep_n.outputs["X"], inward.inputs[0])

    mr = nt.nodes.new("ShaderNodeMapRange")
    mr.interpolation_type = "SMOOTHSTEP"
    mr.clamp = True
    mr.inputs["From Min"].default_value = 0.12
    mr.inputs["From Max"].default_value = 0.58
    nt.links.new(inward.outputs["Value"], mr.inputs["Value"])

    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs["A"].default_value = hex_to_linear("#1E2634")
    mix.inputs["B"].default_value = hex_to_linear("#EFE8DA")
    nt.links.new(mr.outputs["Result"], mix.inputs["Factor"])

    nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def create_inter_toe_web(
    name: str,
    p_root: Vector,
    p_a: Vector,
    p_b: Vector,
    thickness: float = 0.012,
    col: bpy.types.Collection | None = None,
    mat: bpy.types.Material | None = None,
) -> bpy.types.Object:
    """Create a clean thin webbed membrane strictly BETWEEN two adjacent toes (zero outer overhang!)."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()

    # Slightly scalloped concave front edge between toe A and toe B
    p_mid = p_a.lerp(p_b, 0.5).lerp(p_root, 0.16)
    ring_pts = [p_root, p_a, p_mid, p_b]

    hz = thickness * 0.5
    top_v = [bm.verts.new(Vector((p.x, p.y, p.z + hz))) for p in ring_pts]
    bot_v = [bm.verts.new(Vector((p.x, p.y, max(0.004, p.z - hz)))) for p in ring_pts]

    bm.faces.new(top_v)
    bm.faces.new(list(reversed(bot_v)))
    n = len(ring_pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((top_v[i], bot_v[i], bot_v[j], top_v[j]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    link_object(obj, col)
    set_smooth(obj)
    if mat:
        obj.data.materials.append(mat)
    return obj


def build_penguin(
    bake_dir: str,
    export_path: str,
    collection_name: str = "Penguin",
) -> tuple[bpy.types.Object, bpy.types.Object]:
    col = ensure_collection(collection_name)
    parts: list[bpy.types.Object] = []

    mat_body = make_penguin_body_material()
    # Two-tone reference beak: smooth charcoal-slate upper bill + tangerine lower mandible!
    mat_beak_slate = make_storybook_material("Penguin_BeakSlate", "#464954", shadow_hex="#23252C", highlight_hex="#686D7C", roughness=0.36, ao_strength=0.35, bump_strength=0.0)
    mat_beak_orange = make_storybook_material("Penguin_BeakOrange", "#EC8024", shadow_hex="#9E4710", highlight_hex="#FAAD4E", roughness=0.38, ao_strength=0.38, bump_strength=0.0)
    mat_beak_crease = make_storybook_material("Penguin_BeakCrease", "#2A1B14", roughness=0.50, ao_strength=0.25, bump_strength=0.0)
    mat_foot = make_storybook_material("Penguin_FootOrange", "#E87A20", shadow_hex="#9A430D", highlight_hex="#F8A446", roughness=0.54, ao_strength=0.45, bump_strength=0.02)
    mat_claw = make_storybook_material("Penguin_Claw", "#2E221D", roughness=0.36, ao_strength=0.25, bump_strength=0.0)

    # 1. Plush pear-shaped body with gentle neck tuck & TRUE spherical dome crown (cap_end_scale=0.10 -> ZERO peak!)
    body_rings = [
        (Vector((0.0,  0.005, 0.062)), 0.235, 0.215),  # Broad flat-rounded bottom hugging feet
        (Vector((0.0, -0.010, 0.145)), 0.305, 0.282),  # Plump lower pear tummy (+8%)
        (Vector((0.0, -0.020, 0.275)), 0.332, 0.302),  # Widest cozy tummy puff
        (Vector((0.0, -0.015, 0.415)), 0.310, 0.282),  # Mid chest
        (Vector((0.0, -0.006, 0.540)), 0.258, 0.240),  # Upper chest slope
        (Vector((0.0, -0.003, 0.625)), 0.216, 0.205),  # Subtle cozy neck tuck!
        (Vector((0.0, -0.005, 0.720)), 0.228, 0.218),  # Plump rounded head / cheeks
        (Vector((0.0,  0.000, 0.798)), 0.206, 0.198),  # Spherical dome (cos 25 deg)
        (Vector((0.0,  0.004, 0.858)), 0.162, 0.156),  # Spherical dome (cos 45 deg)
        (Vector((0.0,  0.007, 0.896)), 0.100, 0.096),  # Spherical dome (cos 65 deg)
        (Vector((0.0,  0.008, 0.914)), 0.036, 0.035),  # Flat-tangent crown apex
    ]
    body = create_lofted_limb(
        "Penguin_Body",
        rings=body_rings,
        segments=36,
        cap_start=True,
        cap_end=True,
        cap_start_scale=0.35,
        cap_end_scale=0.08,
        col=col,
        mat=mat_body,
        up_hint=Vector((0.0, 1.0, 0.0)),
    )
    add_subsurf(body, levels=1)
    set_part_bone_gradient(body, "Body", "Head", axis="Z", v_low=0.58, v_high=0.69)
    parts.append(body)

    # Upturned rear tail stub
    tail_stub = create_lofted_limb(
        "Penguin_Tail",
        rings=[
            (Vector((0.0, 0.215, 0.165)), 0.102, 0.078),
            (Vector((0.0, 0.310, 0.178)), 0.068, 0.050),
            (Vector((0.0, 0.368, 0.205)), 0.026, 0.020),
        ],
        segments=16,
        col=col,
        mat=mat_body,
    )
    add_subsurf(tail_stub, levels=1)
    set_part_bone(tail_stub, "Body")
    parts.append(tail_stub)

    # 2. Larger Expressive Glossy Eyes (+15%, shifted slightly wider outward, with dark upper lid rim!)
    for side, tag in ((1, "L"), (-1, "R")):
        for ep in add_storybook_eye(
            prefix=f"Penguin_Eye_{tag}",
            center=(side * 0.100, -0.180, 0.734),
            radius=0.059,
            iris_hex="#18161B",
            pupil_hex="#09080B",
            sclera_hex="#FCF9F4",
            lid_hex="#1B212C",
            yaw_deg=side * 22.0,
            pitch_deg=-2.0,
            col=col,
            with_iris_ring=False,
            with_upper_lid=True,
        ):
            set_part_bone(ep, "Head")
            parts.append(ep)

    # 3. Reference Two-Tone Beak (wider, shorter, softer-tipped: charcoal-slate upper + tangerine lower!)
    beak_upper = create_lofted_limb(
        "Penguin_BeakUpper",
        rings=[
            (Vector((0.0, -0.198, 0.700)), 0.082, 0.032),
            (Vector((0.0, -0.246, 0.692)), 0.068, 0.027),
            (Vector((0.0, -0.292, 0.680)), 0.036, 0.017),
            (Vector((0.0, -0.312, 0.673)), 0.015, 0.010),
        ],
        segments=18,
        cap_end_scale=0.55,
        col=col,
        mat=mat_beak_slate,
        up_hint=Vector((0.0, 0.0, 1.0)),
    )
    add_subsurf(beak_upper, levels=1)
    set_part_bone(beak_upper, "Head")
    parts.append(beak_upper)

    # Warm orange-amber lower lip edge & smiling lower mandible
    beak_lower = create_lofted_limb(
        "Penguin_BeakLower",
        rings=[
            (Vector((0.0, -0.200, 0.668)), 0.072, 0.024),
            (Vector((0.0, -0.248, 0.662)), 0.058, 0.021),
            (Vector((0.0, -0.292, 0.660)), 0.028, 0.013),
            (Vector((0.0, -0.308, 0.662)), 0.012, 0.008),
        ],
        segments=16,
        cap_end_scale=0.55,
        col=col,
        mat=mat_beak_orange,
        up_hint=Vector((0.0, 0.0, 1.0)),
    )
    add_subsurf(beak_lower, levels=1)
    set_part_bone(beak_lower, "Head")
    parts.append(beak_lower)

    # Subtle curved smile mouth crease between upper and lower bill
    crease_pts = []
    for k in range(7):
        u = (k / 6.0) * 2.0 - 1.0
        cx = u * 0.064
        cy = -0.304 + (u * u) * 0.088
        cz = 0.669 + (u * u) * 0.014
        crease_pts.append((Vector((cx, cy, cz)), 0.0045, 0.0045))
    beak_crease = create_lofted_limb("Penguin_BeakCrease", rings=crease_pts, segments=8, col=col, mat=mat_beak_crease)
    set_part_bone(beak_crease, "Head")
    parts.append(beak_crease)

    # 4. Soft Rounded-Tip Paddle Flippers (thicker, plush oval tip, smoothly tucked shoulder!)
    for side, tag in ((1, "L"), (-1, "R")):
        mat_flip = make_flipper_material(side)
        flipper = create_lofted_limb(
            f"Penguin_Flipper_{tag}",
            rings=[
                (Vector((side * 0.228,  0.005, 0.548)), 0.088, 0.042),
                (Vector((side * 0.308,  0.002, 0.468)), 0.095, 0.036),
                (Vector((side * 0.388,  0.010, 0.376)), 0.086, 0.029),
                (Vector((side * 0.445,  0.025, 0.292)), 0.064, 0.022),
                (Vector((side * 0.474,  0.038, 0.236)), 0.038, 0.016),
            ],
            segments=18,
            cap_end_scale=0.65,
            col=col,
            mat=mat_flip,
            up_hint=Vector((float(side), 0.14, 0.18)).normalized(),
        )
        add_subsurf(flipper, levels=1)
        set_part_bone(flipper, f"Flipper.{tag}")
        parts.append(flipper)

    # 5. Grounded 3-Toed Tangerine Feet — Webbing STRICTLY between toes (NO outer side flaps!)
    for side, tag in ((1, "L"), (-1, "R")):
        fx = side * 0.132
        fy = -0.048
        bone_foot = f"Foot.{tag}"

        # Ankle seamlessly tucked inside lower belly plumage
        ankle = create_sculpted_ellipsoid(
            f"Penguin_Ankle_{tag}",
            location=(fx, fy + 0.018, 0.066),
            radii=(0.056, 0.060, 0.054),
            col=col,
            mat=mat_foot,
        )
        set_part_bone(ankle, bone_foot)
        parts.append(ankle)

        toe_angles = (-24.0, 0.0, 24.0)
        toe_lengths = (0.140, 0.162, 0.140)
        toe_mids: list[Vector] = []
        toe_tips: list[Vector] = []
        root_pt = Vector((fx, fy - 0.005, 0.022))

        for ti, (ang_deg, tlen) in enumerate(zip(toe_angles, toe_lengths)):
            ang = math.radians(ang_deg + side * -9.0)
            dx = math.sin(ang)
            dy = -math.cos(ang)
            base_pt = Vector((fx + dx * 0.015, fy + dy * 0.015, 0.030))
            mid_pt = Vector((fx + dx * (tlen * 0.56), fy + dy * (tlen * 0.56), 0.025))
            tip_pt = Vector((fx + dx * tlen, fy + dy * tlen, 0.020))
            toe_mids.append(mid_pt)
            toe_tips.append(tip_pt)

            toe = create_lofted_limb(
                f"Penguin_Toe_{tag}_{ti}",
                rings=[
                    (base_pt, 0.030, 0.025),
                    (mid_pt, 0.027, 0.023),
                    (tip_pt, 0.018, 0.016),
                ],
                segments=12,
                col=col,
                mat=mat_foot,
            )
            set_part_bone(toe, bone_foot)
            parts.append(toe)

            claw = create_sculpted_ellipsoid(
                f"Penguin_Claw_{tag}_{ti}",
                location=(tip_pt.x + dx * 0.017, tip_pt.y + dy * 0.017, 0.016),
                radii=(0.008, 0.014, 0.009),
                rotation=(0.0, 0.0, ang),
                col=col,
                mat=mat_claw,
            )
            set_part_bone(claw, bone_foot)
            parts.append(claw)

        # Clean triangular webbing ONLY between Toe 0<->1 and Toe 1<->2 (zero overhang past outer toes!)
        for wi, (ia, ib) in enumerate(((0, 1), (1, 2))):
            p_a = toe_mids[ia].lerp(toe_tips[ia], 0.58)
            p_b = toe_mids[ib].lerp(toe_tips[ib], 0.58)
            p_a.z = 0.018
            p_b.z = 0.018
            web_tri = create_inter_toe_web(
                f"Penguin_Web_{tag}_{wi}",
                p_root=root_pt,
                p_a=p_a,
                p_b=p_b,
                thickness=0.014,
                col=col,
                mat=mat_foot,
            )
            add_subsurf(web_tri, levels=1)
            set_part_bone(web_tri, bone_foot)
            parts.append(web_tri)

    # Join & bake smooth 44-sample Cycles painterly plumage + AO
    mesh_obj = join_meshes(parts, "Penguin_Mesh")
    bake_character_textures(mesh_obj, bake_dir, "penguin", albedo_size=1024, rough_size=512, samples=44)

    arm_obj = create_armature(
        "Penguin_Armature",
        bone_defs=[
            ("Root", (0.0, 0.0, 0.0), (0.0, 0.0, 0.14), None),
            ("Body", (0.0, 0.0, 0.14), (0.0, 0.0, 0.62), "Root"),
            ("Head", (0.0, 0.0, 0.62), (0.0, 0.0, 0.93), "Body"),
            ("Flipper.L", (0.24, 0.0, 0.54), (0.47, 0.04, 0.23), "Body"),
            ("Flipper.R", (-0.24, 0.0, 0.54), (-0.47, 0.04, 0.23), "Body"),
            ("Foot.L", (0.132, -0.04, 0.08), (0.140, -0.20, 0.02), "Root"),
            ("Foot.R", (-0.132, -0.04, 0.08), (-0.140, -0.20, 0.02), "Root"),
        ],
        col=col,
    )
    bind_mesh_to_armature(mesh_obj, arm_obj)

    add_pose_action(
        arm_obj,
        "Idle",
        frame_end=48,
        keyframes={
            1: {"Body": ((0, 0, 0.0), (0, 0, 0)), "Head": (None, (0, 0, 0)), "Flipper.L": (None, (0, 0, 0)), "Flipper.R": (None, (0, 0, 0))},
            16: {"Body": ((0, 0, 0.015), (2, 1.5, 0)), "Head": (None, (-2, 3, 4)), "Flipper.L": (None, (0, -6, 0)), "Flipper.R": (None, (0, 6, 0))},
            32: {"Body": ((0, 0, 0.006), (-1, -1.5, 0)), "Head": (None, (1, -3, -4)), "Flipper.L": (None, (0, -3, 0)), "Flipper.R": (None, (0, 3, 0))},
            48: {"Body": ((0, 0, 0.0), (0, 0, 0)), "Head": (None, (0, 0, 0)), "Flipper.L": (None, (0, 0, 0)), "Flipper.R": (None, (0, 0, 0))},
        },
    )

    add_pose_action(
        arm_obj,
        "Walk",
        frame_end=24,
        keyframes={
            1: {"Body": ((0, 0, 0.0), (4, 0, 0)), "Flipper.L": (None, (0, -6, 0)), "Flipper.R": (None, (0, 6, 0)), "Foot.L": ((0, 0, 0), (0, 0, 0)), "Foot.R": ((0, 0, 0), (0, 0, 0))},
            6: {"Body": ((0.02, 0, 0.022), (6, -9, -4)), "Head": (None, (-2, 6, 4)), "Flipper.L": (None, (8, -18, 0)), "Flipper.R": (None, (-8, 12, 0)), "Foot.L": ((0, -0.05, 0.04), (-20, 0, 0)), "Foot.R": ((0, 0.03, 0.0), (10, 0, 0))},
            12: {"Body": ((0, 0, 0.0), (4, 0, 0)), "Head": (None, (0, 0, 0)), "Flipper.L": (None, (0, -6, 0)), "Flipper.R": (None, (0, 6, 0)), "Foot.L": ((0, 0, 0), (0, 0, 0)), "Foot.R": ((0, 0, 0), (0, 0, 0))},
            18: {"Body": ((-0.02, 0, 0.022), (6, 9, 4)), "Head": (None, (-2, -6, -4)), "Flipper.L": (None, (-8, -12, 0)), "Flipper.R": (None, (8, 18, 0)), "Foot.L": ((0, 0.03, 0.0), (10, 0, 0)), "Foot.R": ((0, -0.05, 0.04), (-20, 0, 0))},
            24: {"Body": ((0, 0, 0.0), (4, 0, 0)), "Head": (None, (0, 0, 0)), "Flipper.L": (None, (0, -6, 0)), "Flipper.R": (None, (0, 6, 0)), "Foot.L": ((0, 0, 0), (0, 0, 0)), "Foot.R": ((0, 0, 0), (0, 0, 0))},
        },
    )

    add_pose_action(
        arm_obj,
        "Run",
        frame_end=16,
        keyframes={
            1: {"Body": ((0, 0, 0.01), (14, 0, 0)), "Head": (None, (-10, 0, 0)), "Flipper.L": (None, (15, -26, 0)), "Flipper.R": (None, (15, 26, 0)), "Foot.L": ((0, 0, 0), (0, 0, 0)), "Foot.R": ((0, 0, 0), (0, 0, 0))},
            4: {"Body": ((0.03, 0, 0.04), (18, -12, -6)), "Head": (None, (-12, 8, 5)), "Flipper.L": (None, (24, -38, 0)), "Flipper.R": (None, (8, 20, 0)), "Foot.L": ((0, -0.08, 0.065), (-32, 0, 0)), "Foot.R": ((0, 0.05, 0.0), (16, 0, 0))},
            8: {"Body": ((0, 0, 0.01), (14, 0, 0)), "Head": (None, (-10, 0, 0)), "Flipper.L": (None, (15, -26, 0)), "Flipper.R": (None, (15, 26, 0)), "Foot.L": ((0, 0, 0), (0, 0, 0)), "Foot.R": ((0, 0, 0), (0, 0, 0))},
            12: {"Body": ((-0.03, 0, 0.04), (18, 12, 6)), "Head": (None, (-12, -8, -5)), "Flipper.L": (None, (8, -20, 0)), "Flipper.R": (None, (24, 38, 0)), "Foot.L": ((0, 0.05, 0.0), (16, 0, 0)), "Foot.R": ((0, -0.08, 0.065), (-32, 0, 0))},
            16: {"Body": ((0, 0, 0.01), (14, 0, 0)), "Head": (None, (-10, 0, 0)), "Flipper.L": (None, (15, -26, 0)), "Flipper.R": (None, (15, 26, 0)), "Foot.L": ((0, 0, 0), (0, 0, 0)), "Foot.R": ((0, 0, 0), (0, 0, 0))},
        },
    )

    add_pose_action(
        arm_obj,
        "Action",
        frame_end=24,
        keyframes={
            1: {"Root": ((0, 0, 0.0), (0, 0, 0)), "Body": ((0, 0, 0.0), (0, 0, 0)), "Head": (None, (0, 0, 0)), "Flipper.L": (None, (0, 0, 0)), "Flipper.R": (None, (0, 0, 0))},
            6: {"Root": ((0, 0, 0.06), (78, 0, 0)), "Body": ((0, 0, 0.0), (6, 0, 0)), "Head": (None, (-58, 0, 0)), "Flipper.L": (None, (35, -35, 25)), "Flipper.R": (None, (35, 35, -25)), "Foot.L": (None, (28, 0, 0)), "Foot.R": (None, (-10, 0, 0))},
            14: {"Root": ((0, 0, 0.05), (82, 0, 0)), "Body": ((0, 0, 0.0), (4, 0, 0)), "Head": (None, (-62, 0, 0)), "Flipper.L": (None, (40, -40, 28)), "Flipper.R": (None, (40, 40, -28)), "Foot.L": (None, (-10, 0, 0)), "Foot.R": (None, (28, 0, 0))},
            24: {"Root": ((0, 0, 0.0), (0, 0, 0)), "Body": ((0, 0, 0.0), (0, 0, 0)), "Head": (None, (0, 0, 0)), "Flipper.L": (None, (0, 0, 0)), "Flipper.R": (None, (0, 0, 0)), "Foot.L": (None, (0, 0, 0)), "Foot.R": (None, (0, 0, 0))},
        },
    )

    export_glb(arm_obj, mesh_obj, export_path)
    return arm_obj, mesh_obj


def main() -> None:
    repo_root = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
    bake_dir = os.path.join(repo_root, "blender", "characters", "_bakes")
    glb_path = os.path.join(repo_root, "public", "models", "characters", "penguin.glb")
    clear_scene()
    build_penguin(bake_dir, glb_path)
    print(f"Exported {glb_path}")


if __name__ == "__main__":
    main()
