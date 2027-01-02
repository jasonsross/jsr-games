"""The monkey's walk and run on all fours, and the bones for his tail.

Distances are in model heights (he is 1.0 tall at rest, 1.28 m in the game).
"""

import math

import bpy
import numpy as np
from mathutils import Matrix, Vector

from limb_ik import Pose, blend, frame, step, turn

GAME_HEIGHT = 1.28
WALK = dict(seconds=34 / 60, duty=0.62, speed=1.1 / GAME_HEIGHT)
RUN = dict(seconds=25 / 60, duty=0.235, speed=4.4 / GAME_HEIGHT)

M = "mixamorig:"
FORWARD = Vector((0, -1, 0))
# Left hand at rest: which way the fingers point, and which way the palm faces.
FINGERS = Vector((0.473, -0.119, -0.873))
PALM = Vector((-0.706, 0.542, -0.457))

TAIL = [Vector(p) for p in (
    (0.0, 0.070, 0.265), (0.012, 0.142, 0.140), (0.070, 0.180, 0.075),
    (0.190, 0.225, 0.028), (0.285, 0.240, 0.070), (0.285, 0.250, 0.130), (0.246, 0.255, 0.170),
)]


def add_tail(arm, mesh):
    """Meshy tied the tail to the left shin. Give it six bones of its own, hung from the hips."""
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    parent = arm.data.edit_bones[M + "Hips"]
    for i in range(6):
        b = arm.data.edit_bones.new(f"Tail{i + 1}")
        b.head, b.tail, b.parent = TAIL[i], TAIL[i + 1], parent
        parent = b
    bpy.ops.object.mode_set(mode="OBJECT")

    pts = np.array(TAIL)
    seg = pts[1:] - pts[:-1]
    names = {g.index: g.name for g in mesh.vertex_groups}
    groups = [mesh.vertex_groups[M + "Hips"]] + [mesh.vertex_groups.new(name=f"Tail{i + 1}") for i in range(6)]
    shin_a, shin_b = (np.array(arm.data.bones[M + n].head_local) for n in ("LeftLeg", "LeftFoot"))
    moved = 0
    for v in mesh.data.vertices:
        co = np.array(v.co)
        t = np.clip(((co - pts[:-1]) * seg).sum(1) / (seg * seg).sum(1), 0, 1)
        gap = np.linalg.norm(co - (pts[:-1] + t[:, None] * seg), axis=1)
        i = int(gap.argmin())
        main = names[max(v.groups, key=lambda g: g.weight).group]
        ts = np.clip((co - shin_a) @ (shin_b - shin_a) / ((shin_b - shin_a) ** 2).sum(), 0, 1)
        off_shin = np.linalg.norm(co - (shin_a + ts * (shin_b - shin_a)))
        if not ((main == M + "LeftLeg" and off_shin > 0.1) or (co[1] > 0.094 and co[2] < 0.262)):
            # The rump around the root was half tied to the thighs; let it follow the hips.
            t = (np.linalg.norm(co - (0.0, 0.08, 0.235)) - 0.05) / 0.09
            if t < 1:
                t = max(0.0, t) ** 2 * (3 - 2 * max(0.0, t))
                old = [(g.group, g.weight) for g in v.groups]
                total = sum(w for _, w in old)
                for i, w in old:
                    mesh.vertex_groups[i].add([v.index], w / total * t, "REPLACE")
                groups[0].add([v.index], 1 - t, "ADD")
            continue
        along = i + float(t[i])  # 0 at the root, 6 at the tip
        if along < 0.5:  # root eases into the body
            w = {0: 1 - 2 * along, 1: 2 * along}
        else:
            x = min(max(along + 0.5, 1.0), 6.0)
            lo = min(int(x), 5)
            w = {lo: 1 - (x - lo), lo + 1: x - lo}
        for g in list(v.groups):
            mesh.vertex_groups[g.group].remove([v.index])
        for k, val in w.items():
            if val > 0.001:
                groups[k].add([v.index], val, "REPLACE")
        moved += 1
    print(f"tail: {moved} points moved off the left shin")


def free_face(mesh):
    """Meshy tied the lower face partly to the neck and shoulders, which dragged his smile into a frown."""
    head = mesh.vertex_groups[M + "Head"]
    names = {g.index: g.name for g in mesh.vertex_groups}
    for v in mesh.data.vertices:
        main = names[max(v.groups, key=lambda g: g.weight).group]
        in_front = v.co.y < -0.12 and v.co.z > 0.6
        if main not in (M + "Head", "headfront") and not in_front:
            continue
        neck = 0.0
        if not in_front and v.co.z < 0.68:  # the back of the neck still bends
            neck = min(0.5, sum(g.weight for g in v.groups if names[g.group] == M + "Neck"))
        for g in list(v.groups):
            mesh.vertex_groups[g.group].remove([v.index])
        head.add([v.index], 1 - neck, "REPLACE")
        if neck:
            mesh.vertex_groups[M + "Neck"].add([v.index], neck, "REPLACE")


def rest_contacts(mesh):
    """How high the wrist sits when the palm is flat, measured on the model."""
    group = {g.index: g.name for g in mesh.vertex_groups}
    pts = [v.co for v in mesh.data.vertices
           if group[max(v.groups, key=lambda g: g.weight).group] == M + "LeftHand"]
    return pts


class Monkey:
    def __init__(self, arm, mesh):
        self.p = Pose(arm)
        self.hand = rest_contacts(mesh)
        wrist = self.p.head[M + "LeftHand"]
        flat = self.hand_turn(1, 0, 0)
        self.wrist_z = -min((flat @ (v - wrist)).z for v in self.hand)
        self.tips = max((flat @ (v - wrist)).dot(FORWARD) for v in self.hand) * 0.85

    def hand_turn(self, side, pitch, yaw) -> Matrix:
        """Palm down, fingers forward; then heel of the hand lifted by `pitch`."""
        f, n = FINGERS.copy(), PALM.copy()
        if side < 0:
            f.x, n.x = -f.x, -n.x
        flat = frame(FORWARD, Vector((0, 0, -1))) @ frame(f, n).transposed()
        return turn(yaw=side * yaw) @ turn(pitch=pitch) @ flat

    def torso(self, hips, pitch, bend=0.0, roll=0.0, yaw=0.0, head=8.0, head_roll=0.0, drop=0.0):
        """`pitch` tips the back forward, `bend` curls it, `head` is where the face points."""
        p = self.p
        p.root_offset = Vector(hips) - p.head[M + "Hips"]
        for name, k in (("Hips", -0.5), ("Spine", -0.15), ("Spine1", 0.2), ("Spine2", 0.5)):
            p.delta[M + name] = turn(pitch + bend * k, roll * (0.5 - k), yaw * (0.5 - k))
        chest = p.delta[M + "Spine2"]
        look = turn(head, head_roll, 0)
        p.delta[M + "Neck"] = blend(chest, look, 0.5)
        p.delta[M + "Head"] = look
        # Shoulders slide down and forward so the short arms reach the ground.
        for side, s in ((1, "Left"), (-1, "Right")):
            p.delta[M + s + "Shoulder"] = chest @ turn(yaw=-side * drop)

    def under(self, side):
        """Where the ground is directly below a shoulder, ignoring the body's sway."""
        return self.p.pos(M + ("Left" if side > 0 else "Right") + "Arm").y

    def arm(self, side, y, z, pitch, x, yaw=10, elbow_out=0.35):
        """`y`,`z` are where the fingertips are; the wrist lifts over them by `pitch`."""
        p, s = self.p, "Left" if side > 0 else "Right"
        back = turn(yaw=side * yaw) @ turn(pitch=pitch) @ Vector((0, self.tips, self.wrist_z))
        wrist = Vector((side * x, y - self.tips, 0)) + back
        flat = self.hand_turn(1, pitch, 0)
        wrist.z = z - min((flat @ (v - p.head[M + "LeftHand"])).z for v in self.hand)
        p.reach(M + s + "Arm", M + s + "ForeArm", M + s + "Hand", wrist, Vector((side * elbow_out, 1, 0.1)))
        p.delta[M + s + "Hand"] = self.hand_turn(side, pitch, yaw)

    def leg(self, side, y, z, pitch, x, yaw=0, knee_out=0.45):
        """`y`,`z` are where the ball of the foot is; the heel lifts over it by `pitch`."""
        p, s = self.p, "Left" if side > 0 else "Right"
        ball, ankle = p.head[M + s + "ToeBase"], p.head[M + s + "Foot"]
        flat = turn(yaw=side * yaw)
        foot = flat @ turn(pitch=pitch)
        target = Vector((side * x, y, z + ball.z)) + foot @ (ankle - ball)
        p.reach(M + s + "UpLeg", M + s + "Leg", M + s + "Foot", target, Vector((side * knee_out, -1, 0.15)))
        p.delta[M + s + "Foot"] = foot
        p.delta[M + s + "ToeBase"] = flat @ turn(pitch=pitch * 0.15)

    def tail(self, lift, sway, curl=0.0, lag=0.0, wave=0.0, phase=0.0):
        """`lift` raises the root; each bone follows a little later than the one before."""
        d = self.p.delta[M + "Hips"]
        for i in range(6):
            t = phase - lag * i
            k = 1.0 if i == 0 else 0.35
            d = turn(pitch=lift * (0.0, 0.5, 0.3, 0.2, 0.0, 0.0)[i] + wave * k * math.sin(t) + curl * (i > 0),
                     yaw=sway * k * math.cos(t)) @ d
            self.p.delta[f"Tail{i + 1}"] = d


def walk(k: Monkey, t: float):
    """Four-beat walk: each hind foot is followed by the hand on the other side."""
    sweep = WALK["speed"] * WALK["seconds"] * WALK["duty"]
    a = math.tau * t
    sway = math.sin(a - 0.6)
    bob = math.cos(2 * a - 0.9)
    k.torso((0.016 * sway, 0.12, 0.255 + 0.007 * bob), pitch=74 + 1.5 * bob, bend=14, roll=-5 * sway,
            yaw=6 * math.cos(a), head=9 + 2 * bob, head_roll=2.5 * sway, drop=38)
    for side, at in ((1, 0.0), (-1, 0.5)):
        y, z, st, sw = step(t - at, WALK["duty"], sweep, 0.055)
        k.leg(side, 0.045 - y, z, heel(st, sw, 0.6, 38), 0.105, yaw=0)
    for side, at in ((-1, 0.25), (1, 0.75)):
        y, z, st, sw = step(t - at, WALK["duty"], sweep, 0.06)
        k.arm(side, k.under(side) + 0.005 - y, z, heel(st, sw, 0.45, 50), 0.115)
    k.tail(lift=40, sway=9, curl=4, lag=0.5, wave=3, phase=a)


def run(k: Monkey, t: float):
    """Bounding gallop: hind feet push together, he stretches out, the hands land, he gathers up."""
    duty = RUN["duty"]
    sweep = RUN["speed"] * RUN["seconds"] * duty
    a = math.tau * t
    stretch = math.cos(a - math.tau * 0.34)      # +1 long and flat, -1 curled up
    air = 0.5 - 0.5 * math.cos(2 * (a - math.tau * 0.12))
    rock = math.cos(a - math.tau * 0.27)         # +1 chest high after the push, -1 chest low on the hands
    k.torso((0, 0.12 - 0.02 * stretch, 0.25 + 0.062 * air + 0.004 * rock), pitch=72 - 14 * rock, bend=20 - 26 * stretch,
            roll=2.5 * math.sin(a), yaw=5, head=7 - 3 * rock, drop=38)
    for side, at in ((1, 0.0), (-1, 0.05)):
        y, z, st, sw = step(t - at, duty, sweep, 0.11, retract=0.12)
        k.leg(side, 0.03 - y, z, heel(st, sw, 0.35, 55), 0.10)
    for side, at in ((-1, 0.46), (1, 0.55)):
        y, z, st, sw = step(t - at, duty, sweep, 0.13, retract=0.12)
        k.arm(side, k.under(side) + 0.005 - y, z, heel(st, sw, 0.3, 60), 0.10)
    k.tail(lift=36, sway=3, curl=3, lag=0.55, wave=11, phase=a)


def heel(stance, swing, starts, most):
    """Heel stays down, peels up before leaving the ground, and is flat again to land."""
    ease = lambda x: x * x * (3 - 2 * x)
    if swing is None:
        return most * ease(max(0.0, (stance - starts) / (1 - starts))) * 0.75
    if swing < 0.25:
        return most * (0.75 + 0.25 * ease(swing / 0.25))
    return most * (1 - ease((swing - 0.25) / 0.75))


def bake(arm, mesh, name, gait, spec, fps):
    """Key every frame of one cycle; the last frame repeats the first, so it loops cleanly."""
    monkey = Monkey(arm, mesh)
    arm.animation_data_create()
    action = arm.animation_data.action = bpy.data.actions.new(name)
    frames = round(spec["seconds"] * fps)
    for f in range(frames + 1):
        monkey.p.clear()
        gait(monkey, (f % frames) / frames)
        monkey.p.key(f + 1)
    return action, frames
