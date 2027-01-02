"""Plants of a warm, misty bamboo forest: bamboo, a great fig, banana plants, tree ferns, maples, and what grows at their feet.

    python art/blender/jungle/build_jungle_flora.py            everything
    python art/blender/jungle/build_jungle_flora.py bamboo     only these

Everything stands on z = 0 at its real size in metres; the game plants them by area (src/level/bambooLand.ts).
"""

from jungle import *  # noqa: F403
from jungle import LEAF, V, finish, green, mat, moss_stone, run, sheet
from relief import grow_on


def culm(path, r, m, node, sides=6, gap=0.42):
    """One bamboo stem along `path` (a function of 0 to 1), with a raised pale ring at every joint."""
    long = sum((path((k + 1) / 12) - path(k / 12)).length for k in range(12))
    n = max(2, round(long / gap))
    me = bpy.data.meshes.new("culm")
    bm = bmesh.new()
    rings, kinds = [], []

    def ring(t, k):
        d = (path(min(1, t + 0.02)) - path(max(0, t - 0.02))).normalized()
        a = d.cross(V((0.3, 1, 0))).normalized()
        b = d.cross(a)
        w = r * (1 - 0.62 * t) * k
        rings.append([bm.verts.new(path(t) + (a * math.cos(6.283 * i / sides) + b * math.sin(6.283 * i / sides)) * w) for i in range(sides)])

    for j in range(n + 1):
        t = j / n
        ring(t, 1.28)
        kinds.append(1)
        if j < n:
            ring(t + 0.05 / long, 0.96)
            kinds.append(0)
    for k, (p, q) in enumerate(zip(rings, rings[1:])):
        for i in range(sides):
            f = bm.faces.new((p[i], p[(i + 1) % sides], q[(i + 1) % sides], q[i]))
            f.material_index = kinds[k]
            f.smooth = True
    bm.to_mesh(me)
    bm.free()
    for x in (m, node):
        me.materials.append(x)
    o = bpy.data.objects.new("culm", me)
    link_object(o)
    return o


def spray(rng, at, out, size, n, polys):
    """A twig's worth of long hanging leaves, fanned out."""
    side = out.cross(V((0, 0, 1))).normalized()
    for k in range(n):
        f = (k / max(1, n - 1) - 0.5) * 2 + rng.uniform(-0.12, 0.12)
        d = (out * (1 - 0.35 * abs(f)) + side * f * 0.95 + V((0, 0, rng.uniform(-0.1, 0.35)))).normalized()
        long = size * rng.uniform(0.75, 1.15)
        w = long * rng.uniform(0.1, 0.135)
        s = d.cross(V((0, 0, 1))).normalized()
        mid = at + d * long * 0.42 - V((0, 0, 0.04 * long))
        tip = at + d * long - V((0, 0, long * rng.uniform(0.3, 0.62)))
        polys[rng.randrange(len(polys))].append([at, mid + s * w, tip, mid - s * w])


def grove(name, seed, stems, h, r, spread, colour, leafy=0.4, per=7, size=0.5, leaves=6, arch=0.16, gap=0.42):
    clear_scene()
    rng = random.Random(seed)
    stem, node = mat("Culm", *colour, ao_strength=0.4, noise_strength=0.2), mat("Joint", "#E4E2B4", "#8E9A5A", "#FBFAE0", ao_strength=0.3)
    polys = [[], [], []]
    parts = []
    for i in range(stems):
        a = i * 2.4 + rng.uniform(-0.4, 0.4)
        base = V((math.cos(a), math.sin(a), 0)) * spread * math.sqrt((i + 0.4) / stems)
        lean = V((math.cos(a), math.sin(a), 0)) * h * arch * rng.uniform(0.5, 1.3)
        tall = h * rng.uniform(0.74, 1.05)
        path = lambda t, b=base, l=lean, z=tall: b + l * t ** 2.3 + V((0, 0, z * (t - 0.05 * t ** 4)))
        parts.append(culm(path, r * rng.uniform(0.8, 1.1), stem, node, gap=gap))
        for k in range(per):
            t = leafy + (1 - leafy) * (k + 0.5) / per + rng.uniform(-0.03, 0.03)
            b = k * 2.3 + rng.uniform(-0.5, 0.5) + a
            out = V((math.cos(b), math.sin(b), rng.uniform(0.1, 0.5))).normalized()
            p = path(min(1, t))
            q = p + out * size * rng.uniform(0.35, 0.8)
            parts.append(sheet([[p, p + V((0, 0, 0.02)), q]], stem, "twig"))
            spray(rng, q, V((out.x, out.y, 0)).normalized(), size, leaves, polys)
        spray(rng, path(1), V((math.cos(a), math.sin(a), 0)), size * 1.1, leaves + 1, polys)
    parts += [sheet(p, green(i)) for i, p in enumerate(polys) if p]
    finish(parts, name, size=512, edge=60)


FRESH, OLD, GOLD = ("#86AE48", "#436325", "#C4DA78"), ("#6B9A4C", "#33562C", "#A8C97A"), ("#E0BC50", "#90701F", "#F8E39A")


def bamboo():
    grove("bamboo_tall", 3, 7, 4.9, 0.062, 0.42, FRESH)
    grove("bamboo_old", 11, 6, 4.3, 0.072, 0.44, OLD, leafy=0.45, arch=0.1)
    grove("bamboo_gold", 7, 7, 3.9, 0.055, 0.4, GOLD, leafy=0.42, arch=0.2)


def bamboo_low():
    grove("bamboo_slim", 21, 9, 2.5, 0.03, 0.34, FRESH, leafy=0.25, per=5, size=0.38, leaves=5, arch=0.22, gap=0.3)
    grove("bamboo_young", 31, 11, 1.15, 0.016, 0.26, FRESH, leafy=0.3, per=3, size=0.34, leaves=5, arch=0.3, gap=0.24)
    # New shoots, wrapped in brown husks like big asparagus
    clear_scene()
    rng = random.Random(4)
    husk, tip = mat("Husk", "#A97C4C", "#563819", "#D9B27C", noise_scale=12.0, noise_strength=0.35), green(1)
    parts = []
    for x, y, h in ((0, 0, 0.46), (0.17, -0.06, 0.3), (-0.13, 0.1, 0.36), (-0.06, -0.17, 0.2)):
        for k in range(5):
            z = h * k / 5
            w = 0.075 * (1 - k / 6.5) * (0.7 + h)
            parts.append(create_cylinder("husk", (x, y, z + h * 0.16), w, w * 0.45, h * 0.36, (rng.uniform(-0.06, 0.06), rng.uniform(-0.06, 0.06), k), 7, mat=husk))
        parts.append(create_cylinder("tip", (x, y, h * 1.08), 0.014, 0.003, 0.1, vertices=5, mat=tip))
    finish(parts, "bamboo_shoots", size=256, edge=50)


def canopy(rng, at, size, mats, parts, core, n=150, k=(0.13, 0.19)):
    """A rounded mass of leaves round a dark middle, so it's full without needing thousands."""
    parts.append(create_sculpted_ellipsoid("core", tuple(at), (size * 0.7, size * 0.7, size * 0.48), (0, 0, rng.uniform(0, 6)), 12, 8, mat=core, deform=lambda p: p * (1 + 0.25 * noise.noise(p * 3 + V(at)))))
    polys = [[] for _ in mats]
    for i in range(n):
        d = V((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0.25, 0.85))).normalized()
        c = V(at) + V((d.x, d.y, d.z * 0.72)) * size * rng.uniform(0.72, 1.06)
        a = (d.cross(V((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1)))).normalized() + V((0, 0, -0.45)) + d * 0.3).normalized()
        b = a.cross(d).normalized()
        s = rng.uniform(*k)
        # Higher leaves catch the sun
        light = min(len(mats) - 1, max(0, int((d.z * 0.6 + 0.5 + rng.uniform(-0.25, 0.25)) * len(mats))))
        polys[light].append([c - a * s, c + b * s * 0.62, c + a * s * 1.25 - d * 0.02, c - b * s * 0.62])
    parts += [sheet(p, m, around=at) for p, m in zip(polys, mats) if p]


def trees():
    """A great fig with roots like curtains, for shade; and small maples, red as the pagoda."""
    rng = random.Random(6)
    bark = mat("FigBark", "#8C7A62", "#43382B", "#BBA98B", noise_scale=5.0, noise_strength=0.35)
    fig = [mat("Fig0", "#3F7A3A", "#1D4324", "#7AAE58", **LEAF), mat("Fig1", "#5B9743", "#2B5A2B", "#98C566", **LEAF), mat("Fig2", "#86B84E", "#466F2F", "#C2DF7E", **LEAF)]
    core = mat("FigCore", "#3F7638", "#234E2A", "#659A4C", **LEAF)

    def flare(i, a, p, right, up):
        k = [0.9, 0.9, 0.5, 0.16, 0.03, 0, 0, 0][min(7, max(0, i))]
        return p + V((math.cos(a), -math.sin(a), 0)) * 0.34 * k * max(0, math.cos(a * 4 + 0.6)) ** 2 if k else p

    path = [V((0, 0, z)) + V((0.1 * math.sin(z * 1.4), 0.06 * math.sin(z * 2), 0)) for z in (-0.05, 0.2, 0.55, 1.0, 1.6, 2.2)]
    parts = [create_lofted_limb("trunk", [(p, r, r) for p, r in zip(path, (0.34, 0.31, 0.27, 0.24, 0.22, 0.2))], segments=20, mat=bark, ring_deform=flare)]
    top = path[-1]
    for i, (a, far, up, s) in enumerate(((0.3, 1.0, 0.7, 0.72), (1.6, 0.85, 1.0, 0.7), (2.8, 1.05, 0.65, 0.74), (4.0, 0.9, 0.85, 0.68), (5.2, 0.95, 0.55, 0.7), (0.9, 0.25, 1.45, 0.8))):
        q = top + V((math.cos(a) * far, math.sin(a) * far, up))
        m = (top + q) / 2 + V((0, 0, 0.12))
        parts.append(create_lofted_limb("branch", [(top - V((0, 0, 0.15)), 0.14, 0.14), (m, 0.085, 0.085), (q, 0.045, 0.045)], segments=7, mat=bark))
        canopy(rng, q + V((0, 0, 0.16)), s, fig, parts, core)
        # Roots hanging from the branches
        for _ in range(3):
            t = rng.uniform(0.35, 0.95)
            p = top + (q - top) * t + V((rng.uniform(-0.1, 0.1), rng.uniform(-0.1, 0.1), 0))
            low = p.z - rng.uniform(0.6, 1.5)
            parts.append(create_lofted_limb("vine", [(p, 0.014, 0.014), (V((p.x + 0.04, p.y, (p.z + low) / 2)), 0.012, 0.012), (V((p.x, p.y + 0.03, low)), 0.006, 0.006)], segments=4, mat=bark))
    finish(parts, "fig_tree", size=1024, edge=60)

    for name, seed in (("maple_a", 5), ("maple_b", 16)):
        clear_scene()
        rng = random.Random(seed)
        wood = mat("FigBark", "#6E5646", "#33261E", "#9C8068", noise_scale=7.0, noise_strength=0.35)
        red = [mat("Maple0", "#B8402C", "#691B17", "#E0694A", **LEAF), mat("Maple1", "#D85A32", "#8C2A1B", "#F29058", **LEAF), mat("Maple2", "#EE8A3E", "#AC4A20", "#FFC478", **LEAF)]
        core = mat("MapleCore", "#C2502C", "#8C2F1E", "#E0743F", **LEAF)
        trunk = [V((0.14 * math.sin(t * 4 + seed), 0.08 * math.sin(t * 3), 1.15 * t)) for t in (0, 0.35, 0.7, 1)]
        parts = [create_lofted_limb("trunk", [(p, r, r) for p, r in zip(trunk, (0.12, 0.085, 0.075, 0.065))], segments=9, mat=wood)]
        for i in range(5):
            a = i * 1.257 + rng.uniform(-0.3, 0.3)
            far, up = rng.uniform(0.45, 0.75), rng.uniform(0.2, 0.65)
            q = trunk[-1] + V((math.cos(a) * far, math.sin(a) * far, up))
            parts.append(create_lofted_limb("branch", [(trunk[-1], 0.05, 0.05), ((trunk[-1] + q) / 2 + V((0, 0, -0.04)), 0.033, 0.033), (q, 0.015, 0.015)], segments=6, mat=wood))
            canopy(rng, q, rng.uniform(0.38, 0.5), red, parts, core, 120, (0.085, 0.125))
        canopy(rng, trunk[-1] + V((0, 0, 0.85)), 0.5, red, parts, core, 120, (0.085, 0.125))
        finish(parts, name, size=512, edge=60)


def big_leaf(at, a, long, wide, rise, droop, n=8, torn=0.0, rng=None):
    """A broad arching leaf, in two halves folded along its middle. Returns its corners and its spine."""
    d, side = V((math.cos(a), math.sin(a), 0)), V((-math.sin(a), math.cos(a), 0))
    spine = [V(at) + d * long * (t - 0.12 * t * t) + V((0, 0, long * (rise * t - droop * t * t))) for t in (k / n for k in range(n + 1))]
    w = [wide * max(0.0, math.sin(math.pi * min(1, (k + 0.35) / (n + 0.35)))) ** 0.6 for k in range(n + 1)]
    w[-1] = 0.0
    polys = []
    for k in range(n):
        for s in (-1, 1):
            cut = rng.uniform(0.72, 1.0) if torn and rng and rng.random() < torn else 1
            p, q = spine[k], spine[k + 1]
            polys.append([p, q, q + side * s * w[k + 1] - V((0, 0, w[k + 1] * 0.3)), p + side * s * w[k] * cut - V((0, 0, w[k] * 0.3))] if w[k + 1] else [p, q, p + side * s * w[k] * cut - V((0, 0, w[k] * 0.3))])
    return polys, spine


def banana():
    rng = random.Random(9)
    stem = mat("BananaStem", "#9DAA58", "#5B5C2C", "#CFD28A", noise_scale=5.0, noise_strength=0.35)
    leaves = [mat("Banana0", "#5FA43E", "#2C6128", "#A4D466", **LEAF), mat("Banana1", "#7DBB48", "#3F7A2C", "#C0E27C", **LEAF)]
    rib = mat("BananaRib", "#D3DC8C", "#93A050", "#F0F5C0")
    fruit, flower = mat("Fruit", "#F2CB3C", "#A97F18", "#FFEB8E", ao_strength=0.5), mat("BananaFlower", "#8E3A52", "#4C1A2C", "#C0667C")
    parts = []
    for x, y, h, n in ((0, 0, 1.5, 8), (0.34, 0.2, 0.85, 5)):
        parts.append(create_lofted_limb("stem", [(V((x, y, -0.03)), 0.13 * h / 1.3, 0.13 * h / 1.3), (V((x + 0.02, y, h * 0.5)), 0.095 * h / 1.3, 0.095 * h / 1.3), (V((x, y, h)), 0.06, 0.06)], segments=10, mat=stem))
        for i in range(n):
            a = i * 2.4 + 0.5
            k = i / n
            polys, spine = big_leaf((x, y, h - 0.06), a, (1.25 - 0.25 * k) * (0.72 + 0.28 * h / 1.5), 0.2, 0.75 + 0.55 * k, 0.95 - 0.1 * k, 9, 0.3, rng)
            parts.append(sheet(polys, leaves[i % 2]))
            parts.append(create_lofted_limb("rib", [(p + V((0, 0, 0.008)), 0.018 * (1 - j / 10), 0.018 * (1 - j / 10)) for j, p in enumerate(spine[::3])], segments=4, mat=rib))
    # A bunch hanging towards you
    hang = [V((0.0, -0.05, 1.5)), V((0.05, -0.3, 1.56)), V((0.06, -0.42, 1.3)), V((0.06, -0.44, 0.84))]
    parts.append(create_lofted_limb("stalk", [(p, 0.026, 0.026) for p in hang], segments=6, mat=stem))
    for row in range(4):
        for i in range(7):
            a = i * 0.9 + row * 0.4
            c = V((0.06, -0.43, 1.3 - row * 0.105))
            d = V((math.cos(a), math.sin(a), 0))
            parts.append(create_lofted_limb("banana", [(c + d * 0.03, 0.014, 0.014), (c + d * 0.1 + V((0, 0, 0.005)), 0.027, 0.027), (c + d * 0.135 + V((0, 0, 0.07)), 0.022, 0.022), (c + d * 0.125 + V((0, 0, 0.125)), 0.008, 0.008)], segments=5, mat=fruit))
    parts.append(create_sculpted_ellipsoid("flower", (0.06, -0.44, 0.76), (0.06, 0.06, 0.11), u_segments=10, v_rings=8, mat=flower))
    finish(parts, "banana_plant", size=512, edge=60)


def ferns():
    rng = random.Random(13)
    trunk = mat("FernTrunk", "#6A4E36", "#2E2016", "#9A7855", noise_scale=9.0, noise_strength=0.4)
    leaf = [mat("TreeFern0", "#58933E", "#295428", "#97C562", **LEAF), mat("TreeFern1", "#76AE48", "#3B6E2D", "#B5D876", **LEAF)]
    parts = [create_lofted_limb("trunk", [(V((0.05 * math.sin(z * 2), 0, z)), r, r) for z, r in ((-0.03, 0.15), (0.3, 0.105), (0.8, 0.09), (1.35, 0.1), (1.5, 0.07))], segments=9, mat=trunk)]
    for ring, (n, rise, droop, long) in enumerate(((9, 0.75, 1.0, 1.15), (6, 1.3, 1.15, 0.9))):
        for i in range(n):
            a = i * 6.283 / n + ring * 0.4 + rng.uniform(-0.12, 0.12)
            d, side = V((math.cos(a), math.sin(a), 0)), V((-math.sin(a), math.cos(a), 0))
            m, l = 13, long * rng.uniform(0.9, 1.1)
            spine = [V((0, 0, 1.45)) + d * l * t + V((0, 0, l * (rise * t - droop * t * t))) for t in (k / m for k in range(m + 1))]
            polys = []
            for k in range(1, m):
                w = 0.36 * l * math.sin(math.pi * min(1, (k + 1.2) / (m + 0.8))) ** 0.8
                p, q = spine[k], spine[k] + (spine[k + 1] - spine[k]) * 0.82
                for s in (-1, 1):
                    polys.append([p, q, q + side * s * w + d * 0.1 - V((0, 0, w * 0.35))])
            polys.append([spine[m - 1] + side * 0.02, spine[m], spine[m - 1] - side * 0.02])
            parts.append(sheet(polys, leaf[(i + ring) % 2]))
    for i in range(3):
        a = i * 2.1
        parts.append(create_torus("curl", 0.06, 0.014, (0.07 * math.cos(a), 0.07 * math.sin(a), 1.72), (math.pi / 2, 0, a), 12, 5, mat=leaf[1]))
    finish(parts, "tree_fern", size=512, edge=60)


def broad_leaves():
    """Elephant ears: great heart-shaped leaves for the damp, shady places."""
    rng = random.Random(3)
    leaf = [mat("Taro0", "#4F9550", "#235430", "#93C57A", **LEAF), mat("Taro1", "#6BAE52", "#34702F", "#AEDB80", **LEAF)]
    stalk, vein = mat("TaroStalk", "#9AB867", "#5A7A3A", "#CADF9C"), mat("TaroVein", "#CDE2A0", "#93B66A", "#EAF5CC")
    parts = []
    for i in range(8):
        a = i * 2.4
        h = 0.78 - 0.065 * i + rng.uniform(-0.04, 0.04)
        d, side = V((math.cos(a), math.sin(a), 0)), V((-math.sin(a), math.cos(a), 0))
        root, top = d * 0.05, d * (0.16 + 0.05 * i) + V((0, 0, h))
        parts.append(create_lofted_limb("stalk", [(root, 0.02, 0.02), ((root + top) / 2 - d * 0.04, 0.016, 0.016), (top, 0.012, 0.012)], segments=5, mat=stalk))
        k = rng.uniform(0.3, 0.38)
        down = V((0, 0, -1))
        at = lambda u, v: top + d * u * k + side * v * k + down * k * (0.5 * max(0, u) ** 1.5 + 0.28 * abs(v) + (0.25 * -u if u < 0 else 0))
        polys = []
        edge = [(-0.1, 0), (-0.46, 0.16), (-0.56, 0.34), (-0.5, 0.52), (-0.28, 0.65), (0.05, 0.69), (0.4, 0.6), (0.75, 0.42), (1.05, 0.21), (1.35, 0)]
        for s in (-1, 1):
            for (u0, v0), (u1, v1) in zip(edge[1:], edge[2:]):
                polys.append([at(0, 0), at(u0, s * v0), at(u1, s * v1)])
            polys.append([at(0, 0), at(-0.1, 0), at(-0.46, s * 0.16)])
        parts.append(sheet(polys, leaf[i % 2]))
        lines = [[at(0, 0.02) + V((0, 0, 0.006)), at(1.1, 0) + V((0, 0, 0.006)), at(0, -0.02) + V((0, 0, 0.006))]]
        parts.append(sheet(lines, vein))
    finish(parts, "taro", size=256, edge=60)

    # Torch ginger: tall leafy stems and red flowers
    clear_scene()
    rng = random.Random(8)
    leaf = [mat("Ginger0", "#4E9142", "#25532B", "#8FC265", **LEAF), mat("Ginger1", "#6DAA4B", "#356B30", "#ABD576", **LEAF)]
    red = [mat("Torch0", "#E2413C", "#8C1A20", "#FF8A76", ao_strength=0.4), mat("Torch1", "#F0685A", "#A82E2E", "#FFB09E", ao_strength=0.4)]
    parts = []
    for i in range(6):
        a = i * 2.4
        b, tip = V((math.cos(a), math.sin(a), 0)) * 0.1, V((math.cos(a) * 0.34, math.sin(a) * 0.34, rng.uniform(0.75, 1.05)))
        parts.append(create_lofted_limb("stem", [(b, 0.014, 0.014), (tip, 0.008, 0.008)], segments=4, mat=leaf[0]))
        for k in range(6):
            p = b + (tip - b) * (0.25 + 0.15 * k)
            polys, _ = big_leaf(p, a + (1.4 if k % 2 else -1.4) + rng.uniform(-0.3, 0.3), 0.36, 0.055, 0.6, 0.8, 3)
            parts.append(sheet(polys, leaf[(i + k) % 2]))
    for x, y, h in ((0.12, -0.16, 0.62), (-0.18, -0.08, 0.5), (0.02, 0.18, 0.72)):
        parts.append(create_cylinder("stalk", (x, y, h / 2), 0.014, 0.012, h, vertices=5, mat=leaf[0]))
        for row in range(4):
            for i in range(6):
                a = i * 1.047 + row * 0.5
                r = 0.058 - 0.011 * row
                parts.append(create_sculpted_ellipsoid("petal", (x + math.cos(a) * r, y + math.sin(a) * r, h + row * 0.042), (0.034, 0.012, 0.045), (0, 0.7 - row * 0.15, a), 6, 4, mat=red[row % 2]))
    finish(parts, "ginger", size=256, edge=60)


def flowers():
    """Azaleas covered in blossom, little purple orchids, fallen leaves, and lotus for the pools."""
    rng = random.Random(12)
    leaf, dark = mat("AzaleaLeaf", "#5A8F46", "#2A522C", "#94BE68", **LEAF), mat("AzaleaCore", "#3F6E38", "#1D3F23", "#6B9A50", **LEAF)
    for name, tones in (("azalea_pink", (("#F07AA2", "#A83A66", "#FFC0D4"), ("#F8A2BE", "#BE5C82", "#FFDCE8"))), ("azalea_white", (("#FFF4F0", "#D0B4B4", "#FFFFFF"), ("#FBD8DC", "#C890A0", "#FFF2F2")))):
        clear_scene()
        rng = random.Random(len(name))
        leaf, dark = mat("AzaleaLeaf", "#5A8F46", "#2A522C", "#94BE68", **LEAF), mat("AzaleaCore", "#3F6E38", "#1D3F23", "#6B9A50", **LEAF)
        bloom = [mat(f"Bloom{i}", *c, ao_strength=0.35) for i, c in enumerate(tones)]
        parts, polys, petals = [], [], [[], []]
        for x, y, r, h in ((0, 0, 0.36, 0.44), (0.3, 0.06, 0.26, 0.32), (-0.27, 0.1, 0.28, 0.34), (-0.05, -0.27, 0.27, 0.28)):
            parts.append(create_sculpted_ellipsoid("core", (x, y, h * 0.5), (r * 0.88, r * 0.88, h * 0.58), u_segments=12, v_rings=8, mat=dark))
            for i in range(95):
                d = V((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0.5, 0.7))).normalized()
                c = V((x, y, h * 0.5)) + V((d.x * r, d.y * r, d.z * h * 0.64))
                if c.z < 0.03:
                    continue
                a = d.cross(V((rng.gauss(0, 1), rng.gauss(0, 1), 0.3))).normalized()
                b = d.cross(a)
                if i % 5 < 3:
                    polys.append([c - a * 0.085, c + b * 0.05 + d * 0.03, c + a * 0.1 + d * 0.02, c - b * 0.05 + d * 0.03])
                else:
                    c += d * 0.02
                    s = rng.uniform(0.055, 0.075)
                    w = rng.uniform(0, 6)
                    for k in range(5):
                        e, f = w + k * 1.257, w + k * 1.257 + 0.62
                        g = w + k * 1.257 - 0.62
                        on = lambda t, q, up: c + (a * math.cos(t) + b * math.sin(t)) * q + d * up
                        petals[i % 2].append([c, on(g, s * 0.62, 0.012), on(e, s, 0.02), on(f, s * 0.62, 0.012)])
        parts += [sheet(polys, leaf, around=(0, 0, 0))] + [sheet(p, m, around=(0, 0, 0)) for p, m in zip(petals, bloom)]
        finish(parts, name, size=256, edge=60)

    clear_scene()
    rng = random.Random(5)
    leaf = mat("OrchidLeaf", "#5E9A4C", "#2C5A30", "#9CCB74", **LEAF)
    tone, lip = [mat("Orchid0", "#A968CE", "#5E2F86", "#DCB0F2", ao_strength=0.3), mat("Orchid1", "#CB93E2", "#8152A6", "#F0D6FA", ao_strength=0.3)], mat("Lip", "#F7D84E", "#BE9420", "#FFF09C")
    parts = [sheet(big_leaf((0, 0, 0), i * 1.05, 0.24, 0.035, 0.9, 1.0, 3)[0], leaf) for i in range(6)]
    for i in range(5):
        a = i * 1.3
        h = rng.uniform(0.2, 0.36)
        p = V((math.cos(a) * 0.11, math.sin(a) * 0.11, h))
        parts.append(create_lofted_limb("stalk", [(V((0, 0, 0)), 0.007, 0.007), (V((p.x * 0.4, p.y * 0.4, h * 0.7)), 0.006, 0.006), (p, 0.005, 0.005)], segments=4, mat=leaf))
        for k in range(5):
            b = k * 1.257 + i
            parts.append(create_sculpted_ellipsoid("petal", tuple(p + V((0.032 * math.cos(b), 0.032 * math.sin(b), 0.008))), (0.036, 0.022, 0.009), (0, -0.35, b), 6, 4, mat=tone[i % 2]))
        parts.append(create_sculpted_ellipsoid("lip", tuple(p + V((0, 0, 0.018))), (0.014, 0.014, 0.014), u_segments=6, v_rings=4, mat=lip))
    finish(parts, "orchid", size=256, edge=60)

    clear_scene()
    rng = random.Random(2)
    dry = [mat("Dry0", "#C9A458", "#846430", "#E9CE8C", **LEAF), mat("Dry1", "#B08344", "#694821", "#D9B274", **LEAF), mat("Dry2", "#9CA84E", "#5F6A2A", "#C8D07E", **LEAF)]
    polys = [[], [], []]
    for i in range(16):
        a, r, b = rng.uniform(0, 6.28), 0.42 * math.sqrt(rng.random()), rng.uniform(0, 6.28)
        c, d = V((math.cos(a) * r, math.sin(a) * r, 0.016 + i * 0.0012)), V((math.cos(b), math.sin(b), 0))
        s, l = V((-d.y, d.x, 0)), rng.uniform(0.07, 0.12)
        polys[i % 3].append([c - d * l, c + s * 0.022 + V((0, 0, 0.012)), c + d * l, c - s * 0.022 + V((0, 0, 0.012))])
    finish([sheet(p, m) for p, m in zip(polys, dry)], "fallen_leaves", size=128, edge=60)

    clear_scene()
    rng = random.Random(7)
    pad, rim = mat("Pad", "#5E9E4A", "#2F6232", "#9CCB70", **LEAF), mat("PadRim", "#8DB95A", "#55803A", "#C4DD8E", **LEAF)
    lotus, heart = [mat("Lotus0", "#F49AB8", "#B5507A", "#FFD6E2", ao_strength=0.35), mat("Lotus1", "#FBC6D6", "#CC7E9C", "#FFF0F5", ao_strength=0.35)], mat("LotusHeart", "#F5D452", "#B98A1E", "#FFF0A0")
    parts = []
    for x, y, r in ((0, 0, 0.3), (0.46, 0.12, 0.24), (-0.34, 0.3, 0.2), (0.12, -0.45, 0.22), (-0.42, -0.2, 0.16)):
        gap, n = rng.uniform(0, 6.28), 14
        ring = lambda k, z: [V((x + math.cos(gap + 0.16 + 5.96 * i / n) * r * k, y + math.sin(gap + 0.16 + 5.96 * i / n) * r * k, z)) for i in range(n + 1)]
        inner, outer = ring(0.86, 0.012), ring(1, 0.03)
        parts.append(sheet([[V((x, y, 0.006)), inner[i], inner[i + 1]] for i in range(n)], pad))
        parts.append(sheet([[inner[i], outer[i], outer[i + 1], inner[i + 1]] for i in range(n)], rim))
    for x, y, k in ((0.2, 0.34, 1.0), (-0.16, -0.18, 0.7)):
        for row, (n, lean, long) in enumerate(((8, 1.05, 0.15), (7, 0.6, 0.14), (5, 0.25, 0.11))):
            for i in range(n):
                a = i * 6.283 / n + row * 0.4
                d = V((math.cos(a) * math.sin(lean), math.sin(a) * math.sin(lean), math.cos(lean)))
                parts.append(create_sculpted_ellipsoid("petal", tuple(V((x, y, 0.05)) + d * long * 0.55 * k), (0.012, 0.042 * k, long * 0.6 * k), (0, lean, a), 6, 5, mat=lotus[row % 2]))
        parts.append(create_sculpted_ellipsoid("heart", (x, y, 0.09 * k + 0.03), (0.035 * k, 0.035 * k, 0.03 * k), u_segments=8, v_rings=6, mat=heart))
    finish(parts, "lotus", size=256, edge=60)


def stones():
    """Boulders half grown over with moss."""
    for name, size, seed in (("jungle_rock_a", (0.95, 0.8, 0.74), 15), ("jungle_rock_b", (0.75, 0.82, 1.0), 28)):
        clear_scene()
        stone = moss_stone()
        grow_on(stone, seed, moss=0.68)
        finish([chisel(size, seed, (0, 0, 0), stone, detail=4, cuts=11), chisel((size[0] * 0.5, size[1] * 0.45, size[2] * 0.42), seed + 2, (size[0] * 0.75, -size[1] * 0.45, -0.05), stone, detail=3)], name, tris=2200)


if __name__ == "__main__":
    run([bamboo, bamboo_low, trees, banana, ferns, broad_leaves, flowers, stones])
