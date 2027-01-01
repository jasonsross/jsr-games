"""The park itself: timber houses, gates, outer wall, lamps, picture signs, and the otters' waterfall and holt.

    python art/blender/coast/build_park_kit.py            everything
    python art/blender/coast/build_park_kit.py houses     only these

Fronts face -y, which is towards the camera in the game. There are no words anywhere: signs are pictures.
"""

from build_coast_kit import *  # noqa: F403
from build_coast_kit import LEVEL, V, blade, box, chisel, cold_stone, finish, mat, paint_mat, prism, rope_mat, snow_mat, stone_mat, wood_mat
from build_cove_kit import column


def sz(name):
    return next(b["size"] for b in LEVEL["buildings"] if b["name"] == name)


def boards(w, d, z0, z1, m, parts, x=0.0, y=0.0, step=0.17):
    """Walls of overlapping boards, all the way round."""
    n = max(1, round((z1 - z0) / step))
    h = (z1 - z0) / n
    for i in range(n):
        ring = lambda out, z: [V((x + sx * (w / 2 + out), y + sy * (d / 2 + out), z)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        parts.append(prism([ring(0.03, z0 + i * h), ring(0.005, z0 + (i + 1) * h)], m, "board"))


def gable(w, d, eave, rise, over, m, parts, kind, snow, rng, x=0.0, y=0.0):
    """A roof with its ridge along x. Turf, or rows of wooden shingles, with snow left lying on it."""
    half = d / 2 + over
    slope = math.atan2(rise, half)
    long = math.hypot(rise, half)
    for s in (-1, 1):
        put = lambda along, up: V((0, s * (half - along * math.cos(slope)), eave - 0.06 + along * math.sin(slope))) + V((0, s * math.sin(slope), math.cos(slope))) * up
        rot = (-s * slope, 0, 0) if s > 0 else (slope, 0, 0)
        at = lambda along, up: tuple(put(along, up) + V((x, y, 0)))
        if kind == "turf":
            parts.append(box(at(long / 2, 0.03), (w + over * 2, long + 0.06, 0.09), wood_mat("RoofWood", "#7D5D43"), rot, 0.02))
            o = box(at(long / 2, 0.13), (w + over * 2 - 0.06, long, 0.16), m, rot, 0.05)
            parts.append(o)
            parts.append(box(at(0.02, 0.12), (w + over * 2 + 0.02, 0.07, 0.2), wood_mat("RoofWood", "#7D5D43"), rot, 0.02))
            for _ in range(int(w * 9)):
                p = put(rng.uniform(0.1, long - 0.05), 0.19) + V((x + rng.uniform(-w / 2 - over * 0.8, w / 2 + over * 0.8), y, 0))
                parts.append(blade(tuple(p), rng.uniform(0, 6.28), rng.uniform(0.1, 0.2), 0.05, m, 0.7))
        else:
            rows = max(4, round(long / 0.24))
            for r in range(rows):
                parts.append(box(at((r + 0.5) * long / rows, 0.05), (w + over * 2, long / rows + 0.07, 0.07), m, (rot[0] + (0.1 if s < 0 else -0.1), 0, 0), 0.015))
        # Snow lies in patches, thickest along the ridge.
        for _ in range(max(2, int(w * 0.9))):
            along = rng.choice((rng.uniform(0.62, 0.95), rng.uniform(0.1, 0.9))) * long
            a, b = rng.uniform(0.35, 0.85), rng.uniform(0.16, 0.34)
            px = rng.uniform(-w / 2 + 0.2, w / 2 - 0.2)
            lump = create_sculpted_ellipsoid("snow", tuple(put(along, 0.19 if kind == "turf" else 0.08) + V((x + px, y, 0))), (a, b, 0.075), rot, 18, 8, mat=snow)
            for v in lump.data.vertices:
                v.co.x *= 1 + 0.3 * noise.noise(v.co * 3 + V((px, 0, 0)))
                v.co.y *= 1 + 0.5 * noise.noise(v.co * 3.5 + V((0, px, 0)))
            parts.append(lump)
    ridge = create_lofted_limb("ridge", [(V((x - w / 2 - over * 0.8, y, eave + rise + 0.06)), 0.1, 0.09), (V((x, y, eave + rise + 0.1)), 0.17, 0.11), (V((x + w / 2 + over * 0.8, y, eave + rise + 0.06)), 0.1, 0.09)], segments=10, mat=snow)
    parts.append(ridge)


def gable_ends(w, d, eave, rise, m, parts, x=0.0, y=0.0):
    for s in (-1, 1):
        n = 5
        for i in range(n):
            a, b = i / n, (i + 1) / n
            f = d / 2
            ring = lambda t, out: [V((x + s * (w / 2 + e), y + yy, eave + rise * t)) for e, yy in ((-0.1, -f * (1 - t)), (out, -f * (1 - t)), (out, f * (1 - t)), (-0.1, f * (1 - t)))]
            top = b if i < n - 1 else 0.995
            parts.append(prism([ring(a, 0.03), ring(top, 0.005)], m, "gable"))


def window(x, z, w, h, y, trim, parts, side=-1, along="x"):
    glass = mat("Glass", "#FFD98A", "#E09A3C", "#FFF3C4", ao_strength=0.3, noise_strength=0.1, roughness=0.3)
    def p(u, out, v):
        return (u, y + side * out, v) if along == "x" else (y + side * out, u, v)
    def s(u, out, v):
        return (u, out, v) if along == "x" else (out, u, v)
    parts.append(box(p(x, 0.03, z), s(w, 0.04, h), glass, bevel=0.005))
    for dx in (-w / 2, 0, w / 2):
        parts.append(box(p(x + dx, 0.05, z), s(0.06 if dx else 0.035, 0.06, h + 0.06), trim, bevel=0.01))
    for dz in (-h / 2, 0, h / 2):
        parts.append(box(p(x, 0.05, z + dz), s(w + 0.08, 0.06, 0.06 if dz else 0.035), trim, bevel=0.01))
    parts.append(box(p(x, 0.09, z - h / 2 - 0.04), s(w + 0.2, 0.14, 0.05), trim, bevel=0.01))


def flower_box(x, z, w, y, parts, rng, side=-1):
    parts.append(box((x, y + side * 0.15, z), (w, 0.17, 0.14), wood_mat(), bevel=0.015))
    for i in range(int(w / 0.11)):
        c = ("#E9577A", "#F7D84E", "#FFFFFF")[rng.randrange(3)]
        parts.append(create_sculpted_ellipsoid("flower", (x - w / 2 + 0.07 + i * 0.11, y + side * (0.15 + rng.uniform(-0.04, 0.05)), z + 0.13 + rng.uniform(-0.02, 0.04)), (0.055, 0.055, 0.05), u_segments=8, v_rings=6, mat=paint_mat("F" + c[1:], c, c, "#FFFFFF")))


def door(x, y, parts, colour, trim, side=-1, h=1.15, w=0.66):
    d = paint_mat("Door", *colour)
    for i in range(4):
        parts.append(box((x - w / 2 + (i + 0.5) * w / 4, y + side * 0.045, h / 2), (w / 4 - 0.012, 0.06, h), d, bevel=0.012))
    parts.append(box((x, y + side * 0.06, h + 0.05), (w + 0.2, 0.1, 0.1), trim, bevel=0.015))
    for s in (-1, 1):
        parts.append(box((x + s * (w / 2 + 0.05), y + side * 0.06, h / 2), (0.1, 0.1, h), trim, bevel=0.015))
    parts.append(create_sculpted_ellipsoid("knob", (x + w * 0.34, y + side * 0.1, h * 0.48), (0.035, 0.035, 0.035), u_segments=10, v_rings=8, mat=paint_mat("Brass", "#E3B04B", "#8C621B", "#FFE2A0")))
    parts.append(box((x, y + side * 0.22, 0.04), (w + 0.35, 0.34, 0.1), stone_mat(), bevel=0.03))


def awning(x, y, z, w, deep, colour, parts, side=-1):
    """Striped canvas on two poles of its own, with a scalloped front."""
    a, b = paint_mat("Stripe", *colour), paint_mat("Cream", "#FBF3E0", "#C9BCA0", "#FFFFFF")
    n = max(5, 2 * round(w / 0.56) + 1)
    for i in range(n):
        u = x - w / 2 + (i + 0.5) * w / n
        parts.append(box((u, y + side * deep / 2, z - deep * 0.17), (w / n + 0.004, deep * 1.06, 0.035), (a, b)[i % 2], (-side * 0.33, 0, 0), 0.008))
        parts.append(create_sculpted_ellipsoid("scallop", (u, y + side * (deep + 0.005), z - deep * 0.36), (w / n / 2, 0.022, 0.1), u_segments=10, v_rings=8, mat=(a, b)[i % 2]))


def chimney(x, y, z0, z1, parts, rng, snow):
    s = stone_mat()
    k, z = 0, z0
    while z < z1:
        h = rng.uniform(0.13, 0.19)
        for dx, dy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            parts.append(box((x + dx * 0.11 + (0.02 if k % 2 else -0.02), y + dy * 0.11, z + h / 2), (rng.uniform(0.21, 0.25), rng.uniform(0.21, 0.25), h), s, bevel=0.03))
        z, k = z + h - 0.01, k + 1
    parts.append(box((x, y, z + 0.03), (0.56, 0.56, 0.08), s, bevel=0.025))
    parts.append(create_sculpted_ellipsoid("cap", (x - 0.06, y - 0.05, z + 0.08), (0.24, 0.24, 0.06), u_segments=14, v_rings=8, mat=snow))


def icon(kind, parts, x, y, z, k=1.0, side=-1):
    """A little picture in relief, facing out from a board."""
    def blot(dx, dz, rx, rz, colour, out=0.0, tilt=0.0):
        m = paint_mat("I" + colour[1:], colour, colour, "#FFFFFF" if colour == "#FFFFFF" else colour)
        parts.append(create_sculpted_ellipsoid("blot", (x - side * dx * k, y + side * (0.018 + out * k), z + dz * k), (rx * k, 0.02, rz * k), (0, side * -tilt, 0), 16, 8, mat=m))

    if kind == "cup":
        blot(0, -0.03, 0.17, 0.15, "#FFFFFF"); blot(0, 0.07, 0.17, 0.045, "#7A4A2C", 0.012); blot(0.19, -0.02, 0.07, 0.075, "#FFFFFF"); blot(0.19, -0.02, 0.035, 0.04, "#3D6C85", 0.014); blot(0, -0.2, 0.24, 0.035, "#FFFFFF")
        for i in (-0.07, 0.05):
            blot(i, 0.2, 0.02, 0.075, "#FFFFFF", 0, 0.3)
    elif kind == "ice":
        for i in range(6):
            blot(0, -0.24 + i * 0.045, 0.018 + i * 0.02, 0.03, "#E2A55B", i * 0.001)
        blot(-0.06, 0.07, 0.11, 0.1, "#F29BB5", 0.01); blot(0.07, 0.08, 0.1, 0.1, "#FFF3D2", 0.006); blot(0, 0.19, 0.1, 0.09, "#9AD7C8", 0.014); blot(0.02, 0.29, 0.035, 0.035, "#D8303C", 0.016)
    elif kind == "toy":
        blot(0, -0.04, 0.15, 0.19, "#2E4057"); blot(0, 0.17, 0.115, 0.105, "#2E4057"); blot(0, -0.06, 0.1, 0.145, "#FFFFFF", 0.01)
        blot(-0.04, 0.17, 0.045, 0.055, "#FFFFFF", 0.01); blot(0.04, 0.17, 0.045, 0.055, "#FFFFFF", 0.01)
        for i in (-0.04, 0.04):
            blot(i, 0.185, 0.015, 0.02, "#1A2028", 0.024); blot(i * 1.7, -0.23, 0.05, 0.022, "#F2962F", 0.012)
        blot(0, 0.14, 0.03, 0.02, "#F2962F", 0.026); blot(0, 0.055, 0.1, 0.028, "#D8303C", 0.022); blot(0.06, 0.0, 0.028, 0.06, "#D8303C", 0.024)
    elif kind == "net":
        for i in range(12):
            a = i * 0.5236
            blot(-0.05 + 0.14 * math.cos(a), 0.09 + 0.14 * math.sin(a), 0.04, 0.04, "#8A6746", 0.004)
        for i in (-0.07, 0, 0.07):
            blot(-0.05 + i, 0.09, 0.009, 0.12, "#FFFFFF"); blot(-0.05, 0.09 + i, 0.12, 0.009, "#FFFFFF")
        for i in range(6):
            blot(0.07 + i * 0.03, -0.05 - i * 0.04, 0.03, 0.03, "#8A6746", 0.004)
    elif kind == "paw":
        blot(0, -0.06, 0.13, 0.11, "#FFFFFF")
        for dx, dz in ((-0.155, 0.055), (-0.06, 0.14), (0.06, 0.14), (0.155, 0.055)):
            blot(dx, dz, 0.046, 0.062, "#FFFFFF")
    elif kind == "otter":
        blot(0, -0.2, 0.4, 0.07, "#FFFFFF"); blot(0.0, -0.07, 0.25, 0.1, "#7B5236", 0.004); blot(0.27, -0.1, 0.13, 0.035, "#7B5236", 0.002, 0.3); blot(-0.19, 0.09, 0.12, 0.11, "#7B5236", 0.008); blot(-0.2, 0.05, 0.075, 0.06, "#D9B78F", 0.02)
        for i in (-0.25, -0.14):
            blot(i, 0.115, 0.015, 0.018, "#1A1614", 0.026); blot(i * 1.35 + 0.07, 0.185, 0.032, 0.03, "#7B5236", 0.004)
        blot(-0.2, 0.08, 0.026, 0.018, "#1A1614", 0.03); blot(0.02, 0.0, 0.07, 0.04, "#A9CDE0", 0.02)
    elif kind == "puffin":
        blot(0, -0.24, 0.36, 0.06, "#8A9098"); blot(0, -0.06, 0.13, 0.19, "#23262D"); blot(0.03, -0.07, 0.09, 0.15, "#FFFFFF", 0.01); blot(0, 0.15, 0.115, 0.11, "#23262D", 0.004); blot(0.03, 0.14, 0.08, 0.075, "#FFFFFF", 0.014)
        blot(0.04, 0.16, 0.018, 0.02, "#1A1614", 0.028); blot(0.13, 0.12, 0.035, 0.065, "#56697E", 0.02); blot(0.17, 0.11, 0.045, 0.05, "#F0702A", 0.018); blot(0.03, -0.255, 0.08, 0.02, "#F0702A", 0.014)
    elif kind == "sealion":
        blot(0, -0.22, 0.4, 0.06, "#8A9098"); blot(0.1, -0.1, 0.25, 0.1, "#7B5B42", 0.004, 0.15); blot(-0.1, 0.0, 0.12, 0.17, "#7B5B42", 0.006, -0.25); blot(-0.16, 0.16, 0.105, 0.09, "#7B5B42", 0.01); blot(-0.235, 0.14, 0.055, 0.042, "#B4906E", 0.018)
        blot(-0.28, 0.155, 0.02, 0.018, "#1A1614", 0.026); blot(-0.17, 0.185, 0.016, 0.019, "#1A1614", 0.024); blot(-0.13, -0.17, 0.12, 0.03, "#57412F", 0.014, 0.2); blot(0.35, -0.14, 0.08, 0.035, "#57412F", 0.008, -0.5)


def hanging_sign(kind, x, y, z, parts, colour="#3D6C85", side=-1, r=0.3):
    parts.append(create_cylinder("disc", (x, y, z), r + 0.04, r + 0.04, 0.06, (math.pi / 2, 0, 0), 28, mat=wood_mat()))
    parts.append(create_cylinder("face", (x, y + side * 0.02, z), r - 0.01, r - 0.01, 0.06, (math.pi / 2, 0, 0), 28, mat=paint_mat("Sign" + colour[1:], colour, colour, colour)))
    icon(kind, parts, x, y + side * 0.045, z, r / 0.34, side)


WHITE = ("#F7F2E6", "#B9B0A0", "#FFFFFF")
RED = ("#B4493A", "#6B2219", "#D97A62")


def houses():
    """Painted timber houses of a northern harbour. Low enough to see over."""
    # The café: a long red house with a turf roof and a glassed-in front
    w, d = sz("cafe")
    rng, snow = random.Random(2), snow_mat()
    trim, red, turf = paint_mat("Trim", *WHITE), paint_mat("Red", *RED), mat("RoofTurf", "#8C9C55", "#4C5E31", "#BFCB82", noise_scale=5.0, noise_strength=0.35)
    parts = []
    boards(w, d, 0.12, 1.45, red, parts)
    boards(w + 0.08, d + 0.08, 0, 0.14, stone_mat(), parts, step=0.14)
    gable_ends(w, d, 1.45, 0.8, red, parts)
    gable(w, d, 1.45, 0.8, 0.28, turf, parts, "turf", snow, rng)
    for sx in (-1, 1):
        for sy in (-1, 1):
            parts.append(box((sx * w / 2, sy * d / 2, 0.79), (0.13, 0.13, 1.34), trim, bevel=0.015))
    for side in (-1, 1):
        for x in (-3.3, -2.1, 2.1, 3.3):
            window(x, 0.88, 0.82, 0.62, side * d / 2, trim, parts, side)
            flower_box(x, 0.47, 0.8, side * d / 2, parts, rng, side)
        for x in (-0.95, 0.95):
            window(x, 0.84, 0.7, 0.8, side * d / 2, trim, parts, side)
        door(0, side * d / 2, parts, ("#3D6C85", "#1F3F52", "#77A5BC"), trim, side)
        hanging_sign("cup", 0, side * (d / 2 + 0.34), 1.66, parts, side=side)
    for s in (-1, 1):
        window(0, 0.88, 0.9, 0.62, s * w / 2, trim, parts, s, "y")
    chimney(2.6, 0.35, 1.7, 2.65, parts, rng, snow)
    finish(parts, "house_cafe", size=2048, edge=35, tris=13000, relief=True)

    # The shop: mustard yellow, shingled, striped awning
    clear_scene()
    w, d = sz("shop")
    rng, snow = random.Random(5), snow_mat()
    trim, wall = paint_mat("Trim", *WHITE), paint_mat("Mustard", "#DBA23C", "#8C5E16", "#F4CC7A")
    shingle = mat("Shingle", "#6E6A6B", "#3B393D", "#9C9896", noise_scale=7.0, noise_strength=0.4)
    parts = []
    boards(w, d, 0.12, 1.42, wall, parts)
    boards(w + 0.08, d + 0.08, 0, 0.14, stone_mat(), parts, step=0.14)
    gable_ends(w, d, 1.42, 0.85, wall, parts)
    gable(w, d, 1.42, 0.85, 0.24, shingle, parts, "shingle", snow, rng)
    for sx in (-1, 1):
        for sy in (-1, 1):
            parts.append(box((sx * w / 2, sy * d / 2, 0.77), (0.13, 0.13, 1.3), trim, bevel=0.015))
    for side in (-1, 1):
        window(-1.15, 0.8, 1.2, 0.8, side * d / 2, trim, parts, side)
        door(0.35, side * d / 2, parts, ("#4F8A6B", "#2A5240", "#8CBC9F"), trim, side)
        window(1.45, 0.85, 0.7, 0.66, side * d / 2, trim, parts, side)
        awning(-1.15, side * d / 2, 1.46, 1.6, 0.6, ("#3D7F9A", "#1E4C60", "#7FB6CB"), parts, side)
    for s in (-1, 1):
        window(0, 0.88, 0.8, 0.62, s * w / 2, trim, parts, s, "y")
        parts.append(box((s * (w / 2 + 0.16), 0, 1.72), (0.3, 0.05, 0.05), wood_mat(), bevel=0.01))
    hanging_sign("toy", 0.35, -(d / 2 + 0.36), 1.62, parts, "#F2C14E")
    hanging_sign("toy", 0.35, d / 2 + 0.36, 1.62, parts, "#F2C14E", 1)
    finish(parts, "house_shop", size=1024, edge=35, tris=9000)

    # The keepers' hut: tarred boards, turf roof, nets and buckets outside
    clear_scene()
    w, d = sz("keepers")
    rng, snow = random.Random(9), snow_mat()
    trim, wall = paint_mat("Trim", *WHITE), mat("Tar", "#566C78", "#2B3A43", "#8499A3", noise_scale=5.0, noise_strength=0.25)
    turf = mat("RoofTurf", "#8C9C55", "#4C5E31", "#BFCB82", noise_scale=5.0, noise_strength=0.35)
    parts = []
    boards(w, d, 0.1, 1.4, wall, parts)
    gable_ends(w, d, 1.4, 0.75, wall, parts)
    gable(w, d, 1.4, 0.75, 0.24, turf, parts, "turf", snow, rng)
    for sx in (-1, 1):
        for sy in (-1, 1):
            parts.append(box((sx * w / 2, sy * d / 2, 0.75), (0.12, 0.12, 1.3), trim, bevel=0.015))
    door(-0.55, -d / 2, parts, ("#E0B23F", "#8F6817", "#F7D985"), trim)
    window(0.72, 0.85, 0.8, 0.6, -d / 2, trim, parts)
    window(0, 0.85, 0.8, 0.6, -w / 2, trim, parts, -1, "y")
    hanging_sign("net", -0.55, -(d / 2 + 0.3), 1.62, parts, "#4F8A6B")
    wood, metal = wood_mat(), mat("Tin", "#9FB0B8", "#4F5E66", "#DCE6EA", roughness=0.4)
    parts.append(create_cylinder("handle", (1.42, -d / 2 - 0.16, 0.75), 0.025, 0.025, 1.5, (0.14, 0.05, 0), 8, mat=wood))
    parts.append(create_torus("hoop", 0.2, 0.022, (1.46, -d / 2 - 0.07, 1.55), (1.4, 0, 0), 18, 6, mat=wood))
    for x in (0.25, 1.05):
        parts.append(create_cylinder("bucket", (x, -d / 2 - 0.3, 0.14), 0.11, 0.15, 0.28, vertices=16, mat=metal))
    for i in range(4):
        parts.append(create_torus("coil", 0.19 - 0.012 * i, 0.03, (-1.3, -d / 2 - 0.3, 0.04 + 0.055 * i), (0, 0, i), 18, 6, mat=rope_mat()))
    finish(parts, "house_keepers", size=1024, edge=35, tris=9000)

    # The ice-cream kiosk: pale blue, open counter under a striped awning
    clear_scene()
    w, d = sz("kiosk")
    rng, snow = random.Random(12), snow_mat()
    trim, wall = paint_mat("Trim", *WHITE), paint_mat("Ice", "#8CC4CF", "#4A808D", "#C8E8EC")
    shingle = mat("Shingle", "#C0604F", "#73291F", "#E39A86", noise_scale=7.0, noise_strength=0.35)
    dark = mat("Inside", "#5A4636", "#2B211A", "#8A7058")
    parts = []
    boards(w, d, 0.1, 1.45, wall, parts)
    gable_ends(w, d, 1.45, 0.75, wall, parts)
    gable(w, d, 1.45, 0.75, 0.22, shingle, parts, "shingle", snow, rng)
    for sx in (-1, 1):
        for sy in (-1, 1):
            parts.append(box((sx * w / 2, sy * d / 2, 0.77), (0.12, 0.12, 1.32), trim, bevel=0.015))
    f = -d / 2
    parts.append(box((0, f - 0.02, 1.0), (2.5, 0.05, 0.72), dark, bevel=0.01))
    parts.append(box((0, f - 0.13, 0.62), (2.75, 0.36, 0.08), wood_mat(base="#C39A6C"), bevel=0.02))
    for i, c in enumerate(("#F29BB5", "#FFF3D2", "#9AD7C8", "#B98A5E", "#F7D84E")):
        x = -0.9 + i * 0.45
        parts.append(create_cylinder("tub", (x, f - 0.14, 0.71), 0.13, 0.15, 0.12, vertices=14, mat=trim))
        parts.append(create_sculpted_ellipsoid("scoop", (x, f - 0.14, 0.78), (0.14, 0.14, 0.08), u_segments=14, v_rings=8, mat=paint_mat("S" + c[1:], c, c, "#FFFFFF")))
    for s in (-1, 1):
        parts.append(box((s * 1.28, f - 0.05, 1.0), (0.08, 0.08, 0.78), trim, bevel=0.01))
    awning(0, f, 1.5, 2.95, 0.72, ("#D8574A", "#86281F", "#F09A8C"), parts)
    hanging_sign("ice", 0, f - 0.5, 1.95, parts, "#3D7F9A", r=0.34)
    window(0, 0.9, 0.8, 0.62, -w / 2, trim, parts, -1, "y")
    window(0, 0.9, 0.8, 0.62, w / 2, trim, parts, 1, "y")
    finish(parts, "house_kiosk", size=1024, edge=35, tris=9000)


def gates():
    """A great timber gateway on stone pillars, and one leaf of its gate (hinge at the origin, reaching along +x)."""
    rng, snow = random.Random(4), snow_mat()
    stone, beam, iron = cold_stone(), wood_mat("Beam", "#8A6746"), mat("Iron", "#4A4E54", "#23262A", "#80868D", roughness=0.5)
    parts = []
    for s in (-1, 1):
        z = 0.0
        while z < 2.15:
            h = rng.uniform(0.26, 0.38)
            for dx, dy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                parts.append(chisel((rng.uniform(0.3, 0.35), rng.uniform(0.3, 0.35), h * 0.78), rng.randrange(999), (s * 2.2 + dx * 0.2, dy * 0.2, z + h / 2), stone, detail=2, cuts=9))
            z += h
        parts.append(box((s * 2.2, 0, 2.36), (1.06, 1.06, 0.16), stone, (0, 0, 0.03 * s), 0.05))
        parts.append(create_sculpted_ellipsoid("cap", (s * 2.2, 0, 2.46), (0.52, 0.5, 0.13), u_segments=20, v_rings=10, mat=snow))
        parts.append(box((s * 1.98, 0, 2.95), (0.2, 0.22, 1.1), beam, bevel=0.03))
        parts.append(box((s * 1.55, 0, 3.02), (0.13, 0.14, 0.95), beam, (0, s * 0.85, 0), 0.02))
        # A lantern on each pillar
        parts.append(box((s * 2.2, -0.62, 1.92), (0.05, 0.3, 0.05), iron, bevel=0.01))
        parts.append(create_cylinder("lamp", (s * 2.2, -0.74, 1.72), 0.085, 0.1, 0.24, vertices=8, mat=mat("Glow", "#FFD98A", "#F0A840", "#FFF6D0", ao_strength=0.1)))
        parts.append(create_cylinder("hood", (s * 2.2, -0.74, 1.88), 0.14, 0.02, 0.12, vertices=8, mat=iron))
    parts.append(create_lofted_limb("arch", [(V((x, 0, 3.42 + 0.3 * (1 - (x / 2.7) ** 2))), 0.13, 0.15) for x in (-2.7, -1.8, -0.9, 0, 0.9, 1.8, 2.7)], segments=8, mat=beam))
    drift = create_lofted_limb("snow", [(V((x, 0, 3.55 + 0.3 * (1 - (x / 2.7) ** 2))), 0.05 if abs(x) > 2 else 0.11, 0.03 if abs(x) > 2 else 0.07) for x in (-2.4, -1.8, -0.9, 0, 0.9, 1.8, 2.4)], segments=8, mat=snow)
    parts.append(drift)
    for side in (-1, 1):
        hanging_sign("paw", 0, side * 0.12, 3.4, parts, "#3D7F9A", side, 0.5)
    finish(parts, "gate_arch", size=1024, edge=35, tris=7000)

    clear_scene()
    wood, pale, iron = wood_mat("GateWood", "#B0814F"), wood_mat("GateBeam", "#8A6238"), mat("Iron", "#4A4E54", "#23262A", "#80868D", roughness=0.5)
    parts = []
    n = 7
    for i in range(n):
        x = 0.08 + (i + 0.5) * 1.6 / n
        parts.append(box((x, 0, 0.98 + 0.13 * i / n), (1.6 / n - 0.014, 0.07, 1.72 + 0.26 * i / n), wood, bevel=0.018))
    for side in (-1, 1):
        for z in (0.36, 1.46):
            parts.append(box((0.88, side * 0.06, z), (1.62, 0.06, 0.16), pale, bevel=0.015))
            parts.append(box((0.42, side * 0.1, z), (0.84, 0.02, 0.07), iron, bevel=0.005))
        parts.append(box((0.88, side * 0.055, 0.91), (1.82, 0.05, 0.14), pale, (0, -side * 0 - 0.6, 0), 0.015))
        parts.append(create_torus("ring", 0.09, 0.018, (1.5, side * 0.12, 0.98), (math.pi / 2, 0, 0), 16, 6, mat=iron))
    parts.append(create_cylinder("hinge", (0.03, 0, 0.95), 0.05, 0.05, 1.75, vertices=10, mat=iron))
    finish(parts, "gate_leaf", size=512, edge=35)


def outer_wall():
    """Three metres of the park's outer wall: rough stone below, upright timber above. And the pillar between lengths."""
    rng, snow = random.Random(6), snow_mat()
    stone, wood, rail = cold_stone(), wood_mat("Fence", "#96714F"), wood_mat("Rail", "#77563A")
    parts = [box((0, 0, 0.2), (3.0, 0.34, 0.5), stone, bevel=0.03)]
    for side in (-1, 1):
        x = -1.5
        while x < 1.45:
            w = min(rng.uniform(0.38, 0.66), 1.5 - x + 0.05)
            h = rng.uniform(0.25, 0.33)
            parts.append(chisel((w * 0.6, 0.17, h), rng.randrange(999), (x + w / 2, side * 0.14, 0.2), stone, detail=2, cuts=8))
            parts[-1].rotation_euler = (0, 0, 0)
            x += w
    for i in range(12):
        x = -1.5 + (i + 0.5) * 0.25
        top = 1.5 + rng.uniform(-0.05, 0.06)
        ring = lambda z, k=1.0: [V((x + sx * 0.11 * k, sy * 0.04, z)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        parts.append(prism([ring(0.4), ring(top), ring(top + 0.11, 0.12)], wood, "pale"))
    for z in (0.72, 1.26):
        for side in (-1, 1):
            parts.append(box((0, side * 0.065, z), (3.0, 0.05, 0.11), rail, bevel=0))
    for x, k in ((-0.95, 0.5), (0.35, 0.34), (1.15, 0.42)):
        parts.append(create_sculpted_ellipsoid("snow", (x, 0, 0.52), (k, 0.22, 0.09), u_segments=12, v_rings=6, mat=snow))
    finish(parts, "outer_wall", size=512, edge=35, tris=900)

    clear_scene()
    stone, snow = cold_stone(), snow_mat()
    parts = []
    z = 0.0
    while z < 1.5:
        h = rng.uniform(0.3, 0.42)
        for s in (-1, 1):
            parts.append(chisel((0.22, 0.34, h * 0.75), rng.randrange(999), (s * 0.14, 0, z + h / 2), stone, detail=2, cuts=8))
        z += h
    parts.append(create_sculpted_ellipsoid("cap", (0, 0, z - 0.02), (0.34, 0.33, 0.12), u_segments=14, v_rings=8, mat=snow))
    finish(parts, "outer_pillar", size=256, edge=35, tris=700)


def furniture():
    """Lamps, tables with stump seats, and a picture sign for each animal."""
    wood, iron, snow = wood_mat(), mat("Iron", "#4A4E54", "#23262A", "#80868D", roughness=0.5), snow_mat()
    parts = [create_cylinder("pole", (0, 0, 0.95), 0.075, 0.055, 1.95, vertices=10, mat=wood), create_cylinder("foot", (0, 0, 0.07), 0.17, 0.13, 0.16, vertices=10, mat=cold_stone()),
             box((0.17, 0, 1.84), (0.5, 0.07, 0.07), wood, bevel=0.015), box((0.14, 0, 1.68), (0.34, 0.05, 0.05), wood, (0, 0.8, 0), 0.01),
             create_cylinder("lamp", (0.36, 0, 1.58), 0.08, 0.1, 0.22, vertices=8, mat=mat("Glow", "#FFD98A", "#F0A840", "#FFF6D0", ao_strength=0.1)),
             create_cylinder("hood", (0.36, 0, 1.73), 0.15, 0.03, 0.11, vertices=8, mat=iron), create_cylinder("base", (0.36, 0, 1.46), 0.1, 0.1, 0.03, vertices=8, mat=iron),
             create_sculpted_ellipsoid("snow", (0.1, 0, 1.9), (0.22, 0.07, 0.04), u_segments=12, v_rings=6, mat=snow)]
    finish(parts, "lamp", size=256, edge=40)

    clear_scene()
    top, bark = wood_mat("Top", "#C39A6C"), mat("StumpBark", "#77573E", "#3A281B", "#A37F5E", noise_scale=7.0, noise_strength=0.4)
    parts = [create_cylinder("top", (0, 0, 0.56), 0.46, 0.46, 0.08, vertices=22, bevel_ends=0.02, mat=top), create_cylinder("leg", (0, 0, 0.27), 0.13, 0.1, 0.54, vertices=10, mat=bark)]
    for i in range(4):
        a = i * 1.571 + 0.5
        parts.append(create_cylinder("stump", (0.68 * math.cos(a), 0.68 * math.sin(a), 0.15), 0.17, 0.155, 0.32, vertices=12, mat=bark))
        parts.append(create_cylinder("seat", (0.68 * math.cos(a), 0.68 * math.sin(a), 0.315), 0.145, 0.145, 0.02, vertices=12, mat=top))
    mug = paint_mat("Mug", "#D8574A", "#86281F", "#F09A8C")
    for x, y in ((0.17, -0.12), (-0.16, 0.1)):
        parts.append(create_cylinder("mug", (x, y, 0.655), 0.05, 0.055, 0.11, vertices=12, mat=mug))
    finish(parts, "table", size=256, edge=40)

    for kind, sky in (("otter", "#9CCB8B"), ("puffin", "#8CCBE6"), ("sealion", "#7DB7CF")):
        clear_scene()
        wood, snow = wood_mat(), snow_mat()
        parts = [create_cylinder("post", (x, 0.03, 0.55), 0.05, 0.05, 1.1, vertices=10, mat=wood) for x in (-0.34, 0.34)]
        parts += [box((0, 0, 0.92), (0.98, 0.07, 0.74), wood, bevel=0.03), box((0, -0.03, 0.92), (0.86, 0.05, 0.62), paint_mat("Sky", sky, sky, sky), bevel=0.015)]
        icon(kind, parts, 0, -0.045, 0.92)
        parts.append(create_sculpted_ellipsoid("hat", (0, 0, 1.31), (0.53, 0.09, 0.065), u_segments=22, v_rings=10, mat=snow))
        finish(parts, f"{kind}_sign", size=512, tris=3000)


def otter_home():
    """The head of the stream, where water falls over rocks; a holt under a bank of roots; and a mossy log."""
    rng = random.Random(14)

    def fresh():
        """Clearing the scene throws materials away, so each model makes its own."""
        return [cold_stone(), stone_mat()], mat("Moss", "#7C9A45", "#3F5A27", "#B3CC6F", noise_scale=6.0, noise_strength=0.35)

    rocks, moss = fresh()

    def mossy(o, need=0.66):
        o.data.materials.append(moss)
        for f in o.data.polygons:
            if f.normal.z + 0.3 * noise.noise(f.center * 2.5) > need:
                f.material_index = 1
        return o

    # Water comes out at the top (0, 0, 1.0) and falls towards +x in two steps.
    parts = [mossy(chisel(size, rng.randrange(999), at, rocks[i % 2], detail=3, cuts=12)) for i, (size, at) in enumerate((
        ((0.9, 1.0, 1.15), (-0.75, 0, 0)), ((0.6, 0.55, 1.2), (-0.2, 0.85, 0)), ((0.55, 0.6, 1.05), (-0.15, -0.85, 0)), ((0.5, 0.7, 0.72), (0.02, 0, 0)), ((0.55, 0.45, 0.72), (0.5, 0.85, -0.1)),
        ((0.5, 0.4, 0.55), (0.55, -0.82, -0.1)), ((0.42, 0.55, 0.3), (0.55, 0, -0.1)), ((0.3, 0.26, 0.3), (1.05, 0.72, -0.2)), ((0.28, 0.3, 0.26), (1.1, -0.66, -0.2)), ((0.7, 0.6, 0.7), (-1.15, 0.8, -0.1)), ((0.6, 0.6, 0.6), (-1.1, -0.85, -0.1))))]
    finish(parts, "waterfall_rocks", size=1024, tris=4200)

    clear_scene()
    rocks, moss = fresh()
    rng = random.Random(3)
    bark = mat("Root", "#7D5D43", "#3D2A1D", "#A98363", noise_scale=7.0, noise_strength=0.4)
    earth, dark = mat("Earth", "#6F5238", "#3A291B", "#977555", noise_scale=5.0), mat("Hollow", "#2A1E16", "#120C08", "#4A382B")
    bank = create_sculpted_ellipsoid("bank", (0, 0.35, 0), (1.35, 1.05, 0.92), u_segments=34, v_rings=18, mat=earth)
    bank.data.materials.append(moss)
    for v in bank.data.vertices:
        v.co += v.co.normalized() * 0.18 * noise.noise(v.co * 1.8)
    for f in bank.data.polygons:
        if f.normal.z + 0.25 * noise.noise(f.center * 2.4) > 0.34 or f.normal.y > 0.25:
            f.material_index = 1
    parts = [bank, create_sculpted_ellipsoid("hole", (0, -0.62, 0.2), (0.34, 0.2, 0.32), (0.25, 0, 0), 20, 12, mat=dark)]
    parts.append(create_cylinder("stump", (0.15, 0.25, 0.95), 0.36, 0.27, 0.66, vertices=14, mat=bark))
    parts.append(create_cylinder("rings", (0.15, 0.25, 1.28), 0.235, 0.235, 0.02, vertices=14, mat=wood_mat("Cut", "#D1AE80")))
    for a0, r0, z0 in ((-2.35, 0.95, 0.35), (-1.0, 1.0, 0.12), (0.3, 0.7, 0.55), (2.9, 0.75, 0.5)):
        a = V((0.15 + 0.2 * math.cos(a0), 0.25 + 0.2 * math.sin(a0), 0.95))
        c = V((0.1 + r0 * math.cos(a0), 0.25 + r0 * math.sin(a0), z0))
        m = a + (c - a) * 0.5 + V((0.16 * math.cos(a0 + 0.9), 0.16 * math.sin(a0 + 0.9), 0.14))
        parts.append(create_lofted_limb("root", [(a, 0.12, 0.11), (m, 0.085, 0.08), (c, 0.04, 0.04)], segments=8, mat=bark))
    for x, y, k in ((-0.62, -0.75, 0.2), (0.66, -0.72, 0.24), (0.95, -0.4, 0.17)):
        parts.append(mossy(chisel((k, k * 0.85, k * 0.8), rng.randrange(999), (x, y, 0.02), rocks[0], detail=2)))
    finish(parts, "otter_holt", size=512, tris=3600)

    clear_scene()
    rocks, moss = fresh()
    bark = mat("Root", "#7D5D43", "#3D2A1D", "#A98363", noise_scale=7.0, noise_strength=0.4)
    parts = [create_lofted_limb("log", [(V((-1, 0, 0)), 0.17, 0.17), (V((-0.4, 0.04, 0.02)), 0.185, 0.18), (V((0.3, 0.0, 0.0)), 0.2, 0.19), (V((1, 0.03, -0.01)), 0.22, 0.21)], segments=14, cap_start_scale=0.1, cap_end_scale=0.1, mat=bark)]
    parts[0].data.materials.append(moss)
    for f in parts[0].data.polygons:
        if f.normal.z + 0.5 * noise.noise(f.center * 2.6) > 0.72:
            f.material_index = 1
    for x, r in ((-1.02, 0.15), (1.03, 0.195)):
        parts.append(create_cylinder("cut", (x, 0.0, 0), r, r, 0.03, (0, math.pi / 2, 0), 16, mat=wood_mat("Cut", "#D1AE80")))
    parts.append(create_lofted_limb("stub", [(V((0.35, 0, 0.1)), 0.06, 0.06), (V((0.47, -0.1, 0.42)), 0.035, 0.035)], segments=7, mat=bark))
    for x in (-0.62, -0.5, -0.56):
        parts.append(create_sculpted_ellipsoid("fungus", (x, -0.17, 0.02 + (x + 0.56) * 0.8), (0.07, 0.06, 0.018), u_segments=10, v_rings=6, mat=paint_mat("Fungus", "#E8B26A", "#A86E2C", "#FFE0AE")))
    finish(parts, "mossy_log", size=512, edge=45)


ALL = [houses, gates, outer_wall, furniture, otter_home]

if __name__ == "__main__":
    wanted = [a for a in sys.argv[1:] if not a.startswith("-")]
    for f in ALL:
        if not wanted or f.__name__ in wanted:
            clear_scene()
            f()
