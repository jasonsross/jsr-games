"""Surface relief: wood grain, bark, chipped stone and so on, baked into a normal map so that light catches it.

Each recipe is a height pattern in the model's own metres. It tilts the surface, and darkens the colour a little in the
grooves, because from the game's camera most of what reads as texture is colour.
Marks narrower than about 3 cm vanish at the game's distance, so the patterns are bold.
"""

import math

import bpy

# For each material: the pattern, how deep it is in metres, and how much darker the grooves are.
RECIPES = {
    "Red": ("planks", 0.02, 0.5), "Mustard": ("planks", 0.02, 0.45), "Tar": ("planks", 0.02, 0.45),
    "RoofWood": ("planks", 0.014, 0.4), "Wood": ("planks", 0.014, 0.4),
    "Trim": ("posts", 0.006, 0.16), "RoofTurf": ("turf", 0.05, 0.5),
    "Stone": ("stone", 0.03, 0.4), "ColdRock": ("stone", 0.035, 0.42), "Moss": ("turf", 0.02, 0.35),
    "Lichen": ("turf", 0.012, 0.2), "LichenPale": ("turf", 0.012, 0.2),
    "Bark": ("bark", 0.02, 0.45), "PineBark": ("bark", 0.02, 0.45),
    "Needle0": ("needles", 0.05, 0.6), "Needle1": ("needles", 0.05, 0.6),
    "Snow": ("snow", 0.015, 0.05),
}


def _height(nt, kind):
    """Nodes for a pattern; returns a socket that is 0 in the grooves and 1 on top."""
    new, link = nt.nodes.new, nt.links.new
    here = new("ShaderNodeTexCoord").outputs["Object"]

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

    def cells(scale, stretch=(1, 1, 1), feature="DISTANCE_TO_EDGE"):
        m = new("ShaderNodeMapping")
        m.inputs["Scale"].default_value = stretch
        # Wobbled, so cracks aren't ruler-straight
        w = new("ShaderNodeTexNoise")
        w.inputs["Scale"].default_value = 3.0
        link(here, w.inputs["Vector"])
        mix = new("ShaderNodeVectorMath")
        mix.operation = "MULTIPLY_ADD"
        link(w.outputs["Color"], mix.inputs[0])
        mix.inputs[1].default_value = (0.16, 0.16, 0.16)
        link(here, mix.inputs[2])
        link(mix.outputs[0], m.inputs["Vector"])
        n = new("ShaderNodeTexVoronoi")
        n.feature = feature
        n.inputs["Scale"].default_value = scale
        link(m.outputs[0], n.inputs["Vector"])
        return n.outputs["Distance"] if feature == "DISTANCE_TO_EDGE" else n.outputs["Color"]

    if kind in ("planks", "posts"):
        # Grain runs along the board. Each length of board differs, with a dark gap where two meet.
        along, across = ((0.9, 0.9, 17), (0.35, 0.35, 6)) if kind == "planks" else ((20, 20, 1.1), (7, 7, 0.35))
        fine, broad = ramp(noise(1.0, along, rough=0.65), 0.34, 0.6), ramp(noise(1.0, across), 0.3, 0.7)
        return math_("ADD", math_("MULTIPLY", fine, 0.65), math_("MULTIPLY", broad, 0.35))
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
        return math_("MULTIPLY", ramp(cells(9, (1, 1, 0.22)), 0.02, 0.28), math_("MULTIPLY_ADD", noise(20, (1, 1, 0.4)), 0.6, 0.6))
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


def add_relief(mat: bpy.types.Material) -> None:
    """Adds the recipe for this material's name, if there is one."""
    recipe = RECIPES.get(mat.name.split(".")[0])
    if not recipe:
        return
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


def grow_on(mat: bpy.types.Material, seed: float = 0.0) -> None:
    """Moss on top of a stone and lichen on its sides, with soft ragged edges. Call before add_relief."""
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

    patches(3.6, 0.58, 0.63, ("#8E9880", "#CDD4B8"), move=3.0)
    patches(4.2, 0.61, 0.645, ("#B97A28", "#E8B45E"), move=8.0)
    patches(2.6, 0.93, 1.06, ("#52662C", "#9DAF57"), lean=0.62)
