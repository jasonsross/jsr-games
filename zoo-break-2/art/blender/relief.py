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
        note = me.attributes.get("grain") or me.attributes.new("grain", "FLOAT_VECTOR", "POINT")
        note.data.foreach_set("vector", grain.astype(np.float32).ravel())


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
