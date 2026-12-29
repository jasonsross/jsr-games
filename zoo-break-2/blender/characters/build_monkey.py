"""Build Option C storybook-stylized Monkey (.glb) in headless Blender 4.0 — Pass 4.

Matches `option-c-animals-ref.jpg`:
- ZERO geometry fur spikes on arms, legs, or cheeks
- Rich combed directional painterly fur texture baked into BOTH Albedo (1536px) and tangent-space Normal map
- Warm, sweet, innocent storybook face:
  * Big round forward-facing bright innocent eyes (no heavy squinting lid, no floating eyebrows)
  * Soft heart-shaped peach-cream face mask with gentle rounded widow's peak
  * Soft sculpted peach nose bump with delicate painted warm-brown comma nostrils
  * Delicate, warm, painted-on closed storybook smile (ZERO protruding 3D tube casting creepy shadows!)
  * Soft short cute crown tuft + big warm cupped ears at eye level
- Playful compact baby-monkey crouch, plump warm-apricot paws, and plush lateral S-tail
"""

from __future__ import annotations

import math
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import bpy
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
    make_storybook_material,
    set_part_bone,
    set_part_bone_chain,
    setup_studio_render,
)


def _add_combed_fur_nodes(nt: bpy.types.NodeTree, tex_coord, scale_vec=(4.2, 4.2, 0.72)):
    """Build directional combed painterly fur fiber color + height outputs inside `nt`."""
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = scale_vec
    nt.links.new(tex_coord.outputs["Object"], mapping.inputs["Vector"])

    # Primary brushed fur strand clusters
    n_strand = nt.nodes.new("ShaderNodeTexNoise")
    n_strand.inputs["Scale"].default_value = 24.0
    n_strand.inputs["Detail"].default_value = 8.0
    n_strand.inputs["Roughness"].default_value = 0.68
    n_strand.inputs["Distortion"].default_value = 0.32
    nt.links.new(mapping.outputs["Vector"], n_strand.inputs["Vector"])

    # Fine soft undercoat grain
    n_fine = nt.nodes.new("ShaderNodeTexNoise")
    n_fine.inputs["Scale"].default_value = 54.0
    n_fine.inputs["Detail"].default_value = 6.0
    n_fine.inputs["Roughness"].default_value = 0.62
    nt.links.new(mapping.outputs["Vector"], n_fine.inputs["Vector"])

    # Broad painterly tonal variation so fur feels warm and hand-painted
    n_broad = nt.nodes.new("ShaderNodeTexNoise")
    n_broad.inputs["Scale"].default_value = 6.5
    n_broad.inputs["Detail"].default_value = 3.0
    nt.links.new(tex_coord.outputs["Object"], n_broad.inputs["Vector"])

    # Combine combed strand + fine fiber
    mix_h = nt.nodes.new("ShaderNodeMath")
    mix_h.operation = "MULTIPLY_ADD"
    mix_h.inputs[1].default_value = 0.68
    nt.links.new(n_strand.outputs["Fac"], mix_h.inputs[0])

    f_scale = nt.nodes.new("ShaderNodeMath")
    f_scale.operation = "MULTIPLY"
    f_scale.inputs[1].default_value = 0.32
    nt.links.new(n_fine.outputs["Fac"], f_scale.inputs[0])
    nt.links.new(f_scale.outputs["Value"], mix_h.inputs[2])

    # Rich 4-stop warm storybook fur palette matched to option-c-animals-ref.jpg
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.24
    ramp.color_ramp.elements[0].color = hex_to_linear("#522B14")  # Deep warm cocoa undercoat
    e1 = ramp.color_ramp.elements.new(0.46)
    e1.color = hex_to_linear("#784423")  # Rich chestnut midtone
    e2 = ramp.color_ramp.elements.new(0.68)
    e2.color = hex_to_linear("#9B5E35")  # Warm cinnamon brush stroke
    ramp.color_ramp.elements[3].position = 0.86
    ramp.color_ramp.elements[3].color = hex_to_linear("#BA7B4D")  # Soft sunlit caramel highlight
    nt.links.new(mix_h.outputs["Value"], ramp.inputs["Fac"])

    # Blend subtle broad painterly warmth
    broad_ramp = nt.nodes.new("ShaderNodeValToRGB")
    broad_ramp.color_ramp.elements[0].position = 0.25
    broad_ramp.color_ramp.elements[0].color = hex_to_linear("#6A3A1D")
    broad_ramp.color_ramp.elements[1].position = 0.78
    broad_ramp.color_ramp.elements[1].color = hex_to_linear("#A6673B")
    nt.links.new(n_broad.outputs["Fac"], broad_ramp.inputs["Fac"])

    mix_col = nt.nodes.new("ShaderNodeMix")
    mix_col.data_type = "RGBA"
    mix_col.inputs["Factor"].default_value = 0.28
    nt.links.new(ramp.outputs["Color"], mix_col.inputs["A"])
    nt.links.new(broad_ramp.outputs["Color"], mix_col.inputs["B"])

    return mix_col.outputs["Result"], mix_h.outputs["Value"]


def make_monkey_fur_material(name: str = "Monkey_CombedFur", scale_vec=(4.2, 4.2, 0.72)) -> bpy.types.Material:
    """Plush combed directional fur material with real bump normal for baking."""
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.88
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.25

    tc = nt.nodes.new("ShaderNodeTexCoord")
    fur_col, fur_h = _add_combed_fur_nodes(nt, tc, scale_vec=scale_vec)

    geom = nt.nodes.new("ShaderNodeNewGeometry")
    sep_n = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(geom.outputs["Normal"], sep_n.inputs["Vector"])

    # Hemisphere top sunlight + warm umber underside
    top_mr = nt.nodes.new("ShaderNodeMapRange")
    top_mr.clamp = True
    top_mr.inputs["From Min"].default_value = 0.20
    top_mr.inputs["From Max"].default_value = 0.95
    top_mr.inputs["To Min"].default_value = 0.0
    top_mr.inputs["To Max"].default_value = 0.16
    nt.links.new(sep_n.outputs["Z"], top_mr.inputs["Value"])

    mix_top = nt.nodes.new("ShaderNodeMix")
    mix_top.data_type = "RGBA"
    mix_top.inputs["B"].default_value = hex_to_linear("#C48758")
    nt.links.new(fur_col, mix_top.inputs["A"])
    nt.links.new(top_mr.outputs["Result"], mix_top.inputs["Factor"])

    bot_mr = nt.nodes.new("ShaderNodeMapRange")
    bot_mr.clamp = True
    bot_mr.inputs["From Min"].default_value = -0.20
    bot_mr.inputs["From Max"].default_value = -0.95
    bot_mr.inputs["To Min"].default_value = 0.0
    bot_mr.inputs["To Max"].default_value = 0.20
    nt.links.new(sep_n.outputs["Z"], bot_mr.inputs["Value"])

    mix_bot = nt.nodes.new("ShaderNodeMix")
    mix_bot.data_type = "RGBA"
    mix_bot.inputs["B"].default_value = hex_to_linear("#351809")
    nt.links.new(mix_top.outputs["Result"], mix_bot.inputs["A"])
    nt.links.new(bot_mr.outputs["Result"], mix_bot.inputs["Factor"])

    # 32-sample warm Cycles AO
    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 32
    ao.inputs["Distance"].default_value = 0.22
    ao_mr = nt.nodes.new("ShaderNodeMapRange")
    ao_mr.clamp = True
    ao_mr.inputs["From Min"].default_value = 0.24
    ao_mr.inputs["From Max"].default_value = 0.90
    ao_mr.inputs["To Min"].default_value = 0.50
    ao_mr.inputs["To Max"].default_value = 0.0
    nt.links.new(ao.outputs["AO"], ao_mr.inputs["Value"])

    mix_ao = nt.nodes.new("ShaderNodeMix")
    mix_ao.data_type = "RGBA"
    mix_ao.inputs["B"].default_value = hex_to_linear("#2E1408")
    nt.links.new(mix_bot.outputs["Result"], mix_ao.inputs["A"])
    nt.links.new(ao_mr.outputs["Result"], mix_ao.inputs["Factor"])

    nt.links.new(mix_ao.outputs["Result"], bsdf.inputs["Base Color"])

    # Combed fur bump -> baked into tangent-space Normal map!
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.24
    bump.inputs["Distance"].default_value = 0.012
    nt.links.new(fur_h, bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_monkey_head_material(hc: Vector) -> bpy.types.Material:
    """Seamless 3D-painted storybook monkey head:
    - Plush combed directional fur on cranium & cheeks (with fur-only bump normal!)
    - Soft heart-shaped warm peach-cream face mask with gentle rounded widow's peak
    - Warm rosy apple cheeks
    - Delicate painted warm-cocoa closed storybook smile + tiny soft lower-lip shadow (ZERO 3D mouth tube!)
    - Tiny delicate warm-brown comma nostrils painted softly on the nose bump
    """
    mat = bpy.data.materials.new(name="Monkey_HeadMat")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.80
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.28

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])

    fur_col, fur_h = _add_combed_fur_nodes(nt, tc, scale_vec=(3.8, 3.8, 0.78))

    noise_soft = nt.nodes.new("ShaderNodeTexNoise")
    noise_soft.inputs["Scale"].default_value = 9.0
    noise_soft.inputs["Detail"].default_value = 3.0
    nt.links.new(tc.outputs["Object"], noise_soft.inputs["Vector"])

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

    def mask_ellip(cx, cy, cz, rx, ry, rz, e_in=0.84, e_out=1.01, jitter=0.04):
        dx = mnode("DIVIDE", mnode("SUBTRACT", sep.outputs["X"], cx), rx)
        dy = mnode("DIVIDE", mnode("SUBTRACT", sep.outputs["Y"], cy), ry)
        dz = mnode("DIVIDE", mnode("SUBTRACT", sep.outputs["Z"], cz), rz)
        d = mnode("SQRT", mnode("ADD", mnode("ADD", mnode("MULTIPLY", dx, dx), mnode("MULTIPLY", dy, dy)), mnode("MULTIPLY", dz, dz)))
        if jitter > 0:
            d = mnode("ADD", d, mnode("MULTIPLY", mnode("SUBTRACT", fur_h, 0.5), jitter))
        return mrange(d, e_in, e_out, 1.0, 0.0)

    face_peach = hex_to_linear("#F5D3B3")
    face_warm = hex_to_linear("#E6B892")
    cheek_rose = hex_to_linear("#EE9E8B")
    smile_cocoa = hex_to_linear("#5E301B")
    lip_shadow = hex_to_linear("#CE946E")
    ao_umber = hex_to_linear("#32160A")

    # 1. Generous, bright, open heart-shaped face mask matching option-c-animals-ref.jpg!
    eye_l = mask_ellip(0.068, hc.y - 0.165, hc.z + 0.032, 0.104, 0.155, 0.104, 0.84, 1.01, 0.05)
    eye_r = mask_ellip(-0.068, hc.y - 0.165, hc.z + 0.032, 0.104, 0.155, 0.104, 0.84, 1.01, 0.05)
    muzzle = mask_ellip(0.0, hc.y - 0.185, hc.z - 0.065, 0.172, 0.178, 0.116, 0.82, 1.02, 0.05)
    front_gate = mrange(sep.outputs["Y"], hc.y - 0.01, hc.y - 0.09, 0.0, 1.0)
    face_mask = mnode("MULTIPLY", mnode("MAXIMUM", mnode("MAXIMUM", eye_l, eye_r), muzzle), front_gate, clamp=True)

    face_col = mix_rgba(mnode("MULTIPLY", noise_soft.outputs["Fac"], 0.30), face_warm, face_peach)
    col = mix_rgba(face_mask, fur_col, face_col)

    # 2. Warm rosy cheek blushes
    ch_l = mask_ellip(0.112, hc.y - 0.175, hc.z - 0.044, 0.058, 0.105, 0.044, 0.12, 1.0, 0.0)
    ch_r = mask_ellip(-0.112, hc.y - 0.175, hc.z - 0.044, 0.058, 0.105, 0.044, 0.12, 1.0, 0.0)
    cheek_m = mnode("MULTIPLY", mnode("MAXIMUM", ch_l, ch_r), face_mask, clamp=True)
    col = mix_rgba(mnode("MULTIPLY", cheek_m, 0.44), col, cheek_rose)

    # 3. Delicate PAINTED sweet storybook smile directly on the peach muzzle (ZERO 3D tube shadow!)
    # Smile curve: z_curve(x) = (hc.z - 0.094) + 3.0 * x^2  for |x| <= 0.084, y < hc.y - 0.14
    x_abs = mnode("ABSOLUTE", sep.outputs["X"])
    x_sq = mnode("MULTIPLY", sep.outputs["X"], sep.outputs["X"])
    z_curve = mnode("ADD", hc.z - 0.094, mnode("MULTIPLY", x_sq, 3.0))
    dz_smile = mnode("ABSOLUTE", mnode("SUBTRACT", sep.outputs["Z"], z_curve))

    # Thin gentle stroke (~3.8mm half-width at center, tapering nicely at corners!)
    smile_v = mrange(dz_smile, 0.0022, 0.0052, 1.0, 0.0)
    smile_h = mrange(x_abs, 0.068, 0.086, 1.0, 0.0)
    smile_front = mrange(sep.outputs["Y"], hc.y - 0.12, hc.y - 0.17, 0.0, 1.0)
    smile_mask = mnode("MULTIPLY", mnode("MULTIPLY", smile_v, smile_h), smile_front, clamp=True)

    # Tiny soft lower-lip warm shadow tucked just beneath center of smile
    lip_m = mask_ellip(0.0, hc.y - 0.225, hc.z - 0.112, 0.048, 0.075, 0.015, 0.15, 1.0, 0.0)
    lip_m = mnode("MULTIPLY", lip_m, smile_front, clamp=True)
    col = mix_rgba(mnode("MULTIPLY", lip_m, 0.36), col, lip_shadow)
    col = mix_rgba(mnode("MULTIPLY", smile_mask, 0.86), col, smile_cocoa)

    # 4. Tiny, soft, warm-brown painted comma nostrils on the gentle nose bridge
    nos_l = mask_ellip(0.014, hc.y - 0.242, hc.z - 0.044, 0.0068, 0.032, 0.0046, 0.35, 1.0, 0.0)
    nos_r = mask_ellip(-0.014, hc.y - 0.242, hc.z - 0.044, 0.0068, 0.032, 0.0046, 0.35, 1.0, 0.0)
    nos_m = mnode("MULTIPLY", mnode("MAXIMUM", nos_l, nos_r), smile_front, clamp=True)
    col = mix_rgba(mnode("MULTIPLY", nos_m, 0.78), col, smile_cocoa)

    # 5. Hemisphere underside warmth + 32-sample smooth AO
    geom = nt.nodes.new("ShaderNodeNewGeometry")
    sep_n = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(geom.outputs["Normal"], sep_n.inputs["Vector"])
    under_fac = mrange(sep_n.outputs["Z"], -0.22, -0.95, 0.0, 0.16)
    col = mix_rgba(under_fac, col, ao_umber)

    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 32
    ao.inputs["Distance"].default_value = 0.22
    ao_inv = mnode("SUBTRACT", 1.0, mrange(ao.outputs["AO"], 0.24, 0.90, 0.0, 1.0))
    col = mix_rgba(mnode("MULTIPLY", ao_inv, 0.44), col, ao_umber)

    nt.links.new(col, bsdf.inputs["Base Color"])

    # Smooth skin roughness on face mask (0.64), plush matte fur on head (0.88)!
    rough_mix = mrange(face_mask, 0.0, 1.0, 0.88, 0.64)
    nt.links.new(rough_mix, bsdf.inputs["Roughness"])

    # Combed fur bump ONLY on fur region (face stays silky smooth!)
    fur_only_bump = mnode("MULTIPLY", fur_h, mnode("SUBTRACT", 1.0, face_mask))
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.24
    bump.inputs["Distance"].default_value = 0.012
    nt.links.new(fur_only_bump, bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_monkey_torso_material() -> bpy.types.Material:
    """Combed cinnamon-chestnut torso fur with soft caramel-tan belly patch."""
    mat = bpy.data.materials.new(name="Monkey_TorsoMat")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.88
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.25

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])

    fur_col, fur_h = _add_combed_fur_nodes(nt, tc, scale_vec=(4.2, 4.2, 0.72))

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

    dx = mnode("DIVIDE", sep.outputs["X"], 0.125)
    dy = mnode("DIVIDE", mnode("SUBTRACT", sep.outputs["Y"], -0.145), 0.145)
    dz = mnode("DIVIDE", mnode("SUBTRACT", sep.outputs["Z"], 0.365), 0.145)
    dist = mnode("SQRT", mnode("ADD", mnode("ADD", mnode("MULTIPLY", dx, dx), mnode("MULTIPLY", dy, dy)), mnode("MULTIPLY", dz, dz)))
    belly_m = mnode("MULTIPLY", mrange(dist, 0.52, 1.04, 1.0, 0.0), mrange(sep.outputs["Y"], -0.02, -0.10, 0.0, 1.0), clamp=True)

    belly_tan = hex_to_linear("#D6A578")
    ao_umber = hex_to_linear("#2E1408")

    col = mix_rgba(mnode("MULTIPLY", belly_m, 0.68), fur_col, belly_tan)

    geom = nt.nodes.new("ShaderNodeNewGeometry")
    sep_n = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(geom.outputs["Normal"], sep_n.inputs["Vector"])
    under_fac = mrange(sep_n.outputs["Z"], -0.20, -0.95, 0.0, 0.20)
    col = mix_rgba(under_fac, col, ao_umber)

    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 32
    ao.inputs["Distance"].default_value = 0.24
    ao_inv = mnode("SUBTRACT", 1.0, mrange(ao.outputs["AO"], 0.24, 0.90, 0.0, 1.0))
    col = mix_rgba(mnode("MULTIPLY", ao_inv, 0.50), col, ao_umber)

    nt.links.new(col, bsdf.inputs["Base Color"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.24
    bump.inputs["Distance"].default_value = 0.012
    nt.links.new(fur_h, bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def build_monkey(
    bake_dir: str,
    export_path: str,
    collection_name: str = "Monkey",
) -> tuple[bpy.types.Object, bpy.types.Object]:
    col = ensure_collection(collection_name)
    parts: list[bpy.types.Object] = []

    def add_part(obj: bpy.types.Object, bone_name: str) -> None:
        set_part_bone(obj, bone_name)
        parts.append(obj)

    hc = Vector((0.0, -0.125, 0.655))

    mat_head = make_monkey_head_material(hc)
    mat_torso = make_monkey_torso_material()
    mat_fur = make_monkey_fur_material("Monkey_CombedFur", scale_vec=(4.2, 4.2, 0.72))
    mat_tail_fur = make_monkey_fur_material("Monkey_TailFur", scale_vec=(1.8, 3.2, 3.2))
    mat_skin = make_storybook_material("Monkey_Skin", "#EEBE96", shadow_hex="#A87048", highlight_hex="#F9DAC0", roughness=0.64, ao_strength=0.44, bump_strength=0.01)
    mat_ear_inner = make_storybook_material("Monkey_EarInner", "#EFA992", shadow_hex="#B06854", highlight_hex="#F9C9B6", roughness=0.68, ao_strength=0.46, bump_strength=0.01)

    # 1. Soft, Round, Plump Baby-Monkey Head (ZERO cheek spikes!)
    def deform_head(p: Vector) -> Vector:
        x, y, z = p.x, p.y, p.z
        # Soft round lower cheeks
        if z < 0.03:
            x *= 1.0 + 0.16 * math.exp(-((z + 0.048) / 0.090) ** 2)
        # Broad, warm, rounded smiling muzzle
        if y < -0.05:
            muz = math.exp(-((z + 0.064) / 0.092) ** 2) * math.exp(-(x / 0.168) ** 2) * ((-y - 0.05) / 0.14)
            y -= 0.066 * muz
            z -= 0.008 * muz
        # Very soft rounded little nose bump right at center (where delicate nostrils are painted!)
        if y < -0.10:
            nose_b = math.exp(-(x / 0.032) ** 2) * math.exp(-((z + 0.034) / 0.024) ** 2)
            y -= 0.014 * nose_b
        # Gentle flattened chin
        if z < -0.138:
            z = -0.138 + (z + 0.138) * 0.62
        return Vector((x, y, z))

    head = create_sculpted_ellipsoid(
        "Monkey_Head",
        location=tuple(hc),
        radii=(0.212, 0.194, 0.186),
        u_segments=42,
        v_rings=32,
        deform=deform_head,
        col=col,
        mat=mat_head,
    )
    add_subsurf(head, levels=1)
    add_part(head, "Head")

    # 2. Cute Short Soft Crown Hair Tuft (3 cozy soft rounded wisps right on crown, NOT tall horns)
    crown_specs = [
        [
            (Vector((-0.010, hc.y - 0.005, hc.z + 0.172)), 0.046, 0.038),
            (Vector(( 0.016, hc.y - 0.010, hc.z + 0.214)), 0.030, 0.025),
            (Vector(( 0.044, hc.y - 0.012, hc.z + 0.232)), 0.012, 0.010),
        ],
        [
            (Vector((-0.046, hc.y - 0.020, hc.z + 0.166)), 0.036, 0.030),
            (Vector((-0.028, hc.y - 0.030, hc.z + 0.204)), 0.024, 0.020),
            (Vector((-0.004, hc.y - 0.032, hc.z + 0.218)), 0.010, 0.009),
        ],
        [
            (Vector(( 0.038, hc.y + 0.010, hc.z + 0.166)), 0.036, 0.030),
            (Vector(( 0.068, hc.y + 0.012, hc.z + 0.196)), 0.022, 0.018),
            (Vector(( 0.090, hc.y + 0.014, hc.z + 0.206)), 0.010, 0.009),
        ],
    ]
    for idx, rings in enumerate(crown_specs):
        tuft = create_lofted_limb(f"Monkey_CrownTuft_{idx}", rings=rings, segments=12, cap_end_scale=0.65, col=col, mat=mat_fur)
        add_subsurf(tuft, levels=1)
        add_part(tuft, "Head")

    # 3. Big Warm Round Cupped Ears at Eye Height (matching option-c-animals-ref.jpg!)
    for side, tag in ((1, "L"), (-1, "R")):
        ear_outer = create_sculpted_ellipsoid(
            f"Monkey_EarOuter_{tag}",
            location=(side * 0.230, hc.y + 0.018, hc.z + 0.014),
            radii=(0.100, 0.050, 0.108),
            rotation=(0.0, side * math.radians(8.0), side * math.radians(-20.0)),
            u_segments=24,
            v_rings=16,
            col=col,
            mat=mat_fur,
        )
        add_subsurf(ear_outer, levels=1)
        add_part(ear_outer, "Head")

        ear_inner = create_sculpted_ellipsoid(
            f"Monkey_EarInner_{tag}",
            location=(side * 0.222, hc.y - 0.010, hc.z + 0.012),
            radii=(0.072, 0.026, 0.078),
            rotation=(0.0, side * math.radians(8.0), side * math.radians(-20.0)),
            u_segments=20,
            v_rings=12,
            col=col,
            mat=mat_ear_inner,
        )
        add_subsurf(ear_inner, levels=1)
        add_part(ear_inner, "Head")

    # 4. Big, Round, Bright, Innocent Forward-Facing Eyes (NO squinting lid, NO floating eyebrows!)
    for side, tag in ((1, "L"), (-1, "R")):
        for ep in add_storybook_eye(
            prefix=f"Monkey_Eye_{tag}",
            center=(side * 0.064, hc.y - 0.178, hc.z + 0.018),
            radius=0.056,
            iris_hex="#5C2D12",
            pupil_hex="#130905",
            sclera_hex="#FCF9F2",
            yaw_deg=side * 7.0,
            pitch_deg=-1.0,
            col=col,
            with_iris_ring=True,
            with_upper_lid=False,
        ):
            add_part(ep, "Head")

    # 5. Playful Forward-Crouched Plush Torso
    torso = create_lofted_limb(
        "Monkey_Torso",
        rings=[
            (Vector((0.0,  0.105, 0.235)), 0.132, 0.122),
            (Vector((0.0,  0.052, 0.305)), 0.150, 0.136),
            (Vector((0.0, -0.008, 0.388)), 0.148, 0.132),
            (Vector((0.0, -0.068, 0.468)), 0.134, 0.118),
            (Vector((0.0, -0.105, 0.525)), 0.094, 0.088),
        ],
        segments=28,
        col=col,
        mat=mat_torso,
        up_hint=Vector((0.0, -1.0, 0.0)),
    )
    add_subsurf(torso, levels=1)
    add_part(torso, "Spine")

    # 6. Smooth Plush Crouched Arms + Warm Apricot Cushioned Paws (ZERO elbow spikes!)
    for side, tag in ((1, "L"), (-1, "R")):
        arm_bone = f"Arm.{tag}"
        sh = Vector((side * 0.110, -0.055, 0.450))
        if side > 0:
            elb = Vector(( 0.184, -0.085, 0.312))
            wri = Vector(( 0.155, -0.185, 0.145))
            paw_pitch = 16.0
        else:
            elb = Vector((-0.190, -0.088, 0.322))
            wri = Vector((-0.166, -0.205, 0.192))
            paw_pitch = 40.0

        sh_blend = create_sculpted_ellipsoid(
            f"Monkey_Shoulder_{tag}",
            location=tuple(sh + Vector((-side * 0.012, 0.006, 0.008))),
            radii=(0.074, 0.070, 0.072),
            col=col,
            mat=mat_fur,
        )
        add_part(sh_blend, arm_bone)

        arm = create_lofted_limb(
            f"Monkey_Arm_{tag}",
            rings=[
                (sh, 0.062, 0.058),
                ((sh + elb) * 0.5, 0.052, 0.050),
                (elb, 0.049, 0.047),
                ((elb + wri) * 0.5, 0.044, 0.042),
                (wri, 0.038, 0.036),
            ],
            segments=18,
            col=col,
            mat=mat_fur,
        )
        add_subsurf(arm, levels=1)
        add_part(arm, arm_bone)

        palm_c = wri + Vector((side * -0.005, -0.036, -0.024))
        palm = create_sculpted_ellipsoid(
            f"Monkey_Palm_{tag}",
            location=tuple(palm_c),
            radii=(0.046, 0.050, 0.030),
            rotation=(math.radians(paw_pitch), side * math.radians(-10.0), 0.0),
            col=col,
            mat=mat_skin,
        )
        add_subsurf(palm, levels=1)
        add_part(palm, arm_bone)

        for fi, fang in enumerate((-26.0, -8.0, 9.0, 27.0)):
            ang = math.radians(fang)
            f0 = palm_c + Vector((math.sin(ang) * 0.024, -0.030, -0.008))
            f1 = f0 + Vector((math.sin(ang) * 0.016, -0.024, -0.014))
            f2 = f1 + Vector((math.sin(ang) * 0.006, -0.010, -0.018))
            add_part(
                create_lofted_limb(
                    f"Monkey_Finger_{tag}_{fi}",
                    rings=[(f0, 0.0135, 0.0125), (f1, 0.0125, 0.0115), (f2, 0.0105, 0.0095)],
                    segments=10,
                    cap_end_scale=0.8,
                    col=col,
                    mat=mat_skin,
                ),
                arm_bone,
            )

        t0 = palm_c + Vector((-side * 0.032, -0.010, -0.004))
        t1 = t0 + Vector((-side * 0.024, -0.024, -0.014))
        add_part(
            create_lofted_limb(
                f"Monkey_Thumb_{tag}",
                rings=[(t0, 0.014, 0.013), (t1, 0.011, 0.010)],
                segments=10,
                col=col,
                mat=mat_skin,
            ),
            arm_bone,
        )

    # 7. Smooth Plush Crouched Legs + Cushioned Prehensile Feet (ZERO thigh spikes!)
    for side, tag in ((1, "L"), (-1, "R")):
        leg_bone = f"Leg.{tag}"
        hip = Vector((side * 0.105,  0.088, 0.242))
        knee = Vector((side * 0.185, -0.018, 0.168))
        ankle = Vector((side * 0.150,  0.042, 0.052))

        hip_cap = create_sculpted_ellipsoid(
            f"Monkey_Hip_{tag}",
            location=tuple(hip),
            radii=(0.072, 0.070, 0.070),
            col=col,
            mat=mat_fur,
        )
        add_part(hip_cap, leg_bone)

        leg = create_lofted_limb(
            f"Monkey_Leg_{tag}",
            rings=[
                (hip, 0.072, 0.068),
                ((hip + knee) * 0.5, 0.060, 0.056),
                (knee, 0.053, 0.051),
                ((knee + ankle) * 0.5, 0.044, 0.042),
                (ankle, 0.038, 0.036),
            ],
            segments=18,
            col=col,
            mat=mat_fur,
        )
        add_subsurf(leg, levels=1)
        add_part(leg, leg_bone)

        foot_c = Vector((side * 0.155, -0.012, 0.026))
        foot = create_sculpted_ellipsoid(
            f"Monkey_Foot_{tag}",
            location=tuple(foot_c),
            radii=(0.054, 0.076, 0.027),
            rotation=(0.0, 0.0, side * math.radians(-18.0)),
            col=col,
            mat=mat_skin,
        )
        add_subsurf(foot, levels=1)
        add_part(foot, leg_bone)

        for ti, tang in enumerate((-26.0, -7.0, 12.0, 30.0)):
            ang = math.radians(tang + side * -18.0)
            dx = math.sin(ang)
            dy = -math.cos(ang)
            t0 = Vector((foot_c.x + dx * 0.042, foot_c.y + dy * 0.048, 0.024))
            t1 = Vector((foot_c.x + dx * 0.088, foot_c.y + dy * 0.096, 0.018))
            add_part(
                create_lofted_limb(
                    f"Monkey_Toe_{tag}_{ti}",
                    rings=[(t0, 0.015, 0.013), (t1, 0.0125, 0.011)],
                    segments=10,
                    cap_end_scale=0.8,
                    col=col,
                    mat=mat_skin,
                ),
                leg_bone,
            )

    # 8. Plush Lateral S-Curved Tail Framing the Front Silhouette
    tail_rings = [
        (Vector((-0.01,  0.175, 0.258)), 0.046, 0.044),
        (Vector((-0.09,  0.245, 0.245)), 0.042, 0.040),
        (Vector((-0.20,  0.255, 0.295)), 0.038, 0.036),
        (Vector((-0.30,  0.195, 0.395)), 0.036, 0.034),
        (Vector((-0.35,  0.125, 0.515)), 0.034, 0.032),
        (Vector((-0.31,  0.075, 0.605)), 0.030, 0.029),
        (Vector((-0.23,  0.065, 0.595)), 0.026, 0.025),
        (Vector((-0.21,  0.075, 0.538)), 0.020, 0.020),
    ]
    tail = create_lofted_limb("Monkey_Tail", rings=tail_rings, segments=16, cap_end_scale=0.75, col=col, mat=mat_tail_fur)
    add_subsurf(tail, levels=1)
    set_part_bone_chain(tail, [(0.26, "Tail1"), (0.41, "Tail2"), (0.55, "Tail3")], axis="Z")
    parts.append(tail)

    # Join & bake crisp 1024px Albedo + Roughness + Tangent-Space Combed Fur Normal map!
    mesh_obj = join_meshes(parts, "Monkey_Mesh")
    bake_character_textures(mesh_obj, bake_dir, "monkey", albedo_size=1024, rough_size=512, samples=32, bake_normal=True)

    arm_obj = create_armature(
        "Monkey_Armature",
        bone_defs=[
            ("Root", (0.0, 0.0, 0.0), (0.0, 0.0, 0.24), None),
            ("Spine", (0.0, 0.08, 0.24), (0.0, -0.10, 0.52), "Root"),
            ("Head", (0.0, -0.11, 0.52), (0.0, -0.125, 0.88), "Spine"),
            ("Arm.L", (0.110, -0.055, 0.450), (0.155, -0.185, 0.145), "Spine"),
            ("Arm.R", (-0.110, -0.055, 0.450), (-0.166, -0.205, 0.192), "Spine"),
            ("Leg.L", (0.105, 0.088, 0.242), (0.155, -0.012, 0.02), "Root"),
            ("Leg.R", (-0.105, 0.088, 0.242), (-0.155, -0.012, 0.02), "Root"),
            ("Tail1", (-0.01, 0.175, 0.258), (-0.20, 0.255, 0.295), "Spine"),
            ("Tail2", (-0.20, 0.255, 0.295), (-0.35, 0.125, 0.515), "Tail1"),
            ("Tail3", (-0.35, 0.125, 0.515), (-0.21, 0.075, 0.538), "Tail2"),
        ],
        col=col,
    )
    bind_mesh_to_armature(mesh_obj, arm_obj)

    add_pose_action(
        arm_obj,
        "Idle",
        frame_end=48,
        keyframes={
            1: {"Spine": ((0, 0, 0.0), (0, 0, 0)), "Head": (None, (0, 0, 0)), "Tail1": (None, (0, 0, 0)), "Tail2": (None, (0, 0, 0)), "Tail3": (None, (0, 0, 0))},
            16: {"Spine": ((0, 0, 0.018), (3, 0, 0)), "Head": (None, (-3, 4, 6)), "Arm.L": (None, (-5, 0, 3)), "Arm.R": (None, (6, 0, -4)), "Tail1": (None, (4, 0, 10)), "Tail2": (None, (5, 0, 12)), "Tail3": (None, (6, 0, 8))},
            32: {"Spine": ((0, 0, 0.005), (-2, 0, 0)), "Head": (None, (2, -4, -6)), "Arm.L": (None, (4, 0, -2)), "Arm.R": (None, (-5, 0, 3)), "Tail1": (None, (-4, 0, -10)), "Tail2": (None, (-5, 0, -12)), "Tail3": (None, (-6, 0, -8))},
            48: {"Spine": ((0, 0, 0.0), (0, 0, 0)), "Head": (None, (0, 0, 0)), "Tail1": (None, (0, 0, 0)), "Tail2": (None, (0, 0, 0)), "Tail3": (None, (0, 0, 0))},
        },
    )

    add_pose_action(
        arm_obj,
        "Walk",
        frame_end=24,
        keyframes={
            1: {"Spine": ((0, 0, 0.0), (4, 0, 0)), "Arm.L": (None, (0, 0, 0)), "Arm.R": (None, (0, 0, 0)), "Leg.L": (None, (0, 0, 0)), "Leg.R": (None, (0, 0, 0)), "Tail1": (None, (0, 0, 0))},
            6: {"Spine": ((0, 0, 0.028), (6, -4, -5)), "Head": (None, (-5, 3, 5)), "Arm.L": (None, (-24, 0, 0)), "Arm.R": (None, (22, 0, 0)), "Leg.L": (None, (24, 0, 0)), "Leg.R": (None, (-24, 0, 0)), "Tail1": (None, (5, 0, 12)), "Tail2": (None, (6, 0, 10))},
            12: {"Spine": ((0, 0, 0.0), (4, 0, 0)), "Head": (None, (-2, 0, 0)), "Arm.L": (None, (0, 0, 0)), "Arm.R": (None, (0, 0, 0)), "Leg.L": (None, (0, 0, 0)), "Leg.R": (None, (0, 0, 0)), "Tail1": (None, (0, 0, 0)), "Tail2": (None, (0, 0, 0))},
            18: {"Spine": ((0, 0, 0.028), (6, 4, 5)), "Head": (None, (-5, -3, -5)), "Arm.L": (None, (22, 0, 0)), "Arm.R": (None, (-24, 0, 0)), "Leg.L": (None, (-24, 0, 0)), "Leg.R": (None, (24, 0, 0)), "Tail1": (None, (5, 0, -12)), "Tail2": (None, (6, 0, -10))},
            24: {"Spine": ((0, 0, 0.0), (4, 0, 0)), "Arm.L": (None, (0, 0, 0)), "Arm.R": (None, (0, 0, 0)), "Leg.L": (None, (0, 0, 0)), "Leg.R": (None, (0, 0, 0)), "Tail1": (None, (0, 0, 0))},
        },
    )

    add_pose_action(
        arm_obj,
        "Run",
        frame_end=16,
        keyframes={
            1: {"Spine": ((0, 0, 0.02), (12, 0, 0)), "Head": (None, (-10, 0, 0)), "Tail1": (None, (-12, 0, 0)), "Tail2": (None, (-10, 0, 0))},
            4: {"Spine": ((0, 0, 0.055), (16, -6, -8)), "Head": (None, (-14, 5, 6)), "Arm.L": (None, (-38, 0, -5)), "Arm.R": (None, (36, 0, 5)), "Leg.L": (None, (38, 0, 0)), "Leg.R": (None, (-34, 0, 0)), "Tail1": (None, (-16, 0, 14)), "Tail2": (None, (-12, 0, 14))},
            8: {"Spine": ((0, 0, 0.02), (12, 0, 0)), "Head": (None, (-10, 0, 0)), "Arm.L": (None, (0, 0, 0)), "Arm.R": (None, (0, 0, 0)), "Leg.L": (None, (0, 0, 0)), "Leg.R": (None, (0, 0, 0)), "Tail1": (None, (-12, 0, 0)), "Tail2": (None, (-10, 0, 0))},
            12: {"Spine": ((0, 0, 0.055), (16, 6, 8)), "Head": (None, (-14, -5, -6)), "Arm.L": (None, (36, 0, -5)), "Arm.R": (None, (-38, 0, 5)), "Leg.L": (None, (-34, 0, 0)), "Leg.R": (None, (38, 0, 0)), "Tail1": (None, (-16, 0, -14)), "Tail2": (None, (-12, 0, -14))},
            16: {"Spine": ((0, 0, 0.02), (12, 0, 0)), "Head": (None, (-10, 0, 0)), "Tail1": (None, (-12, 0, 0)), "Tail2": (None, (-10, 0, 0))},
        },
    )

    add_pose_action(
        arm_obj,
        "Action",
        frame_end=20,
        keyframes={
            1: {"Root": ((0, 0, 0.0), (0, 0, 0)), "Spine": ((0, 0, 0), (0, 0, 0)), "Arm.R": (None, (0, 0, 0)), "Tail1": (None, (0, 0, 0))},
            6: {"Root": ((0, 0, 0.09), (0, 0, -16)), "Spine": ((0, 0, 0.02), (-10, 0, -12)), "Head": (None, (4, 0, 18)), "Arm.R": (None, (-58, 0, -22)), "Arm.L": (None, (22, 0, 14)), "Tail1": (None, (18, 0, -20))},
            12: {"Root": ((0, 0, 0.03), (0, 0, 16)), "Spine": ((0, 0, 0.0), (14, 0, 16)), "Head": (None, (-8, 0, -16)), "Arm.R": (None, (50, 0, 18)), "Arm.L": (None, (-18, 0, -10)), "Tail1": (None, (-14, 0, 22))},
            20: {"Root": ((0, 0, 0.0), (0, 0, 0)), "Spine": ((0, 0, 0), (0, 0, 0)), "Head": (None, (0, 0, 0)), "Arm.R": (None, (0, 0, 0)), "Arm.L": (None, (0, 0, 0)), "Tail1": (None, (0, 0, 0))},
        },
    )

    export_glb(arm_obj, mesh_obj, export_path)
    return arm_obj, mesh_obj


def main() -> None:
    repo_root = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
    bake_dir = os.path.join(repo_root, "blender", "characters", "_bakes")
    glb_path = os.path.join(repo_root, "public", "models", "characters", "monkey.glb")
    preview_path = os.path.join(repo_root, "blender", "characters", "_previews", "monkey_closeup.png")
    os.makedirs(os.path.dirname(preview_path), exist_ok=True)

    clear_scene()
    build_monkey(bake_dir, glb_path)

    # Render crisp close-up beauty shot of Monkey's face & combed fur
    setup_studio_render(res_x=900, res_y=900, samples=34)
    add_camera_looking_at("CloseupCam", location=(-0.55, -2.05, 0.84), target=(-0.03, -0.04, 0.48), lens=62.0)
    bpy.context.scene.render.filepath = preview_path
    bpy.ops.render.render(write_still=True)
    print(f"Exported {glb_path} and rendered {preview_path}")


if __name__ == "__main__":
    main()
