"""What the Bamboo Jungle scripts share: the coast kit's helpers, its own colours, and where its models go."""

import json
import sys
from functools import partial
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "coast"))

import build_coast_kit as coast
from build_coast_kit import *  # noqa: F403
from build_coast_kit import V, bmesh, bpy, clear_scene, link_object, mat, paths, set_smooth

LAYOUT = json.loads((paths.ROOT / "art/levels/bamboo-jungle.json").read_text())
finish = partial(coast.finish, folder=paths.JUNGLE)
LEAF = dict(ao_strength=0.55, ao_distance=0.25, grad_strength=0.15, noise_scale=6.0, noise_strength=0.25)


def sheet(polys, m, name="leaves", around=None):
    """Thin shapes, such as leaves, from lists of corners. They face up, or away from the point `around`."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    for p in polys:
        a, b = V(p[1]) - V(p[0]), V(p[2]) - V(p[0])
        out = V((0, 0, 1)) if around is None else sum((V(c) for c in p), V((0, 0, 0))) / len(p) - V(around)
        bm.faces.new([bm.verts.new(c) for c in (p if a.cross(b).dot(out) >= 0 else list(reversed(p)))])
    bm.to_mesh(me)
    bm.free()
    me.materials.append(m)
    o = bpy.data.objects.new(name, me)
    link_object(o)
    return o


def green(i):
    """Three greens of bamboo leaf, from deep to sunlit."""
    return mat(f"Blade{i}", *(("#5E9638", "#2C5522", "#9CC45A"), ("#7BAF42", "#3D6A28", "#B8D870"), ("#9CC24E", "#577F2C", "#D6E88A"))[i], **LEAF)


def moss_stone(name="JungleStone"):
    return mat(name, "#8E8D7C", "#45483C", "#C3C0A6", ao_distance=0.5, ao_strength=0.7, grad_strength=0.6, noise_scale=3.5, noise_strength=0.32)


def run(all_, argv=sys.argv):
    wanted = [a for a in argv[1:] if not a.startswith("-")]
    for f in all_:
        if not wanted or f.__name__ in wanted:
            clear_scene()
            f()
