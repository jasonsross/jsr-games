"""Author species-authentic all-fours monkey animations directly on Meshy's 30-bone Mixamo skeleton.

Keeps 100% of Meshy's clean auto-rigged skeleton and skin weights, replaces the human-like
Walk/Run with species-authentic primate locomotion + Idle + Action:
  - Idle:   Playful crouched monkey stance, subtle breathing & curious head look-around
  - Walk:   All-fours primate knuckle-walk (diagonal gait, bent elbows/knees, gentle swagger)
  - Run:    Angled all-fours monkey bound/gallop (~13° playful body yaw, asymmetric bounding stride)
  - Action: Playful banana-peel toss & celebratory mini-hop

All clips are sampled every frame at 24fps from exact 2π-periodic harmonics with LINEAR
interpolation (zero Bezier end-tangent velocity drop -> mathematically seamless loops).

Includes automated 0-token Geometric QA (loop pose/velocity continuity + edge strain)
and renders a 1-image 8-panel QA Contact Sheet (1600x900).
"""

import math
import pathlib
import sys
import bpy
import numpy as np
from mathutils import Euler, Matrix, Quaternion, Vector

SCRATCH = pathlib.Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox"
    "/f9e57fad-2762-4abb-a49f-e63f5f1783de/scratch/meshy_raw_rigs"
)
ART_DIR = pathlib.Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox"
    "/f9e57fad-2762-4abb-a49f-e63f5f1783de"
)
OUT_GLB = pathlib.Path(
    "/home/antigravity/jasonsross/jsr-games/zoo-break-2/public/models/characters/monkey.glb"
)
IN_GLB = SCRATCH / "monkey_walk.glb"


def set_world_delta_quat(
    arm: bpy.types.Object,
    bone_name: str,
    q_world_delta: Quaternion,
    keep_world_orientation: bool = False,
) -> None:
    """Apply a clean world-space rotation delta to a Mixamo pose bone without bone-roll guesswork.

    If keep_world_orientation=False: rotates the bone by `q_world_delta` relative to its current
    parent-inherited world orientation (so Spine1 -> Spine2 -> Neck stack naturally).
    If keep_world_orientation=True: sets the bone's final world rotation to `q_world_delta @ rest_world`,
    canceling out parent rotation (ideal for keeping Head level or aiming arms straight down to ground!).
    """
    pb = arm.pose.bones.get(bone_name)
    if not pb:
        return
    rest_m = pb.bone.matrix_local.to_3x3()
    if keep_world_orientation and pb.parent:
        # Need world matrix of parent in current pose
        bpy.context.view_layer.update()
        parent_pose_w = pb.parent.matrix.to_3x3()
        parent_rest_w = pb.parent.bone.matrix_local.to_3x3()
        # Parent's world rotation delta from rest:
        parent_delta_w = parent_pose_w @ parent_rest_w.transposed()
        # We want: parent_delta_w @ rest_m @ R_local @ rest_m^T = q_world_delta
        # => R_local = rest_m^T @ parent_delta_w^T @ q_world_delta @ rest_m
        m_local = rest_m.transposed() @ parent_delta_w.transposed() @ q_world_delta.to_matrix() @ rest_m
    else:
        m_local = rest_m.transposed() @ q_world_delta.to_matrix() @ rest_m
    pb.rotation_mode = "QUATERNION"
    pb.rotation_quaternion = m_local.to_quaternion()


def q_euler_w(pitch_fwd_deg: float = 0.0, roll_deg: float = 0.0, yaw_deg: float = 0.0) -> Quaternion:
    """World-space rotation for Blender character facing -Y (Z up, +X left):
    - pitch_fwd_deg > 0: pitches torso/head FORWARD (bowing toward -Y) or swings downward limb BACKWARD (+Y).
      Wait: let's be crystal clear on right-hand rule around +X:
      Rotating (0, 0, +1) [up] by +theta around +X -> (0, -sin, cos) [FORWARD -Y]!
      Rotating (0, 0, -1) [down] by -theta around +X -> (0, -sin, -cos) [FORWARD -Y]!
    So:
      * For UPWARD bones (Spine/Head/Torso): +pitch_fwd_deg leans FORWARD toward -Y.
      * For DOWNWARD limbs (Arm/ForeArm/UpLeg/Leg): pass -swing_fwd_deg to swing limb FORWARD toward -Y!
    """
    return (
        Quaternion((0.0, 0.0, 1.0), math.radians(yaw_deg))
        @ Quaternion((0.0, -1.0, 0.0), math.radians(roll_deg))
        @ Quaternion((1.0, 0.0, 0.0), math.radians(pitch_fwd_deg))
    )


def set_arm_world(
    arm: bpy.types.Object,
    side: int,  # +1 = Left, -1 = Right
    drop_deg: float,
    swing_fwd_deg: float,
    splay_out_deg: float = 0.0,
    elbow_bend_deg: float = 20.0,
    wrist_ext_deg: float = 0.0,
) -> None:
    """Pose Left/Right arm cleanly in world space (canceling torso pitch so arms reach ground naturally)."""
    prefix = "mixamorig:Left" if side == 1 else "mixamorig:Right"
    # Upper arm rest points outward & down (~42° from vertical).
    # Lowering toward vertical = drop_deg around -Y (L: -drop, R: +drop).
    # Splaying outward slightly = -splay_out_deg.
    net_drop = drop_deg - splay_out_deg
    q_drop = Quaternion((0.0, -1.0, 0.0), math.radians(-side * net_drop))
    q_swing = Quaternion((1.0, 0.0, 0.0), math.radians(-swing_fwd_deg))
    q_upper_w = q_swing @ q_drop
    set_world_delta_quat(arm, f"{prefix}Arm", q_upper_w, keep_world_orientation=True)

    # Forearm bends forward (+elbow_bend_deg toward -Y) relative to upper arm!
    q_elbow_w = Quaternion((1.0, 0.0, 0.0), math.radians(-elbow_bend_deg))
    set_world_delta_quat(arm, f"{prefix}ForeArm", q_elbow_w, keep_world_orientation=False)

    # Optional wrist extension (flat palm/knuckles on ground during all-fours!)
    if abs(wrist_ext_deg) > 0.1:
        q_wrist_w = Quaternion((1.0, 0.0, 0.0), math.radians(wrist_ext_deg))
        set_world_delta_quat(arm, f"{prefix}Hand", q_wrist_w, keep_world_orientation=False)


def set_leg_world(
    arm: bpy.types.Object,
    side: int,  # +1 = Left, -1 = Right
    thigh_fwd_deg: float,
    knee_bend_deg: float,
    splay_out_deg: float = 6.0,
    ankle_flex_deg: float = 0.0,
) -> None:
    """Pose Left/Right leg cleanly in world space:
    - thigh_fwd_deg > 0 lifts thigh FORWARD (-Y)
    - knee_bend_deg > 0 bends shin BACKWARD (+Y) at knee
    """
    prefix = "mixamorig:Left" if side == 1 else "mixamorig:Right"
    q_splay = Quaternion((0.0, -1.0, 0.0), math.radians(side * splay_out_deg))
    q_thigh = Quaternion((1.0, 0.0, 0.0), math.radians(-thigh_fwd_deg)) @ q_splay
    set_world_delta_quat(arm, f"{prefix}UpLeg", q_thigh, keep_world_orientation=True)

    # Shin bends BACKWARD (+X positive rotation swings downward shin toward +Y)
    q_knee = Quaternion((1.0, 0.0, 0.0), math.radians(knee_bend_deg))
    set_world_delta_quat(arm, f"{prefix}Leg", q_knee, keep_world_orientation=False)

    if abs(ankle_flex_deg) > 0.1:
        q_ankle = Quaternion((1.0, 0.0, 0.0), math.radians(-ankle_flex_deg))
        set_world_delta_quat(arm, f"{prefix}Foot", q_ankle, keep_world_orientation=False)


def set_hips_offset(arm: bpy.types.Object, dx: float, dy: float, dz: float) -> None:
    """Translate Hips in world space (converted to Hips bone-local space)."""
    pb = arm.pose.bones["mixamorig:Hips"]
    rest_m = pb.bone.matrix_local.to_3x3()
    pb.location = rest_m.transposed() @ Vector((dx, dy, dz))


def pose_idle(arm: bpy.types.Object, phase: float) -> None:
    """Playful crouched monkey idle — relaxed knees, hanging arms, curious head glance."""
    breath = math.sin(phase)
    sway = math.sin(phase)
    look_yaw = 14.0 * math.sin(phase) + 5.0 * math.sin(2.0 * phase)
    look_tilt = 5.0 * math.cos(phase)

    # Slight playful primate crouch
    set_hips_offset(arm, 0.008 * sway, 0.0, -0.045 + 0.012 * breath)
    set_world_delta_quat(arm, "mixamorig:Hips", q_euler_w(pitch_fwd_deg=12.0, roll_deg=2.0 * sway, yaw_deg=3.0 * sway))
    set_world_delta_quat(arm, "mixamorig:Spine", q_euler_w(pitch_fwd_deg=7.0 + 1.5 * breath))
    set_world_delta_quat(arm, "mixamorig:Spine1", q_euler_w(pitch_fwd_deg=6.0 + 1.5 * breath))
    set_world_delta_quat(arm, "mixamorig:Spine2", q_euler_w(pitch_fwd_deg=4.0))
    # Keep head alert and looking curiously around
    set_world_delta_quat(
        arm, "mixamorig:Head",
        q_euler_w(pitch_fwd_deg=-4.0 + 2.5 * breath, roll_deg=look_tilt, yaw_deg=look_yaw),
        keep_world_orientation=True,
    )

    # Arms relaxed down and slightly forward with monkey-like bent elbows
    set_arm_world(arm, +1, drop_deg=36.0, swing_fwd_deg=12.0 + 3.0 * sway, splay_out_deg=5.0, elbow_bend_deg=26.0 + 3.0 * breath)
    set_arm_world(arm, -1, drop_deg=36.0, swing_fwd_deg=12.0 - 3.0 * sway, splay_out_deg=5.0, elbow_bend_deg=26.0 + 3.0 * breath)

    # Knees slightly bent in ready primate stance
    set_leg_world(arm, +1, thigh_fwd_deg=22.0, knee_bend_deg=36.0, splay_out_deg=8.0, ankle_flex_deg=14.0)
    set_leg_world(arm, -1, thigh_fwd_deg=22.0, knee_bend_deg=36.0, splay_out_deg=8.0, ankle_flex_deg=14.0)


def pose_walk_all_fours(arm: bpy.types.Object, phase: float) -> None:
    """Authentic all-fours monkey knuckle-walk (diagonal quadruped stride + primate swagger)."""
    s = math.sin(phase)
    c = math.cos(phase)
    bob = abs(math.sin(phase))  # 2 bounces per cycle (each step)
    s_double = math.sin(2.0 * phase)

    # Lower hips into quadrupedal stance and pitch torso forward ~56°
    set_hips_offset(arm, 0.018 * s, 0.0, -0.120 + 0.020 * bob)
    set_world_delta_quat(
        arm, "mixamorig:Hips",
        q_euler_w(pitch_fwd_deg=26.0 + 3.0 * s_double, roll_deg=5.5 * s, yaw_deg=-7.0 * s),
    )
    set_world_delta_quat(arm, "mixamorig:Spine", q_euler_w(pitch_fwd_deg=15.0, yaw_deg=4.0 * s))
    set_world_delta_quat(arm, "mixamorig:Spine1", q_euler_w(pitch_fwd_deg=13.0, yaw_deg=5.0 * s))
    set_world_delta_quat(arm, "mixamorig:Spine2", q_euler_w(pitch_fwd_deg=8.0, yaw_deg=4.0 * s))
    # Head stays level and looking straight forward along path
    set_world_delta_quat(
        arm, "mixamorig:Head",
        q_euler_w(pitch_fwd_deg=10.0 + 2.5 * bob, roll_deg=-2.5 * s, yaw_deg=2.0 * s),
        keep_world_orientation=True,
    )

    # Diagonal primate gait: LeftArm moves with RightLeg, RightArm with LeftLeg!
    # Arms reach down-forward to touch ground, push back, lift slightly on forward swing.
    l_arm_swing = 6.0 + 26.0 * (-s)   # swings from -20° (push back) to +32° (reach forward)
    r_arm_swing = 6.0 + 26.0 * (+s)
    l_elbow = 14.0 + 18.0 * max(0.0, -c)  # bends on forward lift/swing-through, straighter on ground support
    r_elbow = 14.0 + 18.0 * max(0.0, +c)
    set_arm_world(arm, +1, drop_deg=46.0, swing_fwd_deg=l_arm_swing, splay_out_deg=4.0, elbow_bend_deg=l_elbow, wrist_ext_deg=35.0)
    set_arm_world(arm, -1, drop_deg=46.0, swing_fwd_deg=r_arm_swing, splay_out_deg=4.0, elbow_bend_deg=r_elbow, wrist_ext_deg=35.0)

    # Hind legs tucked in primate crouch-walk: thigh cycles forward/back with strong knee flex
    l_thigh = 28.0 + 26.0 * (+s)
    r_thigh = 28.0 + 26.0 * (-s)
    l_knee = 44.0 + 28.0 * max(0.0, +c)
    r_knee = 44.0 + 28.0 * max(0.0, -c)
    set_leg_world(arm, +1, thigh_fwd_deg=l_thigh, knee_bend_deg=l_knee, splay_out_deg=11.0, ankle_flex_deg=18.0)
    set_leg_world(arm, -1, thigh_fwd_deg=r_thigh, knee_bend_deg=r_knee, splay_out_deg=11.0, ankle_flex_deg=18.0)


def pose_run_angled_bound(arm: bpy.types.Object, phase: float) -> None:
    """Signature angled all-fours monkey bound/gallop!

    Real monkeys & chimps bound on all fours with a characteristic ~13° angled torso yaw
    (crab-like asymmetric gallop): front arms reach forward nearly together (slightly staggered
    by 0.55 rad) to catch the ground, while hind legs tuck tightly underneath and launch!
    """
    # Bounding spine extension/flexion wave
    bound = math.sin(phase)        # +1 = airborne/extended reach, -1 = tucked/gathered
    push = math.cos(phase)         # +1 = front catch, -1 = hind push-off

    # Characteristic playful angled primate lope (~13° yaw offset!)
    lope_yaw = 13.0 + 4.5 * push

    # Hips bounce up on launch, dip low on all-fours gather
    hip_z = -0.132 + 0.052 * (0.5 + 0.5 * bound)
    hip_y = -0.025 * push
    set_hips_offset(arm, 0.014 * push, hip_y, hip_z)

    # Spine flexes and extends dynamically with the bound!
    spine_flex = 8.0 * (-bound)  # arches slightly when tucked, flattens when extended
    set_world_delta_quat(
        arm, "mixamorig:Hips",
        q_euler_w(pitch_fwd_deg=32.0 + spine_flex, roll_deg=4.5 * push, yaw_deg=lope_yaw),
    )
    set_world_delta_quat(arm, "mixamorig:Spine", q_euler_w(pitch_fwd_deg=15.0 + 0.5 * spine_flex))
    set_world_delta_quat(arm, "mixamorig:Spine1", q_euler_w(pitch_fwd_deg=13.0 + 0.4 * spine_flex))
    set_world_delta_quat(arm, "mixamorig:Spine2", q_euler_w(pitch_fwd_deg=8.0, yaw_deg=-4.0))
    # Head stays aimed straight ahead (-Y) despite the 13° angled torso!
    set_world_delta_quat(
        arm, "mixamorig:Head",
        q_euler_w(pitch_fwd_deg=10.0 + 3.0 * (-bound), roll_deg=-3.0 * push, yaw_deg=-3.0),
        keep_world_orientation=True,
    )

    # Asymmetric front arms (staggered by 0.55 rad like a real primate gallop!)
    p_la = phase + 0.28
    p_ra = phase - 0.28
    l_arm_swing = 16.0 + 38.0 * math.sin(p_la)   # reaches way forward (+54°) then pushes back (-22°)
    r_arm_swing = 16.0 + 38.0 * math.sin(p_ra)
    l_elbow = 20.0 + 28.0 * max(0.0, -math.cos(p_la))
    r_elbow = 20.0 + 28.0 * max(0.0, -math.cos(p_ra))
    set_arm_world(arm, +1, drop_deg=44.0, swing_fwd_deg=l_arm_swing, splay_out_deg=7.0, elbow_bend_deg=l_elbow, wrist_ext_deg=40.0)
    set_arm_world(arm, -1, drop_deg=44.0, swing_fwd_deg=r_arm_swing, splay_out_deg=7.0, elbow_bend_deg=r_elbow, wrist_ext_deg=40.0)

    # Asymmetric hind legs (opposite phase to front arms: tuck forward when front arms push back!)
    p_ll = phase + math.pi + 0.22
    p_rl = phase + math.pi - 0.22
    l_thigh = 28.0 + 38.0 * math.sin(p_ll)   # tucks up to +66°, kicks back to -10°
    r_thigh = 28.0 + 38.0 * math.sin(p_rl)
    l_knee = 32.0 + 48.0 * max(0.0, math.sin(p_ll + 0.4))
    r_knee = 32.0 + 48.0 * max(0.0, math.sin(p_rl + 0.4))
    set_leg_world(arm, +1, thigh_fwd_deg=l_thigh, knee_bend_deg=l_knee, splay_out_deg=14.0, ankle_flex_deg=22.0)
    set_leg_world(arm, -1, thigh_fwd_deg=r_thigh, knee_bend_deg=r_knee, splay_out_deg=14.0, ankle_flex_deg=22.0)


def pose_action_banana_toss(arm: bpy.types.Object, phase: float) -> None:
    """Playful Banana-Peel Toss & Mini-Hop (seamless periodic cycle)."""
    # Smooth periodic envelope using sin/cos harmonics so frame 1 == frame end in pos & vel
    hop = max(0.0, math.sin(phase - 0.4)) ** 1.6
    toss = math.sin(phase)          # winds up right arm, flings forward
    crouch = max(0.0, -math.sin(phase))

    set_hips_offset(arm, 0.0, 0.0, -0.055 - 0.045 * crouch + 0.11 * hop)
    set_world_delta_quat(
        arm, "mixamorig:Hips",
        q_euler_w(pitch_fwd_deg=14.0 + 14.0 * crouch - 10.0 * hop, roll_deg=-6.0 * toss, yaw_deg=18.0 * toss),
    )
    set_world_delta_quat(arm, "mixamorig:Spine", q_euler_w(pitch_fwd_deg=6.0 + 6.0 * crouch, yaw_deg=8.0 * toss))
    set_world_delta_quat(arm, "mixamorig:Spine1", q_euler_w(pitch_fwd_deg=5.0, yaw_deg=8.0 * toss))
    set_world_delta_quat(arm, "mixamorig:Spine2", q_euler_w(pitch_fwd_deg=4.0))
    set_world_delta_quat(
        arm, "mixamorig:Head",
        q_euler_w(pitch_fwd_deg=-8.0 * hop, roll_deg=7.0 * toss, yaw_deg=-10.0 * toss),
        keep_world_orientation=True,
    )

    # Right arm winds back then flings banana forward/upward; left arm balances playfully out
    r_swing = 35.0 + 75.0 * toss
    r_drop = 22.0 - 14.0 * hop
    l_swing = 15.0 - 25.0 * toss
    set_arm_world(arm, -1, drop_deg=r_drop, swing_fwd_deg=r_swing, splay_out_deg=16.0, elbow_bend_deg=35.0 - 15.0 * max(0.0, toss))
    set_arm_world(arm, +1, drop_deg=26.0, swing_fwd_deg=l_swing, splay_out_deg=18.0, elbow_bend_deg=42.0)

    # Legs crouch before hop, tuck mid-air!
    knee_tuck = 38.0 + 30.0 * crouch + 35.0 * hop
    thigh_lift = 24.0 + 18.0 * crouch + 24.0 * hop
    set_leg_world(arm, +1, thigh_fwd_deg=thigh_lift, knee_bend_deg=knee_tuck, splay_out_deg=12.0, ankle_flex_deg=15.0)
    set_leg_world(arm, -1, thigh_fwd_deg=thigh_lift, knee_bend_deg=knee_tuck, splay_out_deg=12.0, ankle_flex_deg=15.0)


def build_seamless_clip(arm: bpy.types.Object, clip_name: str, num_frames: int, pose_fn) -> None:
    """Bake EVERY frame (1..num_frames+1) with LINEAR interpolation -> 100% seamless loop!"""
    action = bpy.data.actions.new(name=clip_name)
    if not arm.animation_data:
        arm.animation_data_create()
    arm.animation_data.action = action

    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")

    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"

    # Sample every single frame so frame (num_frames + 1) matches frame 1 identically!
    for f in range(1, num_frames + 2):
        phase = ((f - 1) / num_frames) * math.tau
        for pb in arm.pose.bones:
            pb.location = (0.0, 0.0, 0.0)
            pb.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))
            pb.scale = (1.0, 1.0, 1.0)
        pose_fn(arm, phase)
        for pb in arm.pose.bones:
            pb.keyframe_insert(data_path="location", frame=f)
            pb.keyframe_insert(data_path="rotation_quaternion", frame=f)

    # Set ALL keyframe interpolations to LINEAR (eliminates Blender's Bezier loop-wrap pause!)
    for fc in action.fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = "LINEAR"

    bpy.ops.object.mode_set(mode="OBJECT")
    track = arm.animation_data.nla_tracks.new()
    track.name = clip_name
    strip = track.strips.new(clip_name, 1, action)
    strip.action_frame_start = 1
    strip.action_frame_end = num_frames + 1
    arm.animation_data.action = None


def run_geometric_qa(arm: bpy.types.Object, mesh: bpy.types.Object, clip_specs) -> bool:
    """0-token Automated Geometric QA:
    1) Loop pose delta (frame 1 vs frame end)
    2) Loop velocity delta (frame 1->2 vs frame end-1->end)
    3) Edge-length strain across all frames (catches tearing/detaching artifacts)
    """
    scene = bpy.context.scene
    depsgraph = bpy.context.evaluated_depsgraph_get()

    # Rest edge lengths
    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    rest_verts = np.array([v.co[:] for v in mesh.data.vertices], dtype=np.float32)
    edges = np.array([[e.vertices[0], e.vertices[1]] for e in mesh.data.edges], dtype=np.int32)
    rest_lens = np.linalg.norm(rest_verts[edges[:, 1]] - rest_verts[edges[:, 0]], axis=1)
    valid_e = rest_lens > 1e-4

    arm.data.pose_position = "POSE"
    all_ok = True
    print("\n=== AUTOMATED GEOMETRIC QA (MONKEY) ===")
    for cname, nframes in clip_specs:
        for t in arm.animation_data.nla_tracks:
            t.mute = (t.name != cname)

        def eval_verts(frame):
            scene.frame_set(frame)
            depsgraph.update()
            ev_obj = mesh.evaluated_get(depsgraph)
            ev_mesh = ev_obj.to_mesh()
            arr = np.array([v.co[:] for v in ev_mesh.vertices], dtype=np.float32)
            ev_obj.to_mesh_clear()
            return arr

        v1 = eval_verts(1)
        v2 = eval_verts(2)
        v_prev = eval_verts(nframes)
        v_end = eval_verts(nframes + 1)

        pose_err = float(np.max(np.linalg.norm(v_end - v1, axis=1)))
        vel1 = v2 - v1
        vel_end = v_end - v_prev
        vel_err = float(np.max(np.linalg.norm(vel_end - vel1, axis=1)))
        vel_mag = float(np.max(np.linalg.norm(vel1, axis=1))) + 1e-6

        # Sample strain across 8 evenly spaced frames
        p99_strains = []
        max_strains = []
        for f in range(1, nframes + 1, max(1, nframes // 8)):
            vf = eval_verts(f)
            lens = np.linalg.norm(vf[edges[valid_e, 1]] - vf[edges[valid_e, 0]], axis=1)
            ratio = np.abs(lens / rest_lens[valid_e] - 1.0)
            p99_strains.append(float(np.percentile(ratio, 99)))
            max_strains.append(float(np.max(ratio)))

        p99 = max(p99_strains)
        mx = max(max_strains)
        ok = (pose_err < 0.002) and (p99 < 0.25)
        all_ok = all_ok and ok
        status = "PASS" if ok else "WARN"
        print(
            f"  [{status}] {cname:8s} ({nframes:2d}f): loop_pose_err={pose_err:.5f}, "
            f"loop_vel_ratio={vel_err/vel_mag:.2f}, p99_strain={p99*100:.1f}%, max_strain={mx*100:.1f}%"
        )
    return all_ok


def render_8panel_qa_sheet(arm: bpy.types.Object, out_path: pathlib.Path) -> None:
    """Render 1 compact 8-panel QA Contact Sheet (1600x900):
    Top row:    4-phase side filmstrip of Run (0%, 25%, 50%, 75%)
    Bottom row: Walk 3/4, Run 3/4 Front (angled lope), Idle Front, Action Peak
    """
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 10
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 400
    scene.render.resolution_y = 450
    scene.view_settings.view_transform = "AgX"

    world = bpy.data.worlds.new("W")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.93, 0.90, 0.85, 1.0)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.88

    # Subtle ground plane shadow catcher reference (thin disc at Z=0) so foot/hand height is crystal clear!
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=0.85, depth=0.01, location=(0, 0, -0.005))
    floor = bpy.context.active_object
    fmat = bpy.data.materials.new("Floor")
    fmat.use_nodes = True
    fmat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.78, 0.74, 0.66, 1.0)
    fmat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.9
    floor.data.materials.append(fmat)

    for lname, loc, rot_deg, energy in [
        ("Key", (-1.5, -2.0, 2.5), (55, 0, -32), 200),
        ("Fill", (1.8, -1.4, 1.5), (70, 0, 38), 110),
        ("Rim", (0.0, 2.0, 2.0), (120, 0, 0), 130),
    ]:
        ld = bpy.data.lights.new(lname, type="AREA")
        ld.energy = energy
        ld.size = 2.2
        lo = bpy.data.objects.new(lname, ld)
        lo.location = loc
        lo.rotation_euler = tuple(math.radians(a) for a in rot_deg)
        scene.collection.objects.link(lo)

    cd = bpy.data.cameras.new("Cam")
    cd.lens = 50
    cam = bpy.data.objects.new("Cam", cd)
    scene.collection.objects.link(cam)
    scene.camera = cam

    target = Vector((0.0, -0.05, 0.42))
    shots = [
        ("run_0",  "Run",    1,  Vector((1.95, -0.10, 0.46)), "1. Run Side 0%"),
        ("run_25", "Run",    7,  Vector((1.95, -0.10, 0.46)), "2. Run Side 25%"),
        ("run_50", "Run",    13, Vector((1.95, -0.10, 0.46)), "3. Run Side 50%"),
        ("run_75", "Run",    19, Vector((1.95, -0.10, 0.46)), "4. Run Side 75%"),
        ("walk34", "Walk",   9,  Vector((-1.35, -1.45, 0.62)), "5. Walk All-4s 3/4"),
        ("run34",  "Run",    7,  Vector((-1.15, -1.55, 0.58)), "6. Run Angled Lope"),
        ("idle",   "Idle",   13, Vector((0.0, -1.85, 0.52)),  "7. Idle Crouch"),
        ("action", "Action", 10, Vector((-0.95, -1.65, 0.65)), "8. Action Toss"),
    ]

    for sname, clip, frame, cpos, _ in shots:
        for t in arm.animation_data.nla_tracks:
            t.mute = (t.name != clip)
        scene.frame_set(frame)
        cam.location = cpos
        cam.rotation_euler = (target - cpos).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str(SCRATCH / f"qa_m_{sname}.png")
        bpy.ops.render.render(write_still=True)

    # Remove helper floor before export (if called before export)
    bpy.data.objects.remove(floor, do_unlink=True)

    from PIL import Image, ImageDraw
    grid = Image.new("RGB", (1612, 908), (45, 45, 50))
    draw = ImageDraw.Draw(grid)
    for idx, (sname, _, _, _, lbl) in enumerate(shots):
        col = idx % 4
        row = idx // 4
        gx = col * 404
        gy = row * 454
        im = Image.open(SCRATCH / f"qa_m_{sname}.png").convert("RGB")
        grid.paste(im, (gx, gy))
        draw.rectangle([gx + 6, gy + 6, gx + 195, gy + 30], fill=(24, 24, 28))
        draw.text((gx + 14, gy + 12), lbl, fill=(248, 242, 220))
    grid.save(out_path)
    print("Saved 8-panel QA Contact Sheet:", out_path)


def main() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(IN_GLB))

    arm = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
    mesh = max([o for o in bpy.data.objects if o.type == "MESH"], key=lambda o: len(o.data.vertices))
    # Remove any helper icosphere objects imported by Blender glTF
    for o in list(bpy.data.objects):
        if o not in (arm, mesh):
            bpy.data.objects.remove(o, do_unlink=True)

    # Clear Meshy's human Walk action & NLA tracks
    if arm.animation_data:
        arm.animation_data.action = None
        for t in list(arm.animation_data.nla_tracks):
            arm.animation_data.nla_tracks.remove(t)
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)

    # Set clean 24fps scene
    bpy.context.scene.render.fps = 24

    # Build 4 species-authentic seamless clips directly on Meshy's 30-bone Mixamo skeleton!
    clip_specs = [
        ("Idle",   48, pose_idle),
        ("Walk",   32, pose_walk_all_fours),
        ("Run",    24, pose_run_angled_bound),
        ("Action", 36, pose_action_banana_toss),
    ]
    for cname, nframes, fn in clip_specs:
        build_seamless_clip(arm, cname, nframes, fn)

    # Run 0-token Geometric QA
    run_geometric_qa(arm, mesh, [(c, n) for c, n, _ in clip_specs])

    # Export GLB (all NLA tracks unmuted)
    for t in arm.animation_data.nla_tracks:
        t.mute = False
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    mesh.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.export_scene.gltf(
        filepath=str(OUT_GLB),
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
    print(f"Exported {OUT_GLB.name} ({OUT_GLB.stat().st_size / 1024:.1f} KB)")

    # Render 8-panel QA Contact Sheet
    render_8panel_qa_sheet(arm, ART_DIR / "qa_monkey_allfours_8panel.png")


if __name__ == "__main__":
    main()
