"""Models for the puffins' and sea lions' cove: the layered cliff, the sea ice, flat rocks, and both animals.

    python art/blender/coast/build_cove_kit.py                everything
    python art/blender/coast/build_cove_kit.py puffin_cliff   only this

`puffin_cliff` and `sea_ice` follow art/levels/rocky-coast.json, so rebuild them if the cliff or ice bridge moves.
"""

from build_coast_kit import *  # noqa: F403
from build_coast_kit import LEVEL, V, chisel, cold_stone, finish, ice_mat, mat, paint_mat, prism, smooth_outline, snow_mat


def strata():
    kw = dict(ao_distance=0.45, ao_strength=0.75, grad_strength=0.3, noise_scale=2.6, noise_strength=0.36)
    return (mat("StrataA", "#8B8A85", "#45474A", "#BDB8AC", **kw), mat("StrataB", "#A0988A", "#57524C", "#CFC5B2", **kw),
            mat("StrataC", "#6A7075", "#33393F", "#949A9C", **kw), mat("WetRock", "#4A5350", "#232B2C", "#6C7A6C", **kw))


def turf_mat():
    return mat("Turf", "#7BA544", "#3F6B2A", "#B4CC68", noise_scale=5.0, noise_strength=0.34, ao_distance=0.3, ao_strength=0.5)


def block(rings, name="block"):
    """A closed solid from rings of points, bottom to top."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    vs = [[bm.verts.new(p) for p in r] for r in rings]
    for a, b in zip(vs, vs[1:]):
        for i in range(len(a)):
            bm.faces.new((a[i], a[(i + 1) % len(a)], b[(i + 1) % len(a)], b[i]))
    bm.faces.new(vs[-1])
    bm.faces.new(list(reversed(vs[0])))
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    link_object(o)
    return o


def column(at, r, z0, z1, rng, lean=0.1):
    """A split pillar of rock: a few flat sides, narrower at the top, with a slanting broken top."""
    n = rng.choice((4, 5, 5, 6))
    turn = rng.uniform(0, 6.28)
    base = [V((math.cos(a) * r * k, math.sin(a) * r * k, 0)) for a, k in ((turn + 6.283 * (i + rng.uniform(-0.22, 0.22)) / n, rng.uniform(0.85, 1.15)) for i in range(n))]
    drift = V((rng.uniform(-lean, lean), rng.uniform(-lean, lean), 0)) * (z1 - z0) * 0.5
    slope = V((rng.uniform(-0.3, 0.3), rng.uniform(-0.35, 0.1), 0))
    at = V((at[0], at[1], 0))
    step = rng.uniform(0.35, 0.75)
    rings = [[at + p * 1.1 + V((0, 0, z0)) for p in base]]
    for f, k in ((step, 1.02), (step + 0.02, 0.9), (1, 0.84)):
        rings.append([at + p * k + drift * f + V((0, 0, z0 + (z1 - z0) * f + (p.dot(slope) if f == 1 else 0))) for p in base])
    return block(rings)


def puffin_cliff():
    """A broken sea cliff: split pillars of grey rock climbing to a peak, grass wherever soil could settle, burrows, and ledges over the water."""
    c = LEVEL["cliff"]
    cove = next(e for e in LEVEL["enclosures"] if e["id"] == "cove")
    ox, oy = c["net"]["top"]
    local = lambda pts: [V((x - ox, y - oy, 0)) for x, y in pts]
    rng = random.Random(33)
    h = c["height"]
    foot = V((c["net"]["foot"][0] - ox, c["net"]["foot"][1] - oy, 0)) * 0.5
    line = smooth_outline(local(c["rock"]), 12)
    mid = sum(line, V((0, 0, 0))) / len(line)
    inset = lambda q, d: q + (mid - q).normalized() * d
    solids = [block([[inset(q, 0.3) + V((0, 0, z)) for q in line] for z in (-1.8, h - 0.06)])]

    # Pillars all round the edge, some standing proud, with lower broken ones in front of them
    run, gap = 0.0, 0.0
    for a, b in zip(line, line[1:] + line[:1]):
        run += (b - a).length
        if run < gap:
            continue
        run, gap = 0.0, rng.uniform(0.5, 0.85)
        if (a - foot).length < 1.05:
            continue
        r = rng.uniform(0.42, 0.72)
        solids.append(column(inset(a, r * rng.uniform(0.35, 0.8)), r, -1.8, h - rng.choice((0.04, 0.08, 0.5, 0.9)), rng, 0.05))
        out = inset(a, -rng.uniform(0.0, 0.16))
        if rng.random() < 0.75:
            solids.append(column(out, rng.uniform(0.28, 0.45), -1.8, rng.uniform(0.2, 1.9), rng, 0.05))
    # Ledges stepping down to the water
    for l in cove["ledges"]:
        pts = smooth_outline(local(l["pts"]), 4)
        m2 = sum(pts, V((0, 0, 0))) / len(pts)
        solids.append(block([[m2 + (q - m2) * k + V((0, 0, z)) for q in pts] for k, z in ((0.9, -1.8), (0.86, l["h"]))]))
        for i in range(0, len(pts), 3):
            solids.append(column(m2 + (pts[i] - m2) * 0.84, rng.uniform(0.3, 0.46), -1.8, l["h"] - rng.choice((0.02, 0.05, 0.3)), rng, 0.04))
        for k in range(5):
            q = m2 + (rng.choice(pts) - m2) * rng.uniform(0.1, 0.6)
            solids.append(column(q, rng.uniform(0.25, 0.5), -1.0, l["h"] + rng.uniform(-0.05, 0.4), rng, 0.04))
    # The peak: pillars crowding up towards its middle
    (px, py, pr, ptop), *shoulders = c["crags"]
    px, py = px - ox, py - oy
    for k in range(34):
        a, d = rng.uniform(0, 6.283), pr * math.sqrt(rng.random()) * 0.92
        high = h + (ptop - h) * max(0.1, 1 - (d / pr) ** 1.25) * rng.uniform(0.72, 1.05)
        solids.append(column((px + math.cos(a) * d, py + math.sin(a) * d * 0.95), rng.uniform(0.3, 0.62), h - 0.5, high, rng, 0.12))
    solids.append(column((px + 0.1, py + 0.25), 0.72, h - 0.5, ptop, rng, 0.05))
    for x, y, r, top in shoulders:
        for k in range(6):
            a = k * 1.05
            solids.append(column((x - ox + math.cos(a) * r * 0.5, y - oy + math.sin(a) * r * 0.5), r * 0.5, h - 0.5, h + (top - h) * rng.uniform(0.35, 1), rng, 0.1))
    # Soil banked up against it
    bx, by = c["burrows"][0] - ox, c["burrows"][1] - oy
    solids.append(create_sculpted_ellipsoid("bank", (bx, by + 0.25, h - 0.25), (1.9, 1.15, 1.15), (0, 0, 0), 32, 16))
    solids.append(create_sculpted_ellipsoid("bank", (bx + 0.5, by + 1.5, h + 0.2), (1.6, 1.2, 1.3), (0, 0, 0.4), 32, 16))

    bpy.ops.object.select_all(action="DESELECT")
    rock = join_meshes(solids, "cliff")
    bpy.context.view_layer.objects.active = rock
    m = rock.modifiers.new("One", "REMESH")
    m.mode, m.voxel_size = "VOXEL", 0.075
    bpy.ops.object.modifier_apply(modifier=m.name)

    me = rock.data
    me.materials.clear()
    for m in (*strata(), turf_mat(), mat("Streak", "#D9D7CD", "#8F8E88", "#F6F4EC")):
        me.materials.append(m)
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.normal_update()
    bed = lambda p: p.z + 0.16 * p.x - 0.07 * p.y + 0.1 * noise.noise(p * 0.7)
    moves = []
    for v in bm.verts:
        p, n = v.co, v.normal
        side = 1 - abs(n.z)
        # Beds of rock: softer ones worn back, thin cracks between them
        t = bed(p) * 2.3
        worn = 0.09 * noise.noise(V((0.5, 0.5, math.floor(t) * 7.3))) - 0.06 * (1 if t % 1 < 0.14 else 0)
        rough = 0.1 * noise.noise(p * 1.6) + 0.05 * noise.noise(p * 4.3)
        d = n * (worn + rough) * side + n * 0.03 * noise.noise(p * 3) * (1 - side)
        if (p - foot).xy.length < 1.15 and p.z < h:
            d *= 0.25
        moves.append(d)
    for v, d in zip(bm.verts, moves):
        v.co += d
    bm.normal_update()
    # What each bit is made of: 0-2 rock, 3 wet, 4 turf, 5 white marks
    for f in bm.faces:
        p, n = f.calc_center_median(), f.normal
        k = int(abs(hash((math.floor(bed(p) * 2.3), 5))) % 7)
        f.material_index = (0, 1, 0, 2, 1, 0, 1)[k]
        soil = n.z + 0.22 * noise.noise(p * 1.3) + 0.1 * noise.noise(p * 4)
        banked = abs(p.x - bx) < 2.1 and by - 1.3 < p.y < by + 2.2
        need = 0.9 if p.z < h - 0.35 else 0.36 if banked else 0.62
        if p.z > 1.9 and soil > need and p.z < ptop - 0.35:
            f.material_index = 4
        elif p.z < -0.16 + 0.1 * noise.noise(p * 2):
            f.material_index = 3
        elif p.z > 0.2 and n.z < 0.75 and noise.noise(V((p.x * 3.4, p.y * 3.4, p.z * 0.45))) > 0.43 and noise.noise(p * 0.9 + V((9, 0, 0))) > -0.05:
            f.material_index = 5
    # Turf is thick: it stands up off the rock and bulges over the edge.
    bm.verts.ensure_lookup_table()
    grassy = [v for v in bm.verts if all(f.material_index == 4 for f in v.link_faces)]
    for v in grassy:
        v.co += V((v.normal.x * 0.05, v.normal.y * 0.05, 0.07 + 0.05 * noise.noise(v.co * 2.2)))
    for _ in range(3):
        bmesh.ops.smooth_vert(bm, verts=grassy, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.to_mesh(me)
    bm.free()
    cut = rock.modifiers.new("Fewer", "DECIMATE")
    cut.ratio = min(1, 17000 / sum(len(p.vertices) - 2 for p in me.polygons))
    bpy.ops.object.modifier_apply(modifier=cut.name)

    parts = [rock]
    earth = mat("Burrow", "#3A2B20", "#1B130E", "#5E4836")
    soil = mat("Soil", "#7A5B3F", "#47311F", "#A88462")
    bpy.context.view_layer.update()
    for dx, dz, s in ((-1.05, 0.28, 1.0), (-0.05, 0.42, 1.2), (1.0, 0.3, 1.0)):
        hit, at, n, _ = rock.ray_cast(V((bx + dx, by - 4, h + dz)), V((0, 1, 0)))
        if not hit:
            continue
        x = math.atan2(n.z, -n.y)
        parts.append(create_sculpted_ellipsoid("rim", tuple(at), (0.26 * s, 0.1, 0.22 * s), (-x, 0, 0), 16, 10, mat=soil))
        parts.append(create_sculpted_ellipsoid("hole", tuple(at + n * 0.055), (0.18 * s, 0.07, 0.155 * s), (-x, 0, 0), 16, 10, mat=earth))
    some = strata()
    for x, y, k in c["fallen"]:
        parts.append(chisel((k, k * 0.8, k * 0.8), rng.randrange(999), (x - ox, y - oy, -0.5 if k > 0.5 else -0.25), some[rng.randrange(3)], detail=3, cuts=12))
    finish(parts, "puffin_cliff", size=2048, tris=19500, edge=32)


def sea_ice():
    """A natural bridge of sea ice: flat plates cracked apart, lying on the water, with broken ice pushed up along both sides."""
    b = LEVEL["iceBridge"]
    rng = random.Random(8)
    ice, snow = ice_mat(), snow_mat()
    ox, oy = b["pts"][0]
    p = [V((x - ox, y - oy, 0)) for x, y in b["pts"]]
    p = [p[0] * 2 - p[1], *p, p[-1] * 2 - p[-2]]
    line = []
    for i in range(1, len(p) - 2):
        a, q, c, d = p[i - 1], p[i], p[i + 1], p[i + 2]
        for k in range(20):
            t = k / 20
            line.append(q + 0.5 * t * (c - a + t * (2 * a - 5 * q + 4 * c - d + t * (3 * (q - c) + d - a))))
    line.append(p[-2])
    runs = [0.0]
    for a, c in zip(line, line[1:]):
        runs.append(runs[-1] + (c - a).length)
    total, half, top = runs[-1], b["w"] / 2, b["height"] + 0.03

    def spot(along, across):
        i = min(max(1, next((k for k, r in enumerate(runs) if r >= along), len(runs) - 1)), len(runs) - 1)
        d = (line[i] - line[i - 1]).normalized()
        return line[i - 1] + d * (along - runs[i - 1]) + V((d.y, -d.x, 0)) * across

    parts = []

    def plate(pts, z):
        mid = sum(pts, V((0, 0, 0))) / len(pts)
        seed = rng.uniform(0, 99)
        fine = [q + (pts[(i + 1) % len(pts)] - q) * k / 5 for i, q in enumerate(pts) for k in range(5)]

        def ring(inset, h, rough=0.09):
            r = []
            for q in fine:
                d = q - mid
                o = inset + rough * (0.5 + noise.noise(q * 2.4 + V((seed, 0, 0))))
                r.append(mid + d * max(0.2, 1 - o / d.length) + V((0, 0, h)))
            return r

        parts.append(prism([ring(0.16, z - 0.5), ring(0.02, z - 0.3), ring(0.03, z - 0.1), ring(0.07, z - 0.06)], ice, "plate"))
        bumps = [[mid + (q - mid) * k + V((0, 0, z - 0.005 + 0.03 * noise.noise(q * k + V((seed, 0, 0))))) for q in fine] for k in (0.72, 0.35)]
        parts.append(prism([ring(0.08, z - 0.08, 0.14), ring(0.075, z - 0.045, 0.14), ring(0.14, z - 0.01, 0.16), *bumps], snow, "snow"))

    def cut(along):
        return [spot(along + rng.uniform(-0.35, 0.35), s * (half + rng.uniform(0.3, 1.05)) if s else rng.uniform(-0.8, 0.8)) for s in (-1, 0, 1)]

    end = total - 1.35
    along, a = 1.25, cut(1.25)
    while along < end - 0.4:
        step = rng.uniform(1.3, 2.3)
        if end - along - step < 0.9:
            step = end - along
        c = cut(along + step)
        jut = lambda s: spot(along + step / 2, s * (half + rng.uniform(0.5, 1.4)))
        z = lambda: top + rng.uniform(-0.02, 0.01)
        if rng.random() < 0.25:
            plate([a[0], a[2], jut(1), c[2], c[0], jut(-1)], z())
        else:
            plate([a[0], a[1], c[1], c[0], jut(-1)], z())
            plate([a[1], a[2], jut(1), c[2], c[1]], z())
        a, along = c, along + step

    # Where plates have ground together their edges break and ride up over each other.
    for side in (-1, 1):
        s = 0.5
        while s < total - 0.5:
            k = rng.uniform(0.15, 0.36) * (1.15 if 2 < s < total - 2 else 0.8)
            q = spot(s, side * (half + rng.uniform(0.0, 0.28))) + V((0, 0, top if s > 1.1 and s < total - 1.1 else -0.1))
            if rng.random() < 0.55:
                n = 5
                pts = [V((k * 1.35 * rng.uniform(0.75, 1.1) * math.cos(6.283 * i / n), k * 1.1 * rng.uniform(0.75, 1.1) * math.sin(6.283 * i / n), 0)) for i in range(n)]
                rings = lambda *zs: [[v * f + V((0, 0, h)) for v in pts] for f, h in zs]
                slab = [prism(rings((0.9, -0.09), (1, -0.05), (1, 0.03), (0.95, 0.05)), ice, "raft"), prism(rings((0.93, 0.045), (0.9, 0.08), (0.6, 0.1)), snow, "raftsnow")]
                e = (rng.uniform(-0.55, 0.55), rng.uniform(-0.55, 0.55), rng.uniform(0, 6.28))
                for o in slab:
                    o.location = q + V((0, 0, k * 0.35))
                    o.rotation_euler = e
                parts += slab
            else:
                lump = chisel((k, k * 0.85, k * 0.95), rng.randrange(999), q, ice, detail=2, cuts=9)
                hat = chisel((k * 0.74, k * 0.62, k * 0.26), rng.randrange(999), q + V((0, 0, k * 0.62)), snow, detail=2, cuts=2)
                hat.rotation_euler = lump.rotation_euler
                parts += [lump, hat]
            s += k * rng.uniform(0.9, 1.9)
    finish(parts, "sea_ice", size=2048, tris=15000)


def flat_rocks():
    """Low rocks worn flat by the sea: somewhere to lie in the sun."""
    for name, size, seed in (("flat_rock_a", (1.05, 0.85, 0.62), 31), ("flat_rock_b", (0.95, 0.95, 0.55), 47)):
        clear_scene()
        s = strata()
        parts = [chisel(size, seed, (0, 0, 0), s[0], detail=4, cuts=12), chisel((size[0] * 0.55, size[1] * 0.5, size[2] * 0.62), seed + 3, (size[0] * 0.62, -size[1] * 0.42, -0.1), s[2], detail=3)]
        o = parts[0]
        for v in o.data.vertices:
            v.co.z = min(v.co.z, size[2] * 0.66 + 0.05 * noise.noise(v.co * 2.5))
        parts.append(chisel((size[0] * 1.02, size[1] * 1.0, 0.2), seed + 9, (0, 0, -0.02), s[3], detail=3, cuts=6))
        finish(parts, name, tris=1700)


def puffin_paint():
    return dict(black=paint_mat("Black", "#2A2C33", "#101116", "#4C505C"), white=paint_mat("White", "#F4F1E8", "#BDB8AC", "#FFFFFF"),
                cheek=paint_mat("Cheek", "#E3E1DC", "#AFACA8", "#F8F7F4"), slate=paint_mat("Slate", "#56697E", "#333F4E", "#8296AA"),
                yellow=paint_mat("Yellow", "#F6C945", "#B98A1C", "#FFE48A"), orange=paint_mat("Orange", "#F0702A", "#A83F0F", "#FFA261"))


def puffin_head(parts, c, at, tip=0.0):
    """Head looking along -y, with the big striped summer beak."""
    x, y, z = at
    e = lambda n, p, r, m, rot=(0, 0, 0), u=22, v=14: parts.append(create_sculpted_ellipsoid(n, (x + p[0], y + p[1], z + p[2]), r, rot, u, v, mat=c[m]))
    e("head", (0, 0.01, 0), (0.122, 0.128, 0.125), "black")
    for s in (-1, 1):
        e("cheek", (s * 0.046, -0.03, -0.006), (0.084, 0.092, 0.084), "cheek")
        e("eye", (s * 0.117, -0.058, 0.022), (0.014, 0.019, 0.019), "orange", u=12, v=8)
        e("pupil", (s * 0.124, -0.061, 0.023), (0.011, 0.012, 0.012), "black", u=10, v=8)
    e("crown", (0, 0.0, 0.055), (0.078, 0.118, 0.077), "black")
    beak = [(-0.095, 0.04, 0.074), (-0.15, 0.037, 0.07), (-0.168, 0.034, 0.066), (-0.225, 0.024, 0.045), (-0.268, 0.01, 0.014)]
    for (a, b, m, k) in ((0, 1, "slate", 1.0), (1, 2, "yellow", 1.05), (2, 4, "orange", 1.0)):
        parts.append(create_lofted_limb("beak", [(V((x, y + q[0], z - 0.01 - 0.16 * (-0.095 - q[0]) ** 1.0 * 0.35)), q[1] * k, q[2] * k) for q in beak[a:b + 1]], segments=14, mat=c[m], cap_start_scale=0.1, cap_end_scale=0.15))


def puffins():
    for name in ("puffin", "puffin_fly"):
        clear_scene()
        c = puffin_paint()
        parts = []
        e = lambda n, p, r, m, rot=(0, 0, 0), u=26, v=18: parts.append(create_sculpted_ellipsoid(n, p, r, rot, u, v, mat=c[m]))
        if name == "puffin":
            e("body", (0, 0.03, 0.3), (0.165, 0.165, 0.235), "black", (0.18, 0, 0))
            e("belly", (0, -0.035, 0.275), (0.137, 0.135, 0.205), "white", (0.12, 0, 0))
            e("collar", (0, 0.005, 0.47), (0.115, 0.118, 0.07), "black")
            puffin_head(parts, c, (0, -0.01, 0.58))
            for s in (-1, 1):
                e("wing", (s * 0.158, 0.05, 0.3), (0.036, 0.1, 0.19), "black", (0.28, s * 0.1, 0))
                e("leg", (s * 0.066, -0.01, 0.06), (0.022, 0.022, 0.06), "orange", u=10, v=8)
                for t in (-0.42, 0, 0.42):
                    e("toe", (s * 0.072 + math.sin(t) * 0.05, -0.05 - math.cos(t) * 0.035, 0.014), (0.02, 0.062, 0.013), "orange", (0, 0, t), 10, 6)
            e("tail", (0, 0.2, 0.15), (0.06, 0.09, 0.022), "black", (-0.5, 0, 0), 14, 8)
        else:
            e("body", (0, 0.06, 0.2), (0.14, 0.26, 0.135), "black")
            e("belly", (0, 0.04, 0.165), (0.122, 0.225, 0.12), "white")
            e("neck", (0, -0.17, 0.215), (0.1, 0.1, 0.1), "black")
            puffin_head(parts, c, (0, -0.25, 0.23))
            for s in (-1, 1):
                e("arm", (s * 0.23, 0.0, 0.245), (0.15, 0.085, 0.022), "black", (0, s * -0.12, s * 0.1))
                e("hand", (s * 0.43, 0.05, 0.255), (0.14, 0.055, 0.014), "black", (0, s * 0.06, s * 0.42), 18, 10)
                e("foot", (s * 0.06, 0.33, 0.15), (0.035, 0.075, 0.014), "orange", u=10, v=6)
            e("tail", (0, 0.32, 0.21), (0.065, 0.09, 0.018), "black", u=14, v=8)
        finish(parts, name, size=512, tris=3800, edge=60)


def sea_lions():
    """Propped up on its flippers, asleep, and swimming."""
    for name in ("sea_lion", "sea_lion_rest", "sea_lion_swim"):
        clear_scene()
        fur = mat("Fur", "#8A674B", "#45301F", "#BE9873", noise_scale=4.0, noise_strength=0.2, ao_distance=0.35)
        pale = mat("Muzzle", "#B4906E", "#6E5138", "#DABB98", noise_scale=6.0)
        skin = mat("Flipper", "#57412F", "#2C1F15", "#7D6149", noise_scale=5.0)
        dark = paint_mat("Dark", "#1E1917", "#0B0908", "#40362F")
        parts = []
        e = lambda n, p, r, m, rot=(0, 0, 0), u=24, v=16: parts.append(create_sculpted_ellipsoid(n, tuple(p), r, rot, u, v, mat=m))
        spine = {
            "sea_lion": [(1.12, 0.08, 0.06), (0.92, 0.13, 0.13), (0.62, 0.23, 0.235), (0.28, 0.33, 0.32), (-0.04, 0.45, 0.345), (-0.27, 0.64, 0.3), (-0.4, 0.86, 0.225), (-0.45, 1.04, 0.165)],
            "sea_lion_rest": [(1.2, 0.08, 0.06), (1.0, 0.13, 0.13), (0.7, 0.23, 0.235), (0.34, 0.3, 0.315), (-0.04, 0.31, 0.33), (-0.38, 0.29, 0.28), (-0.66, 0.23, 0.2), (-0.84, 0.19, 0.155)],
            "sea_lion_swim": [(1.15, 0.2, 0.06), (0.95, 0.2, 0.125), (0.62, 0.2, 0.225), (0.26, 0.21, 0.3), (-0.1, 0.22, 0.31), (-0.42, 0.25, 0.25), (-0.68, 0.29, 0.185), (-0.84, 0.32, 0.15)],
        }[name]
        parts.append(create_lofted_limb("body", [(V((0, y, z)), r, r * 0.95) for y, z, r in spine], segments=24, mat=fur, cap_end_scale=0.4))
        hy, hz = spine[-1][0], spine[-1][1]
        up = name == "sea_lion"
        hy, hz = (hy - 0.06, hz + 0.1) if up else (hy - 0.12, hz + 0.03)
        e("head", (0, hy, hz), (0.155, 0.205, 0.148), fur, (0.1, 0, 0))
        e("brow", (0, hy - 0.1, hz + 0.02), (0.115, 0.12, 0.1), fur)
        for s in (-1, 1):
            e("jowl", (s * 0.042, hy - 0.2, hz - 0.035), (0.062, 0.075, 0.055), pale)
            e("ear", (s * 0.148, hy + 0.05, hz + 0.02), (0.016, 0.045, 0.02), skin, (0.5, 0, s * 0.3), 10, 8)
            if name == "sea_lion_rest":
                e("lid", (s * 0.098, hy - 0.125, hz + 0.045), (0.022, 0.034, 0.008), dark, (0, s * 0.6, 0), 12, 6)
            else:
                e("eye", (s * 0.098, hy - 0.13, hz + 0.045), (0.03, 0.033, 0.035), dark, u=14, v=10)
                e("glint", (s * 0.117, hy - 0.153, hz + 0.062), (0.009, 0.008, 0.009), paint_mat("Glint", "#FFFFFF", "#DDDDDD", "#FFFFFF"), u=8, v=6)
            if name == "sea_lion_swim":
                e("fore", (s * 0.5, 0.08, 0.14), (0.33, 0.13, 0.03), skin, (0, s * 0.18, s * 0.55))
                e("hind", (s * 0.1, 1.33, 0.2), (0.075, 0.23, 0.022), skin, (0, 0, s * -0.22), 16, 10)
            else:
                # A flipper: an arm out from the shoulder, then a broad hand flat on the ground
                sy = -0.12 if up else -0.2
                parts.append(create_lofted_limb("arm", [(V((s * 0.2, sy, 0.36 if up else 0.2)), 0.12, 0.1), (V((s * 0.36, sy - 0.03, 0.16)), 0.1, 0.07), (V((s * 0.45, sy - 0.08, 0.05)), 0.1, 0.045)], segments=14, mat=fur))
                e("hand", (s * 0.58, sy - 0.1, 0.035), (0.24, 0.12, 0.03), skin, (0, 0, s * (0.35 if up else -0.5)))
                e("hind", (s * 0.15, 1.24, 0.04), (0.08, 0.23, 0.028), skin, (0, 0, s * -0.5), 16, 10)
        e("nose", (0, hy - 0.265, hz - 0.002), (0.036, 0.026, 0.026), dark, u=14, v=10)
        finish(parts, name, size=512, tris=5000, edge=60)


ALL = [puffin_cliff, sea_ice, flat_rocks, puffins, sea_lions]

if __name__ == "__main__":
    wanted = [a for a in sys.argv[1:] if not a.startswith("-")]
    for f in ALL:
        if not wanted or f.__name__ in wanted:
            clear_scene()
            f()
