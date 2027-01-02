"""Bamboo Jungle's own animals: red pandas, peacocks, a peahen and rhinos, each with Idle, Walk and Action clips.

    python art/blender/jungle/build_jungle_animals.py            everything
    python art/blender/jungle/build_jungle_animals.py rhino      only this

Each body is soft shapes melted into one skin, painted by rule (which place gets which colour), then hung on a few bones.
They face -y. Every bone points straight up, so a turn about X nods (positive is nose down, or a leg swinging back),
about Y looks left and right, and about Z tips sideways.
"""

from jungle import *  # noqa: F403
from jungle import LEAF, V, bmesh, bpy, mat, paths, run, set_smooth, sheet
from common import add_pose_action, bake_character_textures, bind_mesh_to_armature, create_armature, export_glb, hex_to_linear, join_meshes, set_part_bone
from relief import add_relief, note_grain


def ball(at, size, turn=(0, 0, 0)):
    return create_sculpted_ellipsoid("ball", at, size, turn, 20, 14)


def limb(*points):
    return create_lofted_limb("limb", [(V(p), r, r) for p, r in points], segments=14)


def melt(parts, voxel, tris, smooth=6, shape=None):
    o = join_meshes(parts, "skin")
    bpy.context.view_layer.objects.active = o
    m = o.modifiers.new("Melt", "REMESH")
    m.mode, m.voxel_size = "VOXEL", voxel
    bpy.ops.object.modifier_apply(modifier=m.name)
    m = o.modifiers.new("Soft", "SMOOTH")
    m.factor, m.iterations = 0.5, smooth
    bpy.ops.object.modifier_apply(modifier=m.name)
    if shape:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bm.normal_update()
        for v, d in [(v, shape(v.co.copy(), v.normal.copy())) for v in bm.verts]:
            v.co += v.normal * d
        bm.to_mesh(o.data)
        bm.free()
    m = o.modifiers.new("Fewer", "DECIMATE")
    m.ratio = min(1, tris / (2 * len(o.data.polygons)))
    bpy.ops.object.modifier_apply(modifier=m.name)
    return o


def painted(o, name, rule):
    """Colours the skin: `rule(p, n)` gives a list of (colour, how much), each laid over the one before."""
    at = o.data.color_attributes.new("Paint", "FLOAT_COLOR", "POINT")
    set_smooth(o)
    for v in o.data.vertices:
        c = V((0, 0, 0))
        for colour, k in rule(v.co, v.normal):
            c = c.lerp(V(hex_to_linear(colour)[:3]), max(0, min(1, k)))
        at.data[v.index].color = (*c, 1)
    m = mat(name, "#F4F0EC", "#9A8C88", "#FFFFFF", ao_strength=0.5, ao_distance=0.15, grad_strength=0.2, noise_scale=9.0, noise_strength=0.25)
    nt = m.node_tree
    base = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"]
    mix, paint = nt.nodes.new("ShaderNodeMix"), nt.nodes.new("ShaderNodeVertexColor")
    paint.layer_name = "Paint"
    mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
    mix.inputs["Factor"].default_value = 1
    nt.links.new(base.links[0].from_socket, next(s for s in mix.inputs if s.identifier == "A_Color"))
    nt.links.new(paint.outputs["Color"], next(s for s in mix.inputs if s.identifier == "B_Color"))
    nt.links.new(next(s for s in mix.outputs if s.identifier == "Result_Color"), base)
    o.data.materials.clear()
    o.data.materials.append(m)


def hang(o, lines, sharp=6):
    """Ties the skin to the bones: each spot follows the nearest of `lines` (bone: from, to, thickness), blending between them."""
    groups = {b: o.vertex_groups.new(name=b) for b in lines}
    for v in o.data.vertices:
        w = {}
        for b, (p, q, r) in lines.items():
            p, q = V(p), V(q)
            t = max(0, min(1, (v.co - p).dot(q - p) / max(1e-6, (q - p).length_squared)))
            w[b] = (r / max(0.01, (v.co - p - (q - p) * t).length)) ** sharp
        top = sorted(w.items(), key=lambda x: -x[1])[:4]
        total = sum(k for _, k in top)
        for b, k in top:
            if k / total > 0.01:
                groups[b].add([v.index], k / total, "REPLACE")


def on(bone, *parts):
    for p in parts:
        set_part_bone(p, bone)
    return list(parts)


def eye(at, r, out):
    """A dark shiny eye with a spot of light in it."""
    dark, spark = paint_mat("Eye", "#1E1614", "#0C0807", "#3A2C28"), paint_mat("Spark", "#FFFFFF", "#FFFFFF", "#FFFFFF")
    a, o = V(at), V(out).normalized()
    return [create_sculpted_ellipsoid("eye", at, (r, r, r * 1.1), u_segments=12, v_rings=8, mat=dark), create_sculpted_ellipsoid("spark", tuple(a + o * r * 0.82 + V((0, 0, r * 0.42))), (r * 0.3,) * 3, u_segments=6, v_rings=5, mat=spark)]


def wave(frames, steps, pose):
    """Keys round a loop: `pose(t)` for t from 0 to 1, with the last the same as the first."""
    return {1 + round(frames * k / steps): pose((k % steps) / steps) for k in range(steps + 1)}


def done(name, parts, bones, clips, size=1024, sharp=50):
    note_grain(parts)
    o = join_meshes(parts, name)
    rough = [add_relief(s.material, {}) for s in o.material_slots if s.material]
    set_smooth(o)
    o.data.set_sharp_from_angle(angle=math.radians(sharp))
    bake_character_textures(o, str(paths.BAKES), f"jungle_{name}", albedo_size=size, rough_size=128, samples=6, bake_normal=any(rough), normal_strength=1.0, normal_size=size // 2)
    arm = create_armature(name + "_rig", [(b, at, tuple(V(at) + V((0, 0, 0.1))), up) for b, at, up in bones])
    bind_mesh_to_armature(o, arm)
    for clip, (frames, keys) in clips.items():
        add_pose_action(arm, clip, frames + 1, keys)
    out = paths.JUNGLE / f"{name}.glb"
    export_glb(arm, o, str(out))
    compress_glb(out)
    print(f"{name}: {sum(len(p.vertices) - 2 for p in o.data.polygons)} triangles, {out.stat().st_size // 1024} KB")


S = lambda t, k=1, off=0.0: math.sin(6.28319 * (t * k + off))
near = lambda p, c, r: max(0, min(1, (1.25 - math.sqrt(sum(((a - b) / s) ** 2 for a, b, s in zip(p, c, r)))) / 0.35))
over = lambda v, lo, hi: max(0, min(1, (v - lo) / (hi - lo)))


def red_panda():
    parts = [ball((0, 0, 0.35), (0.17, 0.33, 0.165)), ball((0, -0.2, 0.36), (0.165, 0.17, 0.17)), ball((0, 0.17, 0.35), (0.18, 0.18, 0.18)),
             limb(((0, -0.2, 0.4), 0.13), ((0, -0.38, 0.5), 0.13)), ball((0, -0.44, 0.55), (0.205, 0.165, 0.165)), ball((0, -0.57, 0.5), (0.088, 0.085, 0.065))]
    for s in (-1, 1):
        parts.append(ball((s * 0.13, -0.48, 0.51), (0.085, 0.08, 0.07)))
        parts.append(ball((s * 0.155, -0.4, 0.71), (0.068, 0.036, 0.08), (0, s * 0.45, 0)))
        for y, k in ((-0.2, 1), (0.2, 1.12)):
            parts.append(limb(((s * 0.1, y, 0.3), 0.085 * k), ((s * 0.115, y + 0.01, 0.14), 0.068), ((s * 0.115, y - 0.015, 0.045), 0.066)))
            parts.append(ball((s * 0.115, y - 0.05, 0.035), (0.07, 0.085, 0.04)))
    tail = [V((0, 0.3, 0.38)), V((0, 0.5, 0.35)), V((0, 0.72, 0.36)), V((0, 0.93, 0.45)), V((0, 1.05, 0.56))]
    parts.append(limb(*zip(tail, (0.065, 0.1, 0.115, 0.1, 0.05))))
    skin = melt(parts, 0.014, 7500, 5)

    def coat(p, n):
        c = [("#C2572A", 1), ("#DB7A3C", over(p.z, 0.44, 0.56) * (0.6 if p.y < 0.3 else 0))]
        if p.y > 0.34:
            ring = math.sin((p.y - 0.36) * 27)
            return c + [("#EBB476", over(ring, 0.1, 0.5)), ("#54271B", over(p.y, 0.97, 1.03))]
        c.append(("#35201C", max(over(0.27 - p.z, 0, 0.07), over(-n.z, 0.35, 0.75) if p.y > -0.3 else 0)))
        if p.y < -0.3:
            side = abs(p.x)
            q = (side, p.y, p.z)
            c += [("#FFF6E8", near(q, (0.15, -0.53, 0.505), (0.1, 0.13, 0.075))), ("#FFF6E8", near(q, (0, -0.64, 0.49), (0.09, 0.1, 0.06))), ("#FFF6E8", near(q, (0.095, -0.58, 0.645), (0.05, 0.08, 0.028))),
                  ("#8C3A1E", near(q, (0.105, -0.58, 0.48), (0.022, 0.1, 0.085)) * 0.9), ("#FFF6E8", over(p.z, 0.675, 0.7) if n.y < 0.3 else 0), ("#6B2C1C", near(q, (0.155, -0.44, 0.715), (0.036, 0.04, 0.046)) if n.y < 0 else 0)]
        return c

    painted(skin, "Fur", coat)
    lines = {"body": ((0, -0.15, 0.36), (0, 0.2, 0.36), 0.16), "head": ((0, -0.42, 0.56), (0, -0.55, 0.54), 0.17),
             "tail1": ((0, 0.36, 0.37), (0, 0.55, 0.36), 0.09), "tail2": ((0, 0.62, 0.36), (0, 0.78, 0.38), 0.09), "tail3": ((0, 0.88, 0.42), (0, 1.05, 0.56), 0.09)}
    bones = [("body", (0, 0.1, 0.34), None), ("head", (0, -0.3, 0.46), "body"), ("tail1", (0, 0.28, 0.38), "body"), ("tail2", (0, 0.56, 0.36), "tail1"), ("tail3", (0, 0.8, 0.39), "tail2")]
    for a, s in (("L", 1), ("R", -1)):
        for b, y in (("front", -0.2), ("back", 0.2)):
            lines[f"{b}{a}"] = ((s * 0.115, y, 0.17), (s * 0.115, y - 0.03, 0.03), 0.075)
            bones.append((f"{b}{a}", (s * 0.1, y, 0.28), "body"))
    hang(skin, lines)
    nose = paint_mat("Nose", "#2A1A18", "#120A09", "#55403C")
    bits = on("head", create_sculpted_ellipsoid("nose", (0, -0.655, 0.525), (0.034, 0.022, 0.025), u_segments=12, v_rings=8, mat=nose), create_lofted_limb("smile", [(V((s, y, z)), 0.006, 0.006) for s, y, z in ((-0.05, -0.627, 0.475), (-0.025, -0.648, 0.462), (0, -0.655, 0.476), (0.025, -0.648, 0.462), (0.05, -0.627, 0.475))], segments=5, mat=nose),
              *(e for s in (-1, 1) for e in eye((s * 0.082, -0.585, 0.583), 0.027, (s * 0.25, -1, 0.2))))
    idle = lambda t: {"body": ((0, 0.006 * S(t, 2), 0), (0, 0, 0)), "head": (None, (4 * S(t, 2, 0.1), 16 * S(t), 5 * S(t, 1, 0.2))), "tail1": (None, (0, 10 * S(t, 1, 0.1), 0)), "tail2": (None, (4 * S(t, 2), 16 * S(t, 1, 0.0), 0)), "tail3": (None, (6 * S(t, 2, 0.2), 22 * S(t, 1, -0.1), 0))}

    def walk(t):
        k = {"body": ((0, 0.012 * S(t, 2), 0), (0, 4 * S(t), 2 * S(t))), "head": (None, (3 * S(t, 2, 0.2), -4 * S(t), 0)), "tail1": (None, (-6, 8 * S(t, 1, -0.1), 0)), "tail2": (None, (-6, 12 * S(t, 1, -0.2), 0)), "tail3": (None, (-6, 14 * S(t, 1, -0.3), 0))}
        for n, o in (("frontL", 0), ("backR", 0.05), ("frontR", 0.5), ("backL", 0.55)):
            k[n] = ((0, 0.035 * max(0, -math.cos(6.28319 * (t + o))), 0), (24 * S(t, 1, o), 0, 0))
        return k

    up = lambda k, a: {"body": ((0, 0.13 * k, -0.02 * k), (-62 * k, 0, 0)), "head": (None, (45 * k, 12 * a * k, 8 * a * k)), "frontL": (None, (-62 * k, 0, (-34 - 16 * a) * k)), "frontR": (None, (-62 * k, 0, (34 - 16 * a) * k)), "backL": ((0, 0, 0), (62 * k, 0, 0)), "backR": ((0, 0, 0), (62 * k, 0, 0)), "tail1": (None, (42 * k, 0, 0)), "tail2": (None, (16 * k, 10 * a * k, 0)), "tail3": (None, (0, 16 * a * k, 0))}
    action = {1: up(0, 0), 9: up(1, 0), 15: up(1, 1), 21: up(1, -1), 27: up(1, 1), 33: up(1, -1), 39: up(1, 0), 49: up(0, 0)}
    done("red_panda", [skin, *bits], bones, {"Idle": (96, wave(96, 12, idle)), "Walk": (18, wave(18, 8, walk)), "Action": (48, action)})


def feather(at, d, side, long, wide, parts, tones, polys, lift, k=1.0):
    """One of the peacock's long feathers, with its eye."""
    tip = at + d * long
    face = V((0, -1, 0))
    polys["stem"].append([at - side * 0.012, at + side * 0.012, tip + side * 0.006, tip - side * 0.006])
    # Soft green on both sides of the stem, widening
    n = 5
    for s in (-1, 1):
        for i in range(n):
            a, b = 0.3 + 0.62 * i / n, 0.3 + 0.62 * (i + 1) / n
            w = lambda t: wide * (0.25 + 0.75 * t)
            polys["vane"].append([at + d * long * a, at + d * long * (a + 0.04) + side * s * w(a), at + d * long * (b + 0.02) + side * s * w(b), at + d * long * b])
    for j, (m, r) in enumerate((("green", 1.0), ("bronze", 0.76), ("teal", 0.55), ("blue", 0.34))):
        c = at + d * long * (0.93 - 0.018 * j) + face * (0.004 + 0.005 * j) + lift
        polys[m].append([c + (side * math.cos(a) * 0.088 + d * math.sin(a) * 0.115) * r * k for a in (6.28319 * i / 10 for i in range(10))])


def bird(name, fan=False, hen=False):
    blue, deep = ("#9A7B55", "#6E5436") if hen else ("#2360C8", "#173F96")
    parts = [ball((0, 0.02, 0.52), (0.155, 0.27, 0.165), (0.12, 0, 0)), ball((0, -0.13, 0.56), (0.135, 0.15, 0.15)), ball((0, 0.2, 0.52), (0.1, 0.18, 0.09)),
             limb(((0, -0.14, 0.6), 0.115), ((0, -0.225, 0.74), 0.075), ((0, -0.235, 0.89), 0.055), ((0, -0.265, 1.01), 0.055)), ball((0, -0.285, 1.03), (0.066, 0.085, 0.066))]
    for s in (-1, 1):
        parts.append(ball((s * 0.13, 0.06, 0.54), (0.05, 0.22, 0.12), (0.14, 0, s * 0.1)))
        parts.append(limb(((s * 0.07, 0.03, 0.42), 0.06), ((s * 0.07, 0.05, 0.3), 0.035)))
    skin = melt(parts, 0.011, 5000, 4)

    def coat(p, n):
        s = abs(p.x)
        if hen:
            return [("#A98A62", 1), ("#4F9A7A", over(p.z, 0.64, 0.72) * over(0.96 - p.z, 0, 0.06) * 0.8), ("#F3E8D2", over(0.5 - p.z, 0, 0.1) * 0.8 + over(-n.y, 0.4, 0.8) * over(0.64 - p.z, 0, 0.06) * 0.6), ("#7B5C3C", over(p.z, 0.99, 1.04)), ("#FFF7EA", near((s, p.y, p.z), (0.055, -0.32, 1.01), (0.03, 0.04, 0.026)))]
        bar = 1 if math.sin(p.y * 62 + p.z * 24) > 0 else 0
        return [(blue, 1), ("#2F84E0", over(p.z, 0.6, 0.85) * 0.7), ("#2C9C86", over(p.y, -0.02, 0.1) * over(n.z, 0.2, 0.6)), ("#E9DCC0", over(s, 0.135, 0.15) * over(p.y, -0.1, -0.06)), ("#3A3430", bar * over(s, 0.135, 0.15) * over(p.y, -0.1, -0.06)), ("#B5763C", over(s, 0.12, 0.14) * over(p.y, 0.16, 0.2)), ("#2A2A30", over(0.43 - p.z, 0, 0.05)), ("#FFFFFF", near((s, p.y, p.z), (0.055, -0.325, 1.012), (0.03, 0.045, 0.014))), ("#FFFFFF", near((s, p.y, p.z), (0.055, -0.315, 1.06), (0.03, 0.04, 0.01)))]

    painted(skin, "Plume", coat)
    lines = {"body": ((0, -0.08, 0.53), (0, 0.25, 0.53), 0.17), "neck": ((0, -0.22, 0.74), (0, -0.235, 0.88), 0.09), "head": ((0, -0.27, 1.02), (0, -0.32, 1.03), 0.075)}
    bones = [("body", (0, 0.03, 0.45), None), ("neck", (0, -0.17, 0.64), "body"), ("head", (0, -0.24, 0.96), "neck"), ("train", (0, 0.2, 0.5), "body"), ("legL", (0.07, 0.04, 0.42), "body"), ("legR", (-0.07, 0.04, 0.42), "body")]
    hang(skin, lines)
    horn, leg = paint_mat("Beak", "#D9C9A4", "#8E7C58", "#F5EBD0"), paint_mat("Leg", "#A99A80", "#6C5E48", "#CFC2A8")
    bits = on("head", create_cylinder("beak", (0, -0.385, 1.018), 0.027, 0.004, 0.09, (math.pi / 2 + 0.25, 0, 0), 8, mat=horn), *(e for s in (-1, 1) for e in eye((s * 0.053, -0.322, 1.036), 0.0155, (s, -0.6, 0.3))))
    crest = paint_mat("Crest", blue, deep, "#6FA8F0") if not hen else paint_mat("Crest", "#7B5C3C", "#4B3520", "#A98A62")
    for i in range(5):
        a = (i - 2) * 0.3
        tip = V((0.02 * (i - 2), -0.25 + 0.16 * math.sin(0.35 + abs(a) * 0.2) * 0.6, 1.085 + 0.1 * math.cos(a)))
        bits += on("head", create_lofted_limb("crest", [(V((0, -0.265, 1.08)), 0.005, 0.005), (tip, 0.004, 0.004)], segments=4, mat=crest), create_sculpted_ellipsoid("crest", tuple(tip), (0.016, 0.008, 0.02), u_segments=8, v_rings=5, mat=crest))
    for s, b in ((1, "legL"), (-1, "legR")):
        x = s * 0.07
        bits += on(b, create_lofted_limb("shin", [(V((x, 0.05, 0.33)), 0.02, 0.02), (V((x, 0.065, 0.2)), 0.014, 0.014), (V((x, 0.02, 0.02)), 0.014, 0.014)], segments=6, mat=leg), *(create_lofted_limb("toe", [(V((x, 0.02, 0.018)), 0.013, 0.013), (V((x + math.sin(a) * 0.09, 0.02 - math.cos(a) * 0.1, 0.01)), 0.006, 0.006)], segments=5, mat=leg) for a in (-0.5, 0, 0.5, 3.14)))
    if hen:
        brown = mat("HenTail", "#8A6B47", "#553D26", "#B8996E", **LEAF)
        for i in range(7):
            a = (i - 3) * 0.13
            d, side = V((math.sin(a), math.cos(a), -0.12)), V((math.cos(a), -math.sin(a), 0))
            p = V((0, 0.24, 0.52 + 0.004 * i))
            bits += on("train", sheet([[p - side * 0.02, p + d * 0.34 - side * 0.045, p + d * 0.4, p + d * 0.34 + side * 0.045, p + side * 0.02]], brown))
    else:
        tones = {"stem": mat("Stem", "#CDB878", "#8D7A42", "#EEE0AE"), "vane": mat("Vane", "#3E9E62", "#1E5A3E", "#82CC7C", **LEAF), "green": mat("EyeGreen", "#6FBF5A", "#3A7A3A", "#A8E07C"), "bronze": mat("EyeBronze", "#D99C3C", "#9A6420", "#F4C870"), "teal": mat("EyeTeal", "#22A6A8", "#106468", "#62D8D0"), "blue": mat("EyeBlue", "#1D2E8E", "#0E1650", "#3C58C8")}
        polys = {k: [] for k in tones}
        if fan:
            for row, (n, long, sweep) in enumerate(((19, 1.22, 1.62), (16, 0.98, 1.5), (13, 0.74, 1.36), (9, 0.5, 1.15))):
                for i in range(n):
                    a = -sweep + 2 * sweep * i / (n - 1)
                    d = V((math.sin(a), 0.1, math.cos(a))).normalized()
                    side = V((math.cos(a), 0, -math.sin(a)))
                    feather(V((0, 0.25 - 0.022 * row, 0.52)), d, side, long, 0.085 - 0.01 * row, parts, tones, polys, V((0, 0, 0)), 1 - 0.07 * row)
            front = [sheet(p, tones[k], around=(0, 9, 0.5)) for k, p in polys.items()]
            # The back of the fan: plain brown-grey, so it is not see-through from behind
            grey, n = mat("FanBack", "#8C8466", "#5C5640", "#B4AC8A", **LEAF), 20
            rim = [V((math.sin(a) * 1.1, 0.375, 0.52 + math.cos(a) * 1.1)) for a in (-1.68 + 3.36 * i / n for i in range(n + 1))]
            front.append(sheet([[V((0, 0.262, 0.5)), p, q] for p, q in zip(rim, rim[1:])], grey, around=(0, -9, 0.5)))
            green_ = mat("FanFront", "#2C7C58", "#174A38", "#4FA878", **LEAF)
            front.append(sheet([[V((0, 0.254, 0.5)), p - V((0, 0.012, 0)), q - V((0, 0.012, 0))] for p, q in zip(rim, rim[1:])], green_, around=(0, 9, 0.5)))
            bits += on("train", *front)
        else:
            for row, (n, long, sweep) in enumerate(((9, 1.4, 0.2), (8, 1.12, 0.19), (7, 0.84, 0.18), (5, 0.56, 0.15))):
                for i in range(n):
                    a = -sweep + 2 * sweep * i / (n - 1)
                    d = V((math.sin(a), math.cos(a), -0.27 + 0.012 * row)).normalized()
                    side = V((math.cos(a), -math.sin(a), -0.45 * a / sweep * 0.6)).normalized()
                    before = {k: len(v) for k, v in polys.items()}
                    feather(V((0, 0.18, 0.55 + 0.018 * row)), d, side, long, 0.06, parts, tones, polys, V((0, 0, 0)), 0.72)
                    # Eyes lie on top here, not in front
                    for j, k in enumerate(("green", "bronze", "teal", "blue")):
                        for p in polys[k][before[k]:]:
                            for c in p:
                                c += V((0, 0.004 + 0.005 * j, 0.006 + 0.005 * j))
            bits += on("train", *(sheet(p, tones[k]) for k, p in polys.items()))
    idle = lambda t: {"body": ((0, 0.004 * S(t, 2), 0), (0, 0, 0)), "neck": (None, (5 * S(t, 2), 10 * S(t), 0)), "head": (None, (-5 * S(t, 2), 18 * S(t, 1, 0.1), 0)), "train": (None, (3 * S(t, 1, 0.3), 0, 4 * S(t))) if fan else (None, (0, 3 * S(t), 0))}

    def walk(t):
        k = {"body": ((0, 0.012 * S(t, 2), 0), (0, 0, 3 * S(t))), "neck": (None, (9 * S(t, 2, 0.1), 0, 0)), "head": (None, (-9 * S(t, 2, 0.1), 0, 0)), "train": (None, (0, 5 * S(t, 1, -0.2), 0))}
        for n, o in (("legL", 0), ("legR", 0.5)):
            k[n] = ((0, 0.06 * max(0, -math.cos(6.28319 * (t + o))), 0), (25 * S(t, 1, o), 0, 0))
        return k

    def proud(t):
        k = math.sin(math.pi * t)
        return {"body": ((0, 0, 0), (-8 * k, 0, 0)), "neck": (None, (-14 * k, 0, 0)), "head": (None, (20 * k, 14 * S(t, 2) * k, 0)), "legL": (None, (8 * k, 0, 0)), "legR": (None, (8 * k, 0, 0)), "train": (None, (4 * k, 0, 7 * S(t, 4) * k) if fan else (14 * k, 10 * S(t, 2) * k, 0))}
    done(name, [skin, *bits], bones, {"Idle": (96, wave(96, 12, idle)), "Walk": (24, wave(24, 8, walk)), "Action": (48, wave(48, 16, proud))})


def peacock():
    bird("peacock_fan", fan=True)
    clear_scene()
    bird("peacock")
    clear_scene()
    bird("peahen", hen=True)


def rhino():
    """An Indian rhino, the one with a single horn and skin like armour."""
    parts = [ball((0, 0.05, 0.86), (0.54, 0.98, 0.5)), ball((0, -0.42, 0.92), (0.49, 0.5, 0.48)), ball((0, 0.56, 0.92), (0.49, 0.5, 0.48)), ball((0, 0.08, 0.72), (0.52, 0.78, 0.38)),
             limb(((0, -0.7, 0.92), 0.38), ((0, -1.0, 0.84), 0.29), ((0, -1.25, 0.74), 0.235)), ball((0, -1.28, 0.74), (0.225, 0.3, 0.215), (0.35, 0, 0)), ball((0, -1.55, 0.58), (0.175, 0.17, 0.15)), ball((0, -1.6, 0.52), (0.13, 0.11, 0.085))]
    for s in (-1, 1):
        for y, r in ((-0.48, 0.18), (0.6, 0.195)):
            parts.append(limb(((s * 0.28, y, 0.74), r * 1.3), ((s * 0.29, y + 0.02, 0.4), r * 0.95), ((s * 0.29, y, 0.14), r * 0.86), ((s * 0.29, y - 0.02, 0.05), r * 1.0)))
        parts.append(limb(((s * 0.15, -1.1, 0.96), 0.07), ((s * 0.19, -1.09, 1.07), 0.075), ((s * 0.215, -1.1, 1.16), 0.04)))
    parts.append(limb(((0, 1.0, 0.98), 0.055), ((0, 1.07, 0.78), 0.035), ((0, 1.08, 0.56), 0.04)))

    # Where one plate of armour meets the next: behind the neck, behind the shoulder, before the hips, and along the legs
    def seam(p):
        bend = 0.1 * math.cos(p.z * 3.4)
        a = [abs(p.y + 0.84 + 0.3 * (p.z - 0.9)) / 0.055, abs(p.y + 0.2 - bend) / 0.05, abs(p.y - 0.36 + bend) / 0.05]
        k = min(a) if p.z > 0.5 else 9
        if abs(p.x) > 0.24 and (-0.74 < p.y < -0.24 or 0.38 < p.y < 0.92):
            k = min(k, abs(p.z - 0.58 - 0.05 * math.sin(p.y * 6)) / 0.04)
        return math.exp(-k * k)

    def hide(p, n):
        d = -0.034 * seam(p)
        ahead = min((math.exp(-((q / 0.13) ** 2)) for q in (p.y + 0.06, p.y - 0.55, p.y + 0.62)), key=lambda x: -x) if p.z > 0.55 else 0
        knobs = max(0, noise.noise(p * 17)) if abs(n.x) > 0.3 and p.y > -0.7 else 0
        return d + 0.02 * ahead + 0.014 * knobs + 0.008 * noise.noise(p * 5)

    skin = melt(parts, 0.026, 8500, 5, hide)
    painted(skin, "Hide", lambda p, n: [("#8E9196", 1), ("#B2B4B6", over(n.z, 0.3, 0.9) * 0.7), ("#B9948C", (seam(p) * 0.8)), ("#C2A89E", near(p, (0, -1.68, 0.53), (0.16, 0.09, 0.09)) * 0.7), ("#7A5F48", over(0.34 - p.z, 0, 0.3) * 0.75), ("#77737A", near((abs(p.x), p.y, p.z), (0.21, -1.15, 1.1), (0.04, 0.03, 0.06)) * 0.6), ("#55504E", over(p.y, 1.02, 1.06) * over(0.66 - p.z, 0, 0.06))])
    lines = {"body": ((0, -0.5, 0.88), (0, 0.65, 0.88), 0.45), "head": ((0, -1.08, 0.82), (0, -1.55, 0.62), 0.24), "tail": ((0, 1.05, 0.85), (0, 1.08, 0.56), 0.06)}
    bones = [("body", (0, 0.05, 0.8), None), ("head", (0, -0.85, 0.88), "body"), ("earL", (0.16, -1.1, 0.98), "head"), ("earR", (-0.16, -1.1, 0.98), "head"), ("tail", (0, 1.0, 0.96), "body")]
    for a, s in (("L", 1), ("R", -1)):
        lines[f"ear{a}"] = ((s * 0.19, -1.1, 1.05), (s * 0.215, -1.1, 1.16), 0.06)
        for b, y in (("front", -0.48), ("back", 0.6)):
            lines[f"{b}{a}"] = ((s * 0.29, y, 0.42), (s * 0.29, y, 0.06), 0.2)
            bones.append((f"{b}{a}", (s * 0.29, y, 0.68), "body"))
    hang(skin, lines)
    horn, nail, dark = mat("Horn", "#A59478", "#574A38", "#D8CAB0", noise_scale=14.0, noise_strength=0.35), paint_mat("Nail", "#D8CDB8", "#948872", "#F4ECDC"), paint_mat("Nostril", "#5C4A46", "#3A2C2A", "#7C6863")
    bits = on("head", create_lofted_limb("horn", [(V((0, -1.5, 0.68)), 0.105, 0.12), (V((0, -1.56, 0.8)), 0.075, 0.085), (V((0, -1.6, 0.92)), 0.045, 0.05), (V((0, -1.575, 1.05)), 0.012, 0.012)], segments=12, mat=horn),
              *(create_sculpted_ellipsoid("nostril", (s * 0.085, -1.69, 0.59), (0.026, 0.018, 0.032), u_segments=8, v_rings=6, mat=dark) for s in (-1, 1)), *(e for s in (-1, 1) for e in eye((s * 0.198, -1.34, 0.815), 0.036, (s, -0.7, 0.3))))
    for a, s in (("L", 1), ("R", -1)):
        for b, y, r in (("front", -0.5, 0.18), ("back", 0.58, 0.195)):
            bits += on(f"{b}{a}", *(create_sculpted_ellipsoid("nail", (s * 0.29 + math.sin(k) * r * 0.93, y - math.cos(k) * r * 0.93, 0.055), (0.055, 0.032, 0.06), (0, 0, k), 8, 6, mat=nail) for k in (-0.7, 0, 0.7)))
    flick = lambda t, o: 22 * max(0, S(t, 3, o)) ** 4
    idle = lambda t: {"body": ((0, 0.008 * S(t, 2), 0), (0, 0, 0.6 * S(t))), "head": (None, (5 * S(t, 1, 0.2), 9 * S(t), 0)), "earL": (None, (flick(t, 0), 0, 0)), "earR": (None, (flick(t, 0.37), 0, 0)), "tail": (None, (0, 0, 20 * S(t, 3)))}

    def walk(t):
        k = {"body": ((0, 0.018 * S(t, 2), 0), (0, 1.5 * S(t), 2 * S(t))), "head": (None, (4 * S(t, 2, 0.1), -2 * S(t), 0)), "tail": (None, (0, 0, 14 * S(t)))}
        for n, o in (("frontL", 0), ("backL", 0.25), ("frontR", 0.5), ("backR", 0.75)):
            k[n] = ((0, 0.06 * max(0, -math.cos(6.28319 * (t + o))), 0), (17 * S(t, 1, o), 0, 0))
        return k

    def toss(t):
        k = math.sin(math.pi * t) ** 0.7
        return {"body": ((0, 0, 0), (-3 * k, 0, 2 * S(t, 2) * k)), "head": (None, (-20 * k - 10 * S(t, 3) * k, 8 * S(t, 2) * k, 0)), "earL": (None, (20 * S(t, 4) * k, 0, 0)), "earR": (None, (-20 * S(t, 4) * k, 0, 0)), "tail": (None, (-35 * k, 0, 30 * S(t, 4) * k))}
    done("rhino", [skin, *bits], bones, {"Idle": (120, wave(120, 24, idle)), "Walk": (34, wave(34, 8, walk)), "Action": (48, wave(48, 16, toss))})


if __name__ == "__main__":
    run([red_panda, peacock, rhino])
