"""Plants of a cold northern coast, made from scratch: spruces, wind-bent pines, birches, juniper, heather and so on.

    python art/blender/coast/build_flora_kit.py            everything
    python art/blender/coast/build_flora_kit.py spruces    only these

Everything stands on z = 0 at its real size in metres; the game plants them by area (src/level/landscape.ts).
"""

from build_coast_kit import *  # noqa: F403
from build_coast_kit import V, blade, chisel, cold_stone, finish, mat, prism, snow_mat
from relief import grow_on

# The first models with surface relief; the rest follow once these are agreed.
RELIEF = ("spruce_tall", "moss_rock_a")

LEAF = dict(ao_strength=0.55, ao_distance=0.25, grad_strength=0.15, noise_scale=6.0, noise_strength=0.25)


def bark(name="Bark", base="#7A5A43"):
    return mat(name, base, "#3B2A20", "#AE8C6B", noise_scale=9.0, noise_strength=0.35)


def skirt(rng, x, y, z, r, hs, n, m, snow=None):
    """One drooping tier of a spruce: pointed boughs all round. Returns its parts."""
    turn = rng.uniform(0, 6.28)
    k = n * 2
    tip = [rng.uniform(0.86, 1.1) if i % 2 == 0 else rng.uniform(0.62, 0.72) for i in range(k)]
    sag = [rng.uniform(0.1, 0.2) if i % 2 == 0 else 0.03 for i in range(k)]
    d = [V((math.cos(turn + 6.283 * i / k), math.sin(turn + 6.283 * i / k), 0)) for i in range(k)]
    c = V((x, y, z))
    up = V((0, 0, 1))
    parts = [prism([[c + d[i] * r * 0.3 + up * hs * 0.2 for i in range(k)], [c + d[i] * r * tip[i] - up * r * sag[i] for i in range(k)],
                    [c + d[i] * r * (0.56 if i % 2 == 0 else 0.5) + up * hs * (0.42 if i % 2 == 0 else 0.34) for i in range(k)], [c + d[i] * r * 0.1 + up * hs for i in range(k)]], m, "tier")]
    if snow:
        reach = [rng.uniform(0.66, 0.9) if i % 2 == 0 and rng.random() < 0.8 else 0.42 for i in range(k)]

        def on(i, f):
            """A point on the top of the bough, f of the way out."""
            mid, mh = (0.56, 0.42) if i % 2 == 0 else (0.5, 0.34)
            if f <= mid:
                h = 1 - (1 - mh) * (f - 0.1) / (mid - 0.1)
                return c + d[i] * r * f + up * (hs * h + 0.035)
            g = (f - mid) / max(0.01, tip[i] - mid)
            return c + d[i] * r * f + up * (hs * mh * (1 - g) - r * sag[i] * g + 0.04)

        parts.append(prism([[on(i, reach[i]) - up * 0.045 for i in range(k)], [on(i, reach[i] * 0.94) for i in range(k)], [on(i, 0.34) + up * 0.02 for i in range(k)], [on(i, 0.12) + up * 0.02 for i in range(k)]], snow, "snow"))
    return parts


def spruce(name, h, r, tiers, seed, colours, snowy=False, n=8):
    clear_scene()
    rng = random.Random(seed)
    ms = [mat(f"Needle{i}", *c, **LEAF) for i, c in enumerate(colours)]
    snow = snow_mat() if snowy else None
    parts = [create_cylinder("trunk", (0, 0, h * 0.2), 0.045 * h, 0.02 * h, h * 0.45, vertices=8, mat=bark())]
    low = h * 0.15
    for k in range(tiers):
        t = k / (tiers - 1)
        z = low + (h * 0.84 - low) * (t ** 0.92)
        rad = r * (1 - t) ** 0.8 * rng.uniform(0.92, 1.08) + 0.075 * r + 0.05
        hs = (h / tiers) * (1.9 - 0.5 * t)
        if k == tiers - 1:
            hs = h - z
        parts += skirt(rng, rng.uniform(-0.03, 0.03), rng.uniform(-0.03, 0.03), z, rad, hs, max(5, round(n - 2 * t)), ms[k % len(ms)], snow)
    finish(parts, name, size=1024 if name in RELIEF else 512, edge=50, relief=name in RELIEF)


DEEP = [("#3E6B54", "#193A33", "#7CA886"), ("#477560", "#1F4338", "#8AB592")]
BLUE = [("#52807F", "#234A50", "#98BFB8"), ("#477473", "#1F434A", "#86B0AB")]
YOUNG = [("#5E8A4E", "#2C5230", "#A2C27C"), ("#547F4B", "#28492E", "#94B673")]


def spruces():
    spruce("spruce_tall", 3.4, 0.82, 9, 3, DEEP)
    spruce("spruce_wide", 2.6, 1.05, 7, 8, BLUE, n=9)
    spruce("spruce_young", 1.35, 0.5, 5, 14, YOUNG, n=7)
    spruce("spruce_snow", 3.1, 0.92, 8, 5, BLUE, True)
    spruce("spruce_snow_young", 1.5, 0.6, 5, 23, DEEP, True, n=7)


def tuft_cloud(rng, at, size, m, n=3):
    """A pad of pine needles: a flattened lump with a ragged edge."""
    o = create_sculpted_ellipsoid("pad", tuple(at), size, (rng.uniform(-0.15, 0.15), rng.uniform(-0.15, 0.15), rng.uniform(0, 6)), 18, 9, mat=m)
    s = rng.uniform(0, 99)
    for i, v in enumerate(o.data.vertices):
        ragged = 0.17 * noise.noise(v.co * 5 / max(size) + V((s, 0, 0))) + (0.26 if i % 2 else -0.12) * (1 - min(1, abs(v.co.z) / (size[2] + 1e-6)))
        v.co *= 1 + ragged
        if v.co.z < 0:
            v.co.z *= 0.55
    return o


def pines():
    """Scots pines shaped by the sea wind: everything streams away from it."""
    for name, seed, lean, h in (("pine_bent", 4, 0.95, 2.7), ("pine_upright", 9, 0.3, 3.2)):
        clear_scene()
        rng = random.Random(seed)
        red = mat("PineBark", "#A96E48", "#553120", "#D59C70", noise_scale=7.0, noise_strength=0.4)
        needles = [mat("Pad1", "#4F7A52", "#234430", "#93B680", **LEAF), mat("Pad2", "#5C8556", "#2A4B31", "#A1C088", **LEAF)]
        path = [V((lean * t * t * 1.1 + 0.07 * math.sin(t * 5), 0.06 * math.sin(t * 4), h * 0.86 * t)) for t in (0, 0.2, 0.42, 0.64, 0.84, 1)]
        parts = [create_lofted_limb("trunk", [(p, 0.13 * (1 - 0.68 * i / 5) + (0.05 if i == 0 else 0), 0.13 * (1 - 0.68 * i / 5) + (0.05 if i == 0 else 0)) for i, p in enumerate(path)], segments=9, mat=red)]
        for i, (k, side, long, up) in enumerate(((2, 1, 0.72, 0.12), (3, -1, 0.55, 0.18), (3, 0.4, 0.85, 0.16), (4, -0.7, 0.55, 0.2), (4, 1, 0.5, 0.18))):
            a = path[k] + (path[min(5, k + 1)] - path[k]) * 0.3
            b = a + V((long * (0.45 + 0.6 * lean), side * long * 0.75, up + 0.08))
            if lean < 0.5 and i % 2:
                b.x = a.x - long * 0.7
            parts.append(create_lofted_limb("branch", [(a, 0.045, 0.045), ((a + b) / 2 + V((0, 0, -0.03)), 0.035, 0.035), (b, 0.018, 0.018)], segments=6, mat=red))
            s = rng.uniform(0.38, 0.52)
            parts.append(tuft_cloud(rng, b + V((0, 0, 0.1)), (s * 1.15, s * 0.9, s * 0.42), needles[i % 2]))
        top = path[-1]
        for dx, dy, dz, s in ((0.05, 0, 0.14, 0.6), (0.38 * lean + 0.1, 0.2, 0.02, 0.45), (-0.26, -0.16, -0.05, 0.4)):
            parts.append(tuft_cloud(rng, top + V((dx, dy, dz)), (s, s * 0.85, s * 0.45), needles[rng.randrange(2)]))
        finish(parts, name, size=512, tris=2300, edge=50)


def leaves_round(rng, at, size, n, mats, parts):
    """Small loose leaves filling a round space, so the sky shows between them."""
    for m in mats:
        me = bpy.data.meshes.new("leaves")
        bm = bmesh.new()
        for _ in range(n // len(mats)):
            d = V((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 0.8))).normalized()
            c = V(at) + d * size * rng.uniform(0.45, 1.05)
            a = d.cross(V((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1)))).normalized()
            b = (d.cross(a) + d * rng.uniform(-0.5, 0.5)).normalized()
            k = rng.uniform(0.055, 0.09)
            bm.faces.new([bm.verts.new(c + v) for v in (a * k * 1.3, b * k * 0.8 + d * 0.02, a * -k * 1.1, b * -k * 0.8 + d * 0.02)])
        bm.to_mesh(me)
        bm.free()
        me.materials.append(m)
        o = bpy.data.objects.new("leaves", me)
        link_object(o)
        parts.append(o)


def birches():
    """Small northern birches: white stems, thin airy leaves, already turning gold in places."""
    for name, seed, stems in (("birch_a", 2, 3), ("birch_b", 12, 2)):
        clear_scene()
        rng = random.Random(seed)
        white = mat("BirchBark", "#E9E5DA", "#A39C90", "#FFFFFF", noise_scale=5.0, noise_strength=0.15)
        mark = mat("BirchMark", "#4A423C", "#25201D", "#6E645C")
        leaves = [mat("Leaf1", "#8FAF4E", "#4F7330", "#C7D77F", **LEAF), mat("Leaf2", "#A8B84F", "#66792F", "#DCE08A", **LEAF), mat("Leaf3", "#D2B14A", "#8F7026", "#F1DB8C", **LEAF)]
        parts = []
        for s in range(stems):
            a = s * 6.283 / stems + 0.4
            h = rng.uniform(1.9, 2.6)
            out = V((math.cos(a), math.sin(a), 0))
            path = [out * (0.06 + 0.5 * t ** 1.4) + V((0.05 * math.sin(t * 6 + s), 0, h * t)) for t in (0, 0.25, 0.5, 0.75, 1)]
            parts.append(create_lofted_limb("stem", [(p, 0.066 * (1 - 0.75 * i / 4), 0.066 * (1 - 0.75 * i / 4)) for i, p in enumerate(path)], segments=8, mat=white))
            for k in range(6):
                t = rng.uniform(0.06, 0.62)
                i = min(3, int(t * 4))
                p = path[i] + (path[i + 1] - path[i]) * (t * 4 - i)
                b = rng.uniform(3.6, 5.8)
                w = 0.066 * (1 - 0.75 * t)
                parts.append(create_sculpted_ellipsoid("mark", tuple(p + V((math.cos(b), math.sin(b), 0)) * w * 0.82), (0.034, 0.014, 0.013), (0, 0, b + 1.57), 8, 5, mat=mark))
            for k in range(9):
                t = rng.uniform(0.48, 1.06)
                i = min(3, int(t * 4))
                p = path[i] + (path[i + 1] - path[i]) * (t * 4 - i)
                b = rng.uniform(0, 6.283)
                far = rng.uniform(0.08, 0.42) * (1.25 - 0.6 * t)
                size = rng.uniform(0.2, 0.32)
                q = p + V((math.cos(b) * far, math.sin(b) * far, rng.uniform(-0.08, 0.1)))
                parts.append(create_lofted_limb("twig", [(p, 0.012, 0.012), (q, 0.006, 0.006)], segments=4, mat=mark))
                leaves_round(rng, q, size, 40, rng.sample(leaves, 2) if rng.random() < 0.35 else leaves[:2], parts)
        finish(parts, name, size=512, edge=60)


def shrubs():
    rng = random.Random(31)
    needles = [mat("Jun1", "#5C8271", "#2A4B45", "#A0C0AC", **LEAF), mat("Jun2", "#6B8D6A", "#35543C", "#AFC9A0", **LEAF)]
    berry = mat("Berry", "#4E5F94", "#2A3357", "#8D9CC9")
    parts = []
    for i, (x, y, r_, h) in enumerate(((0, 0, 0.42, 0.42), (0.34, 0.06, 0.34, 0.3), (-0.3, 0.14, 0.36, 0.34), (-0.14, -0.3, 0.33, 0.27), (0.2, -0.27, 0.3, 0.24), (0.1, 0.34, 0.3, 0.28))):
        for k, f in enumerate((1, 0.62)):
            parts += skirt(rng, x, y, 0.03 + k * h * 0.42, r_ * f, h * (0.75 if k == 0 else 0.7), 8 - 2 * k, needles[(i + k) % 2])
        for _ in range(2):
            a = rng.uniform(0, 6.28)
            parts.append(create_sculpted_ellipsoid("berry", (x + math.cos(a) * r_ * 0.6, y + math.sin(a) * r_ * 0.6, h * 0.42), (0.026, 0.026, 0.026), u_segments=7, v_rings=5, mat=berry))
    finish(parts, "juniper", size=256, edge=50, tris=900)

    # Heather: a low cushion covered with purple spikes
    clear_scene()
    base = mat("HeatherLeaf", "#5E7447", "#35472D", "#90A56D", **LEAF)
    bells = [mat("Bell1", "#B06AB0", "#6C3A74", "#DDA3D8", **LEAF), mat("Bell2", "#C98AC0", "#845082", "#EEC3E6", **LEAF)]
    parts = [create_sculpted_ellipsoid("cushion", (0, 0, 0.02), (0.3, 0.27, 0.13), u_segments=14, v_rings=8, mat=base)]
    for i in range(26):
        a, d = i * 2.4, 0.052 * math.sqrt(i + 0.5)
        h = 0.14 * (1 - (d / 0.34) ** 2) + 0.03
        p = V((math.cos(a) * d, math.sin(a) * d, h))
        parts.append(create_sculpted_ellipsoid("spike", tuple(p + V((0, 0, 0.055))), (0.026, 0.026, rng.uniform(0.07, 0.1)), (-math.sin(a) * d * 2, math.cos(a) * d * 2, 0), 6, 5, mat=bells[i % 3 == 0]))
    finish(parts, "heather", size=256, edge=70, tris=760)

    # Ferns for damp shade by the otters
    clear_scene()
    fern = [mat("Fern1", "#6C9E48", "#35602B", "#A9CE76", **LEAF), mat("Fern2", "#82AC4F", "#45702F", "#BEDB86", **LEAF)]
    parts = []
    for i in range(10):
        a = i * 6.283 / 10 + rng.uniform(-0.2, 0.2)
        d, side = V((math.cos(a), math.sin(a), 0)), V((-math.sin(a), math.cos(a), 0))
        long, n = rng.uniform(0.4, 0.58), 9
        spine = [d * long * t + V((0, 0, long * (1.5 * t - 1.25 * t * t))) for t in (k / n for k in range(n + 1))]
        me = bpy.data.meshes.new("frond")
        bm = bmesh.new()
        for k in range(n):
            w = 0.17 * long * 2 * math.sin(math.pi * min(1, (k + 1.3) / (n + 0.6))) ** 0.8
            p, q = spine[k], spine[k + 1]
            for s in (-1, 1):
                bm.faces.new([bm.verts.new(c) for c in (p, q, q + side * s * w + d * 0.05 - V((0, 0, 0.03)))])
        bm.to_mesh(me)
        bm.free()
        me.materials.append(fern[i % 2])
        o = bpy.data.objects.new("frond", me)
        link_object(o)
        parts.append(o)
    finish(parts, "fern", size=256)


def small_plants():
    rng = random.Random(17)
    leaf = dict(ao_strength=0.5, ao_distance=0.12, grad_strength=0.1)

    def tuft(n, h, w, mats, spread, bend=0.55):
        out = []
        for _ in range(n):
            a, r = rng.uniform(0, 6.28), spread * rng.random() ** 0.5
            out.append(blade((r * math.cos(a), r * math.sin(a), -0.02), a + rng.uniform(-0.5, 0.5), h * rng.uniform(0.6, 1.1), w, rng.choice(mats), bend * rng.uniform(0.5, 1.4)))
        return out

    # Cotton grass: white tufts nodding over thin stalks, on wet tundra
    sedge = [mat("Sedge", "#98975A", "#575A35", "#CBC88C", **leaf), mat("Sedge2", "#7F8F52", "#465A33", "#B3C07F", **leaf)]
    fluff = mat("Fluff", "#FBFAF4", "#C9CBC8", "#FFFFFF", ao_strength=0.25)
    parts = tuft(12, 0.28, 0.035, sedge, 0.1)
    for i in range(7):
        a, r, h = i * 2.4, 0.04 + 0.024 * i, rng.uniform(0.3, 0.46)
        p = V((r * math.cos(a) * 1.5, r * math.sin(a) * 1.5, h))
        parts.append(create_lofted_limb("stalk", [(V((r * math.cos(a), r * math.sin(a), 0)), 0.007, 0.007), (p, 0.006, 0.006)], segments=4, mat=sedge[0]))
        parts.append(create_sculpted_ellipsoid("cotton", tuple(p + V((0.012, 0, 0.0))), (0.045, 0.045, 0.058), (0.3, 0.2, 0), 8, 6, mat=fluff))
    finish(parts, "cotton_grass", size=256, edge=60)

    # Arctic poppies: yellow cups that follow the sun
    clear_scene()
    green = [mat("PoppyLeaf", "#7C9A66", "#465F40", "#AFC795", **leaf)]
    cup = [mat("Cup", "#F7D84E", "#BE9420", "#FFF09C", ao_strength=0.3), mat("Cup2", "#FBF3C4", "#CFBF74", "#FFFFFF", ao_strength=0.3)]
    eye = mat("PoppyEye", "#D99A2B", "#8F5D12", "#F3C566")
    parts = tuft(12, 0.13, 0.04, green, 0.11, 0.9)
    for i in range(6):
        a, r, h = i * 2.4, 0.04 + 0.025 * i, rng.uniform(0.17, 0.3)
        p = V((r * math.cos(a), r * math.sin(a), h))
        parts.append(create_cylinder("stalk", (p.x, p.y, h / 2), 0.008, 0.007, h, vertices=5, mat=green[0]))
        for k in range(4):
            b = k * 1.571 + i
            parts.append(create_sculpted_ellipsoid("petal", tuple(p + V((0.034 * math.cos(b), 0.034 * math.sin(b), 0.014))), (0.04, 0.036, 0.011), (0, -0.5, b), 8, 5, mat=cup[i % 4 == 3]))
        parts.append(create_sculpted_ellipsoid("eye", tuple(p + V((0, 0, 0.012))), (0.018, 0.018, 0.018), u_segments=7, v_rings=5, mat=eye))
    finish(parts, "arctic_poppy", size=256, edge=60, tris=800)

    # Reeds with brown heads, for the otters' stream
    clear_scene()
    green = [mat("Reed1", "#7E9A4C", "#45602F", "#B6C97C", **leaf), mat("Reed2", "#A0A45A", "#616637", "#D0CF90", **leaf)]
    brown = mat("ReedHead", "#7A4E2E", "#432816", "#A87850")
    parts = tuft(17, 0.85, 0.045, green, 0.15, 0.28)
    for i in range(4):
        a, h = i * 1.7, rng.uniform(0.62, 0.86)
        p = V((0.08 * math.cos(a), 0.08 * math.sin(a), h))
        parts.append(create_cylinder("stalk", (p.x, p.y, h / 2), 0.01, 0.009, h, vertices=5, mat=green[0]))
        parts.append(create_sculpted_ellipsoid("head", tuple(p), (0.027, 0.027, 0.085), u_segments=8, v_rings=6, mat=brown))
    finish(parts, "reeds", size=256, edge=60)


def boulders():
    """Grey boulders with moss on top and orange lichen, as on any northern shore."""
    for name, size, seed in (("moss_rock_a", (0.95, 0.75, 0.72), 12), ("moss_rock_b", (0.7, 0.8, 1.0), 26)):
        clear_scene()
        mats = [cold_stone(), mat("Moss", "#7C8F45", "#435327", "#B3C06F", noise_scale=6.0, noise_strength=0.35), mat("Lichen", "#D99A3E", "#96621F", "#F0C47C", noise_scale=12.0), mat("LichenPale", "#B9C2A4", "#7E8A72", "#DEE3CB", noise_scale=12.0)]
        o = chisel(size, seed, (0, 0, 0), mats[0], detail=4, cuts=12)
        side = chisel((size[0] * 0.5, size[1] * 0.45, size[2] * 0.42), seed + 2, (size[0] * 0.75, -size[1] * 0.45, -0.05), mats[0], detail=3)
        if name in RELIEF:
            grow_on(mats[0], seed)
        for p in () if name in RELIEF else (o, side):
            for m in mats[1:]:
                p.data.materials.append(m)
            for f in p.data.polygons:
                c = f.center
                if f.normal.z + 0.35 * noise.noise(c * 2.4) > 0.72:
                    f.material_index = 1
                elif noise.noise(c * 4.2 + V((seed, 0, 0))) > 0.42:
                    f.material_index = 2
                elif noise.noise(c * 3.6 + V((0, seed, 0))) > 0.4:
                    f.material_index = 3
        finish([o, side], name, tris=2600 if name in RELIEF else 1300, relief=name in RELIEF)

    clear_scene()
    grey = mat("Driftwood", "#B7AC9C", "#6B6156", "#E0D8CA", noise_scale=8.0, noise_strength=0.35)
    parts = [create_lofted_limb("log", [(V((-0.95, 0.05, 0.1)), 0.06, 0.06), (V((-0.4, -0.02, 0.13)), 0.1, 0.1), (V((0.25, 0.04, 0.13)), 0.125, 0.12), (V((0.8, 0.0, 0.17)), 0.15, 0.15)], segments=10, mat=grey)]
    for a, r in ((0.5, 0.36), (1.7, 0.3), (2.8, 0.34), (4.0, 0.22), (5.3, 0.3)):
        b = V((0.84, 0, 0.17))
        parts.append(create_lofted_limb("root", [(b, 0.07, 0.07), (b + V((0.16, math.cos(a) * r * 0.6, math.sin(a) * r * 0.55)), 0.045, 0.045), (b + V((0.2, math.cos(a) * r, math.sin(a) * r * 0.9)), 0.012, 0.012)], segments=6, mat=grey))
    parts.append(create_lofted_limb("stub", [(V((-0.2, 0, 0.15)), 0.05, 0.05), (V((-0.34, 0.2, 0.4)), 0.02, 0.02)], segments=6, mat=grey))
    finish(parts, "driftwood", size=256, tris=900, edge=50)


ALL = [spruces, pines, birches, shrubs, small_plants, boulders]

if __name__ == "__main__":
    wanted = [a for a in sys.argv[1:] if not a.startswith("-")]
    for f in ALL:
        if not wanted or f.__name__ in wanted:
            clear_scene()
            f()
