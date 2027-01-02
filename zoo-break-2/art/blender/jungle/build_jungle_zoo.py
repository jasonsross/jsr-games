"""What makes Bamboo Jungle a zoo: a different kind of boundary for each animal, and the things visitors use.

    python art/blender/jungle/build_jungle_zoo.py                     everything
    python art/blender/jungle/build_jungle_zoo.py stone_edges cart    only these

Boundaries run along x and repeat every metre or so. Their animals' side faces -y.
"""

from jungle import *  # noqa: F403
from jungle import LEAF, V, clear_scene, finish, mat, moss_stone, run, sheet
from build_jungle_flora import canopy
from build_jungle_kit import cane, gold, lacquer, lash, pole, ridge_tiles, tile
from mathutils import Matrix
from relief import grow_on


def joint():
    return mat("Joint", "#F3E4A8", "#A98A42", "#FFF7D2", ao_strength=0.3)


def steel(base="#56666A", dark="#2A3538", light="#93A3A6"):
    return mat("Steel", base, dark, light, ao_strength=0.5, grad_strength=0.15, noise_scale=7.0, noise_strength=0.14, roughness=0.5)


def sandstone():
    return mat("Sandstone", "#D2BC94", "#7F6B4B", "#F0E2C2", ao_distance=0.3, ao_strength=0.6, grad_strength=0.35, noise_scale=4.0, noise_strength=0.28)


def moved(parts, matrix):
    """Turns or shifts pieces that are already made."""
    bpy.context.view_layer.update()
    for o in parts:
        o.data.transform(matrix @ o.matrix_world)
        o.matrix_world.identity()


def stone_edges():
    """The red pandas' sunken wall, from the rim down to their floor, and the kerb of the rhinos' moat."""
    for name, rows, long, low, back, top in (("sunken_wall", 3, 0.84, -1.0, -0.42, 0.1), ("moat_kerb", 2, 0.84, -0.75, -0.16, 0.36)):
        clear_scene()
        rng = random.Random(len(name))
        sunken = name == "sunken_wall"
        stone, cap = moss_stone() if sunken else sandstone(), sandstone()
        if sunken:
            grow_on(stone, 2, moss=0.55)
        parts = []
        foot = low
        high = (top - 0.1 - low) / rows
        for r in range(rows):
            x = -long / 2 - (0.14 if r % 2 else 0)
            while x < long / 2 - 0.05:
                w = rng.uniform(0.34, 0.46)
                x1 = min(x + w, long / 2 + 0.03)
                if long / 2 - x1 < 0.15:
                    x1 = long / 2 + 0.03
                x0 = max(x, -long / 2 - 0.03)
                d = rng.uniform(-0.015, 0.02)
                parts.append(box(((x0 + x1) / 2, (0.12 + back) / 2 + d / 2, foot + high / 2), (x1 - x0 - 0.012, 0.12 - back + d, high - 0.012), stone, bevel=0.03))
                x = x1
            foot += high
        parts.append(box((0, (0.16 + back - 0.05) / 2, top - 0.05), (long + 0.03, 0.21 - back, 0.11), cap, bevel=0.035))
        finish(parts, name, size=512, edge=45, tris=1600)


def rails():
    """A visitors' handrail with wires under it, and the rhinos' heavy posts strung with steel cable."""
    dark, top = steel("#3F5A55", "#1D2F2D", "#7C9A92"), wood_mat("Rail", "#A9713F")
    wire = steel("#8E9A9C", "#4D585B", "#C8D2D3")
    parts = [create_cylinder("post", (0, 0, 0.36), 0.032, 0.032, 0.84, (0, 0, 0), 8, mat=dark), create_cylinder("foot", (0, 0, 0.015), 0.065, 0.06, 0.04, (0, 0, 0), 10, mat=dark)]
    parts.append(create_cylinder("rail", (0, 0, 0.8), 0.048, 0.048, 1.0, (0, math.pi / 2, 0), 10, mat=top))
    for z in (0.17, 0.32, 0.47, 0.62):
        parts.append(create_cylinder("wire", (0, 0, z), 0.011, 0.011, 1.0, (0, math.pi / 2, 0), 5, mat=wire))
    finish(parts, "handrail", size=256, edge=45)

    clear_scene()
    log, wire = wood_mat("Post", "#8A6746"), steel("#8E9A9C", "#4D585B", "#C8D2D3")
    parts = [create_cylinder("post", (0, 0, 0.44), 0.15, 0.135, 1.1, (0, 0, 0), 14, 0.03, mat=log)]
    for z in (0.3, 0.56, 0.82):
        parts.append(create_cylinder("cable", (0, 0, z), 0.024, 0.024, 1.02, (0, math.pi / 2, 0), 7, mat=wire))
        parts.append(create_torus("clamp", 0.145, 0.018, (0, 0, z), (0, 0, 0), 16, 6, mat=wire))
    finish(parts, "cable_post", size=256, edge=45)


def bamboo_edges():
    """The monkey's fence of tall poles, and the peacocks' low hoops of split bamboo."""
    rng, m, ring, red = random.Random(4), cane(), joint(), lacquer()
    parts = []
    for i in range(9):
        x = -0.43 + i * 0.1075
        pole((x, 0, 0), (x + rng.uniform(-0.008, 0.008), 0, 1.0 + rng.uniform(-0.05, 0.05)), 0.047, parts, m, ring, 7, 0.3)
    for z in (0.24, 0.78):
        for y in (-0.07, 0.07):
            pole((-0.5, y, z), (0.5, y, z), 0.032, parts, m, ring, 6)
        for x in (-0.3225, 0.1075):
            lash((x, 0, z), 0.085, parts, (math.pi / 2, 0.5, 0))
    finish(parts, "pole_fence", size=512, edge=50, tris=2600)

    clear_scene()
    m = cane()
    parts = []
    for i in range(3):
        x, y = (i - 1) * 0.3, 0.018 if i % 2 else -0.018
        arc = [(x - 0.25 * math.cos(t), y, 0.4 * math.sin(t) ** 0.8 if 0 < t < math.pi else -0.03) for t in (math.pi * k / 12 for k in range(13))]
        parts.append(create_lofted_limb("hoop", [(V(p), 0.021, 0.021) for p in arc], segments=6, mat=m))
    parts.append(create_cylinder("rail", (0, 0, 0.2), 0.017, 0.017, 0.92, (0, math.pi / 2, 0), 6, mat=m))
    for x in (-0.3, 0, 0.3):
        lash((x + 0.15, 0, 0.2), 0.036, parts, (math.pi / 2, 0, 0))
    finish(parts, "hoop_fence", size=256, edge=60)


def hedges():
    """A metre of clipped hedge, and a low one in flower."""
    for name, (long, deep, high), n in (("hedge", (1.0, 0.46, 0.66), 330), ("flower_hedge", (0.94, 0.36, 0.3), 200)):
        clear_scene()
        rng = random.Random(n)
        leaf, lit, core = mat("HedgeLeaf", "#4F8A3E", "#27522B", "#86B95E", **LEAF), mat("HedgeLit", "#77AC4A", "#3E6E32", "#B2D878", **LEAF), mat("HedgeCore", "#3F7338", "#21472A", "#5F934A", **LEAF)
        bloom = [mat("Bloom0", "#F07AA2", "#A83A66", "#FFC0D4", ao_strength=0.35), mat("Bloom1", "#FFF4F0", "#D0B4B4", "#FFFFFF", ao_strength=0.35)]
        parts = [box((0, 0, high / 2 - 0.03), (long, deep - 0.06, high - 0.02), core, bevel=0.07)]
        polys, petals = [[], []], [[], []]
        for i in range(n):
            x, side = rng.uniform(-long / 2, long / 2), rng.random()
            # Mostly on the top and the two long sides, rounded where they meet
            if side < 0.42:
                c, d = V((x, rng.uniform(-deep / 2, deep / 2) * 0.92, high)), V((0, 0, 1))
            else:
                s = -1 if side < 0.71 else 1
                c, d = V((x, s * deep / 2, rng.uniform(0.02, high * 0.95))), V((0, s, 0.25)).normalized()
            d = (d + V((rng.gauss(0, 0.3), rng.gauss(0, 0.3), rng.gauss(0, 0.2)))).normalized()
            a = d.cross(V((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1)))).normalized()
            b = d.cross(a)
            if name == "flower_hedge" and i % 3 == 0:
                c += d * 0.025
                s = rng.uniform(0.05, 0.068)
                for k in range(5):
                    on = lambda t, q, up: c + (a * math.cos(t) + b * math.sin(t)) * q + d * up
                    g = k * 1.257
                    petals[0 if x < 0.1 else 1].append([c, on(g - 0.62, s * 0.62, 0.012), on(g, s, 0.02), on(g + 0.62, s * 0.62, 0.012)])
            else:
                s = rng.uniform(0.05, 0.075)
                polys[1 if d.z > 0.6 and rng.random() < 0.75 else 0].append([c - a * s, c + b * s * 0.6 + d * 0.025, c + a * s * 1.1 + d * 0.015, c - b * s * 0.6 + d * 0.025])
        mid = (0, 0, high * 0.4)
        parts += [sheet(p, m, around=mid) for p, m in zip(polys, (leaf, lit))] + [sheet(p, m, around=mid) for p, m in zip(petals, bloom) if p]
        finish(parts, name, size=256, edge=60)


def cart(name="snack_cart", body=("#C23A2C", "#6E1A18", "#E8705A"), stripes=("#D9503C", "#8E2A20", "#F08468"), cups=("#FF9A3C", "#F2617A", "#8CCB4A"), save=finish):
    """The snack cart: on two big wheels, under a striped awning, with steamed buns and cups of juice."""
    red, trim, m, ring = lacquer(*body), gold(), cane(), joint()
    wood, cream, stripe = wood_mat("Counter", "#C99A62"), paint_mat("Cream", "#FFF3D6", "#C7B48C", "#FFFFFF"), paint_mat("Stripe", *stripes)
    parts = [box((0, 0, 0.62), (1.3, 0.74, 0.5), red, bevel=0.03), box((0, 0, 0.9), (1.42, 0.86, 0.07), wood, bevel=0.02), box((0, 0, 0.37), (1.34, 0.78, 0.06), trim, bevel=0.015)]
    for x in (-0.34, 0.34):
        parts += [box((x, -0.375, 0.63), (0.52, 0.03, 0.34), trim, bevel=0.01), box((x, -0.385, 0.63), (0.46, 0.03, 0.28), cream, bevel=0.01)]
    # Pictures of what it sells: a bun and a banana
    parts.append(create_sculpted_ellipsoid("bun", (-0.34, -0.405, 0.62), (0.13, 0.02, 0.09), u_segments=14, v_rings=8, mat=paint_mat("Bun", "#E8B878", "#A87440", "#FFE0B0")))
    arc = [V((0.34 + 0.13 * math.cos(t), -0.41, 0.7 + 0.13 * math.sin(t))) for t in (math.pi * (1.05 + 0.9 * k / 8) for k in range(9))]
    parts.append(create_lofted_limb("banana", [(p, 0.008 + 0.03 * math.sin(math.pi * k / 8), 0.016) for k, p in enumerate(arc)], segments=8, mat=paint_mat("Banana", "#FFD23E", "#C8922A", "#FFEE90")))
    dark = wood_mat("Wheel", "#7A5233")
    for s in (-1, 1):
        parts += [create_torus("tyre", 0.3, 0.035, (s * 0.38, -0.44, 0.32), (math.pi / 2, 0, 0), 22, 7, mat=dark), create_cylinder("hub", (s * 0.38, -0.44, 0.32), 0.06, 0.06, 0.1, (math.pi / 2, 0, 0), 12, mat=trim)]
        for k in range(4):
            parts.append(box((s * 0.38, -0.44, 0.32), (0.56, 0.03, 0.035), dark, (0, k * math.pi / 4, 0), 0.005))
        for y in (-0.36, 0.36):
            pole((s * 0.62, y, 0.9), (s * 0.62, y, 1.72 + (0.14 if y > 0 else 0)), 0.03, parts, m, ring, 7)
    # Awning: stripes sloping to the front, each with a scalloped end
    for i in range(8):
        x, c = -0.7 + 0.1 + i * 0.2 - 0.1 + 0.1, stripe if i % 2 == 0 else cream
        x -= 0.1
        parts.append(box((x + 0.0, 0, 1.83), (0.2, 1.1, 0.035), c, (0.17, 0, 0), 0.008))
        parts.append(create_cylinder("scallop", (x, -0.555, 1.715), 0.1, 0.1, 0.03, (math.pi / 2, 0, 0), 14, mat=c))
    # On the counter: a stack of steamers, buns on top, cups of juice
    for k in range(3):
        parts.append(create_cylinder("steamer", (-0.36, 0.02, 0.985 + k * 0.1), 0.2, 0.2, 0.09, (0, 0, 0), 20, 0.01, mat=m))
    for k in range(4):
        a = k * 1.57 + 0.4
        parts.append(create_sculpted_ellipsoid("bun", (-0.36 + 0.09 * math.cos(a), 0.02 + 0.09 * math.sin(a), 1.27), (0.075, 0.075, 0.055), u_segments=12, v_rings=8, mat=cream))
    for k, c in enumerate(cups):
        juice = paint_mat(f"Juice{k}", c, c, "#FFFFFF")
        parts += [create_cylinder("cup", (0.1 + k * 0.19, -0.16, 1.02), 0.05, 0.066, 0.18, (0, 0, 0), 12, mat=juice), create_cylinder("straw", (0.11 + k * 0.19, -0.15, 1.16), 0.01, 0.01, 0.16, (0, 0.2, 0), 6, mat=cream)]
    save(parts, name, size=1024, edge=42, tris=7000)


def map_board():
    """The park's map, as a picture: the paths, the pagoda, the pool, and a spot of colour for each animal."""
    m, ring, red, t = cane(), joint(), lacquer(), tile()
    parts = []
    for x in (-0.76, 0.76):
        pole((x, 0.1, 0), (x, 0.17, 1.62), 0.06, parts, m, ring, 8)
    board = [box((0, 0.03, 1.02), (1.5, 0.07, 0.98), red, bevel=0.02), box((0, -0.01, 1.02), (1.38, 0.05, 0.86), paint_mat("Lawn", "#A9CC78", "#8DB562", "#C2DF92"), bevel=0.01)]
    sand = paint_mat("MapPath", "#F6E2B0", "#E2C88E", "#FFF2CE")
    flat = lambda pts, r: board.append(create_lofted_limb("way", [(V((x, -0.036, 1.02 + z)), r, 0.008) for x, z in pts], segments=6, mat=sand))
    flat([(0.46 * math.cos(a), 0.29 * math.sin(a)) for a in (k * math.pi / 14 for k in range(29))], 0.035)
    flat([(0, 0.29), (0, 0.42)], 0.035)
    flat([(0, -0.29), (-0.2, -0.33), (-0.42, -0.37)], 0.03)
    blot = lambda x, z, rx, rz, c, k=0: board.append(create_sculpted_ellipsoid("blot", (x, -0.038 - 0.004 * k, 1.02 + z), (rx, 0.014, rz), u_segments=14, v_rings=8, mat=paint_mat("I" + c[1:], c, c, c)))
    blot(0.14, 0.08, 0.1, 0.06, "#58B4E0")
    for x, z in ((-0.17, 0.06), (0.57, 0.3), (-0.58, 0.06), (-0.5, 0.33), (0.6, -0.02), (-0.28, -0.1)):
        blot(x, z, 0.05, 0.06, "#4E8B38")
    for k in range(3):
        board.append(box((0, -0.045, 0.83 + k * 0.065), (0.2 - k * 0.045, 0.02, 0.028), paint_mat("Roof", "#3E7C78", "#3E7C78", "#3E7C78"), bevel=0.004))
        board.append(box((0, -0.043, 0.8 + k * 0.065), (0.11 - k * 0.025, 0.02, 0.04), red, bevel=0))
    # Who lives where: a panda, a red panda, a peacock and a rhino
    blot(-0.15, 0.2, 0.065, 0.055, "#FFFFFF")
    for s in (-1, 1):
        blot(-0.15 + s * 0.048, 0.25, 0.022, 0.022, "#26282C", 1)
        blot(-0.15 + s * 0.024, 0.205, 0.014, 0.018, "#26282C", 2)
    blot(-0.62, 0.22, 0.055, 0.045, "#C2562B")
    for s in (-1, 1):
        blot(-0.62 + s * 0.042, 0.262, 0.018, 0.018, "#FFF3E2", 1)
        blot(-0.62 + s * 0.02, 0.222, 0.007, 0.009, "#26282C", 3)
    for a in (-1, -0.5, 0, 0.5, 1):
        blot(0.24 + math.sin(a) * 0.06, -0.13 + math.cos(a) * 0.07, 0.024, 0.024, "#2F9A6A")
    blot(0.24, -0.125, 0.022, 0.04, "#2465C4", 2)
    blot(0.45, -0.37, 0.08, 0.045, "#8A8C8E")
    blot(0.37, -0.36, 0.035, 0.03, "#9A9C9E", 1)
    blot(0.34, -0.325, 0.008, 0.022, "#F5EEDC", 2)
    # You are here
    blot(-0.5, -0.36, 0.04, 0.04, "#E8402C", 2)
    blot(-0.5, -0.36, 0.018, 0.018, "#FFFFFF", 4)
    moved(board, Matrix.Translation((0, 0.06, 0.55)) @ Matrix.Rotation(-0.28, 4, "X") @ Matrix.Translation((0, 0, -0.55)))
    parts += board
    ridge_tiles(-0.95, 0.95, 1.6, 0.2, 0.13, parts, t, 0.17, 0.24)
    finish(parts, "map_board", size=1024, tris=6500)


def planter():
    """A big glazed pot with a clipped little tree and flowers spilling over its rim."""
    rng = random.Random(3)
    glaze, band, soil = mat("Glaze", "#2F8C8A", "#123F46", "#7CCFC4", ao_strength=0.5, grad_strength=0.4, noise_scale=3.0, noise_strength=0.3, roughness=0.35), gold(), mat("Soil", "#6B4A30", "#3A2618", "#8E6845")
    parts = [turn([(0.3, 0), (0.33, 0.04), (0.44, 0.26), (0.47, 0.44), (0.42, 0.56), (0.5, 0.6), (0.5, 0.66), (0.42, 0.66), (0.4, 0.58), (0.0, 0.58)], glaze, 28), create_torus("band", 0.468, 0.022, (0, 0, 0.42), (0, 0, 0), 28, 6, mat=band), create_cylinder("soil", (0, 0, 0.59), 0.41, 0.41, 0.04, (0, 0, 0), 20, mat=soil)]
    bark = mat("FigBark", "#8C7A62", "#43382B", "#BBA98B", noise_scale=5.0, noise_strength=0.35)
    parts.append(create_lofted_limb("trunk", [(V((0, 0, 0.55)), 0.06, 0.06), (V((0.05, 0, 0.85)), 0.045, 0.045), (V((-0.02, 0.02, 1.15)), 0.035, 0.035)], segments=8, mat=bark))
    greens = [mat("P0", "#3F7A3A", "#1D4324", "#7AAE58", **LEAF), mat("P1", "#5B9743", "#2B5A2B", "#98C566", **LEAF), mat("P2", "#86B84E", "#466F2F", "#C2DF7E", **LEAF)]
    canopy(rng, V((0, 0, 1.32)), 0.4, greens, parts, mat("FigCore", "#3F7638", "#234E2A", "#659A4C", **LEAF), 190, (0.06, 0.1))
    petals = [[], []]
    for i in range(34):
        a, r = rng.uniform(0, 6.28), rng.uniform(0.2, 0.5)
        c = V((math.cos(a) * r, math.sin(a) * r, 0.7 - max(0, r - 0.42) * 0.9 + rng.uniform(0, 0.05)))
        for k in range(5):
            g = k * 1.257 + a
            on = lambda t, q, up: c + V((math.cos(t) * q, math.sin(t) * q, up))
            petals[i % 2].append([c, on(g - 0.62, 0.045, 0.012), on(g, 0.07, 0.02), on(g + 0.62, 0.045, 0.012)])
        parts.append(create_sculpted_ellipsoid("tuft", tuple(c - V((0, 0, 0.04))), (0.07, 0.07, 0.045), u_segments=7, v_rings=5, mat=greens[1]))
    parts += [sheet(petals[0], mat("Bloom0", "#F07AA2", "#A83A66", "#FFC0D4", ao_strength=0.35)), sheet(petals[1], mat("Bloom1", "#FFF4F0", "#D0B4B4", "#FFFFFF", ao_strength=0.35))]
    finish(parts, "planter", size=512, edge=50)


def small_things():
    """A bin, a drinking fountain with a bamboo spout, a viewer to look at the animals through, and a parked pushchair."""
    m, ring, red, dark = cane(), joint(), lacquer(), steel("#3F5A55", "#1D2F2D", "#7C9A92")
    parts = [create_cylinder("tub", (0, 0, 0.36), 0.2, 0.2, 0.64, (0, 0, 0), 18, mat=dark)]
    for i in range(16):
        a = i * math.tau / 16
        p = V((math.cos(a) * 0.225, math.sin(a) * 0.225, 0))
        pole(p + V((0, 0, 0.04)), p + V((0, 0, 0.7)), 0.04, parts, m, ring, 6, 0.33)
    parts += [create_torus("band", 0.262, 0.02, (0, 0, z), (0, 0, 0), 24, 6, mat=red) for z in (0.16, 0.58)]
    parts += [turn([(0.29, 0.72), (0.29, 0.77), (0.2, 0.9), (0.0, 0.94)], red, 24), box((0, -0.245, 0.82), (0.26, 0.05, 0.1), steel("#23302F", "#121A1A", "#40504E"), (-0.5, 0, 0), 0.02)]
    finish(parts, "bin", size=256, edge=45, tris=2600)

    clear_scene()
    stone, water, m, ring = moss_stone(), mat("Water", "#7CCBE6", "#3E93B8", "#D8F5FF", ao_strength=0.2, roughness=0.15), cane(), joint()
    grow_on(stone, 2, moss=0.5)
    parts = [turn([(0.3, 0), (0.33, 0.05), (0.24, 0.16), (0.22, 0.46), (0.36, 0.58), (0.38, 0.74), (0.31, 0.75), (0.28, 0.68), (0.0, 0.66)], stone, 20), create_cylinder("water", (0, 0, 0.7), 0.29, 0.29, 0.02, (0, 0, 0), 20, mat=water)]
    pole((0.0, 0.42, 0), (0.0, 0.42, 1.16), 0.055, parts, m, ring, 8)
    pole((0.0, 0.5, 1.07), (0.0, 0.06, 0.97), 0.036, parts, m, ring, 8)
    parts.append(create_cylinder("stream", (0, 0.055, 0.83), 0.014, 0.02, 0.27, (0, 0, 0), 8, mat=water))
    lash((0, 0.42, 1.05), 0.064, parts)
    finish(parts, "drinking_fountain", size=256, edge=45, tris=2400)

    clear_scene()
    body, dark, glass = lacquer("#2F8C8A", "#154B50", "#77C4BC"), steel("#3F5A55", "#1D2F2D", "#7C9A92"), mat("Lens", "#223238", "#0F171A", "#6FA2B4", roughness=0.1)
    parts = [create_cylinder("base", (0, 0, 0.03), 0.2, 0.17, 0.07, (0, 0, 0), 18, 0.01, mat=dark), create_cylinder("post", (0, 0, 0.52), 0.06, 0.05, 0.95, (0, 0, 0), 12, mat=dark), box((0, 0, 1.0), (0.14, 0.14, 0.1), dark, bevel=0.02)]
    for s in (-1, 1):
        # Looking away from the visitor, towards the animals at -y
        parts += [create_cylinder("barrel", (s * 0.085, -0.03, 1.14), 0.085, 0.07, 0.42, (math.pi / 2 + 0.12, 0, 0), 16, 0.012, mat=body), create_cylinder("lens", (s * 0.085, -0.245, 1.114), 0.068, 0.068, 0.02, (math.pi / 2 + 0.12, 0, 0), 16, mat=glass), create_cylinder("eye", (s * 0.085, 0.2, 1.166), 0.05, 0.04, 0.07, (math.pi / 2 + 0.12, 0, 0), 12, mat=dark)]
        parts.append(create_cylinder("handle", (s * 0.22, 0.05, 1.1), 0.02, 0.02, 0.13, (0, math.pi / 2, 0), 8, mat=gold()))
    parts.append(box((0, -0.02, 1.14), (0.1, 0.26, 0.11), body, bevel=0.02))
    finish(parts, "viewer", size=256, edge=45)

    clear_scene()
    cloth, frame, grey = paint_mat("Cloth", "#F2A93C", "#A8661C", "#FFD684"), steel("#8E9A9C", "#4D585B", "#C8D2D3"), steel("#3A4246", "#1C2224", "#6F7A7E")
    parts = []
    for s in (-1, 1):
        for y, r in ((-0.28, 0.09), (0.24, 0.12)):
            parts += [create_torus("wheel", r - 0.025, 0.028, (s * 0.24, y, r), (0, math.pi / 2, 0), 16, 7, mat=grey), create_cylinder("hub", (s * 0.24, y, r), 0.03, 0.03, 0.05, (0, math.pi / 2, 0), 8, mat=frame)]
        parts.append(create_lofted_limb("leg", [(V((s * 0.22, -0.28, 0.09)), 0.016, 0.016), (V((s * 0.22, 0.12, 0.5)), 0.016, 0.016), (V((s * 0.2, 0.42, 0.86)), 0.016, 0.016)], segments=7, mat=frame))
        parts.append(create_lofted_limb("leg", [(V((s * 0.22, 0.24, 0.12)), 0.016, 0.016), (V((s * 0.22, 0.02, 0.42)), 0.016, 0.016)], segments=7, mat=frame))
    parts.append(create_cylinder("grip", (0, 0.42, 0.86), 0.025, 0.025, 0.44, (0, math.pi / 2, 0), 10, mat=grey))
    parts += [box((0, -0.04, 0.36), (0.38, 0.36, 0.07), cloth, (-0.08, 0, 0), 0.03), box((0, 0.17, 0.56), (0.38, 0.07, 0.44), cloth, (-0.35, 0, 0), 0.03), box((0, -0.27, 0.2), (0.36, 0.12, 0.03), grey, bevel=0.01)]
    for k in range(4):
        # The hood: ribs of cloth fanned out over the seat
        a = 0.15 + k * 0.42
        parts.append(box((0, 0.2 - 0.2 * math.sin(a), 0.72 + 0.16 * math.cos(a)), (0.42, 0.17, 0.035), cloth, (a - 0.1, 0, 0), 0.015))
    finish(parts, "pushchair", size=256, edge=45)


if __name__ == "__main__":
    run([stone_edges, rails, bamboo_edges, hedges, cart, map_board, planter, small_things])
