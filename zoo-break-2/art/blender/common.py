"""Shared Blender 4.0 utilities for Option C storybook-stylized Zoo Break 2 characters.

Provides organic lofted-mesh builders, painterly Cycles-baked materials with warm
ambient-occlusion crevice shading, glossy twin-catchlight eyes, armature/NLA
helpers, and studio preview rendering.
"""

from __future__ import annotations

import hashlib
import math
import os
from typing import Callable, Dict, Iterable, List, Optional, Sequence, Tuple

import bpy
import numpy as np
import bmesh
from mathutils import Euler, Matrix, Vector

from bpy_compat import action_fcurves


# ---------------------------------------------------------------------------
# Scene lifecycle
# ---------------------------------------------------------------------------

def clear_scene() -> None:
    """Reset the Blender scene to an empty state."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    scene.render.fps = 30


def ensure_collection(name: str) -> bpy.types.Collection:
    if name in bpy.data.collections:
        return bpy.data.collections[name]
    col = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(col)
    return col


def link_object(obj: bpy.types.Object, col: Optional[bpy.types.Collection] = None) -> bpy.types.Object:
    target = col or bpy.context.scene.collection
    if obj.name not in target.objects:
        target.objects.link(obj)
    return obj


def set_smooth(obj: bpy.types.Object) -> None:
    if obj.type != "MESH" or not obj.data:
        return
    mesh = obj.data
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    mesh.update()


def apply_modifiers(obj: bpy.types.Object) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    for mod in list(obj.modifiers):
        if mod.type == "ARMATURE":
            continue
        try:
            bpy.ops.object.modifier_apply(modifier=mod.name)
        except RuntimeError:
            pass


def add_subsurf(obj: bpy.types.Object, levels: int = 2, render_levels: Optional[int] = None) -> bpy.types.Modifier:
    mod = obj.modifiers.new(name="Subsurf", type="SUBSURF")
    mod.levels = levels
    mod.render_levels = render_levels if render_levels is not None else levels
    mod.subdivision_type = "CATMULL_CLARK"
    set_smooth(obj)
    return mod


# ---------------------------------------------------------------------------
# Organic procedural mesh primitives (lofted profiles, sculpted ellipsoids)
# ---------------------------------------------------------------------------

def _frame_from_tangent(tangent: Vector, up_hint: Vector = Vector((0.0, 0.0, 1.0))) -> Tuple[Vector, Vector]:
    t = tangent.normalized()
    if abs(t.dot(up_hint)) > 0.96:
        up_hint = Vector((0.0, 1.0, 0.0))
    right = t.cross(up_hint).normalized()
    up = right.cross(t).normalized()
    return right, up


def create_lofted_limb(
    name: str,
    rings: Sequence[Tuple[Vector, float, float]],
    segments: int = 16,
    cap_start: bool = True,
    cap_end: bool = True,
    col: Optional[bpy.types.Collection] = None,
    mat: Optional[bpy.types.Material] = None,
    up_hint: Vector = Vector((0.0, 0.0, 1.0)),
    ring_deform: Optional[Callable[[int, float, Vector, Vector, Vector], Vector]] = None,
    cap_start_scale: float = 1.0,
    cap_end_scale: float = 1.0,
) -> bpy.types.Object:
    """Create a smooth organic lofted tube from a list of (center, rx, ry) rings.

    `rx` scales along the local `right` axis; `ry` scales along the local `up` axis.
    When `cap_start`/`cap_end` is True, adds rounded dome caps for clean Catmull-Clark
    subdivision without pinching. Set `cap_end_scale` small (e.g. 0.15) for flat-tangent
    spherical crowns.
    """
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()

    pts = [Vector(r[0]) for r in rings]
    rxs = [float(r[1]) for r in rings]
    rys = [float(r[2]) for r in rings]
    n = len(pts)
    assert n >= 2, "Need at least 2 rings to loft"

    # Compute smooth parallel-transport frames along the spine
    tangents: List[Vector] = []
    for i in range(n):
        if i == 0:
            t = pts[1] - pts[0]
        elif i == n - 1:
            t = pts[-1] - pts[-2]
        else:
            t = pts[i + 1] - pts[i - 1]
        if t.length < 1e-6:
            t = Vector((0.0, 0.0, 1.0))
        tangents.append(t.normalized())

    rights: List[Vector] = []
    ups: List[Vector] = []
    r0, u0 = _frame_from_tangent(tangents[0], up_hint)
    rights.append(r0)
    ups.append(u0)
    for i in range(1, n):
        t_prev = tangents[i - 1]
        t_cur = tangents[i]
        rot = t_prev.rotation_difference(t_cur)
        r_cur = (rot @ rights[-1]).normalized()
        u_cur = r_cur.cross(t_cur).normalized()
        r_cur = t_cur.cross(u_cur).normalized()
        rights.append(r_cur)
        ups.append(u_cur)

    all_rings: List[List[bmesh.types.BMVert]] = []

    def add_ring(center: Vector, right: Vector, up: Vector, rx: float, ry: float, ring_idx: int) -> List[bmesh.types.BMVert]:
        verts = []
        for s in range(segments):
            ang = 2.0 * math.pi * s / segments
            ca = math.cos(ang)
            sa = math.sin(ang)
            pos = center + right * (ca * rx) + up * (sa * ry)
            if ring_deform is not None:
                pos = ring_deform(ring_idx, ang, pos, right, up)
            verts.append(bm.verts.new(pos))
        return verts

    if cap_start:
        c_dir = -tangents[0]
        mid_r = min(rxs[0], rys[0]) * cap_start_scale
        all_rings.append(add_ring(pts[0] + c_dir * (mid_r * 0.42), rights[0], ups[0], rxs[0] * 0.56, rys[0] * 0.56, -1))

    for i in range(n):
        all_rings.append(add_ring(pts[i], rights[i], ups[i], rxs[i], rys[i], i))

    if cap_end:
        c_dir = tangents[-1]
        mid_r = min(rxs[-1], rys[-1]) * cap_end_scale
        all_rings.append(add_ring(pts[-1] + c_dir * (mid_r * 0.42), rights[-1], ups[-1], rxs[-1] * 0.56, rys[-1] * 0.56, n))

    # Connect adjacent rings with quads
    for i in range(len(all_rings) - 1):
        ra = all_rings[i]
        rb = all_rings[i + 1]
        for s in range(segments):
            s_next = (s + 1) % segments
            bm.faces.new((ra[s], ra[s_next], rb[s_next], rb[s]))

    # Close rounded dome poles with triangle/quad fans
    if cap_start:
        c_dir = -tangents[0]
        mid_r = min(rxs[0], rys[0]) * cap_start_scale
        pole = bm.verts.new(pts[0] + c_dir * (mid_r * 0.65))
        first = all_rings[0]
        for s in range(segments):
            s_next = (s + 1) % segments
            bm.faces.new((pole, first[s_next], first[s]))

    if cap_end:
        c_dir = tangents[-1]
        mid_r = min(rxs[-1], rys[-1]) * cap_end_scale
        pole = bm.verts.new(pts[-1] + c_dir * (mid_r * 0.65))
        last = all_rings[-1]
        for s in range(segments):
            s_next = (s + 1) % segments
            bm.faces.new((last[s], last[s_next], pole))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    link_object(obj, col)
    set_smooth(obj)
    if mat:
        obj.data.materials.append(mat)
    return obj


def create_sculpted_ellipsoid(
    name: str,
    location: Tuple[float, float, float] = (0.0, 0.0, 0.0),
    radii: Tuple[float, float, float] = (0.2, 0.2, 0.2),
    rotation: Tuple[float, float, float] = (0.0, 0.0, 0.0),
    u_segments: int = 24,
    v_rings: int = 16,
    deform: Optional[Callable[[Vector], Vector]] = None,
    col: Optional[bpy.types.Collection] = None,
    mat: Optional[bpy.types.Material] = None,
) -> bpy.types.Object:
    """Create a UV sphere scaled to `radii` and shaped in local space by `deform(p)`."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=u_segments, v_segments=v_rings, radius=1.0)

    rx, ry, rz = radii
    for v in bm.verts:
        p = Vector((v.co.x * rx, v.co.y * ry, v.co.z * rz))
        if deform is not None:
            p = deform(p)
        v.co = p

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


def create_rounded_box(
    name: str,
    location: Tuple[float, float, float],
    size: Tuple[float, float, float],
    rotation: Tuple[float, float, float] = (0.0, 0.0, 0.0),
    bevel_width: float = 0.015,
    bevel_segments: int = 3,
    col: Optional[bpy.types.Collection] = None,
    mat: Optional[bpy.types.Material] = None,
) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    sx, sy, sz = size
    for v in bm.verts:
        v.co.x *= sx
        v.co.y *= sy
        v.co.z *= sz
    if bevel_width > 0:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=bevel_width,
            segments=bevel_segments,
            profile=0.5,
            affect="EDGES",
            clamp_overlap=True,
        )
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


def create_cylinder(
    name: str,
    location: Tuple[float, float, float],
    radius1: float,
    radius2: float,
    depth: float,
    rotation: Tuple[float, float, float] = (0.0, 0.0, 0.0),
    vertices: int = 20,
    bevel_ends: float = 0.0,
    col: Optional[bpy.types.Collection] = None,
    mat: Optional[bpy.types.Material] = None,
) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=vertices,
        radius1=radius1,
        radius2=radius2,
        depth=depth,
    )
    if bevel_ends > 0:
        cap_edges = [e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-4]
        if cap_edges:
            bmesh.ops.bevel(
                bm,
                geom=cap_edges,
                offset=bevel_ends,
                segments=2,
                profile=0.5,
                affect="EDGES",
                clamp_overlap=True,
            )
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


# ---------------------------------------------------------------------------
# Storybook Option C Materials (Cycles-bakeable painterly shaders)
# ---------------------------------------------------------------------------

def srgb_to_linear(c: Tuple[float, float, float]) -> Tuple[float, float, float, float]:
    def conv(v: float) -> float:
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return (conv(c[0]), conv(c[1]), conv(c[2]), 1.0)


def hex_to_linear(hex_str: str) -> Tuple[float, float, float, float]:
    h = hex_str.lstrip("#")
    r = int(h[0:2], 16) / 255.0
    g = int(h[2:4], 16) / 255.0
    b = int(h[4:6], 16) / 255.0
    return srgb_to_linear((r, g, b))


def make_storybook_material(
    name: str,
    base_hex: str,
    shadow_hex: Optional[str] = None,
    highlight_hex: Optional[str] = None,
    roughness: float = 0.84,
    metallic: float = 0.0,
    coat_weight: float = 0.0,
    coat_roughness: float = 0.15,
    noise_scale: float = 18.0,
    noise_strength: float = 0.14,
    ao_distance: float = 0.24,
    ao_strength: float = 0.56,
    grad_z_range: Tuple[float, float] = (0.0, 1.0),
    grad_strength: float = 0.14,
    bump_strength: float = 0.04,
) -> bpy.types.Material:
    """Create a rich, warm Option C hand-painted stylized PBR material.

    Centers brushstroke tonal variation around `base_hex` (so colors never wash
    out), adds a hemisphere top-vs-underside normal tint for hand-painted form,
    and blends smooth high-sample warm sepia Ambient Occlusion in crevices.
    """
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat_weight
        bsdf.inputs["Coat Roughness"].default_value = coat_roughness
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.32 if roughness > 0.72 else 0.45

    base_col = hex_to_linear(base_hex)
    if shadow_hex:
        shad_col = hex_to_linear(shadow_hex)
    else:
        shad_col = (
            base_col[0] * 0.44 + 0.015,
            base_col[1] * 0.35 + 0.008,
            base_col[2] * 0.28 + 0.004,
            1.0,
        )
    if highlight_hex:
        high_col = hex_to_linear(highlight_hex)
    else:
        high_col = (
            min(1.0, base_col[0] * 1.15 + 0.025),
            min(1.0, base_col[1] * 1.12 + 0.015),
            min(1.0, base_col[2] * 1.04 + 0.006),
            1.0,
        )

    # Mid-warm dark variant for centered brushstroke noise (prevents pastel washout!)
    stroke_dark = (
        base_col[0] * 0.84,
        base_col[1] * 0.80,
        base_col[2] * 0.76,
        1.0,
    )

    # 1. Centered painterly brushstroke tonal noise
    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (1.0, 1.0, 1.8)
    nt.links.new(tex_coord.outputs["Object"], mapping.inputs["Vector"])

    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = noise_scale
    noise.inputs["Detail"].default_value = 5.0
    noise.inputs["Roughness"].default_value = 0.62
    nt.links.new(mapping.outputs["Vector"], noise.inputs["Vector"])

    stroke_ramp = nt.nodes.new("ShaderNodeValToRGB")
    stroke_ramp.color_ramp.elements[0].position = 0.25
    stroke_ramp.color_ramp.elements[0].color = stroke_dark
    e_mid = stroke_ramp.color_ramp.elements.new(0.50)
    e_mid.color = base_col
    stroke_ramp.color_ramp.elements[2].position = 0.78
    stroke_ramp.color_ramp.elements[2].color = high_col
    nt.links.new(noise.outputs["Fac"], stroke_ramp.inputs["Fac"])

    mix_noise = nt.nodes.new("ShaderNodeMix")
    mix_noise.data_type = "RGBA"
    mix_noise.inputs["Factor"].default_value = min(1.0, noise_strength * 2.4)
    mix_noise.inputs["A"].default_value = base_col
    nt.links.new(stroke_ramp.outputs["Color"], mix_noise.inputs["B"])

    # 2. Hemisphere normal tint (warm sunlit top normals, rich warm underside shading)
    geom = nt.nodes.new("ShaderNodeNewGeometry")
    sep_n = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(geom.outputs["Normal"], sep_n.inputs["Vector"])

    top_fac = nt.nodes.new("ShaderNodeMapRange")
    top_fac.clamp = True
    top_fac.inputs["From Min"].default_value = 0.15
    top_fac.inputs["From Max"].default_value = 0.95
    top_fac.inputs["To Min"].default_value = 0.0
    top_fac.inputs["To Max"].default_value = grad_strength
    nt.links.new(sep_n.outputs["Z"], top_fac.inputs["Value"])

    mix_top = nt.nodes.new("ShaderNodeMix")
    mix_top.data_type = "RGBA"
    mix_top.inputs["B"].default_value = high_col
    nt.links.new(mix_noise.outputs["Result"], mix_top.inputs["A"])
    nt.links.new(top_fac.outputs["Result"], mix_top.inputs["Factor"])

    bot_fac = nt.nodes.new("ShaderNodeMapRange")
    bot_fac.clamp = True
    bot_fac.inputs["From Min"].default_value = -0.15
    bot_fac.inputs["From Max"].default_value = -0.95
    bot_fac.inputs["To Min"].default_value = 0.0
    bot_fac.inputs["To Max"].default_value = grad_strength * 1.15
    nt.links.new(sep_n.outputs["Z"], bot_fac.inputs["Value"])

    mix_bot = nt.nodes.new("ShaderNodeMix")
    mix_bot.data_type = "RGBA"
    mix_bot.inputs["B"].default_value = shad_col
    nt.links.new(mix_top.outputs["Result"], mix_bot.inputs["A"])
    nt.links.new(bot_fac.outputs["Result"], mix_bot.inputs["Factor"])

    # 3. Clean high-sample warm Cycles Ambient Occlusion in crevices
    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 32
    ao.inputs["Distance"].default_value = ao_distance

    ao_ramp = nt.nodes.new("ShaderNodeValToRGB")
    ao_ramp.color_ramp.elements[0].position = 0.24
    ao_ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    ao_ramp.color_ramp.elements[1].position = 0.90
    ao_ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(ao.outputs["AO"], ao_ramp.inputs["Fac"])

    ao_inv = nt.nodes.new("ShaderNodeMath")
    ao_inv.operation = "SUBTRACT"
    ao_inv.inputs[0].default_value = 1.0
    nt.links.new(ao_ramp.outputs["Color"], ao_inv.inputs[1])

    ao_scale = nt.nodes.new("ShaderNodeMath")
    ao_scale.operation = "MULTIPLY"
    ao_scale.inputs[1].default_value = ao_strength
    nt.links.new(ao_inv.outputs["Value"], ao_scale.inputs[0])

    mix_ao = nt.nodes.new("ShaderNodeMix")
    mix_ao.data_type = "RGBA"
    mix_ao.inputs["B"].default_value = shad_col
    nt.links.new(mix_bot.outputs["Result"], mix_ao.inputs["A"])
    nt.links.new(ao_scale.outputs["Value"], mix_ao.inputs["Factor"])

    nt.links.new(mix_ao.outputs["Result"], bsdf.inputs["Base Color"])

    if bump_strength > 0.001:
        bump = nt.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = bump_strength
        bump.inputs["Distance"].default_value = 0.008
        nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_glossy_eye_material(
    name: str,
    color_hex: str = "#1A120E",
    roughness: float = 0.04,
    emission_hex: Optional[str] = None,
    emission_strength: float = 0.0,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = hex_to_linear(color_hex)
    bsdf.inputs["Roughness"].default_value = roughness
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 1.0
        bsdf.inputs["Coat Roughness"].default_value = 0.02
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.85
    if emission_hex and emission_strength > 0:
        bsdf.inputs["Emission Color"].default_value = hex_to_linear(emission_hex)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def add_storybook_eye(
    prefix: str,
    center: Tuple[float, float, float],
    radius: float,
    iris_hex: str = "#4D2812",
    pupil_hex: str = "#120A07",
    sclera_hex: str = "#FBF7EF",
    lid_hex: str = "#2A1810",
    yaw_deg: float = 0.0,
    pitch_deg: float = 0.0,
    col: Optional[bpy.types.Collection] = None,
    with_iris_ring: bool = True,
    with_upper_lid: bool = True,
) -> List[bpy.types.Object]:
    """Build a warm, expressive Option C storybook eye facing -Y (forward).

    Uses a generous iris-to-sclera ratio (preventing wide-eyed staring), glossy
    dark pupil, twin specular catchlights, and a delicate dark upper lash rim.
    """
    parts: List[bpy.types.Object] = []
    c = Vector(center)
    rot_m = Euler((math.radians(pitch_deg), 0.0, math.radians(yaw_deg)), "XYZ").to_matrix()

    def place(local_off: Vector) -> Vector:
        return c + (rot_m @ local_off)

    mat_sclera = make_glossy_eye_material(f"{prefix}_ScleraMat", sclera_hex, roughness=0.14)
    mat_iris = make_glossy_eye_material(f"{prefix}_IrisMat", iris_hex, roughness=0.05)
    mat_pupil = make_glossy_eye_material(f"{prefix}_PupilMat", pupil_hex, roughness=0.03)
    mat_catch = make_glossy_eye_material(
        f"{prefix}_CatchMat", "#FFFFFF", roughness=0.02, emission_hex="#FFFFFF", emission_strength=0.50
    )
    mat_lid = make_storybook_material(f"{prefix}_LidMat", lid_hex, roughness=0.58, ao_strength=0.25, bump_strength=0.0)

    # Sclera base (slightly taller cozy oval)
    sclera = create_sculpted_ellipsoid(
        f"{prefix}_Sclera",
        location=tuple(c),
        radii=(radius * 0.94, radius * 0.70, radius * 1.08),
        rotation=(math.radians(pitch_deg), 0.0, math.radians(yaw_deg)),
        u_segments=20,
        v_rings=14,
        col=col,
        mat=mat_sclera,
    )
    parts.append(sclera)

    # Generous warm iris (leaves only a crisp narrow sclera crescent at sides/bottom)
    if with_iris_ring:
        iris = create_sculpted_ellipsoid(
            f"{prefix}_Iris",
            location=tuple(place(Vector((0.0, -radius * 0.24, -radius * 0.02)))),
            radii=(radius * 0.84, radius * 0.56, radius * 0.96),
            rotation=(math.radians(pitch_deg), 0.0, math.radians(yaw_deg)),
            u_segments=20,
            v_rings=12,
            col=col,
            mat=mat_iris,
        )
        parts.append(iris)

    pupil = create_sculpted_ellipsoid(
        f"{prefix}_Pupil",
        location=tuple(place(Vector((0.0, -radius * 0.36, -radius * 0.01)))),
        radii=(radius * 0.66 if with_iris_ring else radius * 0.82, radius * 0.48, radius * 0.76 if with_iris_ring else radius * 0.94),
        rotation=(math.radians(pitch_deg), 0.0, math.radians(yaw_deg)),
        u_segments=18,
        v_rings=12,
        col=col,
        mat=mat_pupil,
    )
    parts.append(pupil)

    # Primary upper-left catchlight
    c1 = create_sculpted_ellipsoid(
        f"{prefix}_Catch1",
        location=tuple(place(Vector((-radius * 0.26, -radius * 0.78, radius * 0.30)))),
        radii=(radius * 0.24, radius * 0.14, radius * 0.26),
        rotation=(math.radians(pitch_deg), 0.0, math.radians(yaw_deg)),
        u_segments=12,
        v_rings=8,
        col=col,
        mat=mat_catch,
    )
    parts.append(c1)

    # Secondary lower-right sparkle catchlight
    c2 = create_sculpted_ellipsoid(
        f"{prefix}_Catch2",
        location=tuple(place(Vector((radius * 0.24, -radius * 0.76, -radius * 0.26)))),
        radii=(radius * 0.11, radius * 0.08, radius * 0.11),
        rotation=(math.radians(pitch_deg), 0.0, math.radians(yaw_deg)),
        u_segments=10,
        v_rings=6,
        col=col,
        mat=mat_catch,
    )
    parts.append(c2)

    # Delicate sculpted dark-umber upper eyelid/lash arc hugging the top of the eye
    if with_upper_lid:
        lid_rings = []
        for k in range(7):
            u = (k / 6.0) * 2.0 - 1.0  # -1..1
            ang = u * math.radians(68.0)
            lx = math.sin(ang) * radius * 0.96
            lz = math.cos(ang) * radius * 1.08 + radius * 0.04
            ly = -math.cos(ang) * radius * 0.56 - radius * 0.08
            thick = radius * (0.14 if abs(u) < 0.65 else 0.08)
            lid_rings.append((place(Vector((lx, ly, lz))), thick, thick * 0.75))
        lid = create_lofted_limb(f"{prefix}_UpperLid", rings=lid_rings, segments=8, col=col, mat=mat_lid)
        parts.append(lid)

    return parts


# ---------------------------------------------------------------------------
# Baking Cycles painterly shaders + AO into clean UV texture maps for glTF
# ---------------------------------------------------------------------------

def join_meshes(objects: Sequence[bpy.types.Object], name: str) -> bpy.types.Object:
    """Apply non-armature modifiers and join a list of mesh objects into one."""
    valid = [o for o in objects if o and o.type == "MESH"]
    assert valid, "No mesh objects to join"
    for obj in valid:
        apply_modifiers(obj)
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

    bpy.ops.object.select_all(action="DESELECT")
    for obj in valid:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = valid[0]
    bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active
    joined.name = name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    set_smooth(joined)
    return joined


def smart_uv_unwrap(obj: bpy.types.Object, island_margin: float = 0.015) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    if not obj.data.uv_layers:
        obj.data.uv_layers.new(name="UVMap")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=island_margin)
    bpy.ops.object.mode_set(mode="OBJECT")


def bake_character_textures(
    obj: bpy.types.Object,
    output_dir: str,
    prefix: str,
    albedo_size: int = 1024,
    rough_size: int = 512,
    samples: int = 44,
    bake_normal: bool = False,
    normal_strength: float = 0.55,
    normal_size: Optional[int] = None,
) -> bpy.types.Material:
    """Bake multi-material Cycles painterly shading + AO onto a single UV-mapped PBR material.

    Produces `<prefix>_albedo.png`, `<prefix>_roughness.png`, and optionally
    `<prefix>_normal.png`, packs them into the Blender file so glTF export embeds
    them directly, and assigns a single clean `Principled BSDF` material to `obj`.
    """
    os.makedirs(output_dir, exist_ok=True)
    smart_uv_unwrap(obj, island_margin=0.012)

    scene = bpy.context.scene
    prev_engine = scene.render.engine
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.02
    scene.cycles.use_denoising = False
    scene.cycles.bake_type = "DIFFUSE"

    img_albedo = bpy.data.images.new(f"{prefix}_albedo", width=albedo_size, height=albedo_size, alpha=False)
    img_albedo.colorspace_settings.name = "sRGB"
    img_rough = bpy.data.images.new(f"{prefix}_roughness", width=rough_size, height=rough_size, alpha=False)
    img_rough.colorspace_settings.name = "Non-Color"
    img_norm = None
    if bake_normal:
        img_norm = bpy.data.images.new(f"{prefix}_normal", width=normal_size or albedo_size, height=normal_size or albedo_size, alpha=False)
        img_norm.colorspace_settings.name = "Non-Color"

    # Inject active Image Texture target node into every material on the mesh
    target_nodes: List[Tuple[bpy.types.NodeTree, bpy.types.Node]] = []
    for slot in obj.material_slots:
        mat = slot.material
        if not mat or not mat.use_nodes:
            continue
        nt = mat.node_tree
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img_albedo
        for n in nt.nodes:
            n.select = False
        tex.select = True
        nt.nodes.active = tex
        target_nodes.append((nt, tex))

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj

    # ZB2_KEEP_PICTURES=1: when only the shapes' notes changed, not colours, last time's pictures will do, if they were painted for
    # this very layout (now and then Blender lays the same model out differently)
    at = np.empty(len(obj.data.loops) * 2, np.float32)
    obj.data.uv_layers.active.data.foreach_get("uv", at)
    layout = hashlib.sha256(np.round(at * 500).astype(np.int32).tobytes()).hexdigest()
    layout_file = os.path.join(output_dir, f"{prefix}_layout.txt")
    images = [i for i in (img_albedo, img_rough, img_norm) if i]
    paths = [os.path.join(output_dir, f"{i.name}.png") for i in images]
    keep = os.environ.get("ZB2_KEEP_PICTURES") and all(os.path.exists(p) for p in (*paths, layout_file)) and open(layout_file).read() == layout
    with open(layout_file, "w") as f:
        f.write(layout)
    if keep:
        for i, p in zip(images, paths):
            i.source, i.filepath_raw, i.file_format = "FILE", p, "PNG"
            i.reload()
            i.pack()

    if not keep:
        # Bake Diffuse Color (includes procedural AO, gradients, brush strokes, painted smile)
        scene.render.bake.use_pass_direct = False
        scene.render.bake.use_pass_indirect = False
        scene.render.bake.use_pass_color = True
        scene.render.bake.margin = 6
        bpy.ops.object.bake(type="DIFFUSE")

        albedo_path = os.path.join(output_dir, f"{prefix}_albedo.png")
        img_albedo.filepath_raw = albedo_path
        img_albedo.file_format = "PNG"
        img_albedo.save()
        img_albedo.pack()

        # Bake Roughness (deterministic — only needs 2 samples for antialiasing!)
        scene.cycles.samples = 2
        scene.cycles.use_adaptive_sampling = False
        for nt, tex in target_nodes:
            tex.image = img_rough
            nt.nodes.active = tex
        bpy.ops.object.bake(type="ROUGHNESS")

        rough_path = os.path.join(output_dir, f"{prefix}_roughness.png")
        img_rough.filepath_raw = rough_path
        img_rough.file_format = "PNG"
        img_rough.save()
        img_rough.pack()

        # Optional Tangent-Space Normal bake for plush combed fur micro-relief (deterministic — 2 samples!)
        if bake_normal and img_norm is not None:
            scene.cycles.samples = 2
            for nt, tex in target_nodes:
                tex.image = img_norm
                nt.nodes.active = tex
            scene.render.bake.normal_space = "TANGENT"
            bpy.ops.object.bake(type="NORMAL")
            norm_path = os.path.join(output_dir, f"{prefix}_normal.png")
            img_norm.filepath_raw = norm_path
            img_norm.file_format = "PNG"
            img_norm.save()
            img_norm.pack()

    # Clean up temporary bake nodes
    for nt, tex in target_nodes:
        nt.nodes.remove(tex)

    # Create final clean single-draw-call glTF-ready PBR material
    baked_mat = bpy.data.materials.new(name=f"{prefix}_BakedMat")
    baked_mat.use_nodes = True
    nt = baked_mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Metallic"].default_value = 0.0
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.36

    tex_col = nt.nodes.new("ShaderNodeTexImage")
    tex_col.image = img_albedo
    nt.links.new(tex_col.outputs["Color"], bsdf.inputs["Base Color"])

    tex_r = nt.nodes.new("ShaderNodeTexImage")
    tex_r.image = img_rough
    nt.links.new(tex_r.outputs["Color"], bsdf.inputs["Roughness"])

    if bake_normal and img_norm is not None:
        tex_n = nt.nodes.new("ShaderNodeTexImage")
        tex_n.image = img_norm
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = normal_strength
        nt.links.new(tex_n.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    obj.data.materials.clear()
    obj.data.materials.append(baked_mat)
    scene.render.engine = prev_engine
    return baked_mat


# ---------------------------------------------------------------------------
# Rigging & Animation Helpers
# ---------------------------------------------------------------------------

def create_armature(
    name: str,
    bone_defs: Sequence[Tuple[str, Tuple[float, float, float], Tuple[float, float, float], Optional[str]]],
    col: Optional[bpy.types.Collection] = None,
) -> bpy.types.Object:
    """Create an Armature object from `(bone_name, head, tail, parent_name)` tuples."""
    arm_data = bpy.data.armatures.new(f"{name}_Data")
    arm_obj = bpy.data.objects.new(name, arm_data)
    link_object(arm_obj, col)

    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")

    edit_bones: Dict[str, bpy.types.EditBone] = {}
    for bname, head, tail, parent_name in bone_defs:
        eb = arm_data.edit_bones.new(bname)
        eb.head = Vector(head)
        eb.tail = Vector(tail)
        if parent_name and parent_name in edit_bones:
            eb.parent = edit_bones[parent_name]
            eb.use_connect = False
        edit_bones[bname] = eb

    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj


def set_part_bone(obj: bpy.types.Object, bone_name: str, weight: float = 1.0) -> None:
    """Assign 100% vertex group membership to a single part BEFORE joining meshes.

    Blender preserves vertex groups across `bpy.ops.object.join()`, eliminating
    spatial-cut weight glitches (such as fingers or helmet brims binding to the
    wrong bone).
    """
    vg = obj.vertex_groups.get(bone_name) or obj.vertex_groups.new(name=bone_name)
    idxs = [v.index for v in obj.data.vertices]
    if idxs:
        vg.add(idxs, weight, "REPLACE")


def set_part_bone_gradient(
    obj: bpy.types.Object,
    bone_low: str,
    bone_high: str,
    axis: str,
    v_low: float,
    v_high: float,
) -> None:
    """Assign a smooth world-space linear blend between two bones on one mesh part."""
    vg_lo = obj.vertex_groups.get(bone_low) or obj.vertex_groups.new(name=bone_low)
    vg_hi = obj.vertex_groups.get(bone_high) or obj.vertex_groups.new(name=bone_high)
    mat_w = obj.matrix_world
    ax_idx = {"X": 0, "Y": 1, "Z": 2}[axis.upper()]
    span = max(1e-5, v_high - v_low)
    for v in obj.data.vertices:
        val = (mat_w @ v.co)[ax_idx]
        t = max(0.0, min(1.0, (val - v_low) / span))
        if 1.0 - t > 1e-4:
            vg_lo.add([v.index], 1.0 - t, "REPLACE")
        if t > 1e-4:
            vg_hi.add([v.index], t, "REPLACE")


def set_part_bone_chain(
    obj: bpy.types.Object,
    stops: Sequence[Tuple[float, str]],
    axis: str = "Y",
) -> None:
    """Blend a chain of bones smoothly along a world axis (ideal for tails/spines)."""
    vgs = {bn: (obj.vertex_groups.get(bn) or obj.vertex_groups.new(name=bn)) for _, bn in stops}
    mat_w = obj.matrix_world
    ax_idx = {"X": 0, "Y": 1, "Z": 2}[axis.upper()]
    for v in obj.data.vertices:
        val = (mat_w @ v.co)[ax_idx]
        if val <= stops[0][0]:
            vgs[stops[0][1]].add([v.index], 1.0, "REPLACE")
            continue
        if val >= stops[-1][0]:
            vgs[stops[-1][1]].add([v.index], 1.0, "REPLACE")
            continue
        for i in range(len(stops) - 1):
            a_v, a_b = stops[i]
            b_v, b_b = stops[i + 1]
            if a_v <= val <= b_v:
                t = (val - a_v) / max(1e-5, b_v - a_v)
                if 1.0 - t > 1e-4:
                    vgs[a_b].add([v.index], 1.0 - t, "REPLACE")
                if t > 1e-4:
                    vgs[b_b].add([v.index], t, "REPLACE")
                break


def bind_mesh_to_armature(mesh_obj: bpy.types.Object, arm_obj: bpy.types.Object) -> None:
    """Parent a mesh with pre-assigned per-part vertex groups to an Armature."""
    mesh_obj.parent = arm_obj
    mod = mesh_obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = arm_obj


def assign_smooth_bone_weights(
    mesh_obj: bpy.types.Object,
    arm_obj: bpy.types.Object,
    bone_rules: Callable[[Vector, str], float],
) -> None:
    """Assign clean, glitch-free normalized vertex weights per vertex using an explicit weight rule."""
    mesh_obj.parent = arm_obj
    mod = mesh_obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = arm_obj

    bone_names = [b.name for b in arm_obj.data.bones]
    vgroups = {bn: mesh_obj.vertex_groups.new(name=bn) for bn in bone_names}

    for v in mesh_obj.data.vertices:
        p = v.co
        weights: Dict[str, float] = {}
        total = 0.0
        for bn in bone_names:
            w = max(0.0, float(bone_rules(p, bn)))
            if w > 1e-4:
                weights[bn] = w
                total += w
        if total <= 1e-5:
            vgroups[bone_names[0]].add([v.index], 1.0, "REPLACE")
        else:
            for bn, w in weights.items():
                vgroups[bn].add([v.index], w / total, "REPLACE")


def add_pose_action(
    arm_obj: bpy.types.Object,
    action_name: str,
    frame_end: int,
    keyframes: Dict[int, Dict[str, Tuple[Optional[Tuple[float, float, float]], Optional[Tuple[float, float, float]]]]],
) -> bpy.types.Action:
    """Create a named animation Action and push it to an NLA track for glTF export.

    `keyframes` maps `frame -> { bone_name: (location_offset_or_None, rotation_deg_xyz_or_None) }`.
    """
    action = bpy.data.actions.new(name=action_name)
    action.use_fake_user = True
    if not arm_obj.animation_data:
        arm_obj.animation_data_create()
    arm_obj.animation_data.action = action

    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")

    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"
        pb.location = Vector((0.0, 0.0, 0.0))
        pb.rotation_euler = Euler((0.0, 0.0, 0.0), "XYZ")

    for frame, bone_map in sorted(keyframes.items()):
        bpy.context.scene.frame_set(frame)
        for pb in arm_obj.pose.bones:
            pb.location = Vector((0.0, 0.0, 0.0))
            pb.rotation_euler = Euler((0.0, 0.0, 0.0), "XYZ")
        for bname, (loc, rot_deg) in bone_map.items():
            pb = arm_obj.pose.bones.get(bname)
            if not pb:
                continue
            if loc is not None:
                pb.location = Vector(loc)
                pb.keyframe_insert(data_path="location", frame=frame)
            if rot_deg is not None:
                pb.rotation_euler = Euler(
                    (math.radians(rot_deg[0]), math.radians(rot_deg[1]), math.radians(rot_deg[2])),
                    "XYZ",
                )
                pb.keyframe_insert(data_path="rotation_euler", frame=frame)

    # Smooth interpolation on all F-curves
    for fc in action_fcurves(action):
        for kp in fc.keyframe_points:
            kp.interpolation = "BEZIER"
            kp.handle_left_type = "AUTO_CLAMPED"
            kp.handle_right_type = "AUTO_CLAMPED"

    # Reset pose to rest
    for pb in arm_obj.pose.bones:
        pb.location = Vector((0.0, 0.0, 0.0))
        pb.rotation_euler = Euler((0.0, 0.0, 0.0), "XYZ")
    bpy.ops.object.mode_set(mode="OBJECT")

    # Push to NLA track so glTF exports all clips cleanly; mute non-Idle tracks for clean single-pose previews
    track = arm_obj.animation_data.nla_tracks.new()
    track.name = action_name
    strip = track.strips.new(action_name, start=1, action=action)
    strip.frame_end = frame_end
    arm_obj.animation_data.action = None
    return action


def export_glb(arm_obj: bpy.types.Object, mesh_obj: bpy.types.Object, filepath: str) -> None:
    os.makedirs(os.path.dirname(filepath), exist_ok=True)
    # Ensure all NLA tracks are unmuted during glTF export so every clip is exported
    if arm_obj.animation_data:
        for tr in arm_obj.animation_data.nla_tracks:
            tr.mute = False
    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format="GLB",
        use_selection=True,
        export_apply=False,
        export_animations=True,
        export_nla_strips=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_yup=True,
    )
    # For local preview rendering after export, show clean Idle pose only
    if arm_obj.animation_data:
        for tr in arm_obj.animation_data.nla_tracks:
            tr.mute = tr.name != "Idle"
    bpy.context.scene.frame_set(1)


# ---------------------------------------------------------------------------
# Studio Lighting & Preview Rendering (Warm Storybook Backdrop)
# ---------------------------------------------------------------------------

def setup_studio_render(
    res_x: int = 1280,
    res_y: int = 720,
    samples: int = 40,
    bg_hex: str = "#F6EEDC",
) -> None:
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    try:
        scene.cycles.denoiser = "OPENIMAGEDENOISE"
    except Exception:
        scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 3

    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"

    transforms = [i.identifier for i in scene.view_settings.bl_rna.properties["view_transform"].enum_items]
    scene.view_settings.view_transform = "AgX" if "AgX" in transforms else "Filmic"
    looks = [i.identifier for i in scene.view_settings.bl_rna.properties["look"].enum_items]
    for pref in ("AgX - Medium High Contrast", "AgX - Punchy", "Medium High Contrast"):
        if pref in looks:
            scene.view_settings.look = pref
            break
    scene.view_settings.exposure = 0.22

    # Warm storybook studio world: bright cream backdrop for camera, gentler fill on models for rich form shadows
    world = bpy.data.worlds.new("StorybookStudioWorld")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()

    w_out = nt.nodes.new("ShaderNodeOutputWorld")
    lp = nt.nodes.new("ShaderNodeLightPath")
    bg_cam = nt.nodes.new("ShaderNodeBackground")
    bg_cam.inputs["Color"].default_value = hex_to_linear(bg_hex)
    bg_cam.inputs["Strength"].default_value = 0.92

    bg_env = nt.nodes.new("ShaderNodeBackground")
    bg_env.inputs["Color"].default_value = hex_to_linear("#EFE8DD")
    bg_env.inputs["Strength"].default_value = 0.42

    mix_sh = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(lp.outputs["Is Camera Ray"], mix_sh.inputs["Fac"])
    nt.links.new(bg_env.outputs["Background"], mix_sh.inputs[1])
    nt.links.new(bg_cam.outputs["Background"], mix_sh.inputs[2])
    nt.links.new(mix_sh.outputs["Shader"], w_out.inputs["Surface"])

    # Warm storybook floor sweep plane
    mesh = bpy.data.meshes.new("StudioFloor")
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=14.0)
    bm.to_mesh(mesh)
    bm.free()
    floor = bpy.data.objects.new("StudioFloor", mesh)
    floor.location = Vector((0.0, 0.0, 0.0))
    link_object(floor)

    floor_mat = bpy.data.materials.new("StudioFloorMat")
    floor_mat.use_nodes = True
    fnt = floor_mat.node_tree
    fbsdf = fnt.nodes["Principled BSDF"]
    fbsdf.inputs["Base Color"].default_value = hex_to_linear("#EFE5D2")
    fbsdf.inputs["Roughness"].default_value = 0.92
    floor.data.materials.append(floor_mat)

    # Crisp sunlit diorama 3-point lighting (warm golden key, soft sky fill, warm rim)
    def add_light(name: str, ltype: str, loc: Tuple[float, float, float], rot_deg: Tuple[float, float, float], energy: float, color_hex: str, size: float = 1.6):
        ldata = bpy.data.lights.new(name=name, type=ltype)
        ldata.energy = energy
        ldata.color = hex_to_linear(color_hex)[:3]
        if ltype == "AREA":
            ldata.size = size
        elif ltype == "SUN":
            ldata.angle = math.radians(8.0)
        lobj = bpy.data.objects.new(name, ldata)
        lobj.location = Vector(loc)
        lobj.rotation_euler = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ")
        link_object(lobj)

    add_light("KeySun", "AREA", (-3.2, -3.4, 4.5), (46, 0, -42), 540.0, "#FFE9C2", size=1.5)
    add_light("FillSky", "AREA", (3.8, -2.6, 2.8), (60, 0, 54), 140.0, "#D4E8FF", size=3.2)
    add_light("RimWarm", "AREA", (0.5, 3.8, 3.3), (-50, 0, 180), 260.0, "#FFE0A8", size=2.0)


def add_camera_looking_at(
    name: str,
    location: Tuple[float, float, float],
    target: Tuple[float, float, float],
    lens: float = 55.0,
) -> bpy.types.Object:
    cam_data = bpy.data.cameras.new(name)
    cam_data.lens = lens
    cam_obj = bpy.data.objects.new(name, cam_data)
    cam_obj.location = Vector(location)
    direction = Vector(target) - cam_obj.location
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    link_object(cam_obj)
    bpy.context.scene.camera = cam_obj
    return cam_obj
