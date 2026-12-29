"""Render multi-angle Option C character lineup previews directly from exported GLBs.

Imports the actual exported `.glb` files and explicitly plays only `Idle` (or
`Walk` for the action-pose check) so every character renders cleanly with proper
framing, grounded feet, and verified skeletal deformations.
"""

from __future__ import annotations

import math
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import bpy
from mathutils import Euler, Vector

from common import add_camera_looking_at, clear_scene, setup_studio_render


def import_glb_at(
    filepath: str,
    x: float,
    y: float,
    yaw_deg: float = 0.0,
    pose_clip: str = "Idle",
    frame: int = 1,
) -> list[bpy.types.Object]:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=filepath)
    imported = [o for o in bpy.data.objects if o not in before]
    roots = [o for o in imported if o.parent is None]
    for r in roots:
        r.location = Vector((x, y, 0.0))
        r.rotation_euler = Euler((0.0, 0.0, math.radians(yaw_deg)), "XYZ")

    for obj in imported:
        if obj.type == "ARMATURE" and obj.animation_data:
            # Mute all NLA tracks except the requested clip so animations never stack!
            matched = False
            for tr in obj.animation_data.nla_tracks:
                is_match = (tr.name == pose_clip) or tr.name.startswith(pose_clip + ".")
                if is_match and not matched:
                    tr.mute = False
                    matched = True
                else:
                    tr.mute = True
            obj.animation_data.action = None

    bpy.context.scene.frame_set(frame)
    return imported


def main() -> None:
    repo_root = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
    models_dir = os.path.join(repo_root, "public", "models", "characters")
    previews_dir = os.path.join(repo_root, "blender", "characters", "_previews")
    os.makedirs(previews_dir, exist_ok=True)

    clear_scene()
    setup_studio_render(res_x=1360, res_y=765, samples=34)

    # Line up Monkey, Penguin, Zookeeper with natural spacing & full headroom
    import_glb_at(os.path.join(models_dir, "monkey.glb"), x=-1.12, y=0.0, yaw_deg=14.0, pose_clip="Idle", frame=1)
    import_glb_at(os.path.join(models_dir, "penguin.glb"), x=-0.04, y=0.04, yaw_deg=6.0, pose_clip="Idle", frame=1)
    import_glb_at(os.path.join(models_dir, "zookeeper.glb"), x=1.12, y=-0.02, yaw_deg=-14.0, pose_clip="Idle", frame=1)

    # 1. Storybook character sheet front view (generous margin around helmet & net!)
    add_camera_looking_at("FrontCam", location=(-0.05, -5.25, 1.32), target=(0.05, 0.0, 0.78), lens=54.0)
    bpy.context.scene.render.filepath = os.path.join(previews_dir, "lineup_front.png")
    bpy.ops.render.render(write_still=True)

    # 2. Isometric gameplay view (~35 deg pitch, 45 deg yaw — matching option-c-zoo-ref.jpg!)
    add_camera_looking_at("IsoCam", location=(-3.85, -3.85, 3.85), target=(0.08, 0.0, 0.62), lens=50.0)
    bpy.context.scene.render.filepath = os.path.join(previews_dir, "lineup_iso.png")
    bpy.ops.render.render(write_still=True)

    # 3. Rear 3/4 turnaround view
    add_camera_looking_at("BackCam", location=(2.65, 4.35, 1.85), target=(0.0, 0.0, 0.76), lens=52.0)
    bpy.context.scene.render.filepath = os.path.join(previews_dir, "lineup_back.png")
    bpy.ops.render.render(write_still=True)

    # 4. Mid-action Walk pose check (verify zero deformation glitches during animation!)
    for obj in bpy.data.objects:
        if obj.type == "ARMATURE" and obj.animation_data:
            for tr in obj.animation_data.nla_tracks:
                tr.mute = not (tr.name == "Walk" or tr.name.startswith("Walk."))
    bpy.context.scene.frame_set(6)
    add_camera_looking_at("ActionCam", location=(-0.45, -5.15, 1.35), target=(0.05, 0.0, 0.78), lens=54.0)
    bpy.context.scene.render.filepath = os.path.join(previews_dir, "lineup_walk_pose.png")
    bpy.ops.render.render(write_still=True)

    print("Rendered lineup_front.png, lineup_iso.png, lineup_back.png, lineup_walk_pose.png")


if __name__ == "__main__":
    main()
