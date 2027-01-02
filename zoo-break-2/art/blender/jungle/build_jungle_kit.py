"""What people built in Bamboo Jungle: the pagoda on its rock, the tree-stump lookout, the rope bridge's parts, garden walls,
gateways, lanterns, the tea house, picture signs, and the animals' climbing frames.

    python art/blender/jungle/build_jungle_kit.py            everything
    python art/blender/jungle/build_jungle_kit.py pagoda     only these

`pagoda_rock` and `tree_stump` follow art/levels/bamboo-jungle.json, so rebuild them if those outlines change.
Fronts face -y, which is towards the camera in the game.
"""

from jungle import *  # noqa: F403
from jungle import LAYOUT, LEAF, V, finish, green, mat, moss_stone, run, sheet
from build_coast_kit import smooth_outline
from build_jungle_flora import canopy, culm
from mathutils import Matrix
from relief import grow_on


def lacquer(base="#C23A2C", dark="#6E1A18", light="#E8705A"):
    return mat("Lacquer", base, dark, light, ao_strength=0.55, grad_strength=0.22, noise_scale=6.0, noise_strength=0.18, roughness=0.55)


def gold():
    return paint_mat("Gold", "#EDB93C", "#97661A", "#FFE592")


def tile(base="#3E7C78", dark="#1C403F", light="#7FB9AC"):
    return mat("Tile", base, dark, light, ao_distance=0.2, ao_strength=0.75, grad_strength=0.45, noise_scale=6.0, noise_strength=0.3, roughness=0.6)


def plaster():
    return mat("Plaster", "#F3E7CB", "#A8916C", "#FFF9E8", ao_distance=0.4, ao_strength=0.5, grad_strength=0.2, noise_scale=3.0, noise_strength=0.22)


def cane(m=None):
    return m or mat("Cane", "#D9B65E", "#7E5C22", "#F5E09A", noise_scale=9.0, noise_strength=0.25, ao_strength=0.55)


def pole(a, b, r, parts, m, ring=None, sides=8, gap=0.34):
    """A bamboo pole between two points, with its joints showing."""
    a, b = V(a), V(b)
    parts.append(culm(lambda t: a + (b - a) * t, r, m, ring or mat("Joint", "#F3E4A8", "#A98A42", "#FFF7D2", ao_strength=0.3), sides, gap))


def lash(at, r, parts, axis=(0, 0, 0)):
    for k in (-1, 1):
        parts.append(create_torus("lash", r, 0.016, tuple(V(at) + V((0, 0, k * 0.014))), axis, 10, 5, mat=rope_mat()))


def oct_ring(r, z, lift=0.0, sides=8, per=4, turn=math.pi / 8):
    """A ring round an eight-sided shape, rising towards its corners."""
    out = []
    for s in range(sides):
        a, b = (V((math.cos(turn + 6.28319 * k / sides), math.sin(turn + 6.28319 * k / sides), 0)) * r for k in (s, s + 1))
        for i in range(per):
            t = i / per
            p = a + (b - a) * t
            p.z = z + lift * abs(2 * t - 1) ** 2.6
            out.append(p)
    return out


def tiled_roof(r, z, rise, lift, parts, t, trim, top=0.36, sides=8, turn=math.pi / 8, ribs=5):
    """A roof that sweeps up at its corners, with rows of round tiles running down it."""
    levels = [(1.0, 0.0, 1.0), (0.8, 0.2, 0.42), (0.6, 0.46, 0.14), (top, 1.0, 0.0)]
    ring = lambda k, h, l, up=0.0: oct_ring(r * k, z + rise * h + up, lift * l, sides, 4, turn)
    parts.append(prism([ring(0.7, 0.0, 0.3, -0.03), ring(0.99, 0, 1, -0.05), ring(1.02, 0, 1, 0.01)], trim, "eave"))
    parts.append(prism([ring(*l, 0.03) for l in levels], t, "roof"))
    for s in range(sides):
        a, b = (V((math.cos(turn + 6.28319 * k / sides), math.sin(turn + 6.28319 * k / sides), 0)) for k in (s, s + 1))
        for i in range(ribs):
            u = (i + 0.5) / ribs
            at = lambda k, h, l: (a + (b - a) * u) * r * k + V((0, 0, z + rise * h + lift * l * abs(2 * u - 1) ** 2.6 + 0.04))
            parts.append(create_lofted_limb("tiles", [(at(*l), 0.032 * (r / 1.7) ** 0.5, 0.032) for l in levels], segments=6, mat=t))
        edge = [a * r * k + V((0, 0, z + rise * h + lift * l + 0.055)) for k, h, l in levels]
        parts.append(create_lofted_limb("hip", [(edge[0] + a * 0.12 + V((0, 0, 0.1)), 0.03, 0.03), *((p, 0.05, 0.05) for p in edge)], segments=7, mat=trim))


def pagoda():
    """Three storeys, each smaller than the one below, with swept-up roofs, and lights on inside."""
    red, wall, t, g = lacquer(), plaster(), tile(), gold()
    glow, stone, lattice = mat("Glow", "#FFD98A", "#F0A840", "#FFF6D0", ao_strength=0.1), moss_stone("Flag"), lacquer("#8E2A22", "#4A1413", "#B8503F")
    parts = [prism([oct_ring(1.2, -0.02), oct_ring(1.2, 0.12), oct_ring(1.14, 0.15)], stone, "step")]
    z = 0.14
    for k, (r, h, reach, rise) in enumerate(((0.9, 1.42, 1.78, 0.5), (0.68, 0.95, 1.42, 0.44), (0.5, 0.82, 1.1, 0.62))):
        parts.append(prism([oct_ring(r, z - 0.05), oct_ring(r, z + h)], wall, "wall"))
        for zz, hh in ((z + 0.03, 0.1), (z + h * 0.5, 0.05), (z + h - 0.12, 0.13)):
            parts.append(prism([oct_ring(r + 0.035, zz), oct_ring(r + 0.035, zz + hh)], red, "beam"))
        for s in range(8):
            c = math.pi / 8 + s * math.pi / 4
            parts.append(create_cylinder("column", (math.cos(c) * (r + 0.02), math.sin(c) * (r + 0.02), z + h / 2), 0.062 - 0.01 * k, 0.055 - 0.01 * k, h, vertices=9, mat=red))
            a = s * math.pi / 4
            d, side = V((math.cos(a), math.sin(a), 0)), V((-math.sin(a), math.cos(a), 0))
            wide, mid = r * 0.765, d * r * 0.924
            if k == 0 and s in (2, 6):
                # Doors, front and back
                parts.append(box(tuple(mid + d * 0.03 + V((0, 0, z + 0.56))), (0.06, wide * 0.74, 1.04), lattice, (0, 0, a), 0.01))
                for u in (-1, 1):
                    parts.append(box(tuple(mid + d * 0.07 + side * u * wide * 0.17 + V((0, 0, z + 0.55))), (0.03, wide * 0.3, 0.94), red, (0, 0, a), 0.01))
                    parts.append(create_sculpted_ellipsoid("knob", tuple(mid + d * 0.1 + side * u * 0.05 + V((0, 0, z + 0.52))), (0.03, 0.03, 0.03), u_segments=8, v_rings=6, mat=g))
                continue
            wz, wh = z + h * 0.72, h * 0.34
            parts.append(box(tuple(mid + d * 0.01 + V((0, 0, wz - wh * 0.06))), (0.04, wide * 0.66, wh), glow, (0, 0, a), 0.005))
            for u in (-0.34, -0.12, 0.12, 0.34):
                parts.append(box(tuple(mid + d * 0.035 + side * u * wide + V((0, 0, wz - wh * 0.06))), (0.035, 0.022, wh + 0.03), lattice, (0, 0, a), 0))
            parts.append(box(tuple(mid + d * 0.035 + V((0, 0, wz - wh * 0.06))), (0.03, wide * 0.68, 0.022), lattice, (0, 0, a), 0))
        if k:
            # A balcony rail round the upper storeys
            for zz in (0.13, 0.27):
                line = oct_ring(r + 0.2, z + zz)
                parts.append(create_lofted_limb("rail", [(p, 0.016, 0.016) for p in line + line[:1]], segments=5, mat=red))
            for p in oct_ring(r + 0.2, z + 0.13, per=2):
                parts.append(create_cylinder("baluster", tuple(p), 0.018, 0.018, 0.34, vertices=5, mat=red))
        tiled_roof(reach, z + h, rise, 0.24 - 0.04 * k, parts, t, g, top=(0.42, 0.4, 0.1)[k], ribs=5 - k)
        if k < 2:
            for s in range(8):
                c = math.pi / 8 + s * math.pi / 4
                p = V((math.cos(c), math.sin(c), 0)) * (reach + 0.05)
                parts.append(create_cylinder("bell", (p.x, p.y, z + h + 0.1), 0.05, 0.02, 0.1, vertices=7, mat=g))
        z += h + rise * 0.9
    for dz, r in ((0.08, 0.13), (0.22, 0.1), (0.35, 0.075), (0.46, 0.055)):
        parts.append(create_sculpted_ellipsoid("ball", (0, 0, z + dz), (r, r, r * 0.8), u_segments=14, v_rings=8, mat=g))
    parts.append(create_cylinder("spire", (0, 0, z + 0.62), 0.03, 0.006, 0.36, vertices=7, mat=g))
    finish(parts, "pagoda", size=2048, tris=15500, edge=40)


def masonry(outline, mid, h, rng, stone, parts, skip, rows=4):
    """Courses of big worn blocks round an outline."""
    lengths = [(b - a).length for a, b in zip(outline, outline[1:] + outline[:1])]
    total = sum(lengths)

    def along(s):
        s %= total
        for i, l in enumerate(lengths):
            if s <= l:
                a, b = outline[i], outline[(i + 1) % len(outline)]
                return a + (b - a) * (s / l), (b - a).normalized()
            s -= l
        return outline[0], V((1, 0, 0))

    tall = h / rows
    for row in range(rows):
        s, stop = rng.uniform(0, 0.5), total
        stop += s
        while s < stop - 0.12:
            w = min(rng.uniform(0.55, 1.05), stop - s)
            p, d = along(s + w / 2)
            out = (p - mid).normalized()
            inset = 0.05 * row + rng.uniform(-0.03, 0.05)
            o = box(tuple(p - out * (0.12 + inset) + V((0, 0, tall * (row + 0.5)))), (w - 0.02, 0.46, tall - 0.015), stone, (0, 0, math.atan2(d.y, d.x)), 0.06)
            for v in o.data.vertices:
                v.co += V((noise.noise(v.co * 4 + p * 9), noise.noise(v.co * 4 - p * 7), noise.noise(v.co * 5 + p * 5) * 0.5)) * 0.045
            parts.append(o)
            s += w


def pagoda_rock():
    """The terrace under the pagoda: old blocks with moss in every joint, and a flagged floor on top."""
    c = LAYOUT["climbs"][0]
    ox, oy = c["tower"][:2]
    rng, h = random.Random(5), c["height"]
    line = smooth_outline([V((x - ox, y - oy, 0)) for x, y in c["rock"]], 4)
    mid = sum(line, V((0, 0, 0))) / len(line)
    stone, flag, green_ = moss_stone(), mat("Flag", "#B5AD97", "#67614F", "#DDD6BE", ao_distance=0.3, ao_strength=0.75, grad_strength=0.25, noise_scale=3.0, noise_strength=0.34), mat("Moss", "#7E9C48", "#40592A", "#B4CB70", noise_scale=6.0, noise_strength=0.35)
    grow_on(stone, 3, moss=0.84)
    grow_on(flag, 8, lichen=False, moss=1.12)
    at = lambda k, z: [mid + (p - mid) * k + V((0, 0, z)) for p in line]
    parts = [prism([at(0.96, -0.3), at(0.93, h - 0.03)], green_, "core")]
    masonry(line, mid, h - 0.04, rng, stone, parts, None)
    shape = lambda p, d: min(((p - a) - (b - a) * max(0, min(1, (p - a).dot(b - a) / (b - a).length_squared))).length for a, b in zip(line, line[1:] + line[:1])) > d
    y = -2.9
    while y < 2.9:
        deep = rng.uniform(0.42, 0.56)
        x = -3.1 + rng.uniform(0, 0.4)
        while x < 3.1:
            w = rng.uniform(0.45, 0.85)
            p = V((x + w / 2, y + deep / 2, 0))
            if abs(p.x - mid.x) < 2.85 - w / 2 and abs(p.y - mid.y) < 2.75 - deep / 2 and shape(p, 0.42):
                parts.append(box((p.x, p.y, h - 0.03 + rng.uniform(-0.006, 0.008)), (w - 0.035, deep - 0.035, 0.1), flag, (rng.uniform(-0.01, 0.01), 0, rng.uniform(-0.02, 0.02)), 0.03))
            x += w
        y += deep
    finish(parts, "pagoda_rock", size=2048, tris=12000, edge=40)


def tree_stump():
    """The stump of a giant tree, made into a lookout: a plank deck on top with a bamboo rail, and somebody's tiny front door."""
    c = LAYOUT["climbs"][1]
    ox, oy = sum(p[0] for p in c["rock"]) / len(c["rock"]), 34.3
    rng, h = random.Random(8), c["height"]
    line = smooth_outline([V((x - ox, y - oy, 0)) for x, y in c["rock"]], 12)
    mid = V((0, 0, 0))
    n = len(line)
    bark, moss, deck, post, r = mat("FigBark", "#8A6A4A", "#3A2719", "#BB9670", noise_scale=5.0, noise_strength=0.38), mat("Moss", "#7E9C48", "#40592A", "#B4CB70", noise_scale=6.0, noise_strength=0.35), wood_mat("Plank0", "#C59A68"), cane(), rope_mat()
    grow_on(bark, 4, lichen=False, moss=0.8)
    levels = [(-0.1, 0.34), (0.12, 0.26), (0.4, 0.13), (0.8, 0.05), (1.3, 0.02), (1.8, 0.03), (h - 0.05, 0.05), (h + 0.01, -0.02)]
    foot = V((c["net"]["foot"][0] - ox, c["net"]["foot"][1] - oy, 0))
    rings = []
    for z, out in levels:
        ring = []
        for p in line:
            d = (p - mid).normalized()
            a = math.atan2(d.y, d.x)
            ridge = 0.055 * math.sin(a * 23 + 2 * noise.noise(V((a * 2, z, 0)))) + 0.05 * math.sin(a * 9 + 1.3)
            root = max(0, math.sin(a * 7 + 0.8)) ** 2
            calm = min(1, max(0, (p - foot).length - 0.9))
            ring.append(p + d * ((out * (0.35 + 1.3 * root) + ridge * (1 if z < h else 0.4)) * (0.25 + 0.75 * calm)) + V((0, 0, z)))
        rings.append(ring)
    parts = [prism(rings, bark, "trunk")]
    # The face with the ropes is cut slantwise, to face whoever looks down from the south
    top = V((c["net"]["top"][0] - ox, c["net"]["top"][1] - oy, 0))
    out = (foot - top).normalized()
    wide = V((-out.y, out.x, 0))
    def span(row):
        """Where the deck starts and ends along this row of planks."""
        xs = []
        for a, b in zip(line, line[1:] + line[:1]):
            if (a.y > row) != (b.y > row):
                xs.append(a.x + (b.x - a.x) * (row - a.y) / (b.y - a.y))
        return (min(xs), max(xs)) if len(xs) > 1 else None
    y = min(p.y for p in line) + 0.02
    while y < max(p.y for p in line):
        ends = [span(y + k) for k in (0.03, 0.18)]
        if all(ends):
            x0, x1 = max(e[0] for e in ends) + 0.03, min(e[1] for e in ends) - 0.03
            if x1 - x0 > 0.5:
                parts.append(box(((x0 + x1) / 2 + rng.uniform(-0.02, 0.02), y + 0.11, h + 0.005 + rng.uniform(-0.006, 0.006)), (x1 - x0, 0.205, 0.07), deck, bevel=0.015))
        y += 0.22
    # A rail all round, open where the bridge and the ropes arrive
    bridge = LAYOUT["bridges"][0]["pts"][-1][0] - ox
    last, run_, gap = None, 9.0, 0.72
    for i in range(n + 1):
        p = line[i % n]
        q = p - (p - mid).normalized() * 0.14
        if (q.y < -1.1 and abs(q.x - bridge) < 1.2) or (abs((p - foot).dot(wide)) < 0.72 and (p - top).dot(out) > 0):
            last, run_ = None, 9.0
            continue
        if last is not None:
            run_ += (q - prev).length
        prev = q
        if run_ < gap and i < n:
            continue
        pole(q + V((0, 0, h - 0.1)), q + V((0, 0, h + 0.62)), 0.045, parts, post)
        if last is not None:
            for z in (0.3, 0.54):
                pole(last + V((0, 0, h + z)), q + V((0, 0, h + z)), 0.028, parts, post, sides=6)
            lash(q + V((0, 0, h + 0.54)), 0.05, parts)
        last, run_ = q, 0.0
    # A round door in the bark, and a lit window on each side of the ropes
    door, trim, glow = lacquer("#3D8A7C", "#1B453F", "#7CC0AE"), wood_mat("Beam", "#B98A58"), mat("Glow", "#FFD98A", "#F0A840", "#FFF6D0", ao_strength=0.1)
    face = lambda x: min((p for p in line if p.y < 0), key=lambda p: abs(p.x - x)).y - 0.07
    dx = 16.75 - ox
    parts.append(create_cylinder("frame", (dx, face(dx), 0.42), 0.34, 0.34, 0.16, (math.pi / 2, 0, 0), 18, mat=trim))
    parts.append(create_cylinder("door", (dx, face(dx) - 0.04, 0.42), 0.27, 0.27, 0.16, (math.pi / 2, 0, 0), 18, mat=door))
    parts.append(create_sculpted_ellipsoid("knob", (dx + 0.15, face(dx) - 0.14, 0.42), (0.03, 0.03, 0.03), u_segments=8, v_rings=6, mat=gold()))
    red = lacquer()
    middle = top + out * next(d / 50 for d in range(200) if min((top + out * d / 50 - p).length for p in line) < 0.08)
    for side, z, s in ((-1.05, 1.05, 0.15), (1.05, 1.25, 0.15)):
        # Little shuttered windows with a light on
        pieces = [box((0, 0, 0), (s * 2 + 0.1, 0.16, s * 2 + 0.1), trim, bevel=0.015), box((0, -0.03, 0), (s * 2, 0.13, s * 2), glow, bevel=0.005)]
        pieces += [box((0, -0.1, 0), (0.028, 0.02, s * 2), trim, bevel=0), box((0, -0.1, 0), (s * 2, 0.02, 0.028), trim, bevel=0), box((0, -0.1, -s - 0.09), (s * 2 + 0.2, 0.16, 0.05), trim, bevel=0.01)]
        for k in (-1, 1):
            pieces.append(box((k * (s * 1.5 + 0.06), -0.1, 0), (s * 0.95, 0.04, s * 2 + 0.06), red, (0, 0, k * 0.35), 0.01))
        bpy.context.view_layer.update()
        where = Matrix.Translation(middle + wide * side + out * 0.07 + V((0, 0, z))) @ Matrix.Rotation(math.atan2(out.x, -out.y), 4, "Z")
        for o in pieces:
            o.data.transform(where @ o.matrix_world)
            o.matrix_world.identity()
        parts += pieces
    for x, y, z, s in ((-2.3, -1.3, 1.1, 0.14), (-2.33, -1.1, 0.85, 0.1)):
        parts.append(create_sculpted_ellipsoid("fungus", (x, y, z), (s, s, s * 0.3), u_segments=12, v_rings=6, mat=paint_mat("Fungus", "#E8B26A", "#A86E2C", "#FFE0AE")))
    finish(parts, "tree_stump", size=2048, tris=12000, edge=45)

    # The one branch that kept growing, from its back corner
    clear_scene()
    rng = random.Random(12)
    bark = mat("FigBark", "#8A6A4A", "#3A2719", "#BB9670", noise_scale=5.0, noise_strength=0.38)
    leaves = [mat("Fig0", "#3F7A3A", "#1D4324", "#7AAE58", **LEAF), mat("Fig1", "#5B9743", "#2B5A2B", "#98C566", **LEAF), mat("Fig2", "#86B84E", "#466F2F", "#C2DF7E", **LEAF)]
    core = mat("FigCore", "#2F5F33", "#16351F", "#4F8446", **LEAF)
    path = [V(p) for p in ((0, 0, -0.1), (-0.04, 0.02, 0.5), (-0.16, 0.06, 1.1), (-0.1, 0.1, 1.75))]
    parts = [create_lofted_limb("trunk", [(p, r_, r_) for p, r_ in zip(path, (0.33, 0.24, 0.2, 0.15))], segments=12, mat=bark)]
    for a, far, up, s in ((0.2, 0.75, 0.45, 0.58), (1.7, 0.6, 0.7, 0.6), (3.1, 0.85, 0.4, 0.62), (4.6, 0.45, 0.85, 0.52)):
        q = path[-1] + V((math.cos(a) * far, math.sin(a) * far, up))
        parts.append(create_lofted_limb("branch", [(path[-1] - V((0, 0, 0.1)), 0.1, 0.1), ((path[-1] + q) / 2, 0.06, 0.06), (q, 0.03, 0.03)], segments=6, mat=bark))
        canopy(rng, q + V((0, 0, 0.1)), s, leaves, parts, core, 130)
    finish(parts, "stump_branch", size=512, edge=60)


def bridge():
    """Parts of the rope bridge: a tread of split bamboo 1 m wide, which the game stretches, and the lashed posts at each end."""
    rng = random.Random(3)
    m, ring = cane(), mat("Joint", "#F3E4A8", "#A98A42", "#FFF7D2", ao_strength=0.3)
    parts = []
    for y, gap in ((-0.078, 0.5), (0.0, 0.32), (0.078, 0.24)):
        pole((-0.5, y, rng.uniform(-0.006, 0.006)), (0.5, y, rng.uniform(-0.006, 0.006)), 0.05, parts, m, mat("Knot", "#C79F4C", "#7E5C22", "#E6C67C"), 6, gap)
    for x in (-0.4, 0.4):
        parts.append(box((x, 0, 0.0), (0.035, 0.27, 0.115), rope_mat(), bevel=0.012))
    finish(parts, "bridge_tread", size=256, edge=50)

    clear_scene()
    red, g = lacquer(), gold()
    parts = [create_cylinder("post", (0, 0, 0.45), 0.085, 0.075, 1.1, vertices=10, mat=red), create_cylinder("band", (0, 0, 0.93), 0.1, 0.1, 0.07, vertices=12, mat=g), create_sculpted_ellipsoid("knob", (0, 0, 1.06), (0.095, 0.095, 0.1), u_segments=14, v_rings=10, mat=g)]
    for k in range(4):
        parts.append(create_torus("turn", 0.09, 0.02, (0, 0, 0.52 + k * 0.038), maj_seg=12, min_seg=5, mat=rope_mat()))
    finish(parts, "bridge_post", size=256, edge=45)


def lanterns():
    paper, g, frame = mat("Paper", "#E8432F", "#9C1F1A", "#FF8A5E", ao_strength=0.25, grad_strength=0.3), gold(), lacquer("#6E241E", "#35100F", "#9A4638")
    parts = [create_sculpted_ellipsoid("lantern", (0, 0, -0.27), (0.15, 0.15, 0.16), u_segments=20, v_rings=12, mat=paper, deform=lambda p: V((p.x, p.y, p.z)) * (1 + 0.05 * math.cos(math.atan2(p.y, p.x) * 10)))]
    for z in (-0.12, -0.42):
        parts.append(create_cylinder("cap", (0, 0, z), 0.075, 0.075, 0.045, vertices=12, mat=g))
    parts.append(create_cylinder("string", (0, 0, -0.05), 0.008, 0.008, 0.12, vertices=5, mat=frame))
    for i in range(5):
        parts.append(create_cylinder("tassel", (0.02 * math.cos(i * 1.26), 0.02 * math.sin(i * 1.26), -0.52), 0.01, 0.016, 0.17, vertices=5, mat=g))
    finish(parts, "paper_lantern", size=256, edge=60)

    clear_scene()
    stone, glow = moss_stone(), mat("Glow", "#FFD98A", "#F0A840", "#FFF6D0", ao_strength=0.1)
    grow_on(stone, 6, moss=0.86)
    ring = lambda r, z, lift=0.0: oct_ring(r, z, lift, 6, 2, 0)
    parts = [prism([ring(0.25, -0.05), ring(0.25, 0.08), ring(0.17, 0.14)], stone, "foot"), create_cylinder("stem", (0, 0, 0.38), 0.09, 0.08, 0.5, vertices=10, mat=stone),
             prism([ring(0.1, 0.58), ring(0.21, 0.66), ring(0.21, 0.72)], stone, "shelf"), prism([ring(0.125, 0.72), ring(0.125, 0.95)], glow, "light"),
             prism([ring(0.2, 0.93), ring(0.33, 0.95, 0.05), ring(0.3, 1.0, 0.05), ring(0.13, 1.12), ring(0.06, 1.17)], stone, "roof"), create_sculpted_ellipsoid("knob", (0, 0, 1.22), (0.06, 0.06, 0.075), u_segments=10, v_rings=8, mat=stone)]
    for i in range(6):
        a = i * math.pi / 3
        parts.append(box((0.135 * math.cos(a), 0.135 * math.sin(a), 0.84), (0.05, 0.05, 0.24), stone, (0, 0, a), 0.008))
    finish(parts, "stone_lantern", size=512, edge=40)


def fences():
    """The monkey's own gate."""
    m, ring, red = cane(), mat("Joint", "#F3E4A8", "#A98A42", "#FFF7D2", ao_strength=0.3), lacquer()
    parts = []
    for i in range(9):
        x = 0.14 + i * 0.205
        pole((x, 0, 0.08), (x, 0, 1.06 + 0.16 * math.sin(math.pi * i / 8)), 0.045, parts, m, ring, 7)
    for z in (0.3, 0.86):
        for y in (-0.07, 0.07):
            parts.append(box((0.95, y, z), (1.86, 0.05, 0.11), red, bevel=0.015))
    for y in (-0.085, 0.085):
        parts.append(box((0.95, y, 0.58), (1.72, 0.035, 0.08), red, (0, -0.31, 0), 0.01))
    finish(parts, "home_gate", size=512, edge=45, tris=2600)


def ridge_tiles(x0, x1, z, half, rise, parts, t, step=0.19, y=0.0):
    """Tiles over the top of a wall, sloping both ways."""
    ring = lambda w, zz: [V((x, y + s * w, zz)) for x, s in ((x0, -1), (x1, -1), (x1, 1), (x0, 1))]
    parts.append(prism([ring(half, z - 0.03), ring(half, z + 0.02), ring(0.04, z + rise)], t, "coping"))
    n = round((x1 - x0) / step)
    for i in range(n):
        x = x0 + (i + 0.5) * (x1 - x0) / n
        for s in (-1, 1):
            parts.append(create_lofted_limb("tile", [(V((x, y + s * (half + 0.015), z + 0.02)), 0.042, 0.042), (V((x, y + s * 0.05, z + rise + 0.005)), 0.038, 0.038)], segments=5, mat=t))
    parts.append(create_lofted_limb("ridge", [(V((x0, y, z + rise + 0.03)), 0.062, 0.055), (V((x1, y, z + rise + 0.03)), 0.062, 0.055)], segments=7, mat=t))


def garden_wall():
    """Three metres of the park's outer wall: plaster on stones, under a tiled cap, with a round lattice window. And the pillar between lengths."""
    rng = random.Random(6)
    stone, wall, t, red = moss_stone(), plaster(), tile("#55707A", "#27363E", "#8FA9B0"), lacquer("#8E3A2C", "#4A1A16", "#BA6450")
    grow_on(stone, 2, moss=0.9)
    parts = [box((0, 0, 0.82), (3.0, 0.28, 1.1), wall, bevel=0.0)]
    x = -1.5
    while x < 1.45:
        w = min(rng.uniform(0.34, 0.6), 1.5 - x + 0.02)
        parts.append(box((x + w / 2, 0, 0.16), (w - 0.015, 0.42 + rng.uniform(-0.03, 0.03), 0.42), stone, bevel=0.05))
        x += w
    for side in (-1, 1):
        parts.append(create_torus("window", 0.3, 0.045, (0, side * 0.14, 0.86), (math.pi / 2, 0, 0), 20, 5, mat=red))
        parts.append(create_cylinder("hole", (0, side * 0.135, 0.86), 0.29, 0.29, 0.02, (math.pi / 2, 0, 0), 20, mat=mat("Hollow", "#4A5A3A", "#28331F", "#6B7F52")))
        for k in (-0.1, 0.1):
            parts.append(box((k, side * 0.155, 0.86), (0.03, 0.02, 0.54), red, bevel=0))
            parts.append(box((0, side * 0.155, 0.86 + k), (0.54, 0.02, 0.03), red, bevel=0))
    ridge_tiles(-1.5, 1.5, 1.38, 0.3, 0.17, parts, t, 0.24)
    finish(parts, "garden_wall", size=1024, edge=35, tris=1100)

    clear_scene()
    stone, wall, t = moss_stone(), plaster(), tile("#55707A", "#27363E", "#8FA9B0")
    grow_on(stone, 4, moss=0.9)
    sq = lambda r, z, lift=0.0: oct_ring(r * 1.414, z, lift, 4, 2, math.pi / 4)
    parts = [box((0, 0, 0.18), (0.6, 0.6, 0.44), stone, bevel=0.06), box((0, 0, 0.9), (0.46, 0.46, 1.2), wall, bevel=0.02), prism([sq(0.3, 1.47), sq(0.42, 1.5, 0.07), sq(0.42, 1.55, 0.07), sq(0.16, 1.76), sq(0.07, 1.82)], t, "cap"), create_sculpted_ellipsoid("ball", (0, 0, 1.9), (0.1, 0.1, 0.11), u_segments=12, v_rings=8, mat=stone)]
    finish(parts, "garden_pillar", size=512, edge=38, tris=700)


def gate():
    """The great gateway: red columns under a swept tiled roof, a paw where a name would be. And one leaf of its gate (hinge at the origin)."""
    red, g, t, stone, blue = lacquer(), gold(), tile(), moss_stone(), lacquer("#2F6C78", "#153A44", "#6CA9B0")
    grow_on(stone, 5, moss=0.9)
    parts = []
    for s in (-1, 1):
        parts.append(box((s * 2.2, 0, 0.2), (0.86, 0.86, 0.5), stone, bevel=0.08))
        for y in (-0.2, 0.2):
            parts.append(create_cylinder("column", (s * 2.2, y, 1.75), 0.14, 0.125, 2.8, vertices=14, mat=red))
            parts.append(create_cylinder("band", (s * 2.2, y, 0.55), 0.17, 0.155, 0.16, vertices=14, mat=g))
        for k, x in enumerate((1.98, 1.86, 1.74)):
            parts.append(box((s * x, 0, 2.66 - k * 0.1 + 0.05), (0.16, 0.3, 0.1), (g, blue, g)[k], bevel=0.015))
    parts.append(box((0, 0, 2.86), (5.1, 0.32, 0.26), red, bevel=0.03))
    parts.append(box((0, 0, 3.08), (4.7, 0.24, 0.16), blue, bevel=0.02))
    for i in range(9):
        x = -2.2 + i * 0.55
        for s in (-1, 1):
            parts.append(create_sculpted_ellipsoid("rose", (x, s * 0.13, 3.08), (0.055, 0.03, 0.055), u_segments=8, v_rings=6, mat=g))
        parts.append(box((x, 0, 3.24), (0.14, 0.66, 0.13), red, bevel=0.015))
    # The roof: its ridge dips in the middle and its corners sweep up
    def at(u, v):
        x, s = u * 3.05, abs(v)
        return V((x * (1 - 0.1 * (1 - s)), v * 0.78, 3.98 - 0.66 * s ** 0.72 + 0.34 * abs(u) ** 3.2 * (0.5 + 0.5 * s)))
    us = [-1 + 2 * i / 20 for i in range(21)]
    for v0, v1 in ((-1, -0.66), (-0.66, -0.33), (-0.33, 0), (0, 0.33), (0.33, 0.66), (0.66, 1)):
        for d, m in ((0.0, t), (-0.1, red)):
            o = sheet([[at(a, v0) + V((0, 0, d)), at(b, v0) + V((0, 0, d)), at(b, v1) + V((0, 0, d)), at(a, v1) + V((0, 0, d))] for a, b in zip(us, us[1:])], m)
            if d:
                o.data.flip_normals()
            parts.append(o)
    for i in range(25):
        u = -0.96 + 1.92 * i / 24
        for s in (-1, 1):
            parts.append(create_lofted_limb("tile", [(at(u, s * v) + V((0, 0, 0.015)), 0.05, 0.05) for v in (1.02, 0.66, 0.33, 0.03)], segments=6, mat=t))
    for s in (-1, 1):
        parts.append(create_lofted_limb("eave", [(at(u, s * 1.0) + V((0, 0, -0.05)), 0.045, 0.06) for u in us[::2]], segments=6, mat=g))
        parts.append(create_lofted_limb("verge", [(at(s * 1.0, v) + V((0, 0, 0.03)), 0.06, 0.06) for v in (-1, -0.66, -0.33, 0, 0.33, 0.66, 1)], segments=6, mat=g))
        parts.append(create_lofted_limb("horn", [(at(s * 0.97, 0) + V((0, 0, 0.05)), 0.09, 0.09), (at(s, 0) + V((s * 0.18, 0, 0.16)), 0.07, 0.07), (at(s, 0) + V((s * 0.22, 0, 0.4)), 0.025, 0.025)], segments=8, mat=g))
    parts.append(create_lofted_limb("ridge", [(at(u, 0) + V((0, 0, 0.06)), 0.085, 0.09) for u in us[::2]], segments=8, mat=g))
    for side in (-1, 1):
        parts.append(create_cylinder("disc", (0, side * 0.2, 2.9), 0.42, 0.42, 0.1, (math.pi / 2, 0, 0), 28, mat=g))
        parts.append(create_cylinder("face", (0, side * 0.23, 2.9), 0.36, 0.36, 0.1, (math.pi / 2, 0, 0), 28, mat=blue))
        white = paint_mat("White", "#FFFFFF", "#E6E0D0", "#FFFFFF")
        for dx, dz, rx, rz in ((0, -0.07, 0.15, 0.125), (-0.17, 0.06, 0.05, 0.07), (-0.065, 0.16, 0.052, 0.07), (0.065, 0.16, 0.052, 0.07), (0.17, 0.06, 0.05, 0.07)):
            parts.append(create_sculpted_ellipsoid("paw", (dx, side * 0.285, 2.9 + dz), (rx, 0.03, rz), u_segments=14, v_rings=8, mat=white))
    finish(parts, "jungle_gate", size=2048, edge=40, tris=8500)

    clear_scene()
    red, dark, g = lacquer(), lacquer("#8E2A22", "#4A1413", "#B8503F"), gold()
    parts = [box((0.08 + (i + 0.5) * 0.8, 0, 1.02), (0.79, 0.09, 1.8), red, bevel=0.02) for i in range(2)]
    for side in (-1, 1):
        for z in (0.17, 1.86):
            parts.append(box((0.88, side * 0.05, z), (1.62, 0.04, 0.14), dark, bevel=0.01))
        for i in range(5):
            for j in range(5):
                parts.append(create_sculpted_ellipsoid("stud", (0.24 + i * 0.32, side * 0.05, 0.42 + j * 0.3), (0.052, 0.045, 0.052), u_segments=8, v_rings=6, mat=g))
        parts.append(create_torus("ring", 0.1, 0.02, (1.5, side * 0.1, 0.98), (math.pi / 2, 0, 0), 16, 6, mat=g))
    parts.append(create_cylinder("hinge", (0.03, 0, 1.0), 0.05, 0.05, 1.85, vertices=10, mat=dark))
    finish(parts, "jungle_leaf", size=512, edge=38)


def tea_house():
    """A little bamboo tea house with a thatched roof, open to both sides: cushions, a steaming pot, lanterns."""
    rng = random.Random(10)
    b = next(b for b in LAYOUT["buildings"] if b["name"] == "tea")
    w, d = b["size"]
    stone, m, ring, red = moss_stone(), cane(), mat("Joint", "#F3E4A8", "#A98A42", "#FFF7D2", ao_strength=0.3), lacquer()
    thatch, mid_, mat_, g = mat("Thatch", "#C9A256", "#6E4E20", "#EED692", noise_scale=6.0, noise_strength=0.35, ao_distance=0.3), wood_mat("Plank0", "#B98A58"), mat("Mat", "#A9B86A", "#66743A", "#D6DF9C"), gold()
    grow_on(stone, 5, moss=0.92)
    parts = [box((0, 0, 0.08), (w, d, 0.24), stone, bevel=0.05), box((0, 0, 0.22), (w - 0.16, d - 0.16, 0.08), mid_, bevel=0.015)]
    for sx in (-1, 1):
        for sy in (-1, 1):
            pole((sx * (w / 2 - 0.16), sy * (d / 2 - 0.16), 0.2), (sx * (w / 2 - 0.16), sy * (d / 2 - 0.16), 1.66), 0.075, parts, m, ring, 9)
        for i in range(round((d - 0.4) / 0.11)):
            y = -d / 2 + 0.25 + i * 0.11
            pole((sx * (w / 2 - 0.16), y, 0.25), (sx * (w / 2 - 0.16), y, 1.3), 0.045, parts, m, ring, 6)
    for sy in (-1, 1):
        pole((-w / 2, sy * (d / 2 - 0.16), 1.6), (w / 2, sy * (d / 2 - 0.16), 1.6), 0.06, parts, m, ring, 8)
        # A counter along half of each side, and a striped curtain over it
        parts.append(box((0, sy * (d / 2 - 0.2), 0.72), (w - 0.5, 0.34, 0.07), red, bevel=0.02))
        for i in range(round((w - 0.6) / 0.12)):
            pole((-w / 2 + 0.34 + i * 0.12, sy * (d / 2 - 0.15), 0.26), (-w / 2 + 0.34 + i * 0.12, sy * (d / 2 - 0.15), 0.7), 0.045, parts, m, ring, 6)
        for i in range(6):
            c = paint_mat("Cloth0", "#2F7F8C", "#174650", "#74B8BE") if i % 2 else paint_mat("Cloth1", "#F7EBCF", "#BFA77C", "#FFFFFF")
            parts.append(box((-w / 2 + 0.3 + (i + 0.5) * (w - 0.6) / 6, sy * (d / 2 - 0.1), 1.41), ((w - 0.6) / 6 - 0.02, 0.025, 0.32), c, (sy * 0.05, 0, 0), 0.008))
    pot, cup = paint_mat("Pot", "#3E6F8E", "#1E3B52", "#86B4CC"), paint_mat("Cup", "#F4F1E8", "#BDB8AC", "#FFFFFF")
    for sy in (-1, 1):
        y = sy * (d / 2 - 0.2)
        parts.append(create_sculpted_ellipsoid("pot", (0.3, y, 0.87), (0.14, 0.14, 0.115), u_segments=16, v_rings=10, mat=pot))
        parts.append(create_lofted_limb("spout", [(V((0.41, y, 0.85)), 0.03, 0.03), (V((0.53, y, 0.95)), 0.018, 0.018)], segments=7, mat=pot))
        parts.append(create_sculpted_ellipsoid("lid", (0.3, y, 0.985), (0.035, 0.035, 0.03), u_segments=8, v_rings=6, mat=g))
        for x in (-0.25, -0.5, -0.85):
            parts.append(create_cylinder("cup", (x, y, 0.8), 0.045, 0.06, 0.09, vertices=12, mat=cup))
    # Thatch in layers, each with a ragged edge
    rect = lambda a, b_, z, jag=0.0, n=9: [V((x, y, z + (rng.uniform(-jag, jag * 0.4) if jag else 0))) for x, y in [(-a + 2 * a * i / n, -b_) for i in range(n)] + [(a, -b_ + 2 * b_ * i / n) for i in range(n)] + [(a - 2 * a * i / n, b_) for i in range(n)] + [(-a, b_ - 2 * b_ * i / n) for i in range(n)]]
    layers = 5
    for k in range(layers):
        f = k / layers
        a, e = (w / 2 + 0.38) * (1 - f) + 0.75 * f, (d / 2 + 0.38) * (1 - f) + 0.12 * f
        f2 = (k + 1.35) / layers
        a2, e2 = (w / 2 + 0.38) * (1 - f2) + 0.75 * f2, max(0.05, (d / 2 + 0.38) * (1 - f2) + 0.12 * f2)
        z = 1.56 + 0.84 * f
        parts.append(prism([rect(a - 0.1, e - 0.1, z - 0.03), rect(a, e, z - 0.05, 0.06), rect(a, e, z + 0.07, 0.02), rect(a2, e2, z + 0.84 * 1.35 / layers + 0.05)], thatch, "thatch"))
    pole((-1.0, 0, 2.5), (1.0, 0, 2.5), 0.075, parts, m, ring, 8)
    for x in (-0.75, 0, 0.75):
        for s in (-1, 1):
            parts.append(create_lofted_limb("tie", [(V((x + s * 0.13, -0.3, 2.3)), 0.025, 0.025), (V((x, 0, 2.6)), 0.03, 0.03), (V((x - s * 0.13, 0.3, 2.3)), 0.025, 0.025)], segments=6, mat=m))
    finish(parts, "tea_house", size=2048, edge=42, tris=13000)


def signs():
    """Who lives where, in pictures."""
    pics = {
        "panda": ("#A9D08A", [(0, -0.2, 0.34, 0.06, "#6FA050"), (0, -0.04, 0.2, 0.17, "#FFFFFF"), (-0.15, 0.13, 0.06, 0.06, "#26282C"), (0.15, 0.13, 0.06, 0.06, "#26282C"), (-0.075, -0.02, 0.045, 0.055, "#26282C"), (0.075, -0.02, 0.045, 0.055, "#26282C"), (-0.07, -0.01, 0.014, 0.017, "#FFFFFF"), (0.07, -0.01, 0.014, 0.017, "#FFFFFF"), (0, -0.085, 0.03, 0.02, "#26282C"), (0.33, 0.02, 0.022, 0.2, "#4E8B38"), (-0.33, 0.02, 0.022, 0.2, "#4E8B38")]),
        "redpanda": ("#F2CF8C", [(0, -0.03, 0.2, 0.155, "#C2562B"), (-0.16, 0.12, 0.065, 0.065, "#FFF3E2"), (0.16, 0.12, 0.065, 0.065, "#FFF3E2"), (-0.16, 0.115, 0.032, 0.035, "#5A2517"), (0.16, 0.115, 0.032, 0.035, "#5A2517"), (-0.105, -0.07, 0.07, 0.06, "#FFF3E2"), (0.105, -0.07, 0.07, 0.06, "#FFF3E2"), (0, -0.1, 0.075, 0.055, "#FFF3E2"), (-0.07, 0.005, 0.02, 0.024, "#26282C"), (0.07, 0.005, 0.02, 0.024, "#26282C"), (0, -0.08, 0.026, 0.019, "#26282C"), (-0.075, 0.06, 0.035, 0.016, "#FFF3E2"), (0.075, 0.06, 0.035, 0.016, "#FFF3E2")]),
        "peacock": ("#F3D9A0", [(math.sin(a) * 0.2, -0.08 + math.cos(a) * 0.24, 0.062, 0.062, "#2F9A6A") for a in (-1.35, -0.9, -0.45, 0, 0.45, 0.9, 1.35)] + [(math.sin(a) * 0.21, -0.08 + math.cos(a) * 0.25, 0.026, 0.026, "#2450B8") for a in (-1.35, -0.9, -0.45, 0, 0.45, 0.9, 1.35)] + [(0, -0.13, 0.09, 0.11, "#2465C4"), (0, 0.0, 0.04, 0.1, "#2465C4"), (0, 0.08, 0.05, 0.045, "#2465C4"), (0.018, 0.09, 0.012, 0.012, "#FFFFFF"), (0.06, 0.07, 0.025, 0.012, "#E8B040")]),
        "rhino": ("#C6DDB8", [(0, -0.2, 0.36, 0.06, "#96724A"), (0.07, -0.02, 0.22, 0.13, "#8A8C8E"), (-0.17, 0.0, 0.12, 0.095, "#9A9C9E"), (-0.275, -0.04, 0.06, 0.055, "#9A9C9E"), (-0.3, 0.06, 0.02, 0.07, "#F5EEDC"), (-0.1, 0.11, 0.025, 0.045, "#8A8C8E"), (-0.17, 0.02, 0.015, 0.018, "#26282C"), (-0.04, -0.14, 0.04, 0.06, "#77797C"), (0.19, -0.14, 0.04, 0.06, "#77797C")]),
    }
    for name, (sky, blots) in pics.items():
        clear_scene()
        m, ring, red, t = cane(), mat("Joint", "#F3E4A8", "#A98A42", "#FFF7D2", ao_strength=0.3), lacquer(), tile()
        parts = []
        for x in (-0.44, 0.44):
            pole((x, 0.07, 0), (x, 0.14, 1.28), 0.05, parts, m, ring, 8)
        parts += [box((0, 0.02, 0.86), (0.84, 0.06, 0.66), red, bevel=0.02), box((0, -0.015, 0.86), (0.74, 0.05, 0.56), paint_mat("Sky", sky, sky, sky), bevel=0.01)]
        for i, (dx, dz, rx, rz, colour) in enumerate(blots):
            parts.append(create_sculpted_ellipsoid("blot", (dx, -0.042 - 0.0035 * i, 0.86 + dz), (rx, 0.018, rz), u_segments=14, v_rings=8, mat=paint_mat("I" + colour[1:], colour, colour, colour)))
        # Leaning back a little, towards whoever looks down at it
        bpy.context.view_layer.update()
        for o in parts[2:]:
            o.data.transform(o.matrix_world)
            o.matrix_world.identity()
            o.data.transform(Matrix.Translation((0, 0.05, 0.53)) @ Matrix.Rotation(-0.3, 4, "X") @ Matrix.Translation((0, 0, -0.53)))
        ridge_tiles(-0.6, 0.6, 1.27, 0.15, 0.1, parts, t, 0.155, 0.17)
        finish(parts, f"{name}_sign", size=512, tris=3000)


def frames():
    """Things for the animals to climb: a timber lookout for the pandas, a bare tree with shelves for the red pandas, and the monkey's own frame."""
    rng = random.Random(4)
    log, deck, r, leaf = wood_mat("Post", "#9C7448"), wood_mat("Plank0", "#C59A68"), rope_mat(), green(1)
    parts = []
    for x, y, h in ((-1.05, -0.55, 0.72), (-1.05, 0.55, 1.75), (0.15, -0.55, 0.72), (0.15, 0.55, 1.75), (1.15, -0.5, 1.2), (1.15, 0.55, 1.2)):
        parts.append(create_cylinder("post", (x, y, h / 2 - 0.15), 0.1, 0.09, h + 0.3, vertices=10, bevel_ends=0.02, mat=log))
    for x0, x1, z in ((-1.2, 0.3, 0.66), (0.2, 1.32, 1.12)):
        n = round((x1 - x0) / 0.18)
        for i in range(n):
            parts.append(box((x0 + (i + 0.5) * (x1 - x0) / n, 0, z), ((x1 - x0) / n - 0.015, 1.34, 0.07), deck, (0, 0, rng.uniform(-0.015, 0.015)), 0.015))
    parts.append(create_cylinder("bar", (-0.45, 0.55, 1.68), 0.06, 0.06, 1.5, (0, math.pi / 2, 0), 9, mat=log))
    for i in range(6):
        parts.append(create_cylinder("ramp", (-1.45 - i * 0.02, -0.0, 0), 0.01, 0.01, 0.01, vertices=5, mat=log))
    for i in range(7):
        t = i / 6
        parts.append(create_cylinder("rung", (-1.28 - 0.95 * t, 0, 0.64 - 0.62 * t), 0.07, 0.07, 0.95, (math.pi / 2, 0, 0), 8, mat=log))
    for x in (-0.8, -0.1):
        parts.append(create_lofted_limb("rope", [(V((x, 0.55, 1.66)), 0.018, 0.018), (V((x, 0.55, 1.16)), 0.018, 0.018)], segments=5, mat=r))
    parts.append(create_torus("tyre", 0.2, 0.075, (-0.45, 0.55, 1.08), (math.pi / 2, 0, 0), 18, 8, mat=paint_mat("Tyre", "#3E4046", "#1E1F23", "#6A6D74")))
    for x in (-0.8, -0.1):
        parts.append(create_lofted_limb("rope", [(V((x, 0.55, 1.18)), 0.018, 0.018), (V((-0.45 + (x + 0.45) * 0.45, 0.55, 1.08)), 0.018, 0.018)], segments=5, mat=r))
    finish(parts, "panda_frame", size=1024, edge=42, tris=3600)

    clear_scene()
    bark, deck, r = mat("FigBark", "#8A6A4A", "#3A2719", "#BB9670", noise_scale=5.0, noise_strength=0.38), wood_mat("Plank0", "#C59A68"), rope_mat()
    leaves = [green(0), green(1), green(2)]
    core = mat("FigCore", "#3C6B34", "#1C3D22", "#5E9048", **LEAF)
    trunk = [V(p) for p in ((0, 0, -0.1), (0.05, 0.02, 0.5), (-0.05, 0.05, 1.05), (0.04, 0.08, 1.6), (0.0, 0.1, 2.05))]
    parts = [create_lofted_limb("trunk", [(p, k, k) for p, k in zip(trunk, (0.2, 0.15, 0.13, 0.11, 0.07))], segments=10, mat=bark)]
    for i, q, a, w in ((1, (0.85, -0.25, 0.95), 0, 0.075), (2, (-0.8, -0.3, 1.45), 0, 0.07), (3, (0.5, 0.2, 2.15), 0, 0.055), (4, (-0.35, 0.15, 2.35), 0, 0.045)):
        q = V(q)
        parts.append(create_lofted_limb("branch", [(trunk[i], w * 1.2, w * 1.2), ((trunk[i] + q) / 2 + V((0, 0, -0.08)), w, w), (q, w * 0.55, w * 0.55)], segments=8, mat=bark))
    for x, y, z, k in ((0.02, -0.1, 0.62, 0.46), (-0.06, 0.02, 1.3, 0.38)):
        parts.append(create_cylinder("shelf", (x, y, z), k, k, 0.06, vertices=18, bevel_ends=0.015, mat=deck))
        parts.append(create_torus("rim", k, 0.022, (x, y, z), maj_seg=20, min_seg=5, mat=r))
    for q, s in (((0.58, 0.22, 2.25), 0.3), ((-0.38, 0.16, 2.48), 0.34)):
        canopy(rng, V(q), s, leaves, parts, core, 80, (0.07, 0.11))
    finish(parts, "climbing_tree", size=512, edge=55)

    clear_scene()
    log, deck, r, red = wood_mat("Post", "#9C7448"), wood_mat("Plank0", "#C59A68"), rope_mat(), lacquer()
    parts = []
    for x in (-0.48, 0.48):
        for y in (-0.36, 0.36):
            parts.append(create_cylinder("post", (x, y, 0.75), 0.065, 0.055, 1.6, vertices=9, mat=log))
    for i in range(6):
        parts.append(box((-0.5 + i * 0.2, 0, 0.82), (0.185, 0.92, 0.055), deck, bevel=0.012))
    ring = lambda k, z: [V((sx * 0.72 * k, sy * 0.6 * k, z)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    parts.append(prism([ring(1, 1.5), ring(1, 1.55), ring(0.08, 1.95)], red, "roof"))
    parts.append(create_sculpted_ellipsoid("knob", (0, 0, 1.97), (0.07, 0.07, 0.08), u_segments=10, v_rings=8, mat=gold()))
    for x in (-0.28, 0.0, 0.28):
        parts.append(create_lofted_limb("rope", [(V((x, -0.48, 0.84)), 0.018, 0.018), (V((x, -0.74, 0.0)), 0.018, 0.018)], segments=5, mat=r))
    for i in range(4):
        parts.append(create_cylinder("rung", (0, -0.53 - 0.055 * i, 0.68 - 0.18 * i), 0.02, 0.02, 0.62, (0, math.pi / 2, 0), 6, mat=log))
    finish(parts, "monkey_frame", size=512, edge=42, tris=2000)


def furniture():
    """A bamboo bench, a hay rack for the rhinos, and the log they rub against."""
    m, ring = cane(), mat("Joint", "#F3E4A8", "#A98A42", "#FFF7D2", ao_strength=0.3)
    parts = []
    for y in (-0.14, -0.05, 0.04, 0.13):
        pole((-0.62, y, 0.36), (0.62, y, 0.36), 0.05, parts, m, ring, 7)
    for z in (0.56, 0.68):
        pole((-0.62, 0.2, z), (0.62, 0.2, z), 0.035, parts, m, ring, 6)
    for x in (-0.48, 0.48):
        pole((x, -0.12, 0), (x, -0.12, 0.36), 0.05, parts, m, ring, 7)
        pole((x, 0.2, 0), (x, 0.2, 0.76), 0.05, parts, m, ring, 7)
    finish(parts, "bamboo_bench", size=256, edge=50, tris=1500)

    clear_scene()
    rng = random.Random(6)
    hay, log = mat("Hay", "#D9BC62", "#86692A", "#F6E29C", noise_scale=8.0, noise_strength=0.35), wood_mat("Post", "#8A6746")
    parts = [create_sculpted_ellipsoid("hay", (0, 0, 0.2), (0.75, 0.55, 0.42), u_segments=22, v_rings=12, mat=hay, deform=lambda p: p * (1 + 0.22 * noise.noise(p * 5)))]
    polys = []
    for _ in range(90):
        a, t = rng.uniform(0, 6.28), rng.uniform(0.1, 1.3)
        p = V((math.cos(a) * math.sin(t) * 0.76, math.sin(a) * math.sin(t) * 0.56, 0.2 + math.cos(t) * 0.43))
        d = V((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 0.4))).normalized() * rng.uniform(0.12, 0.24)
        polys.append([p, p + V((0.02, 0.02, 0.01)), p + d + V((0, 0, 0.04))])
    parts.append(sheet(polys, hay))
    finish(parts, "hay", size=256, edge=60)

    clear_scene()
    log, r = wood_mat("Post", "#8A6746"), rope_mat()
    parts = [create_cylinder("post", (0, 0, 0.55), 0.2, 0.17, 1.35, (0.06, 0.03, 0), 14, 0.03, mat=log)]
    for k in range(9):
        parts.append(create_torus("turn", 0.2, 0.035, (0, -0.0 - 0.003 * k, 0.45 + k * 0.062), (0.06, 0.03, 0), 16, 6, mat=r))
    finish(parts, "rubbing_post", size=256, edge=45)


if __name__ == "__main__":
    run([pagoda, pagoda_rock, tree_stump, bridge, lanterns, fences, garden_wall, gate, tea_house, signs, frames, furniture])
