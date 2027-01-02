"""Surface relief: wood grain, bark, chipped stone and so on, baked into a normal map so that light catches it.

Each recipe is a height pattern in the model's own metres. It tilts the surface, and darkens the colour a little in the
grooves, because from the game's camera most of what reads as texture is colour.
Marks narrower than about 3 cm vanish at the game's distance, so the patterns are bold.
"""

import math

import bpy
import numpy as np

# For each material: the pattern, how deep it is in metres, and how much darker the grooves are.
# Materials that aren't here stay smooth: leaves, flowers, metal, glass, painted pictures.
_WOOD, _PAINTED, _ROCK, _BARK = ("wood", 0.014, 0.42), ("wood", 0.006, 0.16), ("stone", 0.03, 0.4), ("bark", 0.02, 0.45)
RECIPES = {
    **dict.fromkeys(("Wood", "RoofWood", "Bar", "Beam", "Cut", "Frame", "GateBeam", "GateWood", "Post", "Rail", "Stave", "Top", "Plank0", "Plank1", "Plank2", "Fence", "Driftwood"), _WOOD),
    **dict.fromkeys(("Trim", "Hull", "Door"), _PAINTED),
    **dict.fromkeys(("Stone", "ColdRock", "StrataA", "StrataB", "StrataC", "WetRock"), _ROCK),
    **dict.fromkeys(("Bark", "PineBark", "StumpBark", "Root"), _BARK),
    **dict.fromkeys(("Mustard", "Tar"), ("planks", 0.02, 0.45)),
    **dict.fromkeys(("Moss", "Turf"), ("turf", 0.03, 0.4)),
    **dict.fromkeys(("Needle0", "Needle1"), ("needles", 0.05, 0.6)),
    **dict.fromkeys(("Pad1", "Pad2", "Jun1", "Jun2"), ("turf", 0.04, 0.5)),
    "RoofTurf": ("turf", 0.05, 0.5), "Earth": ("turf", 0.02, 0.35), "BirchBark": ("bark", 0.006, 0.14),
    "Shingle": ("shingle", 0.015, 0.45), "Rope": ("rope", 0.01, 0.45),
    # Bamboo Jungle
    **dict.fromkeys(("JungleStone", "Flag"), _ROCK), "Plaster": ("render", 0.01, 0.14), "Lacquer": ("wood", 0.005, 0.14), "Thatch": ("needles", 0.05, 0.55),
    "FigBark": _BARK, "FernTrunk": ("bark", 0.03, 0.55), "Hay": ("needles", 0.04, 0.45), "Hide": ("stone", 0.012, 0.2), "Fur": ("fur", 0.008, 0.2),
    "Snow": ("snow", 0.015, 0.05), "Ice": ("ice", 0.02, 0.14),
}
# Close-up patterns, from one picture that all models share (patterns.py), drawn on top of each model's own. For each kind of relief:
# the pattern, how strong it is (0 to 1), and how many metres it takes to repeat.
PATTERNS = ("stone", "wood", "bark", "straw", "plaster", "tile", "leaves", "snow")
CLOSE_UP = {
    "stone": ("stone", 0.9, 2.6), "wood": ("wood", 0.9, 2.2), "planks": ("wood", 0.8, 2.2), "bark": ("bark", 0.75, 1.8), "needles": ("leaves", 0.5, 1.9),
    "turf": ("leaves", 0.5, 2.0), "shingle": ("wood", 0.8, 1.8), "render": ("plaster", 0.9, 2.6), "rope": ("straw", 0.6, 1.2), "snow": ("snow", 0.9, 3.4), "ice": ("snow", 1.0, 2.4),
}
_LEAFY, _PAINT, _SMOOTH_WOOD = ("leaves", 0.55, 1.9), ("plaster", 0.9, 2.2), ("wood", 0.45, 2.0)
# Materials whose close-up isn't what their relief suggests, or that have no relief
CLOSE_UP_BY_NAME = {
    **dict.fromkeys(("Trim", "Hull", "Door", "Lacquer"), _SMOOTH_WOOD),
    **dict.fromkeys(("Thatch", "Hay"), ("straw", 0.9, 1.7)), "Net": ("straw", 0.5, 1.2), "Mat": ("straw", 0.6, 1.4),
    **dict.fromkeys(("Tile", "Roof", "Slate"), ("tile", 0.9, 1.5)),
    **dict.fromkeys(("Granite", "Sandstone", "Counter"), ("stone", 0.7, 2.0)), **dict.fromkeys(("Earth", "Soil"), ("stone", 0.6, 1.6)),
    **dict.fromkeys(("Fig0", "Fig1", "Fig2", "FigCore", "Maple0", "Maple1", "Maple2", "MapleCore", "HedgeCore", "HedgeLeaf", "HedgeLit", "AzaleaCore", "AzaleaLeaf", "HeatherLeaf", "Lawn"), _LEAFY),
    **dict.fromkeys(("Culm", "Cane", "Bar", "Slat", "Joint", "BananaStem", "Gunwale", "Stake", "Willow0", "Willow1", "Willow2"), _SMOOTH_WOOD),
    **dict.fromkeys(("White", "Cream", "Navy", "Red", "Sky", "Orange", "Yellow", "Stripe", "Pot", "Tin", "Cloth", "Cloth0", "Cloth1"), _PAINT),
    "Fur": None, "Hide": None,
}
# One number holds the pattern and its strength; places are shared out over this many repeats either way.
REPEATS = 16
# For the few models where a material means something else, such as a red wall.
WALL, RENDER = ("planks", 0.02, 0.5), ("render", 0.012, 0.13)


def note_grain(parts) -> None:
    """Remembers which way each piece is longest, so grain, bark and rope run along it, and no two pieces match."""
    bpy.context.view_layer.update()
    for i, o in enumerate(parts):
        me = o.data
        at = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get("co", at)
        world = np.array(o.matrix_world)
        at = at.reshape(-1, 3) @ world[:3, :3].T
        mid = at.mean(axis=0)
        axes = np.linalg.eigh(np.cov((at - mid).T))[1][:, ::-1]
        grain = (at - mid) @ axes + np.array([i * 3.7 % 29, 0, i * 1.3 % 17]) * (len(parts) > 1)
        # The same again for the close-up patterns, near the middle of the pattern but not in step with other pieces
        nudge = np.array([i * 0.377 % 1, i * 0.713 % 1, i * 0.191 % 1]) * 2.6
        close = me.attributes.get("close") or me.attributes.new("close", "FLOAT_VECTOR", "POINT")
        close.data.foreach_set("vector", ((at - mid) @ axes + nudge).astype(np.float32).ravel())
        note = me.attributes.get("grain") or me.attributes.new("grain", "FLOAT_VECTOR", "POINT")
        note.data.foreach_set("vector", grain.astype(np.float32).ravel())


def note_close_up(obj, special: dict) -> None:
    """Writes for every corner which close-up pattern it gets and where on it, for the game's shader (src/level/closeUp.ts)."""
    me = obj.data
    along = np.empty(len(me.vertices) * 3, np.float32)
    me.attributes["close"].data.foreach_get("vector", along)
    here = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get("co", here)
    along, here = along.reshape(-1, 3), here.reshape(-1, 3)
    middle = (here.min(axis=0) + here.max(axis=0)) / 2
    corner = np.empty(len(me.loops), np.int32)
    me.loops.foreach_get("vertex_index", corner)
    which, sides = np.empty(len(me.polygons), np.int32), np.empty(len(me.polygons), np.int32)
    me.polygons.foreach_get("material_index", which)
    me.polygons.foreach_get("loop_total", sides)
    which = np.repeat(which, sides)
    out = np.zeros((len(corner), 4), np.float32)
    for i, slot in enumerate(obj.material_slots):
        name = slot.material.name.split(".")[0] if slot.material else ""
        kind = (special.get(name) or RECIPES.get(name) or ("",))[0]
        look = CLOSE_UP.get(kind) if name in special else CLOSE_UP_BY_NAME.get(name, CLOSE_UP.get(kind))
        if not look:
            continue
        pattern, strength, size = look
        mine = which == i
        # Grain, bark and straw follow their own piece; the rest lies still in the model
        at = (along if pattern in ("wood", "bark", "straw", "tile") and kind != "planks" else here - middle)[corner[mine]]
        # Rows of tiles and shingles are longest across the roof, and water runs down it
        if pattern == "tile" or kind == "shingle" or name == "Thatch":
            at = at[:, (1, 0, 2)]
        out[mine, :3] = np.clip(at / size / REPEATS, -1, 1)
        out[mine, 3] = ((PATTERNS.index(pattern) + 1) * 16 + round(strength * 15)) / 256
    me.attributes.new("_CLOSE", "FLOAT_COLOR", "CORNER").data.foreach_set("color", out.ravel())
    assert out.any() or not any(CLOSE_UP.get((RECIPES.get(s.name.split(".")[0]) or ("",))[0]) for s in obj.material_slots), f"{obj.name} got no close-up patterns"


def _height(nt, kind):
    """Nodes for a pattern; returns a socket that is 0 in the grooves and 1 on top."""
    new, link = nt.nodes.new, nt.links.new
    here = new("ShaderNodeTexCoord").outputs["Object"]
    piece = new("ShaderNodeAttribute")
    piece.attribute_name = "grain"
    along_piece = piece.outputs["Vector"]

    def math_(op, a, b=None, c=None):
        n = new("ShaderNodeMath")
        n.operation = op
        for i, v in enumerate((a, b, c)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                link(v, n.inputs[i])
        return n.outputs[0]

    def noise(scale, stretch=(1, 1, 1), at=here, detail=3.0, rough=0.55):
        m = new("ShaderNodeMapping")
        m.inputs["Scale"].default_value = stretch
        link(at, m.inputs["Vector"])
        n = new("ShaderNodeTexNoise")
        n.inputs["Scale"].default_value, n.inputs["Detail"].default_value, n.inputs["Roughness"].default_value = scale, detail, rough
        link(m.outputs[0], n.inputs["Vector"])
        return n.outputs[0]

    def ramp(v, lo, hi):
        n = new("ShaderNodeMapRange")
        n.interpolation_type = "SMOOTHSTEP"
        n.inputs["From Min"].default_value, n.inputs["From Max"].default_value = lo, hi
        link(v, n.inputs["Value"])
        return n.outputs[0]

    def cells(scale, stretch=(1, 1, 1), feature="DISTANCE_TO_EDGE", at=here):
        m = new("ShaderNodeMapping")
        m.inputs["Scale"].default_value = stretch
        # Wobbled, so cracks aren't ruler-straight
        w = new("ShaderNodeTexNoise")
        w.inputs["Scale"].default_value = 3.0
        link(at, w.inputs["Vector"])
        mix = new("ShaderNodeVectorMath")
        mix.operation = "MULTIPLY_ADD"
        link(w.outputs["Color"], mix.inputs[0])
        mix.inputs[1].default_value = (0.16, 0.16, 0.16)
        link(at, mix.inputs[2])
        link(mix.outputs[0], m.inputs["Vector"])
        n = new("ShaderNodeTexVoronoi")
        n.feature = feature
        n.inputs["Scale"].default_value = scale
        link(m.outputs[0], n.inputs["Vector"])
        return n.outputs["Distance"] if feature == "DISTANCE_TO_EDGE" else n.outputs["Color"]

    if kind in ("planks", "wood"):
        # House walls are rings of boards, so their grain runs level on every side. Any other piece has its own direction.
        at, along, across = (here, (0.9, 0.9, 17), (0.35, 0.35, 6)) if kind == "planks" else (along_piece, (0.9, 17, 17), (0.35, 6, 6))
        fine, broad = ramp(noise(1.0, along, at, rough=0.65), 0.34, 0.6), ramp(noise(1.0, across, at), 0.3, 0.7)
        return math_("ADD", math_("MULTIPLY", fine, 0.65), math_("MULTIPLY", broad, 0.35))
    if kind == "shingle":
        # Each row is one piece: cut it into tiles, with grain running up the roof
        xyz = new("ShaderNodeSeparateXYZ")
        link(along_piece, xyz.inputs[0])
        edge = math_("ABSOLUTE", math_("SUBTRACT", math_("FRACT", math_("MULTIPLY", xyz.outputs[0], 5.0)), 0.5))
        return math_("MULTIPLY", math_("SUBTRACT", 1.0, ramp(edge, 0.42, 0.5)), math_("MULTIPLY_ADD", ramp(noise(1.0, (15, 1.5, 1.5), along_piece), 0.3, 0.65), 0.5, 0.5))
    if kind == "rope":
        xyz = new("ShaderNodeSeparateXYZ")
        link(along_piece, xyz.inputs[0])
        turn = math_("ARCTAN2", xyz.outputs[2], xyz.outputs[1])
        return math_("MULTIPLY_ADD", math_("SINE", math_("ADD", math_("MULTIPLY", xyz.outputs[0], 75.0), turn)), 0.5, 0.5)
    if kind == "fur":
        return ramp(noise(9, (1.6, 0.35, 1.0), detail=3, rough=0.7), 0.3, 0.7)
    if kind == "render":
        return math_("ADD", math_("MULTIPLY", ramp(noise(3.5), 0.3, 0.7), 0.5), math_("MULTIPLY", ramp(noise(14, detail=4), 0.3, 0.7), 0.5))
    if kind == "ice":
        return math_("MULTIPLY", ramp(noise(2.6, detail=4), 0.25, 0.75), math_("MULTIPLY_ADD", ramp(cells(1.5), 0.0, 0.035), 0.45, 0.55))
    if kind == "turf":
        return math_("ADD", math_("MULTIPLY", ramp(noise(26, detail=2), 0.32, 0.66), 0.6), math_("MULTIPLY", ramp(noise(8), 0.3, 0.7), 0.4))
    if kind == "stone":
        # Broad chipped faces, a few cracks, and a gritty skin
        faces, cracks = cells(4.2, feature="F1"), ramp(cells(1.9), 0.0, 0.05)
        sep = new("ShaderNodeSeparateColor")
        link(faces, sep.inputs[0])
        skin = ramp(noise(15, detail=4, rough=0.65), 0.28, 0.72)
        return math_("MULTIPLY", math_("ADD", math_("MULTIPLY", sep.outputs[0], 0.35), math_("MULTIPLY", skin, 0.65)), math_("MULTIPLY_ADD", cracks, 0.75, 0.25))
    if kind == "bark":
        return math_("MULTIPLY", ramp(cells(9, (0.22, 1, 1), at=along_piece), 0.02, 0.28), math_("MULTIPLY_ADD", noise(20, (0.4, 1, 1), along_piece), 0.6, 0.6))
    if kind == "needles":
        # Lines that run from the trunk outwards
        xyz = new("ShaderNodeSeparateXYZ")
        link(here, xyz.inputs[0])
        turn = math_("ARCTAN2", xyz.outputs[1], xyz.outputs[0])
        r = math_("SQRT", math_("ADD", math_("MULTIPLY", xyz.outputs[0], xyz.outputs[0]), math_("MULTIPLY", xyz.outputs[1], xyz.outputs[1])))
        at = new("ShaderNodeCombineXYZ")
        link(math_("MULTIPLY", turn, 11.0), at.inputs[0])
        link(math_("MULTIPLY", r, 4.0), at.inputs[1])
        link(math_("MULTIPLY", xyz.outputs[2], 5.0), at.inputs[2])
        return math_("ADD", math_("MULTIPLY", ramp(noise(2.0, at=at.outputs[0], detail=2), 0.34, 0.62), 0.75), math_("MULTIPLY", noise(18), 0.25))
    return ramp(noise(5, detail=2), 0.25, 0.75)


def add_relief(mat: bpy.types.Material, special: dict) -> bool:
    """Adds the recipe for this material's name; says whether there was one."""
    name = mat.name.split(".")[0]
    recipe = special.get(name) or RECIPES.get(name)
    if not recipe:
        return False
    kind, depth, dark = recipe
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    height = _height(nt, kind)
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = 1.0, depth
    nt.links.new(height, bump.inputs["Height"])
    nt.links.new(bump.outputs[0], bsdf.inputs["Normal"])
    shade = nt.nodes.new("ShaderNodeMapRange")
    shade.inputs["To Min"].default_value, shade.inputs["To Max"].default_value = 1 - dark, 1 + dark * 0.3
    nt.links.new(height, shade.inputs["Value"])
    times = nt.nodes.new("ShaderNodeVectorMath")
    times.operation = "SCALE"
    colour = bsdf.inputs["Base Color"]
    nt.links.new(colour.links[0].from_socket, times.inputs[0])
    nt.links.new(shade.outputs[0], times.inputs["Scale"])
    nt.links.new(times.outputs[0], colour)
    return True


def grow_on(mat: bpy.types.Material, seed: float = 0.0, lichen: bool = True, moss: float = 0.93) -> None:
    """Moss on top of a stone and lichen on its sides, with soft ragged edges. Lower `moss` for more of it."""
    nt = mat.node_tree
    new, link = nt.nodes.new, nt.links.new
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    here = new("ShaderNodeTexCoord").outputs["Object"]
    normal = new("ShaderNodeSeparateXYZ")
    link(new("ShaderNodeNewGeometry").outputs["Normal"], normal.inputs[0])

    def patches(scale, lo, hi, colours, lean=0.0, move=0.0):
        m = new("ShaderNodeMapping")
        m.inputs["Location"].default_value = (seed + move, move, -move)
        link(here, m.inputs["Vector"])
        n = new("ShaderNodeTexNoise")
        n.inputs["Scale"].default_value, n.inputs["Detail"].default_value, n.inputs["Roughness"].default_value = scale, 6.0, 0.62
        link(m.outputs[0], n.inputs["Vector"])
        add = new("ShaderNodeMath")
        add.operation = "MULTIPLY_ADD"
        link(normal.outputs[2], add.inputs[0])
        add.inputs[1].default_value = lean
        link(n.outputs[0], add.inputs[2])
        where = new("ShaderNodeMapRange")
        where.interpolation_type = "SMOOTHSTEP"
        where.inputs["From Min"].default_value, where.inputs["From Max"].default_value = lo, hi
        link(add.outputs[0], where.inputs["Value"])
        tone = new("ShaderNodeValToRGB")
        for e, c in zip(tone.color_ramp.elements, colours):
            e.color = tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in (int(c[i:i + 2], 16) / 255 for i in (1, 3, 5))) + (1,)
        tone.color_ramp.elements[0].position, tone.color_ramp.elements[1].position = 0.3, 0.7
        fine = new("ShaderNodeTexNoise")
        fine.inputs["Scale"].default_value = 14
        link(here, fine.inputs["Vector"])
        link(fine.outputs[0], tone.inputs[0])
        mix = new("ShaderNodeMix")
        mix.data_type = "RGBA"
        colour = bsdf.inputs["Base Color"]
        link(where.outputs[0], mix.inputs["Factor"])
        link(colour.links[0].from_socket, next(s for s in mix.inputs if s.identifier == "A_Color"))
        link(tone.outputs[0], next(s for s in mix.inputs if s.identifier == "B_Color"))
        link(next(s for s in mix.outputs if s.identifier == "Result_Color"), colour)

    if lichen:
        patches(3.6, 0.58, 0.63, ("#8E9880", "#CDD4B8"), move=3.0)
        patches(4.2, 0.61, 0.645, ("#B97A28", "#E8B45E"), move=8.0)
    patches(2.6, moss, moss + 0.13, ("#52662C", "#9DAF57"), lean=0.62)
