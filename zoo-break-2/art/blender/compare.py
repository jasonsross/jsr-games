"""Before/after contact sheet: body from four sides, both sides of the face, and every clip.

    python art/blender/compare.py before.glb after.glb out.png
"""

import pathlib
import sys
import tempfile

import bpy
from mathutils import Vector
from PIL import Image, ImageDraw

SIZE = 300
BODY = [("front", (0, -1, 0.15)), ("left", (1, -0.35, 0.15)), ("right", (-1, -0.35, 0.15)), ("back", (0.4, 1, 0.3))]
FACE = [("face", (0, -1, 0.1)), ("face left", (1, -0.7, 0.1)), ("face right", (-1, -0.7, 0.1)),
        ("behind left ear", (1, 0.5, 0.2)), ("behind right ear", (-1, 0.5, 0.2))]


def load(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(path))
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.samples = 8
    s.render.resolution_x = s.render.resolution_y = SIZE
    s.view_settings.view_transform = "Standard"
    s.world = bpy.data.worlds.new("w")
    s.world.use_nodes = True
    s.world.node_tree.nodes["Background"].inputs[0].default_value = (0.85, 0.85, 0.85, 1)
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 2
    sun.rotation_euler = (0.6, 0.2, 0)
    s.collection.objects.link(sun)
    s.camera = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    s.collection.objects.link(s.camera)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    arm.animation_data.action = None
    meshes = [o for o in bpy.data.objects if o.type == "MESH" and o.find_armature()]
    return s, arm, meshes


def play(arm, clip, part):
    for t in arm.animation_data.nla_tracks:
        t.mute = t.name != clip
        if t.name == clip:
            end = t.strips[0].frame_end
    bpy.context.scene.frame_set(round(1 + (end - 1) * part))


def points(meshes):
    dg = bpy.context.evaluated_depsgraph_get()
    out = []
    for o in meshes:
        e = o.evaluated_get(dg)
        out += [e.matrix_world @ v.co for v in e.data.vertices]
    return out


def shoot(s, centre, radius, view, path):
    v = Vector(view).normalized()
    s.camera.location = centre + v * radius * 3.0
    s.camera.rotation_euler = (-v).to_track_quat("-Z", "Y").to_euler()
    s.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def sheet(path, tmp, tag):
    s, arm, meshes = load(path)
    clips = sorted(t.name for t in arm.animation_data.nla_tracks)
    shots = []

    def add(label, centre, radius, view):
        p = tmp / f"{tag}_{len(shots)}.png"
        shoot(s, centre, radius, view, p)
        shots.append((label, p))

    play(arm, "Idle", 0)
    pts = points(meshes)
    lo, hi = Vector(map(min, zip(*pts))), Vector(map(max, zip(*pts)))
    centre, radius = (lo + hi) / 2, (hi - lo).length / 2
    for label, view in BODY:
        add(label, centre, radius, view)
    head = next((b for b in arm.pose.bones if b.name.split(":")[-1].lower() == "head"), None)
    if head:
        # Frame the vertices that follow the head bone.
        dg = bpy.context.evaluated_depsgraph_get()
        near = []
        for o in meshes:
            g = o.vertex_groups.get(head.name)
            if g:
                e = o.evaluated_get(dg)
                near += [e.matrix_world @ e.data.vertices[v.index].co for v in o.data.vertices
                         if any(x.group == g.index and x.weight > 0.6 for x in v.groups)]
        if near:
            a, b = Vector(map(min, zip(*near))), Vector(map(max, zip(*near)))
            for label, view in FACE:
                add(label, (a + b) / 2, (b - a).length / 2, view)
    for clip in clips:
        play(arm, clip, 0.3)
        add(f"{clip} 30%", centre, radius * 1.1, (-1, -0.8, 0.2))
    return shots


def main():
    before, after, out = map(pathlib.Path, sys.argv[1:4])
    with tempfile.TemporaryDirectory() as d:
        rows = [sheet(before, pathlib.Path(d), "a"), sheet(after, pathlib.Path(d), "b")]
        im = Image.new("RGB", (SIZE * max(map(len, rows)), SIZE * 2), "white")
        draw = ImageDraw.Draw(im)
        for y, (tag, row) in enumerate(zip(("before", "after"), rows)):
            for x, (label, p) in enumerate(row):
                im.paste(Image.open(p).convert("RGB"), (x * SIZE, y * SIZE))
                draw.text((x * SIZE + 6, y * SIZE + 6), f"{tag}: {label}", fill="black")
        im.save(out)


main()
