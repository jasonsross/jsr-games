"""Models for Rocky Coast, made from scratch: rocks, lighthouse, dock, boat, rope, plants.

    python art/blender/coast/build_coast_kit.py                 everything
    python art/blender/coast/build_coast_kit.py lighthouse dock only these

The lighthouse's rock follows its outline in art/levels/rocky-coast.json, so rebuild `crag`
if that changes. Blender's z is up; +y here is up the screen in the game.
"""

from __future__ import annotations

import json
import math
import random
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
for p in (HERE.parent, HERE.parent / "courtyard"):
    sys.path.insert(0, str(p))

import bpy  # before bmesh, which it provides
import bmesh
from mathutils import Euler, Vector, noise

import zb2_paths as paths
from build_courtyard_assets import create_torus, export_static_glb
from common import (
    bake_character_textures,
    clear_scene,
    create_cylinder,
    create_lofted_limb,
    create_rounded_box,
    create_sculpted_ellipsoid,
    join_meshes,
    link_object,
    make_storybook_material,
    set_smooth,
)
from optimize_glbs import compress_glb

V = Vector
LEVEL = json.loads((paths.ROOT / "art/levels/rocky-coast.json").read_text())


def mat(name, base, dark=None, light=None, **kw):
    kw.setdefault("noise_scale", 7.0)
    kw.setdefault("noise_strength", 0.2)
    kw.setdefault("grad_strength", 0.4)
    return make_storybook_material(name, base, shadow_hex=dark, highlight_hex=light, **kw)


def stone_mat(name="Stone"):
    return mat(name, "#A79F92", "#5E554F", "#DCD3BF", ao_distance=0.5, ao_strength=0.7, grad_strength=0.6, noise_scale=3.5, noise_strength=0.3)


def wood_mat(name="Wood", base="#A9835A"):
    return mat(name, base, "#54371F", "#D3B184", ao_strength=0.7, noise_scale=5.0, noise_strength=0.34)


def rope_mat():
    return mat("Rope", "#D9BE8A", "#7D5F35", "#F3E0B4", noise_scale=30.0, ao_strength=0.6)


def paint_mat(name, base, dark, light):
    return mat(name, base, dark, light, ao_strength=0.5, grad_strength=0.22, noise_scale=6.0, noise_strength=0.18)


def finish(parts, name, size=512, samples=5, edge=38.0, tris=None):
    obj = join_meshes(parts, name)
    if tris:
        bpy.context.view_layer.objects.active = obj
        count = sum(len(p.vertices) - 2 for p in obj.data.polygons)
        if count > tris:
            m = obj.modifiers.new("Fewer", "DECIMATE")
            m.ratio = tris / count
            bpy.ops.object.modifier_apply(modifier=m.name)
    bake_character_textures(obj, str(paths.BAKES), f"coast_{name}", albedo_size=size, rough_size=128, samples=samples)
    set_smooth(obj)
    obj.data.set_sharp_from_angle(angle=math.radians(edge))
    out = paths.COAST / f"{name}.glb"
    export_static_glb(obj, str(out))
    compress_glb(out)
    print(f"{name}: {sum(len(p.vertices) - 2 for p in obj.data.polygons)} triangles, {out.stat().st_size // 1024} KB")


def chisel(size, seed, at=(0, 0, 0), m=None, cuts=11, detail=4, base=None):
    """A boulder: a lump with flat faces knocked off it."""
    rng = random.Random(seed)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=detail, radius=1.0)
    planes = []
    for _ in range(cuts):
        n = V((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0.15, 0.8))).normalized()
        planes.append((n, rng.uniform(0.66, 0.9)))
    planes.append((V((rng.uniform(-0.15, 0.15), rng.uniform(-0.15, 0.15), 1)).normalized(), rng.uniform(0.62, 0.8)))
    for v in bm.verts:
        for n, d in planes:
            over = v.co.dot(n) - d
            if over > 0:
                v.co -= n * over
        v.co *= 1 + 0.05 * noise.noise(v.co * 2.6 + V((seed, 0, 0)))
        v.co = V((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
        if base is not None:
            v.co.z = max(v.co.z, base)
    bm.normal_update()
    me = bpy.data.meshes.new(f"rock{seed}")
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(me.name, me)
    o.location = V(at)
    o.rotation_euler = (0, 0, rng.uniform(0, 6.28))
    link_object(o)
    if m:
        me.materials.append(m)
    return o


def rope(pts, r, m, n=7):
    return create_lofted_limb("rope", [(V(p), r, r) for p in pts], segments=n, mat=m, up_hint=V((0.3, 0.2, 1)))


def box(at, size, m, rot=(0, 0, 0), bevel=0.02):
    return create_rounded_box("box", at, size, rotation=rot, bevel_width=bevel, bevel_segments=2, mat=m)


def turn(profile, m, n=36):
    """A round shape from (radius, height) pairs, sharp where the profile bends."""
    me = bpy.data.meshes.new("turned")
    bm = bmesh.new()
    rings = [[bm.verts.new((r * math.cos(a), r * math.sin(a), z)) for a in (2 * math.pi * i / n for i in range(n))] for r, z in profile]
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bm.faces.new(rings[-1])
    bm.faces.new(list(reversed(rings[0])))
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new("turned", me)
    link_object(o)
    me.materials.append(m)
    return o


# --- Rocks and stone -------------------------------------------------------------------------


def rock_a():
    s = stone_mat()
    finish([chisel((1, 0.85, 0.75), 3, m=s), chisel((0.45, 0.4, 0.36), 8, (0.85, -0.45, -0.1), s, detail=3)], "rock_a", tris=1400)


def rock_b():
    s = stone_mat()
    finish([chisel((0.8, 0.7, 1.15), 12, m=s), chisel((0.6, 0.55, 0.5), 21, (-0.62, -0.3, 0), s, detail=3), chisel((0.35, 0.35, 0.28), 5, (0.5, -0.62, 0), s, detail=3)], "rock_b", tris=1600)


def rock_c():
    finish([chisel((1, 0.8, 0.5), 31, m=stone_mat(), detail=3)], "rock_c", size=256, tris=400)


def wall_stones():
    for i, (w, seed) in enumerate(((0.3, 41), (0.24, 47), (0.34, 53))):
        clear_scene()
        finish([chisel((w, 0.25, 0.2), seed, m=stone_mat(), detail=3, cuts=7)], f"wall_stone_{'abc'[i]}", size=256, tris=140)


def crag():
    """The rock under the lighthouse: boulders stacked round its outline, flat on top, clear where the net hangs."""
    rng = random.Random(6)
    s = stone_mat()
    ox, oy = LEVEL["lighthouse"]["tower"][:2]  # the tower stands at the origin
    pts = [V((x - ox, y - oy, 0)) for x, y in LEVEL["lighthouse"]["rock"]]
    h = LEVEL["lighthouse"]["height"]
    smooth = []
    for i in range(len(pts)):
        a, b, c, d = (pts[(i + k) % len(pts)] for k in (-1, 0, 1, 2))
        for k in range(10):
            t = k / 10
            smooth.append(b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))))
    mid = sum(smooth, V()) / len(smooth)
    foot = V((LEVEL["lighthouse"]["net"]["foot"][0] - ox, LEVEL["lighthouse"]["net"]["foot"][1] - oy, 0))

    me = bpy.data.meshes.new("core")
    bm = bmesh.new()
    levels = [(0.02, -0.3), (0.0, h * 0.45), (-0.05, h - 0.12), (-0.14, h)]
    rings = []
    for out, z in levels:
        rings.append([bm.verts.new(p + (p - mid).normalized() * (out + 0.05 * noise.noise(p * 2 + V((0, 0, z * 3)))) + V((0, 0, z))) for p in smooth])
    for a, b in zip(rings, rings[1:]):
        for i in range(len(a)):
            bm.faces.new((a[i], a[(i + 1) % len(a)], b[(i + 1) % len(a)], b[i]))
    # A worn, slightly uneven top
    inner = [rings[-1]]
    for k in (0.75, 0.5, 0.25):
        inner.append([bm.verts.new(mid + (v.co - mid) * k + V((0, 0, h * (1 - k) + 0.03 * noise.noise(v.co * 1.7 * k)))) for v in rings[-1]])
        for v, o in zip(inner[-1], rings[-1]):
            v.co.z = h + 0.03 * noise.noise(v.co * 1.7)
    for a, b in zip(inner, inner[1:]):
        for i in range(len(a)):
            bm.faces.new((a[i], a[(i + 1) % len(a)], b[(i + 1) % len(a)], b[i]))
    bm.faces.new(inner[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    core = bpy.data.objects.new("core", me)
    link_object(core)
    me.materials.append(s)
    parts = [core]

    run = 0.0
    seed = 100
    for row, (z, big, step) in enumerate(((0.1, 0.86, 0.8), (0.8, 0.66, 0.7), (1.3, 0.5, 0.62))):
        run = rng.uniform(0, step)
        for i in range(len(smooth)):
            a, b = smooth[i], smooth[(i + 1) % len(smooth)]
            run += (b - a).length
            if run < step:
                continue
            run = 0.0
            # Leave the face behind the net flat.
            if (a - foot).length < 1.45:
                continue
            k = big * rng.uniform(0.8, 1.2)
            out = (a - mid).normalized()
            tall = min(k * rng.uniform(0.75, 1.05), h - z + 0.02)
            seed += 1
            p = a + out * (0.02 - 0.14 * row) + V((0, 0, z))
            parts.append(chisel((k, k * 0.72, tall), seed, p, s, detail=3))
    finish(parts, "crag", size=1024, tris=9000)


# --- Lighthouse ------------------------------------------------------------------------------


def lighthouse():
    red = paint_mat("Red", "#CF3F2E", "#7C1C17", "#EE7358")
    white = paint_mat("White", "#F3ECDC", "#A99E8C", "#FFFDF5")
    dark = mat("Iron", "#39434C", "#1B2026", "#66737D", roughness=0.5, ao_strength=0.5)
    glass = mat("Lamp", "#FFD866", "#E59A25", "#FFF3BE", ao_strength=0.25, grad_strength=0.1)
    wood = wood_mat("Door", "#4C7E8C")
    s = stone_mat()
    rng = random.Random(2)
    parts = []
    top = 3.55

    def radius(z):
        return 0.68 + 0.34 * (1 - z / top) ** 1.7

    edges = [0.28, 1.05, 1.75, 2.4, 3.0, top]
    for i, (z0, z1) in enumerate(zip(edges, edges[1:])):
        parts.append(turn([(radius(z0 + (z1 - z0) * k / 4), z0 + (z1 - z0) * k / 4) for k in range(5)], red if i % 2 == 0 else white))
    # Stones round the foot
    for i in range(15):
        a = 2 * math.pi * i / 15
        parts.append(box((1.02 * math.cos(a), 1.02 * math.sin(a), 0.14), (0.26, 0.42, rng.uniform(0.3, 0.38)), s, (0, 0, a), 0.05))
    # Door and windows, facing the camera
    parts.append(box((0, -1.02, 0.66), (0.62, 0.16, 0.98), white, bevel=0.05))
    parts.append(box((0, -1.08, 0.62), (0.46, 0.14, 0.86), wood, bevel=0.03))
    for x in (-0.11, 0.0, 0.11):
        parts.append(box((x, -1.155, 0.62), (0.085, 0.03, 0.8), wood, bevel=0.01))
    parts.append(create_sculpted_ellipsoid("knob", (0.15, -1.18, 0.6), (0.035, 0.035, 0.035), u_segments=10, v_rings=6, mat=glass))
    for z, a in ((1.42, -0.5), (2.1, 0.45), (2.72, -0.35)):
        r = radius(z)
        p = V((math.sin(a) * r, -math.cos(a) * r, z))
        parts.append(box(p, (0.34, 0.14, 0.44), dark if z == 2.1 else white, (0, 0, a), 0.05))
        parts.append(box(p * 1.0 + V((math.sin(a) * 0.045, -math.cos(a) * 0.045, 0)), (0.22, 0.12, 0.32), glass, (0, 0, a), 0.03))
    # Balcony
    parts.append(turn([(0.7, top - 0.16), (1.0, top), (1.04, top + 0.1), (0.5, top + 0.11)], white))
    for i in range(14):
        a = 2 * math.pi * i / 14
        parts.append(create_cylinder("post", (0.95 * math.cos(a), 0.95 * math.sin(a), top + 0.27), 0.022, 0.022, 0.36, vertices=7, mat=dark))
    for z in (0.3, 0.45):
        parts.append(create_torus("rail", 0.95, 0.024, (0, 0, top + z), maj_seg=32, min_seg=7, mat=dark))
    # Lamp room
    parts.append(turn([(0.5, top + 0.08), (0.5, top + 0.24)], red, 24))
    parts.append(turn([(0.42, top + 0.2), (0.42, top + 0.86)], glass, 24))
    for i in range(8):
        a = 2 * math.pi * i / 8
        parts.append(create_cylinder("bar", (0.45 * math.cos(a), 0.45 * math.sin(a), top + 0.53), 0.026, 0.026, 0.66, vertices=6, mat=dark))
    parts.append(turn([(0.58, top + 0.84), (0.6, top + 0.92), (0.5, top + 1.1), (0.3, top + 1.3), (0.1, top + 1.42), (0.05, top + 1.5)], red))
    parts.append(create_sculpted_ellipsoid("ball", (0, 0, top + 1.56), (0.09, 0.09, 0.09), u_segments=14, v_rings=10, mat=glass))
    finish(parts, "lighthouse", size=1024)


# --- Harbour ---------------------------------------------------------------------------------


def dock():
    """2.2 m wide and 2.6 m long, its top 6 cm above the ground."""
    rng = random.Random(9)
    woods = [wood_mat(f"Plank{i}", c) for i, c in enumerate(("#A9835A", "#B8926A", "#9A7450"))]
    post = wood_mat("Post", "#8A6746")
    r = rope_mat()
    parts = []
    n = 9
    for i in range(n):
        y = -1.3 + 2.6 * (i + 0.5) / n
        parts.append(box((rng.uniform(-0.03, 0.03), y, 0.01 + rng.uniform(-0.008, 0.008)), (2.2 + rng.uniform(-0.05, 0.08), 2.6 / n - 0.03, 0.1), rng.choice(woods), (0, 0, rng.uniform(-0.012, 0.012)), 0.018))
        for x in (-0.82, 0.82):
            parts.append(create_cylinder("nail", (x, y + rng.uniform(-0.03, 0.03), 0.065), 0.018, 0.018, 0.012, vertices=6, mat=post))
    for x in (-0.8, 0.8):
        parts.append(box((x, 0, -0.12), (0.16, 2.5, 0.16), post))
    for x in (-1.12, 1.12):
        for y in (-1.15, 1.2):
            high = 0.62 if y > 0 else 0.5
            parts.append(create_cylinder("pile", (x, y, (high - 1.5) / 2), 0.15, 0.13, high + 1.5, vertices=12, bevel_ends=0.03, mat=post))
            for k in range(3):
                parts.append(create_torus("turn", 0.15, 0.03, (x, y, high - 0.3 + k * 0.055), maj_seg=14, min_seg=6, mat=r))
    finish(parts, "dock", size=1024, tris=6500)


def net():
    """Rope net, 1.7 m high, hung on the rock face. Origin at its foot; leans with the rock."""
    rng = random.Random(4)
    r = rope_mat()
    w = wood_mat("Bar", "#8A6746")
    h = LEVEL["lighthouse"]["height"] + 0.16
    parts = [create_cylinder("bar", (0, 0.02, h), 0.065, 0.065, 1.9, rotation=(0, math.pi / 2, 0), vertices=10, bevel_ends=0.02, mat=w)]
    xs = [-0.72 + 0.36 * i for i in range(5)]
    zs = [0.1 + (h - 0.25) * i / 4 for i in range(5)]
    sag = lambda x, z: V((x, -0.05 - 0.05 * math.sin(z * 2.3) + 0.02 * math.sin(x * 5), z))
    for x in xs:
        parts.append(rope([sag(x + 0.025 * math.sin(z * 4 + x * 7), z) for z in (k * h / 8 for k in range(9))], 0.036, r))
    for z in zs:
        parts.append(rope([sag(x, z - 0.045 * math.cos(x * 8.7)) for x in (-0.78 + 0.13 * k for k in range(13))], 0.034, r))
        for x in xs:
            parts.append(create_sculpted_ellipsoid("knot", sag(x, z), (0.064, 0.06, 0.064), u_segments=8, v_rings=6, mat=r))
    for x in (-0.8, 0.8):
        for k in range(3):
            parts.append(create_torus("lash", 0.075, 0.022, (x + (k - 1) * 0.04, 0.02, h), (0, math.pi / 2, 0), maj_seg=10, min_seg=5, mat=r))
    finish(parts, "net", size=512, tris=5000)


def lever():
    iron = mat("Iron", "#39434C", "#1B2026", "#66737D", roughness=0.5, ao_strength=0.5)
    brass = mat("Brass", "#D9A544", "#7A4E17", "#F8DB8C", roughness=0.45)
    red = paint_mat("Red", "#DD4130", "#7C1C17", "#F58468")
    base = [
        box((0, 0, 0.06), (0.8, 0.56, 0.12), wood_mat(), bevel=0.03),
        box((0, 0, 0.2), (0.56, 0.36, 0.2), iron, bevel=0.05),
        create_cylinder("cap", (0, 0, 0.3), 0.19, 0.19, 0.3, rotation=(math.pi / 2, 0, 0), vertices=18, bevel_ends=0.03, mat=brass),
    ]
    base += [create_cylinder("bolt", (x, y, 0.14), 0.035, 0.03, 0.05, vertices=6, mat=brass) for x in (-0.33, 0.33) for y in (-0.2, 0.2)]
    finish(base, "lever_base", size=256)
    clear_scene()
    iron = mat("Iron", "#39434C", "#1B2026", "#66737D", roughness=0.5, ao_strength=0.5)
    red = paint_mat("Red", "#DD4130", "#7C1C17", "#F58468")
    finish([create_cylinder("arm", (0, 0, 0.45), 0.05, 0.042, 0.9, vertices=10, mat=iron), create_sculpted_ellipsoid("knob", (0, 0, 0.98), (0.18, 0.18, 0.18), u_segments=20, v_rings=14, mat=red)], "lever_arm", size=256)


def boat():
    """A little rowing boat, 2.6 m long, floating at z = 0."""
    hull = paint_mat("Hull", "#3E7FA3", "#1E3F57", "#77B3CF")
    white = paint_mat("White", "#F3ECDC", "#A99E8C", "#FFFDF5")
    wood = wood_mat()
    me = bpy.data.meshes.new("hull")
    bm = bmesh.new()
    n, m = 15, 11
    L = 1.3

    def half(t):
        return 0.56 * (1 - max(0.0, t) ** 2.4) ** 0.8 * (1 - 0.28 * max(0.0, -t) ** 2)

    def ring(t, inset):
        w, out = half(t) - inset, []
        keel = -0.24 + 0.14 * max(0.0, t) ** 3
        gun = 0.24 + 0.2 * max(0.0, t) ** 2 + 0.06 * t * t
        for j in range(m):
            a = math.pi * j / (m - 1)
            out.append(bm.verts.new((-max(w, 0.015) * math.cos(a), t * L - (inset if t > 0.9 else -inset if t < -0.9 else 0), gun + (keel + inset - gun) * math.sin(a) ** 0.62)))
        return out

    ts = [-1 + 2 * i / (n - 1) for i in range(n)]
    outer = [ring(t * 0.995, 0) for t in ts]
    inner = [ring(t * 0.995, 0.05) for t in ts]
    for rs, flip in ((outer, False), (inner, True)):
        for a, b in zip(rs, rs[1:]):
            for j in range(m - 1):
                f = (a[j], a[j + 1], b[j + 1], b[j])
                bm.faces.new(reversed(f) if flip else f)
    for a, b in ((outer[i], inner[i]) for i in (0, n - 1)):
        for j in range(m - 1):
            bm.faces.new((a[j], b[j], b[j + 1], a[j + 1]))
    bm.faces.new(list(outer[0]))
    for i in range(n - 1):
        for j in (0, m - 1):
            bm.faces.new((outer[i][j], outer[i + 1][j], inner[i + 1][j], inner[i][j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    me.materials.append(hull)
    me.materials.append(wood)
    bm.free()
    o = bpy.data.objects.new("hull", me)
    link_object(o)
    for f in me.polygons:
        c = f.center
        if (n - 1) * (m - 1) <= f.index < 2 * (n - 1) * (m - 1):
            f.material_index = 1
    parts = [o]
    for side in (-1, 1):
        parts.append(rope([(side * (half(t) + 0.005), t * L, 0.25 + 0.2 * max(0, t) ** 2 + 0.06 * t * t) for t in ts], 0.035, white, 8))
    for y in (-0.72, 0.0, 0.62):
        parts.append(box((0, y, 0.1), (half(y / L) * 1.92, 0.24, 0.05), wood))
    for side in (-1, 1):
        parts.append(create_cylinder("oar", (side * 0.2, -0.05, 0.19), 0.025, 0.025, 1.9, rotation=(math.pi / 2, 0, side * 0.1), vertices=8, mat=wood))
        parts.append(box((side * 0.29, 0.98, 0.19), (0.15, 0.42, 0.03), white, (0, 0, side * 0.1)))
    finish(parts, "boat", size=512)


def props():
    rng = random.Random(3)
    w = wood_mat()
    frame = wood_mat("Frame", "#8A6746")
    parts = [box((0, 0, 0.44), (0.86, 0.86, 0.8), mat("Inside", "#5A4028", "#2C1C10"))]
    for z in range(4):
        for a in range(4):
            parts.append(box(V((0, -0.44, 0.14 + z * 0.205)) @ Euler((0, 0, a * math.pi / 2)).to_matrix().inverted(), (0.84, 0.05, 0.175), w, (0, rng.uniform(-0.01, 0.01), a * math.pi / 2), 0.012))
    for x in (-0.44, 0.44):
        for y in (-0.44, 0.44):
            parts.append(box((x, y, 0.45), (0.13, 0.13, 0.92), frame))
    for i in range(4):
        parts.append(box((-0.33 + i * 0.22, 0, 0.88), (0.2, 0.95, 0.05), w, bevel=0.012))
    finish(parts, "crate", size=512)

    clear_scene()
    w = wood_mat("Stave", "#A0774C")
    iron = mat("Iron", "#4A4E52", "#22262A", "#7A8288", roughness=0.5)
    parts = [turn([(0.3, 0), (0.36, 0.2), (0.385, 0.42), (0.36, 0.64), (0.3, 0.84), (0.26, 0.84), (0.25, 0.79)], w, 20)]
    for z, r in ((0.1, 0.335), (0.27, 0.377), (0.57, 0.377), (0.74, 0.335)):
        parts.append(turn([(r, z), (r + 0.018, z + 0.01), (r + 0.018, z + 0.06), (r, z + 0.07)], iron, 20))
    finish(parts, "barrel", size=256)

    clear_scene()
    red = paint_mat("Red", "#DD4130", "#7C1C17", "#F58468")
    white = paint_mat("White", "#F3ECDC", "#A99E8C", "#FFFDF5")
    iron = mat("Iron", "#4A4E52", "#22262A", "#7A8288")
    parts = [turn([(0.1, -0.3), (0.34, -0.1), (0.38, 0.1)], red, 22), turn([(0.38, 0.1), (0.34, 0.3)], white, 22), turn([(0.34, 0.3), (0.2, 0.52), (0.08, 0.62)], red, 22)]
    parts.append(create_torus("eye", 0.07, 0.022, (0, 0, 0.68), (math.pi / 2, 0, 0), maj_seg=12, min_seg=6, mat=iron))
    finish(parts, "buoy", size=256)

    clear_scene()
    red = paint_mat("Red", "#DD4130", "#7C1C17", "#F58468")
    white = paint_mat("White", "#F3ECDC", "#A99E8C", "#FFFDF5")
    frame = wood_mat("Frame", "#8A6746")
    parts = [box((0, 0.1, 0.7), (0.14, 0.12, 1.5), frame), box((0, 0.1, 1.42), (0.62, 0.16, 0.08), frame)]
    for i in range(8):
        a0 = math.pi / 4 * i
        pts = [(0.3 * math.cos(a0 + k * math.pi / 16), 0, 1.0 + 0.3 * math.sin(a0 + k * math.pi / 16)) for k in range(5)]
        parts.append(create_lofted_limb("ring", [(V(p), 0.085, 0.085) for p in pts], segments=10, cap_start=False, cap_end=False, mat=red if i % 2 else white, up_hint=V((0, 1, 0))))
    finish(parts, "lifebuoy", size=256)


def plank():
    """One board of the boardwalk, 1 m wide so the game can stretch it."""
    finish([box((0, 0, -0.045), (1, 0.27, 0.09), wood_mat(base="#B8926A"), bevel=0.016)], "plank", size=256)


def post():
    """Fence post for the harbour edge. The game hangs rope between them at 0.62 and 0.34 m."""
    w = wood_mat("Post", "#8A6746")
    r = rope_mat()
    parts = [create_cylinder("post", (0, 0, 0.3), 0.1, 0.085, 1.0, vertices=12, bevel_ends=0.025, mat=w)]
    for z in (0.34, 0.62):
        parts += [create_torus("turn", 0.1, 0.026, (0, 0, z + k * 0.045), maj_seg=12, min_seg=6, mat=r) for k in (-0.5, 0.5)]
    finish(parts, "post", size=256)


# --- Plants ----------------------------------------------------------------------------------


def blade(at, lean, h, w, m, bend=0.5):
    """One curved blade of grass."""
    me = bpy.data.meshes.new("blade")
    bm = bmesh.new()
    d = V((math.cos(lean), math.sin(lean), 0))
    side = V((-d.y, d.x, 0))
    rows = []
    for k in range(4):
        t = k / 3
        c = V(at) + d * (bend * h * t * t) + V((0, 0, h * t * (1 - 0.28 * bend * t)))
        half = w * (1 - t) ** 0.7 / 2 + 0.002
        rows.append((bm.verts.new(c - side * half), bm.verts.new(c + side * half)))
    for a, b in zip(rows, rows[1:]):
        bm.faces.new((a[0], a[1], b[1], b[0]))
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new("blade", me)
    link_object(o)
    me.materials.append(m)
    return o


def plants():
    rng = random.Random(5)

    def tuft(n, h, w, mats, spread=0.1, bend=0.55):
        out = []
        for i in range(n):
            a = rng.uniform(0, 6.28)
            r = spread * rng.random() ** 0.5
            out.append(blade((r * math.cos(a), r * math.sin(a), -0.02), a + rng.uniform(-0.5, 0.5), h * rng.uniform(0.6, 1.1), w, rng.choice(mats), bend * rng.uniform(0.5, 1.4)))
        return out

    leaf = dict(ao_strength=0.5, ao_distance=0.12, grad_strength=0.1)
    green = [mat("G1", "#6E9F45", "#3C6428", "#A5CB6A", **leaf), mat("G2", "#82B04F", "#4A7530", "#B9D97A", **leaf)]
    finish(tuft(16, 0.3, 0.05, green), "grass", size=256)
    clear_scene()
    pale = [mat("M1", "#A9AE66", "#64703A", "#DAD89A", **leaf), mat("M2", "#8FA35C", "#556A33", "#C2CD86", **leaf), mat("M3", "#CDBE7E", "#85753E", "#EFE3AE", **leaf)]
    finish(tuft(26, 0.72, 0.05, pale, 0.15, 0.7), "marram", size=256)
    # Sea pinks: pompoms on stalks over a cushion of leaves
    clear_scene()
    green = [mat("G1", "#5F9150", "#35593A", "#97BD74", **leaf)]
    pinks = [mat("P1", "#EE8FB2", "#B34F7C", "#FFCFDF", noise_scale=40.0, ao_strength=0.4), mat("P2", "#F6B0C8", "#C0688E", "#FFE3EC", noise_scale=40.0, ao_strength=0.4)]
    parts = tuft(16, 0.15, 0.04, green, 0.13, 0.9)
    for i in range(7):
        a = i * 2.4
        r = 0.05 + 0.021 * i
        h = rng.uniform(0.2, 0.32)
        p = V((r * math.cos(a), r * math.sin(a), h))
        parts.append(create_cylinder("stalk", (p.x, p.y, h / 2), 0.009, 0.009, h, vertices=5, mat=green[0]))
        parts.append(create_sculpted_ellipsoid("bloom", p, (0.062, 0.062, 0.05), u_segments=9, v_rings=6, mat=rng.choice(pinks)))
    finish(parts, "thrift", size=256)
    # Daisies
    clear_scene()
    green = [mat("G1", "#6E9F45", "#3C6428", "#A5CB6A", **leaf)]
    white = mat("W", "#FBF7EC", "#C9C2B0", "#FFFFFF", ao_strength=0.25)
    yellow = mat("Y", "#F4BE3B", "#B97A17", "#FFE28A", ao_strength=0.25)
    parts = tuft(9, 0.16, 0.04, green, 0.12)
    for i in range(5):
        a = i * 2.4
        r = 0.05 + 0.03 * i
        h = rng.uniform(0.16, 0.26)
        p = V((r * math.cos(a), r * math.sin(a), h))
        parts.append(create_cylinder("stalk", (p.x, p.y, h / 2), 0.008, 0.008, h, vertices=5, mat=green[0]))
        for k in range(8):
            b = k * math.pi / 4
            parts.append(create_sculpted_ellipsoid("petal", p + V((0.052 * math.cos(b), 0.052 * math.sin(b), 0)), (0.036, 0.017, 0.009), (0, 0, b), 6, 4, mat=white))
        parts.append(create_sculpted_ellipsoid("eye", p + V((0, 0, 0.01)), (0.026, 0.026, 0.018), u_segments=8, v_rings=5, mat=yellow))
    finish(parts, "daisy", size=256)


def greenery():
    """Lighter copies of the courtyard's oak and bush, which are too detailed to use by the dozen."""
    for src, name, tris in (("tree_oak", "tree", 2600), ("bush_round", "bush", 1500)):
        clear_scene()
        bpy.ops.import_scene.gltf(filepath=str(paths.COURTYARD / f"{src}.glb"))
        obj = join_meshes([o for o in bpy.data.objects if o.type == "MESH"], name)
        bpy.context.view_layer.objects.active = obj
        m = obj.modifiers.new("Fewer", "DECIMATE")
        m.ratio = tris / sum(len(p.vertices) - 2 for p in obj.data.polygons)
        bpy.ops.object.modifier_apply(modifier=m.name)
        for img in bpy.data.images:
            if max(img.size) > 512:
                img.scale(512, 512)
        out = paths.COAST / f"{name}.glb"
        export_static_glb(obj, str(out))
        compress_glb(out)
        print(f"{name}: {sum(len(p.vertices) - 2 for p in obj.data.polygons)} triangles, {out.stat().st_size // 1024} KB")


def beach():
    orange = paint_mat("Star", "#EF8A4C", "#A94A22", "#FFC08D")
    parts = []
    for i in range(5):
        a = i * 2 * math.pi / 5
        d = V((math.cos(a), math.sin(a), 0))
        parts.append(create_lofted_limb("arm", [(d * 0.0 + V((0, 0, 0.03)), 0.06, 0.035), (d * 0.09 + V((0, 0, 0.03)), 0.05, 0.032), (d * 0.19 + V((0, 0, 0.018)), 0.022, 0.018)], segments=8, mat=orange))
    finish(parts, "starfish", size=128)
    clear_scene()
    cream = paint_mat("Shell", "#F6D9C4", "#B97F68", "#FFF4E6")
    me = bpy.data.meshes.new("shell")
    bm = bmesh.new()
    n = 18
    rows = [[bm.verts.new((r * math.sin(a) * 0.12, r * math.cos(a) * 0.13 - 0.05, 0.015 + 0.05 * math.sin(r * 2.6) * math.cos(a * 0.9) + (0.009 if i % 2 else 0) * r)) for i, a in ((i, -1.2 + 2.4 * i / n) for i in range(n + 1))] for r in (0.12, 0.45, 0.75, 1.0)]
    for a, b in zip(rows, rows[1:]):
        for i in range(n):
            bm.faces.new((a[i + 1], a[i], b[i], b[i + 1]))
    bm.to_mesh(me)
    bm.free()
    me.materials.append(cream)
    o = bpy.data.objects.new("shell", me)
    link_object(o)
    finish([o], "shell", size=128)


# --- The penguins' home ------------------------------------------------------------------------


def ice_mat():
    return mat("Ice", "#6FB8DE", "#14609A", "#CDEEFC", roughness=0.24, ao_distance=0.5, ao_strength=0.6, grad_strength=0.5, noise_scale=2.6, noise_strength=0.34)


def snow_mat():
    return mat("Snow", "#E3ECF6", "#7FA3CC", "#FBFDFF", roughness=0.9, ao_distance=0.4, ao_strength=0.45, grad_strength=0.45, noise_scale=5.0, noise_strength=0.1)


def cold_stone():
    return mat("ColdRock", "#6C757E", "#343C46", "#A3ADB5", ao_distance=0.5, ao_strength=0.7, grad_strength=0.6, noise_scale=3.5, noise_strength=0.34)


def smooth_outline(pts, n=8):
    out = []
    for i in range(len(pts)):
        a, b, c, d = (pts[(i + k) % len(pts)] for k in (-1, 0, 1, 2))
        for k in range(n):
            t = k / n
            out.append(b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))))
    return out


def prism(rings, m, name):
    """Rings of points stacked from bottom to top, closed at the top."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    vs = [[bm.verts.new(p) for p in r] for r in rings]
    for a, b in zip(vs, vs[1:]):
        for i in range(len(a)):
            bm.faces.new((a[i], a[(i + 1) % len(a)], b[(i + 1) % len(a)], b[i]))
    bm.faces.new(vs[-1])
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(m)
    o = bpy.data.objects.new(name, me)
    link_object(o)
    return o


def shelf(pts, z0, z1, seed, ice, snow, parts, hang=True, cap=0.13):
    """A block of cut ice with a soft layer of snow that droops over its edge, and icicles under it."""
    rng = random.Random(seed)
    line = smooth_outline(pts)
    mid = sum(line, V((0, 0, 0))) / len(line)
    n = len(line)

    def ring(out, z, rough, step=1):
        r = []
        for i, p in enumerate(line):
            d = (p - mid).normalized()
            # Flat cut faces: every few points share the same jut.
            k = (i // 4) * 1.7 + seed
            jut = rough * (noise.noise(V((k, z * 1.3, seed))) * 1.4)
            r.append(p + d * (out + jut) + V((0, 0, z)))
        return r

    # The block itself is broken, not round: the same juts run through the ice and the snow on it.
    juts = [0.24 * noise.noise(V(((i // 5) * 2.3 + seed * 1.7, seed, 0))) + 0.05 * noise.noise(V((i * 0.9, seed, 5))) for i in range(n)]
    line = [p + (p - mid).normalized() * juts[i] for i, p in enumerate(line)]
    h = z1 - z0
    parts.append(prism([ring(0.07, z0, 0.16), ring(0.03, z0 + h * 0.45, 0.2), ring(-0.03, z1 - 0.1, 0.13), ring(-0.1, z1 - 0.02, 0.05)], ice, "ice"))
    droop = [0.035 + 0.075 * max(0, noise.noise(V((i * 0.33, seed, 3)))) + 0.05 * max(0, noise.noise(V((i * 1.1, seed, 9)))) for i in range(n)]

    def soft(out, z, hanging=0.0):
        return [p + (p - mid).normalized() * (out + 0.03 * noise.noise(p * 2.0)) + V((0, 0, z - droop[i] * hanging)) for i, p in enumerate(line)]

    parts.append(prism([soft(-0.1, z1 - 0.05, 1), soft(0.03, z1 - 0.03, 1), soft(0.055, z1 + cap * 0.3, 0.3), soft(0.0, z1 + cap * 0.75), soft(-0.12, z1 + cap), *[[mid + (p - mid) * k + V((0, 0, z1 + cap * (1.04 + 0.22 * noise.noise(p * k * 1.4 + V((seed, 0, 0))))) ) for p in line] for k in (0.7, 0.4)]], snow, "snow"))
    if not hang:
        return
    for i in range(n):
        p = line[i]
        # Only where the camera can see them: the near side.
        if (p - mid).normalized().y > 0.25 or rng.random() > 0.42:
            continue
        long = min(h * 0.62, rng.uniform(0.1, 0.34))
        q = p + (p - mid).normalized() * 0.02
        bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=0.0, radius2=rng.uniform(0.022, 0.042), depth=long, location=q + V((0, 0, z1 - 0.04 - long / 2)))
        o = bpy.context.active_object
        o.data.materials.append(ice)
        parts.append(o)


def home():
    return next(e for e in LEVEL["enclosures"] if e["id"] == "penguins")


def ice_ledges():
    """Steps of ice at the back of the penguins' home, made to fit the layout file. Stands at the pool's first point."""
    e = home()
    ox, oy = e["pool"][0]
    ice, snow = ice_mat(), snow_mat()
    parts = []
    tiers = e["ledges"]
    for i, t in enumerate(tiers):
        pts = [V((x - ox, y - oy, 0)) for x, y in t["pts"]]
        shelf(pts, -0.55 if i == 0 else -0.25 if i == 1 else 0.4, t["h"] - 0.13, 20 + i * 7, ice, snow, parts)
    # Dark rock standing out of the ice
    rock = cold_stone()
    rng = random.Random(4)
    for x, y, z, sx, sy, sz in ((14.5, 27.3, 0.5, 0.62, 0.5, 1.25), (13.7, 27.7, 0.5, 0.5, 0.4, 0.85), (17.6, 26.6, 0.0, 0.5, 0.62, 1.15), (18.1, 25.7, -0.2, 0.42, 0.45, 0.75), (10.1, 25.6, 0.0, 0.5, 0.42, 0.85), (9.6, 24.9, -0.2, 0.42, 0.4, 0.6), (16.5, 24.7, -0.15, 0.42, 0.34, 0.6)):
        seed = rng.randrange(999)
        lump = chisel((sx, sy, sz), seed, (x - ox, y - oy, z), rock, detail=3, cuts=12)
        hat = chisel((sx * 0.66, sy * 0.66, 0.13), seed + 1, (x - ox, y - oy, z + sz * 0.68), snow, detail=3, cuts=2)
        hat.rotation_euler = lump.rotation_euler
        parts += [lump, hat]
    # Broken blocks and drifts where the steps meet the ground
    for x, y, k in ((10.2, 24.5, 0.42), (11.4, 24.2, 0.3), (17.2, 24.7, 0.45), (18.0, 25.3, 0.3), (12.6, 24.6, 0.26)):
        parts.append(chisel((k, k * 0.8, k * 0.9), rng.randrange(999), (x - ox, y - oy, -0.1), ice, detail=3, cuts=9))
        parts.append(chisel((k * 0.72, k * 0.6, k * 0.3), rng.randrange(999), (x - ox, y - oy, -0.1 + k * 0.62), snow, detail=2, cuts=2))
    finish(parts, "ice_ledges", size=1024, tris=12000)


def capped(size, seed, at, ice, snow, detail=4):
    """A block of ice with snow lying on it."""
    x, y, z = size
    lump = chisel(size, seed, at, ice, detail=detail, cuts=13)
    top = V(at) + V((0, 0, z * 0.62))
    hat = chisel((x * 0.74, y * 0.74, z * 0.2), seed + 1, top, snow, detail=3, cuts=2)
    hat.rotation_euler = lump.rotation_euler
    return [lump, hat]


def ice_rocks():
    for name, size, seed in (("ice_rock_a", (1, 0.8, 0.95), 61), ("ice_rock_b", (0.75, 0.7, 1.3), 77)):
        clear_scene()
        ice, snow = ice_mat(), snow_mat()
        finish(capped(size, seed, (0, 0, 0), ice, snow) + capped((0.45, 0.4, 0.45), seed + 5, (size[0] * 0.8, -0.4, -0.1), ice, snow, 3), name, tris=1800)


def snow_rock():
    rock, snow = cold_stone(), snow_mat()
    finish(capped((1, 0.8, 0.85), 88, (0, 0, 0), rock, snow) + capped((0.5, 0.45, 0.5), 93, (-0.85, -0.35, -0.1), rock, snow, 3) + capped((0.32, 0.3, 0.3), 97, (0.75, -0.6, -0.1), rock, snow, 3), "snow_rock", tris=2000)


def ice_slabs():
    """Flat broken plates: along the pool's edge, and floating in it."""
    for name, seed in (("ice_slab_a", 3), ("ice_slab_b", 9), ("ice_slab_c", 15)):
        clear_scene()
        rng = random.Random(seed)
        ice, snow = ice_mat(), snow_mat()
        n = rng.choice((6, 7))
        pts = [V((0.5 * rng.uniform(0.8, 1.1) * math.cos(a), 0.36 * rng.uniform(0.8, 1.15) * math.sin(a), 0)) for a in (2 * math.pi * (i + rng.uniform(-0.25, 0.25)) / n for i in range(n))]
        fine = [p + (pts[(i + 1) % n] - p) * k / 3 for i, p in enumerate(pts) for k in range(3)]

        def ring(k, z):
            return [p * (k + 0.05 * noise.noise(p * 5 + V((seed, 0, z)))) + V((0, 0, z)) for p in fine]

        parts = [prism([ring(0.84, -0.3), ring(0.98, -0.12), ring(1.0, 0.0), ring(0.94, 0.03)], ice, "slab"),
                 prism([ring(0.88, 0.02), ring(0.9, 0.05), ring(0.8, 0.085), ring(0.45, 0.1)], snow, "top")]
        finish(parts, name, size=256)


def snow_lumps():
    """A drift, and the strip of snow that lies on a wall stone."""
    for name, size, seed in (("snow_drift", (1, 0.62, 0.34), 5), ("snow_cap", (0.36, 0.22, 0.12), 8)):
        clear_scene()
        o = create_sculpted_ellipsoid("snow", (0, 0, 0), size, u_segments=26, v_rings=14, mat=snow_mat())
        for v in o.data.vertices:
            v.co += v.co.normalized() * 0.16 * size[2] * 2 * noise.noise(v.co * (2.2 / size[0]) + V((seed, 0, 0)))
            v.co.z = max(v.co.z, -0.08)
        finish([o], name, size=256, tris=500 if name == "snow_drift" else 130, edge=80)


def penguin_den():
    """A hollow under ice blocks, with pebbles in front: where they nest."""
    ice, snow = ice_mat(), snow_mat()
    dark = mat("Hollow", "#20384C", "#0E1C2A", "#36566E")
    stone = stone_mat()
    rng = random.Random(3)
    parts = []
    mound = create_sculpted_ellipsoid("mound", (0, 0.5, -0.05), (1.15, 0.95, 1.0), u_segments=34, v_rings=20, mat=snow)
    for v in mound.data.vertices:
        v.co += v.co.normalized() * 0.16 * noise.noise(v.co * 1.5)
    parts.append(mound)
    # A doorway of ice blocks standing out from the snow
    for i in range(8):
        a = math.pi * i / 7
        b = box((0.58 * math.cos(a), -0.58, 0.06 + 0.58 * math.sin(a)), (0.3, 0.42, 0.25), ice, (0, -a, 0), 0.05)
        parts.append(b)
    parts.append(create_sculpted_ellipsoid("hole", (0, -0.4, 0.08), (0.5, 0.24, 0.49), u_segments=20, v_rings=12, mat=dark))
    parts.append(chisel((0.42, 0.36, 0.5), 88, (1.0, 0.0, 0), cold_stone(), detail=3))
    for i in range(26):
        a = rng.uniform(0, 6.28)
        r = 0.3 + rng.uniform(-0.07, 0.07)
        k = rng.uniform(0.035, 0.065)
        parts.append(create_sculpted_ellipsoid("pebble", (0.1 + r * math.cos(a), -1.15 + r * 0.8 * math.sin(a), 0.02), (k, k * 0.8, k * 0.6), (0, 0, a), 7, 5, mat=stone))
    finish(parts, "penguin_den", tris=6000)


def penguin_props():
    steel = mat("Steel", "#8FA3AE", "#4C5C66", "#D6E2E8", roughness=0.4, ao_strength=0.5)
    fish = mat("Fish", "#7FA3BC", "#3E5D77", "#DCEBF2", roughness=0.4)
    rng = random.Random(9)
    parts = [turn([(0.17, 0), (0.2, 0.17), (0.225, 0.33), (0.24, 0.345), (0.24, 0.36), (0.2, 0.36), (0.19, 0.26), (0.0005, 0.25)], steel, 24)]
    parts.append(rope([(0.235 * math.cos(a), -0.1 - 0.1 * math.sin(a), 0.34 - 0.06 * math.sin(a)) for a in (math.pi * i / 10 for i in range(11))], 0.011, steel, 6))

    def one(at, rot):
        o = create_sculpted_ellipsoid("fish", (0, 0, 0), (0.15, 0.03, 0.05), u_segments=12, v_rings=8, mat=fish)
        me = bpy.data.meshes.new("tail")
        bm = bmesh.new()
        v = [bm.verts.new(c) for c in ((-0.12, -0.008, 0), (-0.21, -0.004, 0.06), (-0.185, 0, 0), (-0.21, -0.004, -0.06), (-0.12, 0.008, 0), (-0.21, 0.004, 0.06), (-0.185, 0.001, 0), (-0.21, 0.004, -0.06))]
        for f in ((0, 1, 2), (0, 2, 3), (4, 6, 5), (4, 7, 6)):
            bm.faces.new([v[i] for i in f])
        bm.to_mesh(me)
        bm.free()
        me.materials.append(fish)
        t = bpy.data.objects.new("tail", me)
        link_object(t)
        for q in (o, t):
            q.rotation_euler = rot
            q.location = V(at)
            parts.append(q)

    for i in range(6):
        a = i * 1.1
        one((0.07 * math.cos(a), 0.07 * math.sin(a), 0.37 + 0.015 * i), (rng.uniform(-0.4, 0.4), rng.uniform(-1.3, -0.7), a))
    one((0.38, -0.12, 0.03), (1.45, 0, 0.6))
    finish(parts, "fish_bucket", size=512)

    clear_scene()
    # A sign with a picture, no words
    wood, ice, snow = wood_mat(), ice_mat(), snow_mat()
    navy = paint_mat("Navy", "#2E4057", "#182433", "#4D6683")
    white = paint_mat("White", "#F7F4EA", "#B9B3A4", "#FFFFFF")
    orange = paint_mat("Orange", "#F2962F", "#A85A12", "#FFC26B")
    sky = paint_mat("Sky", "#8CCBE6", "#4D8FB2", "#C6EAF7")
    parts = [create_cylinder("post", (x, 0.03, 0.55), 0.05, 0.05, 1.1, vertices=10, mat=wood) for x in (-0.34, 0.34)]
    parts += [box((0, 0, 0.92), (0.98, 0.07, 0.74), wood, bevel=0.03), box((0, -0.03, 0.92), (0.86, 0.05, 0.62), sky, bevel=0.015)]
    y = -0.06

    def blot(x, z, rx, rz, m, d=0.0, tilt=0.0):
        parts.append(create_sculpted_ellipsoid("blot", (x, y - d, z), (rx, 0.016, rz), (0, tilt, 0), 18, 8, mat=m))

    blot(0, 0.66, 0.42, 0.06, white)
    blot(0, 0.87, 0.15, 0.2, navy)
    blot(0, 1.07, 0.105, 0.1, navy)
    blot(-0.16, 0.88, 0.035, 0.12, navy, 0, 0.45)
    blot(0.16, 0.88, 0.035, 0.12, navy, 0, -0.45)
    blot(0, 0.85, 0.1, 0.155, white, 0.01)
    blot(-0.035, 1.07, 0.045, 0.055, white, 0.01)
    blot(0.035, 1.07, 0.045, 0.055, white, 0.01)
    for x in (-0.038, 0.038):
        blot(x, 1.085, 0.014, 0.018, navy, 0.022)
    blot(0, 1.045, 0.03, 0.02, orange, 0.026)
    for x in (-0.065, 0.065):
        blot(x, 0.685, 0.05, 0.022, orange, 0.012)
    parts.append(create_sculpted_ellipsoid("hat", (0, 0, 1.31), (0.53, 0.09, 0.065), u_segments=22, v_rings=10, mat=snow))
    finish(parts, "penguin_sign", size=512)


ALL = [rock_a, rock_b, rock_c, wall_stones, crag, lighthouse, dock, net, lever, boat, props, plank, post, plants, greenery, beach, ice_ledges, ice_rocks, snow_rock, ice_slabs, snow_lumps, penguin_den, penguin_props]

if __name__ == "__main__":
    paths.COAST.mkdir(parents=True, exist_ok=True)
    wanted = [a for a in sys.argv[1:] if not a.startswith("-")]
    for f in ALL:
        if not wanted or f.__name__ in wanted:
            clear_scene()
            f()
