"""Rig, animate (Idle, Walk, Run, Action), and export the 4 aligned/decimated Meshy animals to GLB.

Reads meshy_decimated_4.blend, centers each animal over its foot centroid, builds a tailored
armature with Blender automatic bone-heat weights (with smooth fallback check), authors
kid-friendly storybook animations, exports GLBs to public/models/characters/, and renders
Walk & Action pose verification sheets.
"""

from __future__ import annotations

import math
import pathlib
import bpy
from mathutils import Euler, Vector

ARTIFACT_DIR = pathlib.Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/5efd2e46-0e4d-46bd-b1e3-a205e77f7b13"
)
SCRATCH = ARTIFACT_DIR / "scratch"
REPO_CHAR_DIR = pathlib.Path("/home/antigravity/jasonsross/jsr-games/zoo-break-2/public/models/characters")
REPO_CHAR_DIR.mkdir(parents=True, exist_ok=True)


def recenter_over_feet(obj: bpy.types.Object, foot_z_max: float = 0.09) -> None:
    """Shift X and Y so the character's feet/stance center sits at (0, 0), min Z = 0."""
    verts = obj.data.vertices
    foot_pts = [v.co for v in verts if v.co.z <= foot_z_max]
    if not foot_pts:
        foot_pts = [v.co for v in verts]
    fx = sum(p.x for p in foot_pts) / len(foot_pts)
    fy = sum(p.y for p in foot_pts) / len(foot_pts)
    min_z = min(v.co.z for v in verts)
    for v in verts:
        v.co.x -= fx
        v.co.y -= fy
        v.co.z -= min_z
    obj.data.update()
    xs = [v.co.x for v in verts]
    ys = [v.co.y for v in verts]
    zs = [v.co.z for v in verts]
    print(f"  {obj.name} foot-centered: X=[{min(xs):+.3f},{max(xs):+.3f}] "
          f"Y=[{min(ys):+.3f},{max(ys):+.3f}] Z=[{min(zs):+.3f},{max(zs):+.3f}]")


def create_armature(name: str, bone_specs: list[tuple[str, tuple, tuple, str | None]]) -> bpy.types.Object:
    arm_data = bpy.data.armatures.new(f"{name}_ArmData")
    arm_obj = bpy.data.objects.new(f"{name}_Rig", arm_data)
    bpy.context.scene.collection.objects.link(arm_obj)

    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")

    ebones = {}
    for bname, head, tail, parent_name in bone_specs:
        eb = arm_data.edit_bones.new(bname)
        eb.head = Vector(head)
        eb.tail = Vector(tail)
        eb.use_deform = (bname != "Root")
        if parent_name and parent_name in ebones:
            eb.parent = ebones[parent_name]
            eb.use_connect = False
        ebones[bname] = eb

    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj


def bind_with_auto_weights(mesh_obj: bpy.types.Object, arm_obj: bpy.types.Object) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    mesh_obj.select_set(True)
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")

    # Verify weight coverage; if any vertex is unweighted, assign nearest deform bone cleanly
    deform_bones = [b for b in arm_obj.data.bones if b.use_deform]
    vgroups = {vg.name: vg for vg in mesh_obj.vertex_groups}
    unweighted = 0
    for v in mesh_obj.data.vertices:
        total = sum(g.weight for g in v.groups)
        if total < 1e-4:
            unweighted += 1
            best_b = None
            best_d = 1e9
            for b in deform_bones:
                # Distance to bone segment
                a = b.head_local
                c = b.tail_local
                ab = c - a
                denom = ab.length_squared
                t = max(0.0, min(1.0, (v.co - a).dot(ab) / denom)) if denom > 1e-8 else 0.0
                d = (v.co - (a + ab * t)).length
                if d < best_d:
                    best_d = d
                    best_b = b.name
            if best_b:
                vg = vgroups.get(best_b) or mesh_obj.vertex_groups.new(name=best_b)
                vgroups[best_b] = vg
                vg.add([v.index], 1.0, "REPLACE")

    # Normalize & limit to 4 influences per vertex for optimal WebGL skinning
    bpy.ops.object.select_all(action="DESELECT")
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_obj
    bpy.ops.object.vertex_group_normalize_all(group_select_mode="BONE_DEFORM", lock_active=False)
    bpy.ops.object.vertex_group_limit_total(group_select_mode="BONE_DEFORM", limit=4)

    print(f"  {mesh_obj.name} weighted: {len(mesh_obj.vertex_groups)} groups, fallback_verts={unweighted}")


def add_clip(
    arm_obj: bpy.types.Object,
    clip_name: str,
    frame_end: int,
    pose_fn,
) -> bpy.types.Action:
    action = bpy.data.actions.new(name=clip_name)
    if not arm_obj.animation_data:
        arm_obj.animation_data_create()
    arm_obj.animation_data.action = action

    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")

    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"

    # Keyframe every 3 frames (plus exact frame_end) for smooth cyclic interpolation
    frames = list(range(1, frame_end, 3)) + [frame_end]
    for f in frames:
        phase = ((f - 1) / (frame_end - 1)) * math.tau
        for pb in arm_obj.pose.bones:
            pb.location = (0.0, 0.0, 0.0)
            pb.rotation_euler = Euler((0.0, 0.0, 0.0), "XYZ")
            pb.scale = (1.0, 1.0, 1.0)
        pose_fn(arm_obj.pose.bones, phase)
        for pb in arm_obj.pose.bones:
            pb.keyframe_insert(data_path="location", frame=f)
            pb.keyframe_insert(data_path="rotation_euler", frame=f)

    bpy.ops.object.mode_set(mode="OBJECT")

    # Push to NLA track
    track = arm_obj.animation_data.nla_tracks.new()
    track.name = clip_name
    strip = track.strips.new(clip_name, 1, action)
    strip.action_frame_start = 1
    strip.action_frame_end = frame_end
    arm_obj.animation_data.action = None
    return action


def rot(pb, rx_deg=0.0, ry_deg=0.0, rz_deg=0.0):
    pb.rotation_euler = Euler(
        (math.radians(rx_deg), math.radians(ry_deg), math.radians(rz_deg)),
        "XYZ",
    )


def rig_monkey(obj: bpy.types.Object) -> bpy.types.Object:
    recenter_over_feet(obj, foot_z_max=0.08)
    # Inspect actual tail X side (tail curls on -X!)
    bones = [
        ("Root", (0.0, 0.0, 0.0), (0.0, 0.0, 0.14), None),
        ("Pelvis", (0.0, 0.08, 0.24), (0.0, 0.04, 0.36), "Root"),
        ("Chest", (0.0, 0.04, 0.36), (0.0, -0.05, 0.50), "Pelvis"),
        ("Head", (0.0, -0.05, 0.50), (0.0, -0.08, 0.88), "Chest"),
        ("Arm_L", (0.12, -0.05, 0.42), (0.17, -0.17, 0.13), "Chest"),
        ("Arm_R", (-0.12, -0.05, 0.42), (-0.16, -0.17, 0.12), "Chest"),
        ("Leg_L", (0.11, 0.07, 0.23), (0.11, 0.03, 0.04), "Pelvis"),
        ("Leg_R", (-0.11, 0.07, 0.23), (-0.11, 0.03, 0.04), "Pelvis"),
        ("Tail_1", (-0.10, 0.16, 0.25), (-0.30, 0.18, 0.36), "Pelvis"),
        ("Tail_2", (-0.30, 0.18, 0.36), (-0.35, 0.14, 0.56), "Tail_1"),
    ]
    arm = create_armature("Monkey", bones)
    bind_with_auto_weights(obj, arm)

    def idle_pose(pb, p):
        s = math.sin(p)
        c = math.cos(p)
        pb["Pelvis"].location = (0, 0, 0.015 * s)
        rot(pb["Chest"], 2.5 * s, 0, 0)
        rot(pb["Head"], -3.0 * s, 2.5 * c, 4.0 * math.sin(p * 0.5))
        rot(pb["Tail_1"], 6.0 * s, 0, 8.0 * c)
        rot(pb["Tail_2"], 10.0 * c, 0, 12.0 * s)

    def walk_pose(pb, p):
        s = math.sin(p)
        c = math.cos(p)
        pb["Pelvis"].location = (0, 0, 0.035 * abs(s))
        rot(pb["Pelvis"], 4.0 * c, 4.0 * s, 0)
        rot(pb["Chest"], -3.0 * c, 0, -4.0 * s)
        rot(pb["Head"], -4.0 * abs(s), 0, 3.0 * s)
        rot(pb["Arm_L"], 18.0 * s, 0, 0)
        rot(pb["Arm_R"], -18.0 * s, 0, 0)
        rot(pb["Leg_L"], -16.0 * s, 0, 0)
        rot(pb["Leg_R"], 16.0 * s, 0, 0)
        rot(pb["Tail_1"], 10.0 * s, 0, 12.0 * c)
        rot(pb["Tail_2"], 14.0 * c, 0, 10.0 * s)

    def run_pose(pb, p):
        s = math.sin(p)
        c = math.cos(p)
        pb["Pelvis"].location = (0, 0, 0.065 * max(0.0, s))
        rot(pb["Pelvis"], 9.0 * c, 0, 0)
        rot(pb["Chest"], -7.0 * c, 0, 0)
        rot(pb["Head"], -6.0 * c, 0, 0)
        rot(pb["Arm_L"], 26.0 * s, 0, 0)
        rot(pb["Arm_R"], 26.0 * math.sin(p + 0.45), 0, 0)
        rot(pb["Leg_L"], -24.0 * s, 0, 0)
        rot(pb["Leg_R"], -24.0 * math.sin(p + 0.45), 0, 0)
        rot(pb["Tail_1"], 16.0 * c, 0, 10.0 * s)
        rot(pb["Tail_2"], 18.0 * s, 0, 14.0 * c)

    def action_pose(pb, p):
        arc = math.sin(min(math.pi, p * 0.5))
        pb["Pelvis"].location = (0, 0, 0.12 * arc)
        rot(pb["Pelvis"], -14.0 * arc, 0, 14.0 * arc)
        rot(pb["Chest"], -10.0 * arc, 0, 12.0 * arc)
        rot(pb["Head"], 8.0 * arc, 0, -14.0 * arc)
        rot(pb["Arm_R"], -36.0 * arc, 0, -20.0 * arc)
        rot(pb["Arm_L"], 14.0 * arc, 0, 10.0 * arc)
        rot(pb["Tail_1"], 24.0 * arc, 0, 22.0 * arc)
        rot(pb["Tail_2"], 22.0 * arc, 0, 18.0 * arc)

    add_clip(arm, "Idle", 49, idle_pose)
    add_clip(arm, "Walk", 25, walk_pose)
    add_clip(arm, "Run", 19, run_pose)
    add_clip(arm, "Action", 25, action_pose)
    return arm


def rig_penguin(obj: bpy.types.Object) -> bpy.types.Object:
    recenter_over_feet(obj, foot_z_max=0.07)
    bones = [
        ("Root", (0.0, 0.0, 0.0), (0.0, 0.0, 0.12), None),
        ("Pelvis", (0.0, 0.0, 0.14), (0.0, 0.0, 0.34), "Root"),
        ("Chest", (0.0, 0.0, 0.34), (0.0, 0.0, 0.60), "Pelvis"),
        ("Head", (0.0, 0.0, 0.60), (0.0, -0.02, 0.87), "Chest"),
        ("Flipper_L", (0.19, 0.0, 0.52), (0.37, 0.03, 0.24), "Chest"),
        ("Flipper_R", (-0.19, 0.0, 0.52), (-0.37, 0.03, 0.24), "Chest"),
        ("Foot_L", (0.11, 0.0, 0.11), (0.11, -0.08, 0.02), "Pelvis"),
        ("Foot_R", (-0.11, 0.0, 0.11), (-0.11, -0.08, 0.02), "Pelvis"),
        ("Tail", (0.0, 0.16, 0.15), (0.0, 0.31, 0.06), "Pelvis"),
    ]
    arm = create_armature("Penguin", bones)
    bind_with_auto_weights(obj, arm)

    def idle_pose(pb, p):
        s = math.sin(p)
        c = math.cos(p)
        pb["Pelvis"].location = (0, 0, 0.012 * s)
        rot(pb["Chest"], 2.0 * s, 0, 0)
        rot(pb["Head"], -2.0 * s, 3.0 * c, 4.0 * s)
        rot(pb["Flipper_L"], 0, 5.0 * s, 0)
        rot(pb["Flipper_R"], 0, -5.0 * s, 0)
        rot(pb["Tail"], 6.0 * c, 0, 0)

    def walk_pose(pb, p):
        s = math.sin(p)
        c = math.cos(p)
        pb["Pelvis"].location = (0.02 * s, 0, 0.025 * abs(s))
        rot(pb["Pelvis"], 3.0 * abs(c), 9.0 * s, 4.0 * s)
        rot(pb["Chest"], 0, 4.0 * s, -3.0 * s)
        rot(pb["Head"], 0, -6.0 * s, 0)
        rot(pb["Flipper_L"], 10.0 * s, 14.0 + 8.0 * c, 0)
        rot(pb["Flipper_R"], -10.0 * s, -14.0 - 8.0 * c, 0)
        rot(pb["Foot_L"], 20.0 * s, 0, 0)
        rot(pb["Foot_R"], -20.0 * s, 0, 0)
        rot(pb["Tail"], 0, 0, 12.0 * s)

    def run_pose(pb, p):
        s = math.sin(p)
        c = math.cos(p)
        pb["Pelvis"].location = (0.025 * s, 0, 0.035 * abs(s))
        rot(pb["Pelvis"], 12.0, 12.0 * s, 5.0 * s)
        rot(pb["Head"], -10.0, -7.0 * s, 0)
        rot(pb["Flipper_L"], -16.0, 22.0 + 10.0 * s, -14.0)
        rot(pb["Flipper_R"], -16.0, -22.0 - 10.0 * s, 14.0)
        rot(pb["Foot_L"], 26.0 * s, 0, 0)
        rot(pb["Foot_R"], -26.0 * s, 0, 0)
        rot(pb["Tail"], 8.0 * c, 0, 16.0 * s)

    def action_pose(pb, p):
        # Joyful Belly Slide dash (pitch forward +X onto tummy, head lifted up -X)!
        s = math.sin(p * 2.0)
        pb["Root"].location = (0, 0, 0.22)
        rot(pb["Root"], 72.0, 0, 0)
        rot(pb["Head"], -46.0, 0, 0)
        rot(pb["Flipper_L"], 14.0, 26.0 + 6.0 * s, -20.0)
        rot(pb["Flipper_R"], 14.0, -26.0 - 6.0 * s, 20.0)
        rot(pb["Foot_L"], 18.0 + 14.0 * s, 0, 0)
        rot(pb["Foot_R"], 18.0 - 14.0 * s, 0, 0)

    add_clip(arm, "Idle", 49, idle_pose)
    add_clip(arm, "Walk", 25, walk_pose)
    add_clip(arm, "Run", 19, run_pose)
    add_clip(arm, "Action", 25, action_pose)
    return arm


def rig_cheetah(obj: bpy.types.Object) -> bpy.types.Object:
    recenter_over_feet(obj, foot_z_max=0.08)
    bones = [
        ("Root", (0.0, 0.0, 0.0), (0.0, 0.0, 0.16), None),
        ("Pelvis", (0.0, 0.24, 0.54), (0.0, 0.02, 0.56), "Root"),
        ("Chest", (0.0, 0.02, 0.56), (0.0, -0.25, 0.63), "Pelvis"),
        ("Head", (0.0, -0.26, 0.66), (0.0, -0.36, 1.07), "Chest"),
        ("Leg_FL", (0.11, -0.25, 0.52), (0.11, -0.27, 0.04), "Chest"),
        ("Leg_FR", (-0.11, -0.25, 0.52), (-0.11, -0.27, 0.04), "Chest"),
        ("Leg_BL", (0.11, 0.24, 0.50), (0.11, 0.26, 0.04), "Pelvis"),
        ("Leg_BR", (-0.11, 0.24, 0.50), (-0.11, 0.26, 0.04), "Pelvis"),
        ("Tail_1", (0.0, 0.36, 0.48), (0.05, 0.52, 0.28), "Pelvis"),
        ("Tail_2", (0.05, 0.52, 0.28), (0.15, 0.68, 0.36), "Tail_1"),
    ]
    arm = create_armature("Cheetah", bones)
    bind_with_auto_weights(obj, arm)

    def idle_pose(pb, p):
        s = math.sin(p)
        c = math.cos(p)
        pb["Pelvis"].location = (0, 0, 0.012 * s)
        rot(pb["Chest"], 2.0 * s, 0, 0)
        rot(pb["Head"], -2.5 * s, 2.0 * c, 4.0 * s)
        rot(pb["Tail_1"], 5.0 * s, 0, 12.0 * c)
        rot(pb["Tail_2"], 8.0 * c, 0, 16.0 * s)

    def walk_pose(pb, p):
        s = math.sin(p)
        c = math.cos(p)
        pb["Pelvis"].location = (0, 0, 0.024 * abs(s))
        rot(pb["Pelvis"], 2.5 * c, 3.0 * s, 0)
        rot(pb["Chest"], -2.5 * c, 0, -2.5 * s)
        rot(pb["Head"], 2.5 * c, 0, 2.5 * s)
        # Diagonal gait: FL+BR vs FR+BL
        rot(pb["Leg_FL"], 20.0 * s, 0, 0)
        rot(pb["Leg_BR"], 20.0 * s, 0, 0)
        rot(pb["Leg_FR"], -20.0 * s, 0, 0)
        rot(pb["Leg_BL"], -20.0 * s, 0, 0)
        rot(pb["Tail_1"], 6.0 * c, 0, 14.0 * s)
        rot(pb["Tail_2"], 8.0 * s, 0, 14.0 * c)

    def run_pose(pb, p):
        s = math.sin(p)
        c = math.cos(p)
        pb["Pelvis"].location = (0, 0, 0.06 * max(0.0, s))
        rot(pb["Pelvis"], 10.0 * c, 0, 0)
        rot(pb["Chest"], -10.0 * c, 0, 0)
        rot(pb["Head"], 6.0 * c, 0, 0)
        rot(pb["Leg_FL"], 30.0 * s, 0, 0)
        rot(pb["Leg_FR"], 30.0 * math.sin(p + 0.35), 0, 0)
        rot(pb["Leg_BL"], -30.0 * s, 0, 0)
        rot(pb["Leg_BR"], -30.0 * math.sin(p + 0.35), 0, 0)
        rot(pb["Tail_1"], -14.0 + 10.0 * c, 0, 8.0 * s)
        rot(pb["Tail_2"], -10.0 + 12.0 * s, 0, 10.0 * c)

    def action_pose(pb, p):
        # Super-fast Cheetah Sprint burst!
        s = math.sin(p * 2.0)
        c = math.cos(p * 2.0)
        pb["Pelvis"].location = (0, 0, -0.04 + 0.08 * max(0.0, s))
        rot(pb["Pelvis"], 14.0 * c, 0, 0)
        rot(pb["Chest"], -14.0 * c + 6.0, 0, 0)
        rot(pb["Head"], -8.0 + 6.0 * c, 0, 0)
        rot(pb["Leg_FL"], 36.0 * s, 0, 0)
        rot(pb["Leg_FR"], 36.0 * math.sin(p * 2.0 + 0.25), 0, 0)
        rot(pb["Leg_BL"], -36.0 * s, 0, 0)
        rot(pb["Leg_BR"], -36.0 * math.sin(p * 2.0 + 0.25), 0, 0)
        rot(pb["Tail_1"], -24.0 + 8.0 * c, 0, 0)
        rot(pb["Tail_2"], -16.0 + 10.0 * s, 0, 0)

    add_clip(arm, "Idle", 49, idle_pose)
    add_clip(arm, "Walk", 25, walk_pose)
    add_clip(arm, "Run", 19, run_pose)
    add_clip(arm, "Action", 25, action_pose)
    return arm


def rig_elephant(obj: bpy.types.Object) -> bpy.types.Object:
    recenter_over_feet(obj, foot_z_max=0.10)
    bones = [
        ("Root", (0.0, 0.0, 0.0), (0.0, 0.0, 0.20), None),
        ("Pelvis", (0.0, 0.26, 0.58), (0.0, 0.02, 0.62), "Root"),
        ("Chest", (0.0, 0.02, 0.62), (0.0, -0.24, 0.68), "Pelvis"),
        ("Head", (0.0, -0.24, 0.72), (0.0, -0.34, 1.24), "Chest"),
        ("Ear_L", (0.24, -0.20, 0.96), (0.60, -0.10, 1.00), "Head"),
        ("Ear_R", (-0.24, -0.20, 0.96), (-0.60, -0.10, 1.00), "Head"),
        ("Trunk_1", (0.0, -0.44, 0.78), (0.0, -0.72, 0.75), "Head"),
        ("Trunk_2", (0.0, -0.72, 0.75), (0.0, -0.94, 1.08), "Trunk_1"),
        ("Tail", (0.0, 0.56, 0.52), (0.0, 0.76, 0.34), "Pelvis"),
        ("Leg_FL", (0.19, -0.22, 0.46), (0.19, -0.22, 0.04), "Chest"),
        ("Leg_FR", (-0.19, -0.22, 0.46), (-0.19, -0.22, 0.04), "Chest"),
        ("Leg_BL", (0.19, 0.28, 0.46), (0.19, 0.28, 0.04), "Pelvis"),
        ("Leg_BR", (-0.19, 0.28, 0.46), (-0.19, 0.28, 0.04), "Pelvis"),
    ]
    arm = create_armature("Elephant", bones)
    bind_with_auto_weights(obj, arm)

    def idle_pose(pb, p):
        s = math.sin(p)
        c = math.cos(p)
        pb["Pelvis"].location = (0, 0, 0.015 * s)
        rot(pb["Head"], 2.5 * s, 0, 3.0 * c)
        rot(pb["Ear_L"], 0, 0, 10.0 * s)
        rot(pb["Ear_R"], 0, 0, -10.0 * s)
        rot(pb["Trunk_1"], 6.0 * c, 0, 6.0 * s)
        rot(pb["Trunk_2"], 10.0 * s, 0, 8.0 * c)
        rot(pb["Tail"], 0, 0, 14.0 * s)

    def walk_pose(pb, p):
        s = math.sin(p)
        c = math.cos(p)
        pb["Pelvis"].location = (0, 0, 0.03 * abs(s))
        rot(pb["Pelvis"], 2.5 * c, 4.0 * s, 0)
        rot(pb["Head"], -3.0 * c, -3.0 * s, 0)
        rot(pb["Ear_L"], 0, 0, 14.0 * abs(s))
        rot(pb["Ear_R"], 0, 0, -14.0 * abs(s))
        rot(pb["Trunk_1"], 6.0 * s, 0, 6.0 * c)
        rot(pb["Trunk_2"], 8.0 * c, 0, 8.0 * s)
        rot(pb["Leg_FL"], 18.0 * s, 0, 0)
        rot(pb["Leg_BR"], 18.0 * s, 0, 0)
        rot(pb["Leg_FR"], -18.0 * s, 0, 0)
        rot(pb["Leg_BL"], -18.0 * s, 0, 0)
        rot(pb["Tail"], 0, 0, 14.0 * c)

    def run_pose(pb, p):
        s = math.sin(p)
        c = math.cos(p)
        pb["Pelvis"].location = (0, 0, 0.05 * abs(s))
        rot(pb["Pelvis"], 5.0 * c, 5.0 * s, 0)
        rot(pb["Head"], -6.0 * c, 0, 0)
        rot(pb["Ear_L"], 0, 0, 20.0 * abs(s) + 6.0)
        rot(pb["Ear_R"], 0, 0, -20.0 * abs(s) - 6.0)
        rot(pb["Trunk_1"], -10.0 + 8.0 * c, 0, 0)
        rot(pb["Trunk_2"], -12.0 + 10.0 * s, 0, 0)
        rot(pb["Leg_FL"], 24.0 * s, 0, 0)
        rot(pb["Leg_BR"], 24.0 * s, 0, 0)
        rot(pb["Leg_FR"], -24.0 * s, 0, 0)
        rot(pb["Leg_BL"], -24.0 * s, 0, 0)

    def action_pose(pb, p):
        # Playful Elephant Charge + Trumpet!
        s = math.sin(p * 2.0)
        pb["Pelvis"].location = (0, 0, 0.05 * abs(s))
        rot(pb["Pelvis"], 6.0, 0, 0)
        rot(pb["Head"], -12.0, 0, 0)
        rot(pb["Ear_L"], 0, 0, 26.0 + 8.0 * s)
        rot(pb["Ear_R"], 0, 0, -26.0 - 8.0 * s)
        rot(pb["Trunk_1"], -18.0 + 6.0 * s, 0, 0)
        rot(pb["Trunk_2"], -20.0 - 8.0 * s, 0, 0)
        rot(pb["Leg_FL"], 26.0 * s, 0, 0)
        rot(pb["Leg_BR"], 26.0 * s, 0, 0)
        rot(pb["Leg_FR"], -26.0 * s, 0, 0)
        rot(pb["Leg_BL"], -26.0 * s, 0, 0)

    add_clip(arm, "Idle", 49, idle_pose)
    add_clip(arm, "Walk", 25, walk_pose)
    add_clip(arm, "Run", 19, run_pose)
    add_clip(arm, "Action", 25, action_pose)
    return arm


def export_character_glb(arm_obj: bpy.types.Object, mesh_obj: bpy.types.Object, out_path: pathlib.Path) -> None:
    for t in arm_obj.animation_data.nla_tracks:
        t.mute = False
    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj

    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_nla_strips=True,
        export_skins=True,
        export_all_influences=False,
        export_image_format="AUTO",
    )
    print(f"  Exported {out_path} ({out_path.stat().st_size / 1024:.1f} KB)")


def render_pose_sheet(arms: dict[str, bpy.types.Object], clip_name: str, frame: int, out_path: pathlib.Path) -> None:
    names = ["monkey", "cheetah", "elephant", "penguin"]
    for i, name in enumerate(names):
        arm = arms[name]
        arm.location = ((i - 1.5) * 1.48, 0.0, 0.0)
        for t in arm.animation_data.nla_tracks:
            t.mute = (t.name != clip_name)

    scene = bpy.context.scene
    scene.frame_set(frame)
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 14
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 1440
    scene.render.resolution_y = 600
    scene.view_settings.view_transform = "AgX"

    cam = bpy.data.objects["Cam"]
    cam.data.type = "PERSP"
    cam.data.lens = 45
    cam.location = (0.0, -7.8, 1.85)
    direction = Vector((0.0, 0.0, 0.52)) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()

    scene.render.filepath = str(out_path)
    bpy.ops.render.render(write_still=True)
    print(f"Rendered pose check: {out_path}")


def main():
    builders = {
        "monkey": rig_monkey,
        "cheetah": rig_cheetah,
        "elephant": rig_elephant,
        "penguin": rig_penguin,
    }

    # Export each character from a completely clean isolated scene so its GLB contains
    # ONLY its own 4 tracks: Idle, Walk, Run, Action (zero cross-rig actions or .001 suffixes).
    for name, fn in builders.items():
        bpy.ops.wm.open_mainfile(filepath=str(SCRATCH / "meshy_decimated_4.blend"))
        for other in list(builders.keys()):
            if other != name and other in bpy.data.objects:
                bpy.data.objects.remove(bpy.data.objects[other], do_unlink=True)
        mesh_obj = bpy.data.objects[name]
        arm = fn(mesh_obj)
        export_character_glb(arm, mesh_obj, REPO_CHAR_DIR / f"{name}.glb")

    # Build a combined pose-check render with all 4 framed side by side
    bpy.ops.wm.open_mainfile(filepath=str(SCRATCH / "meshy_decimated_4.blend"))

    def add_area(name, loc, rot_deg, energy, size):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy = energy
        ld.size = size
        o = bpy.data.objects.new(name, ld)
        o.location = loc
        o.rotation_euler = tuple(math.radians(a) for a in rot_deg)
        bpy.context.scene.collection.objects.link(o)

    add_area("Key", (-2.5, -5.0, 3.6), (55, 0, -28), 380, 3.0)
    add_area("Fill", (3.0, -4.5, 2.0), (68, 0, 35), 180, 3.5)

    rigs = {name: fn(bpy.data.objects[name]) for name, fn in builders.items()}
    render_pose_sheet(rigs, "Walk", 7, SCRATCH / "rig_check_walk.png")
    render_pose_sheet(rigs, "Action", 13, SCRATCH / "rig_check_action.png")
    print("ALL 4 MESHY ANIMALS CLEANLY EXPORTED & POSE-CHECKED!")


if __name__ == "__main__":
    main()
