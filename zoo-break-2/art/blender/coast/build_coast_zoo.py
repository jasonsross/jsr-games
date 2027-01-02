"""What makes Rocky Coast a zoo: a different kind of boundary for each animal, and the things visitors use by a northern harbour.

    python art/blender/coast/build_coast_zoo.py              everything
    python art/blender/coast/build_coast_zoo.py edges pots   only these

Boundaries run along x and repeat every metre or so. Fronts face -y.
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "jungle"))

from jungle import *  # noqa: F403
from jungle import LEAF, V, clear_scene, coast, mat, run, sheet
from build_jungle_zoo import cart as snack_cart
from build_jungle_zoo import moved, steel
from mathutils import Matrix

finish = coast.finish


def tube(pts, r, m, sides=6):
    return create_lofted_limb("tube", [(V(p), r, r) for p in pts], segments=sides, mat=m)


def granite():
    return mat("Granite", "#B9B4A8", "#656158", "#E0DCD0", ao_distance=0.3, ao_strength=0.6, grad_strength=0.35, noise_scale=5.0, noise_strength=0.3)


def edges():
    """The penguins' wall of ice blocks, the otters' woven willow, and the sea lions' rope rail on its sea wall."""
    rng = random.Random(3)
    ice, snow = mat("Ice", "#A9D8EC", "#4E93B8", "#EAF9FF", ao_strength=0.5, grad_strength=0.5, noise_scale=3.0, noise_strength=0.3, roughness=0.3), mat("Snow", "#F4F8FC", "#B4C8DC", "#FFFFFF", ao_strength=0.35)
    parts = []
    for row, cuts in enumerate(((-0.5, -0.12, 0.5), (-0.5, 0.2, 0.5))):
        for a, b in zip(cuts, cuts[1:]):
            d = rng.uniform(0, 0.05)
            parts.append(box(((a + b) / 2, 0, 0.14 + row * 0.29), (b - a - 0.012, 0.42 - row * 0.05 + d, 0.3), ice, (0, rng.uniform(-0.02, 0.02), rng.uniform(-0.05, 0.05)), 0.045))
    parts.append(create_sculpted_ellipsoid("snow", (0, 0, 0.58), (0.56, 0.22, 0.075), u_segments=18, v_rings=8, mat=snow, deform=lambda p: p * (1 + 0.18 * noise.noise(p * 5))))
    finish(parts, "ice_wall", size=256, edge=45)

    clear_scene()
    rng = random.Random(5)
    stake, twigs = wood_mat("Stake", "#7A5A3C"), [mat(f"Willow{i}", *c, noise_scale=12.0, noise_strength=0.3, ao_strength=0.7) for i, c in enumerate((("#A57A4A", "#573A20", "#D0A672"), ("#8A6238", "#452C17", "#B88C58"), ("#B98F58", "#6A4A28", "#E0BC88")))]
    parts = []
    xs = [-0.4, -0.2, 0, 0.2, 0.4]
    for x in xs:
        parts.append(create_cylinder("stake", (x, 0, 0.32), 0.028, 0.022, 0.78 + rng.uniform(-0.05, 0.05), (rng.uniform(-0.04, 0.04), rng.uniform(-0.04, 0.04), 0), 6, mat=stake))
    for k in range(11):
        # In front of one stake and behind the next
        s, z = (1 if k % 2 else -1), 0.05 + k * 0.052
        pts = [(-0.52 + 1.04 * i / 10, s * 0.042 * math.cos((-0.52 + 1.04 * i / 10) * math.pi / 0.2), z + rng.uniform(-0.007, 0.007)) for i in range(11)]
        parts.append(tube(pts, 0.027, twigs[k % 3], 5))
    finish(parts, "willow_fence", size=256, edge=60)

    clear_scene()
    stone, white, blue, r = granite(), paint_mat("White", "#F4F0E4", "#A8A390", "#FFFFFF"), paint_mat("Navy", "#2F6690", "#183850", "#6FA4C8"), rope_mat()
    parts = [box((-0.25, 0, 0.1), (0.495, 0.34, 0.3), stone, bevel=0.03), box((0.25, 0, 0.1), (0.495, 0.34, 0.3), stone, bevel=0.03)]
    parts += [create_cylinder("post", (0, 0, 0.55), 0.06, 0.055, 0.66, (0, 0, 0), 10, mat=white), create_cylinder("band", (0, 0, 0.78), 0.068, 0.068, 0.08, (0, 0, 0), 10, mat=blue), create_sculpted_ellipsoid("cap", (0, 0, 0.9), (0.078, 0.078, 0.06), u_segments=12, v_rings=7, mat=blue)]
    for z in (0.5, 0.76):
        parts.append(tube([(x, 0, z - 0.07 * (abs(x) * 2) ** 1.0 * (2 - abs(x) * 2)) for x in (k / 8 - 0.5 for k in range(9))], 0.03, r))
    finish(parts, "rope_rail", size=256, edge=45)


def pots():
    """Lobster pots stacked by a dock, with a coil of rope and a float."""
    rng = random.Random(2)
    wood, net, r, red, white = wood_mat("Slat", "#B98F5E"), mat("Net", "#3F7F86", "#1E4248", "#7CB4B8", noise_scale=20.0, ao_strength=0.6), rope_mat(), paint_mat("Red", "#E0503C", "#8E2A20", "#F48C74"), paint_mat("White", "#F4F0E4", "#A8A390", "#FFFFFF")
    parts = []
    for x, y, z, turn_ in ((-0.27, 0.0, 0, 0.05), (0.3, 0.02, 0, -0.06), (0.02, 0.0, 0.5, 0.12)):
        pot = [box((0, 0, 0.03), (0.5, 0.78, 0.05), wood, bevel=0.01)]
        arc = lambda y, rad: [(rad * math.cos(t), y, 0.05 + rad * 1.75 * math.sin(t)) for t in (math.pi * k / 10 for k in range(11))]
        pot += [tube(arc(yy, 0.235), 0.02, wood) for yy in (-0.36, 0, 0.36)]
        for k in range(8):
            t = math.pi * (k + 0.5) / 8
            pot.append(box((0.25 * math.cos(t), 0, 0.05 + 0.25 * 1.75 * math.sin(t)), (0.02, 0.8, 0.045), wood, (0, -t, 0), 0))
        # Netting inside, darker, with the round way in
        pot.append(prism([[V((0.21 * math.cos(t), yy, 0.05 + 0.21 * 1.75 * math.sin(t))) for t in (math.pi * k / 10 for k in range(11))] for yy in (0.34, -0.34)], net, "net"))
        pot.append(create_torus("way_in", 0.085, 0.018, (0, -0.36, 0.2), (math.pi / 2, 0, 0), 14, 6, mat=r))
        pot.append(create_cylinder("dark", (0, -0.345, 0.2), 0.08, 0.08, 0.02, (math.pi / 2, 0, 0), 14, mat=mat("Dark", "#1C2A2C", "#0E1618", "#3A4C50")))
        moved(pot, Matrix.Translation((x, y, z)) @ Matrix.Rotation(turn_, 4, "Z"))
        parts += pot
    for k in range(4):
        parts.append(create_torus("coil", 0.15 - 0.012 * k, 0.028, (0.5, -0.46, 0.03 + k * 0.045), (0, 0, k), 18, 6, mat=r))
    parts += [create_sculpted_ellipsoid("float", (-0.38, -0.5, 0.13), (0.13, 0.13, 0.15), u_segments=14, v_rings=10, mat=red), create_torus("stripe", 0.125, 0.025, (-0.38, -0.5, 0.13), (0, 0, 0), 16, 6, mat=white)]
    finish(parts, "lobster_pots", size=512, edge=45)


def boat_planter():
    """An old rowing boat, pulled up and filled with heather and daisies."""
    rng = random.Random(9)
    blue, white, soil, rib = paint_mat("Hull", "#3E86A8", "#1C4258", "#86C0D8"), paint_mat("White", "#F4F0E4", "#A8A390", "#FFFFFF"), mat("Soil", "#6B4A30", "#3A2618", "#8E6845"), wood_mat("Gunwale", "#B98A58")
    def ring(k, z):
        """Pointed at the bow (+x), flat at the stern."""
        side = [(-0.92, 0.24), (-0.5, 0.37), (0, 0.41), (0.45, 0.33), (0.78, 0.17)]
        pts = [(x, -y) for x, y in side] + [(1.0, 0)] + [(x, y) for x, y in reversed(side)]
        return [V((x * (0.8 + 0.2 * k), y * (0.45 + 0.55 * k), z + 0.1 * max(0, x) ** 2 * k)) for x, y in pts]
    parts = [prism([ring(0.0, 0.0), ring(0.55, 0.12), ring(0.85, 0.27)], blue, "hull"), prism([ring(0.85, 0.27), ring(1.0, 0.43)], white, "strake"), prism([ring(0.9, 0.3), ring(0.92, 0.415)], soil, "soil")]
    top = ring(1.0, 0.43)
    parts.append(tube(top + top[:1], 0.03, rib))
    parts += [box((x, 0, 0.46), (0.14, 0.78, 0.035), rib, bevel=0.01) for x in (-0.42,)]
    greens, blooms = [mat("H0", "#55803F", "#2A4826", "#86B060", **LEAF), mat("H1", "#6E9A4A", "#3C5E2C", "#A6CC74", **LEAF)], [mat("B0", "#B46AC0", "#6A327A", "#DCA4E6", ao_strength=0.35), mat("B1", "#F27C9C", "#A83E62", "#FFC4D4", ao_strength=0.35), mat("B2", "#FFFFFF", "#CFC8B8", "#FFFFFF", ao_strength=0.3)]
    petals, leaves = [[], [], []], [[], []]
    for i in range(46):
        x = rng.uniform(-0.82, 0.72)
        y = rng.uniform(-1, 1) * 0.3 * (1 - max(0, x) ** 2 * 0.8)
        h = rng.uniform(0.5, 0.66)
        parts.append(create_sculpted_ellipsoid("tuft", (x, y, h - 0.05), (0.085, 0.085, 0.08), u_segments=7, v_rings=5, mat=greens[i % 2]))
        for k in range(8):
            d = V((rng.gauss(0, 1), rng.gauss(0, 1), abs(rng.gauss(0.6, 0.6)))).normalized()
            c = V((x, y, h - 0.05)) + V((d.x * 0.1, d.y * 0.1, d.z * 0.1))
            a = d.cross(V((0.3, 0.1, 1))).normalized()
            b = d.cross(a)
            if k % 2 == 0:
                leaves[i % 2].append([c - a * 0.05, c + b * 0.03 + d * 0.03, c + a * 0.07 + d * 0.04, c - b * 0.03 + d * 0.03])
            else:
                on = lambda t, q, up: c + (a * math.cos(t) + b * math.sin(t)) * q + d * up
                for j in range(5):
                    g = j * 1.257
                    petals[i % 3].append([c, on(g - 0.62, 0.036, 0.012), on(g, 0.06, 0.02), on(g + 0.62, 0.036, 0.012)])
    parts += [sheet(p, m, around=(0, 0, 0.2)) for p, m in zip(petals + leaves, blooms + greens)]
    finish(parts, "boat_planter", size=512, edge=50)


def anchor():
    """A great old ship's anchor on a block of granite, to have your picture taken by."""
    iron, stone, chain = steel("#35566A", "#182C38", "#7FA2B4"), granite(), steel("#5E6A6E", "#2C3438", "#98A6AA")
    parts = [box((0, 0, 0.13), (1.15, 0.62, 0.28), stone, bevel=0.04), box((0, 0, 0.32), (0.86, 0.44, 0.14), stone, bevel=0.03)]
    metal = [tube([(0, 0, 0.5), (0, 0, 1.0), (0, 0, 1.62)], 0.058, iron, 10), tube([(-0.36, 0, 1.44), (0, 0, 1.47), (0.36, 0, 1.44)], 0.04, iron, 8), create_torus("ring", 0.115, 0.027, (0, 0, 1.75), (math.pi / 2, 0, 0), 18, 7, mat=iron)]
    metal += [create_sculpted_ellipsoid("knob", (s * 0.38, 0, 1.44), (0.06, 0.06, 0.06), u_segments=10, v_rings=7, mat=iron) for s in (-1, 1)]
    arc = [(0.5 * math.sin(t), 0, 1.0 - 0.54 * math.cos(t)) for t in (1.25 * (k / 6 - 1) for k in range(13))]
    metal.append(create_lofted_limb("arms", [(V(p), 0.066 - 0.02 * abs(i - 6) / 6, 0.066) for i, p in enumerate(arc)], segments=9, mat=iron))
    for s in (-1, 1):
        metal.append(sheet([[(s * 0.34, -0.03, 0.72), (s * 0.5, -0.03, 1.08), (s * 0.62, -0.03, 0.76)], [(s * 0.34, 0.03, 0.72), (s * 0.5, 0.03, 1.08), (s * 0.62, 0.03, 0.76)]], iron, around=(0, 0, 0.9)))
        metal.append(box((s * 0.49, 0, 0.84), (0.2, 0.09, 0.2), iron, (0, s * 0.9, 0), 0.02))
    moved(metal, Matrix.Rotation(-0.1, 4, "X"))
    parts += metal
    for k in range(9):
        a = k * 0.42
        parts.append(create_torus("link", 0.055, 0.018, (0.1 + 0.36 * math.cos(a * 0.9), -0.17 - 0.1 * math.sin(a), 0.41 if k < 7 else 0.4), (0.2 + (k % 2) * 1.2, 0, a), 10, 5, mat=chain))
    finish(parts, "anchor", size=512, edge=45)


def harbour_things():
    """A bench, a bin made from a barrel, and a drinking fountain."""
    wood, iron = wood_mat("Slat", "#B98A58"), steel("#2F5670", "#172C3A", "#7AA2BA")
    parts = [box((0, y, 0.42), (1.36, 0.1, 0.045), wood, bevel=0.012) for y in (-0.17, -0.05, 0.07)]
    parts += [box((0, 0.19 + 0.02 * k, 0.56 + 0.13 * k), (1.36, 0.045, 0.1), wood, (-0.16, 0, 0), 0.012) for k in range(3)]
    for x in (-0.52, 0.52):
        parts += [tube([(x, -0.2, 0), (x, -0.2, 0.39), (x, 0.13, 0.39)], 0.026, iron), tube([(x, 0.2, 0), (x, 0.17, 0.4), (x, 0.27, 0.88)], 0.026, iron), tube([(x, -0.2, 0.39), (x, -0.22, 0.58), (x, 0.0, 0.61), (x, 0.19, 0.6)], 0.022, iron)]
    finish(parts, "harbour_bench", size=256, edge=45)

    clear_scene()
    oak, band, lid = wood_mat("Stave", "#A9763F"), steel("#3A4A52", "#1C262B", "#7C8E96"), paint_mat("Navy", "#2F6690", "#183850", "#6FA4C8")
    parts = [turn([(0.22, 0), (0.25, 0.02), (0.29, 0.22), (0.3, 0.38), (0.29, 0.54), (0.26, 0.72), (0.0, 0.72)], oak, 24)]
    parts += [create_torus("hoop", r, 0.016, (0, 0, z), (0, 0, 0), 24, 6, mat=band) for r, z in ((0.262, 0.09), (0.297, 0.27), (0.297, 0.5), (0.27, 0.66))]
    parts += [turn([(0.29, 0.71), (0.29, 0.76), (0.2, 0.88), (0.0, 0.92)], lid, 24), box((0, -0.245, 0.81), (0.26, 0.05, 0.1), steel("#23302F", "#121A1A", "#40504E"), (-0.5, 0, 0), 0.02)]
    finish(parts, "barrel_bin", size=256, edge=45)

    clear_scene()
    stone, water, iron = granite(), mat("Water", "#7CCBE6", "#3E93B8", "#D8F5FF", ao_strength=0.2, roughness=0.15), paint_mat("Navy", "#2F6690", "#183850", "#6FA4C8")
    parts = [turn([(0.28, 0), (0.28, 0.07), (0.15, 0.12), (0.13, 0.55), (0.3, 0.64), (0.34, 0.78), (0.28, 0.78), (0.24, 0.71), (0.0, 0.69)], iron, 22), create_cylinder("water", (0, 0, 0.73), 0.26, 0.26, 0.02, (0, 0, 0), 20, mat=water), create_cylinder("slab", (0, 0, 0.01), 0.38, 0.36, 0.06, (0, 0, 0), 20, 0.01, mat=stone)]
    parts += [tube([(0, 0.26, 0.72), (0, 0.26, 1.0), (0, 0.2, 1.08), (0, 0.08, 1.08), (0, 0.04, 1.02)], 0.03, steel("#8E9A9C", "#4D585B", "#C8D2D3"), 8), create_cylinder("stream", (0, 0.035, 0.87), 0.012, 0.018, 0.28, (0, 0, 0), 8, mat=water)]
    finish(parts, "harbour_fountain", size=256, edge=45)


def cocoa():
    """The cocoa cart: blue and white, with mugs of cocoa."""
    snack_cart("cocoa_cart", ("#2F6690", "#183850", "#6FA4C8"), ("#3E86B8", "#1F4A6C", "#86BCDC"), ("#8A5030", "#7A4428", "#9A5E38"), finish)


def coast_map():
    """The park's map, as a picture: ice, stream, harbour, lighthouse and cove, with who lives in each."""
    wood, trim = wood_mat("Post", "#8A6746"), paint_mat("Navy", "#2F6690", "#183850", "#6FA4C8")
    parts = [create_cylinder("post", (x, 0.14, 0.82), 0.065, 0.06, 1.66, (-0.04, 0, 0), 10, mat=wood) for x in (-0.62, 0.62)]
    board = [box((0, 0.03, 1.0), (1.24, 0.07, 1.14), trim, bevel=0.02), box((0, -0.01, 1.0), (1.12, 0.05, 1.02), paint_mat("Lawn", "#A4C47A", "#88AC62", "#BEDA94"), bevel=0.01)]
    z0 = 1.0
    def blot(x, z, rx, rz, c, k=0):
        board.append(create_sculpted_ellipsoid("blot", (x, -0.038 - 0.004 * k, z0 + z), (rx, 0.014, rz), u_segments=14, v_rings=8, mat=paint_mat("I" + c[1:], c, c, c)))
    sand, sea = paint_mat("MapPath", "#F6E2B0", "#E2C88E", "#FFF2CE"), paint_mat("MapSea", "#58B4E0", "#3E98C8", "#7CC8EC")
    flat = lambda pts, r: board.append(create_lofted_limb("way", [(V((x, -0.036, z0 + z)), r, 0.008) for x, z in pts], segments=6, mat=sand))
    board.append(box((0, -0.037, z0 + 0.03), (1.12, 0.012, 0.15), sea, bevel=0.0))
    flat([(-0.35, -0.5), (-0.3, -0.42), (0.1, -0.44), (0.4, -0.38), (0.47, -0.25), (0.4, -0.12), (0.05, -0.09), (-0.3, -0.1), (-0.47, -0.22), (-0.3, -0.42)], 0.028)
    flat([(0.46, 0.14), (0, 0.13), (-0.44, 0.15), (-0.47, 0.3), (-0.36, 0.42), (0, 0.38), (0.2, 0.34), (0.45, 0.32), (0.46, 0.14)], 0.028)
    flat([(0.05, 0.4), (0.33, 0.5)], 0.028)
    blot(-0.24, -0.25, 0.14, 0.105, "#FFFFFF")
    blot(-0.24, -0.27, 0.085, 0.05, "#58B4E0", 1)
    blot(0.22, -0.26, 0.15, 0.05, "#58B4E0")
    blot(0.05, 0.25, 0.3, 0.075, "#58B4E0")
    # The lighthouse
    for k, c in enumerate(("#E0503C", "#FFFFFF", "#E0503C", "#FFFFFF")):
        board.append(box((0.04, -0.045, z0 - 0.11 + k * 0.045), (0.075 - k * 0.008, 0.02, 0.046), paint_mat("L" + c[1:], c, c, c), bevel=0))
    blot(0.04, 0.085, 0.032, 0.03, "#F2B72F", 2)
    # Penguin, otter, puffin, sea lion
    blot(-0.24, -0.16, 0.035, 0.05, "#26282C", 2)
    blot(-0.24, -0.17, 0.02, 0.033, "#FFFFFF", 4)
    blot(-0.24, -0.142, 0.012, 0.007, "#F2A93C", 6)
    blot(0.22, -0.2, 0.065, 0.028, "#8A5A3A", 2)
    blot(0.285, -0.18, 0.027, 0.025, "#8A5A3A", 2)
    blot(-0.34, 0.26, 0.032, 0.045, "#26282C", 2)
    blot(-0.34, 0.25, 0.02, 0.03, "#FFFFFF", 4)
    blot(-0.305, 0.28, 0.02, 0.013, "#F0703C", 4)
    blot(0.2, 0.25, 0.075, 0.03, "#A9683C", 2)
    blot(0.265, 0.28, 0.027, 0.03, "#A9683C", 2)
    # You are here
    blot(-0.32, -0.45, 0.036, 0.036, "#E8402C", 2)
    blot(-0.32, -0.45, 0.016, 0.016, "#FFFFFF", 4)
    moved(board, Matrix.Translation((0, 0.06, 0.45)) @ Matrix.Rotation(-0.28, 4, "X") @ Matrix.Translation((0, 0, -0.45)))
    parts += board
    roof = wood_mat("Shingle", "#6E7A82")
    for s in (-1, 1):
        parts.append(box((0, 0.27 + s * 0.15, 1.69), (1.56, 0.36, 0.05), roof, (-s * 0.5, 0, 0), 0.012))
    parts.append(tube([(-0.79, 0.27, 1.79), (0.79, 0.27, 1.79)], 0.035, trim))
    finish(parts, "coast_map", size=1024, tris=5500)


if __name__ == "__main__":
    run([edges, pots, boat_planter, anchor, harbour_things, cocoa, coast_map])
