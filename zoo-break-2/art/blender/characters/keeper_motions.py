"""The keeper's net and all his motions.

Distances are in model heights (1.0 = 2.1 m in the game). He faces -Y, Z is up.
The net is part of the model: bone `Net` sits in his right hand and `NetHead` is the hoop.

The body is posed first. Then `solve_arms` works out both arms for the whole motion at once:
each hand closes around the pole, and the elbow and wrist take the easiest angles that reach.

The game relies on NET below: at the end of Net Swing, and all through Hold Net, the near rim
of the hoop is on the ground NET["rim_ahead"] in front of him.
"""

import math

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

from keeper_hands import FINGERS, POLE
from limb_ik import Pose, blend, frame, turn

M = "mixamorig:"
FPS = 30  # the same as Meshy's clips
NET = dict(pole=0.57, butt=0.13, hoop=0.17, bag=0.31, rim_ahead=0.555, big=1.7)

GRIP_REST = Vector((-0.31, -0.03, 0.39))  # where the net is built; it is slid into his hand in every motion
REST_WAY, REST_UP = Vector((0, -1, 0)), Vector((0, 0, 1))  # the net lies flat at rest


# ---------------------------------------------------------------- the net itself

def add_net(arm):
    """Build the net and hang it from the right hand. Coloured per point, so it needs no texture."""
    tip = GRIP_REST + REST_WAY * NET["pole"]
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    parent = arm.data.edit_bones[M + "RightHand"]
    for name, head, tail in (("Net", GRIP_REST, tip), ("NetHead", tip, tip + REST_WAY * NET["hoop"])):
        b = arm.data.edit_bones.new(name)
        b.head, b.tail, b.parent = head, tail, parent
        parent = b
    bpy.ops.object.mode_set(mode="OBJECT")

    verts, faces, colours, owner = [], [], [], []

    def tube(points, radius, sides, colour, bone, closed=False):
        start, n = len(verts), len(points)
        for i, p in enumerate(points):
            ahead = points[(i + 1) % n] if closed or i < n - 1 else p
            behind = points[i - 1] if closed or i > 0 else p
            way = (ahead - behind).normalized()
            side = way.cross(Vector((0.31, 0.17, 0.93))).normalized()
            over = side.cross(way)
            r = radius[i] if isinstance(radius, (list, tuple)) else radius
            for s in range(sides):
                a = math.tau * s / sides
                verts.append(p + side * math.cos(a) * r + over * math.sin(a) * r)
                colours.append(colour)
                owner.append(bone)
        for i in range(n if closed else n - 1):
            j = (i + 1) % n
            for s in range(sides):
                t = (s + 1) % sides
                faces.append((start + i * sides + s, start + i * sides + t, start + j * sides + t, start + j * sides + s))
        if not closed:
            faces.append(tuple(start + s for s in reversed(range(sides))))
            faces.append(tuple(start + (n - 1) * sides + s for s in range(sides)))

    wood, grip, brass, rope = (0.30, 0.13, 0.045), (0.12, 0.055, 0.03), (0.72, 0.45, 0.10), (0.86, 0.80, 0.66)
    along = lambda d: GRIP_REST + REST_WAY * d
    tube([along(-NET["butt"]), along(NET["pole"] - 0.02)], POLE, 8, wood, "Net")
    tube([along(-NET["butt"] - 0.004), along(-NET["butt"] + 0.05)], 0.0115, 8, grip, "Net")
    tube([along(NET["pole"] - 0.045), along(NET["pole"] + 0.004)], 0.0140, 8, brass, "Net")
    centre, R, bag = along(NET["pole"] + NET["hoop"]), NET["hoop"], NET["bag"]
    ring = lambda r, z, n: [centre + Vector((math.sin(math.tau * i / n) * r, -math.cos(math.tau * i / n) * r, z)) for i in range(n)]
    tube(ring(R, 0, 24), 0.0125, 6, wood, "NetHead", closed=True)
    levels = [(math.cos(a) ** 0.75, math.sin(a)) for a in (math.radians(d) for d in (0, 20, 40, 58, 74))]
    for r, z in levels[1:]:
        tube(ring(R * r, bag * z, 14), 0.0036, 3, rope, "NetHead", closed=True)
    for i in range(14):
        a = math.tau * i / 14
        tube([centre + Vector((math.sin(a) * R * r, -math.cos(a) * R * r, bag * z)) for r, z in levels]
             + [centre + Vector((0, 0, bag))], 0.0036, 3, rope, "NetHead")

    data = bpy.data.meshes.new("net")
    data.from_pydata(verts, [], faces)
    for p in data.polygons:
        p.use_smooth = True
    layer = data.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    for i, c in enumerate(colours):
        layer.data[i].color = (*c, 1)
    net = bpy.data.objects.new("net", data)
    bpy.context.scene.collection.objects.link(net)
    for bone in ("Net", "NetHead"):
        net.vertex_groups.new(name=bone).add([i for i, o in enumerate(owner) if o == bone], 1, "REPLACE")
    net.parent = arm
    net.modifiers.new("Armature", "ARMATURE").object = arm

    mat = bpy.data.materials.new("net")
    mat.use_nodes = True
    tree = mat.node_tree
    paint = tree.nodes.new("ShaderNodeVertexColor")
    paint.layer_name = "Color"
    shader = tree.nodes["Principled BSDF"]
    shader.inputs["Roughness"].default_value = 0.75
    tree.links.new(paint.outputs["Color"], shader.inputs["Base Color"])
    data.materials.append(mat)
    return net


# ---------------------------------------------------------------- arms and hands

def unit(v):
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


def frames(way, side):
    """Axes from a direction and a rough sideways vector, for many at once."""
    y = unit(way)
    x = unit(side - (side * y).sum(-1, keepdims=True) * y)
    return np.stack([x, y, np.cross(x, y)], axis=-1)


def steady_frames(way):
    """Axes that follow a turning direction without spinning about it."""
    side = np.array([1.0, 0, 0])
    out = []
    for w in way:
        out.append(frames(w, side))
        side = out[-1][:, 0]
    return np.array(out)


def about(axis, angle):
    """Rotations by `angle` (radians) about unit `axis`, for many at once."""
    x, y, z = np.moveaxis(np.broadcast_to(axis, np.shape(angle) + (3,)), -1, 0)
    c, s = np.cos(angle), np.sin(angle)
    t = 1 - c
    return np.stack([
        np.stack([t * x * x + c, t * x * y - s * z, t * x * z + s * y], -1),
        np.stack([t * x * y + s * z, t * y * y + c, t * y * z - s * x], -1),
        np.stack([t * x * z - s * y, t * y * z + s * x, t * z * z + c], -1)], -2)


ROLLS = np.radians(np.arange(0, 360, 7.5))     # how the hand is turned around the pole
SWINGS = np.radians(np.arange(-82.5, 83, 7.5))  # how the elbow swings about the shoulder-to-wrist line


class Arm:
    """Solves one arm for a whole motion."""

    def __init__(self, keeper, hand):
        self.k, self.hand, self.side = keeper, hand, hand.side
        n = M + hand.name
        self.names = (n + "Arm", n + "ForeArm", n + "ForeArmTwist", n + "Hand")
        a, b, c = (np.array(keeper.head[x]) for x in (n + "Arm", n + "ForeArm", n + "Hand"))
        self.l1, self.l2 = np.linalg.norm(b - a), np.linalg.norm(c - b)
        self.folded = 0.52 * (self.l1 + self.l2)  # the elbow closes to about 60 degrees
        side = np.cross((0, 1.0, 0), c - a)  # with the elbow pointing back, the forearm isn't twisted
        self.upper_rest, self.fore_rest = frames(b - a, side).T, frames(c - b, side).T
        self.wrist_rest, self.fore_axis = c, unit(c - b)
        # Bending the wrist up and down is easy; bending it sideways is not.
        self.sideways = unit(hand.palm - hand.palm @ self.fore_axis * self.fore_axis)
        self.updown = np.cross(self.fore_axis, self.sideways)

    def place(self, shoulder, wrist, elbow, swing):
        to = wrist - shoulder
        full = np.linalg.norm(to, axis=-1, keepdims=True)
        dist = np.clip(full, abs(self.l1 - self.l2) * 1.05, (self.l1 + self.l2) * 0.995)
        to = to / full
        out = unit(elbow - (elbow * to).sum(-1, keepdims=True) * to)
        out = np.cos(swing)[..., None] * out + np.sin(swing)[..., None] * np.cross(to, out)
        along = (self.l1**2 - self.l2**2 + dist**2) / (2 * dist)
        joint = shoulder + to * along + out * np.sqrt(np.clip(self.l1**2 - along**2, 0, None))
        side = np.cross(out, to)
        upper = frames(joint - shoulder, side) @ self.upper_rest
        fore = frames(shoulder + to * dist - joint, side) @ self.fore_rest
        return joint, upper, fore, (full - dist)[..., 0]

    def bend(self, fore, hand):
        """Split the wrist into twist, up-down and sideways angles (radians)."""
        m = np.swapaxes(fore, -1, -2) @ hand
        w = np.sqrt(np.clip(1 + np.trace(m, axis1=-2, axis2=-1), 1e-9, None)) / 2
        v = np.stack([m[..., 2, 1] - m[..., 1, 2], m[..., 0, 2] - m[..., 2, 0], m[..., 1, 0] - m[..., 0, 1]], -1) / (4 * w[..., None])
        twist = 2 * np.arctan2(v @ self.fore_axis, w)
        twist = (twist + np.pi) % (2 * np.pi) - np.pi
        untwist = m @ about(self.fore_axis, -twist)
        bent = untwist @ self.fore_axis
        return twist, np.arcsin(np.clip(bent @ self.sideways, -1, 1)), np.arcsin(np.clip(bent @ self.updown, -1, 1))

    def holds(self, shoulder, chest, spine, grip, pole, elbow):
        """How hard every way of holding the pole is, for many poses at once."""
        h, n = self.hand, len(grip)
        side = steady_frames(pole)
        rest = frames(h.pole, h.palm).T
        hold = side[:, None] @ about(np.array([0, 1.0, 0]), ROLLS)[None] @ rest  # frame, roll
        wrist = grip[:, None] + hold @ (self.wrist_rest - h.grip)
        near = np.linalg.norm(wrist - shoulder[:, None], axis=-1)[:, :, None]
        joint, upper, fore, short = self.place(shoulder[:, None, None], wrist[:, :, None], elbow[:, None, None],
                                               np.broadcast_to(SWINGS, (n, len(ROLLS), len(SWINGS))))
        twist, flex, tilt = self.bend(fore, hold[:, :, None])
        local = (joint - spine[:, None, None]) @ chest[:, None]
        close = np.clip(0.155 - np.hypot(local[..., 0], local[..., 1] * 1.1), 0, None)
        cost = ((twist / 0.9) ** 2 + np.clip(np.abs(twist) - 1.4, 0, None) ** 2 * 30
                + (flex / 0.7) ** 2 + np.clip(np.abs(flex) - 0.9, 0, None) ** 2 * 30
                + (tilt / 0.35) ** 2 + np.clip(np.abs(tilt) - 0.45, 0, None) ** 2 * 40
                + (SWINGS / 0.8) ** 2 + (close / 0.02) ** 2 + (short / 0.004) ** 2
                + (np.clip(self.folded - near, 0, None) / 0.012) ** 2)
        # Nothing goes through the ground.
        cost = cost + (np.clip(0.03 - joint[..., 2], 0, None) / 0.006) ** 2 + (np.clip(0.025 - wrist[:, :, None, 2], 0, None) / 0.006) ** 2
        return cost, side, rest

    def grip(self, shoulder, chest, spine, grip, pole, elbow, loop):
        """Hold the pole at `grip`, thumb towards `pole`, through a whole motion."""
        h = self.hand
        cost, side, rest = self.holds(shoulder, chest, spine, grip, pole, elbow)
        roll, swing = self.smoothest(cost, loop)
        hold = side @ about(np.array([0, 1.0, 0]), roll) @ rest
        wrist = grip + np.einsum("nij,j->ni", hold, self.wrist_rest - h.grip)
        _, upper, fore, short = self.place(shoulder, wrist, elbow, swing)
        return upper, fore, hold, short

    def smoothest(self, cost, loop):
        """The cheapest sequence of (roll, swing) that doesn't jump between frames."""
        n, R, S = cost.shape
        copies = 3 if loop else 1
        gap = (ROLLS[:, None] - ROLLS + np.pi) % (2 * np.pi) - np.pi
        move_r, move_s = (gap / 0.16) ** 2, ((SWINGS[:, None] - SWINGS) / 0.16) ** 2
        best, back = cost[0], []
        for f in range(1, n * copies):
            via = best[None] + move_r[:, :, None]
            r0 = via.argmin(1)
            via = np.take_along_axis(via, r0[:, None], 1)[:, 0]
            via2 = via[:, None, :] + move_s[None]
            s0 = via2.argmin(2)
            best = np.take_along_axis(via2, s0[..., None], 2)[..., 0] + cost[f % n]
            back.append((r0, s0))
        r, s = np.unravel_index(best.argmin(), best.shape)
        path = [(r, s)]
        for r0, s0 in reversed(back):
            s = s0[r, s]
            r = r0[r, s]
            path.append((r, s))
        path = path[::-1]
        roll = np.unwrap(ROLLS[[p[0] for p in path]])
        swing = SWINGS[[p[1] for p in path]]
        w = np.exp(-0.5 * (np.arange(-4, 5) / (1.5 if loop else 0.8)) ** 2)
        w /= w.sum()
        ease = lambda x: np.convolve(np.pad(x, 4, mode="edge"), w, "valid")
        pick = slice(n, 2 * n) if loop else slice(0, n)
        return ease(roll)[pick], ease(swing)[pick]


def mat(a):
    return Matrix(a.tolist())


class Keeper(Pose):
    def __init__(self, arm, mesh, hands):
        super().__init__(arm)
        group = mesh.vertex_groups[M + "Head"].index
        skull = [mesh.matrix_world @ v.co for v in mesh.data.vertices if any(g.group == group and g.weight > 0.5 for g in v.groups)]
        own = {mesh.vertex_groups[n].index: n for n in (M + "Hips", M + "Spine", M + "Spine1", M + "Spine2", M + "Head")}
        groups = [max(v.groups, key=lambda g: g.weight).group for v in mesh.data.vertices]
        self.torso = {}
        for i, n in own.items():
            points = [mesh.matrix_world @ v.co for v, g in zip(mesh.data.vertices, groups) if g == i]
            if points:
                self.torso[n] = np.array(points)[::5] - np.array(self.head[n])
        self.eased = {}
        self.skull = np.array(skull) - np.array(self.head[M + "Head"])  # hair included
        self.hands = hands
        self.arms = {s: Arm(self, h) for s, h in hands.items()}

    def torso_points(self):
        return np.concatenate([p @ np.array(self.d(n)).T + np.array(self.pos(n)) for n, p in self.torso.items()])

    def chest_point(self, x, y, z):
        """A point fixed to his chest, given where it is when he stands straight."""
        n = M + "Spine2"
        return self.pos(n) + self.d(n) @ (Vector((x, y, z)) - self.head[n])

    def pos(self, name):
        if name == "Net":  # held at the grip, wherever the hand model's palm is
            return self.net_grip.copy()
        return super().pos(name)

    def raise_shoulder(self, side, target, amount=1.0):
        """Shoulders lift and come forward when the arm reaches."""
        n = M + ("Left" if side > 0 else "Right")
        chest = self.d(M + "Spine2")
        to = chest.transposed() @ (target - self.pos(n + "Shoulder") - chest @ (self.head[n + "Arm"] - self.head[n + "Shoulder"]))
        lift = max(-6, min(24, (to.z + 0.10) * 110)) * amount
        forward = max(-8, min(20, (-to.y - 0.08) * 120)) * amount
        self.delta[n + "Shoulder"] = chest @ turn(roll=-side * lift, yaw=-side * forward)

    def fingers(self, side, shapes):
        """`shapes` is {shape name: weight}."""
        h = self.hands[side]
        hand = self.d(M + h.name + "Hand")
        total = sum(shapes.values()) or 1
        for f in FINGERS:
            for k in range(3):
                q = None
                done = 0.0
                for name, weight in shapes.items():
                    if weight <= 1e-4:
                        continue
                    this = mat(h.shapes[name][f][k]).to_quaternion()
                    done += weight / total
                    q = this if q is None else q.slerp(this, weight / total / done)
                self.delta[f"{M}{h.name}Hand{f}{k + 1}"] = hand @ q.to_matrix()

    def set_arm(self, side, upper, fore, hand):
        a = self.arms[side]
        twist = float(a.bend(np.array(fore), np.array(hand))[0])
        axis = Vector(a.fore_axis)
        n = a.names
        self.delta[n[0]] = upper
        self.delta[n[1]] = fore @ Quaternion(axis, twist * 0.3).to_matrix()
        self.delta[n[2]] = fore @ Quaternion(axis, twist * 0.8).to_matrix()
        self.delta[n[3]] = hand

    def key(self, f):
        super().key(f)
        hand = M + "RightHand"
        # Slide the net so it sits exactly at the grip.
        want = self.d(hand).transposed() @ (self.net_grip - self.pos(hand)) - (self.head["Net"] - self.head[hand])
        bones = self.arm.pose.bones
        bones["Net"].location = self.rest["Net"].transposed() @ want
        bones["Net"].keyframe_insert("location", frame=f)
        bones["NetHead"].scale = (self.net_size,) * 3
        bones["NetHead"].keyframe_insert("scale", frame=f)

    def save(self):
        return dict(self.delta), self.root_offset.copy(), self.net_grip.copy(), self.net_size, self.left

    def load(self, state):
        self.delta, self.root_offset, self.net_grip, self.net_size, self.left = (
            dict(state[0]), state[1].copy(), state[2].copy(), state[3], state[4])


def net_turn(lift, swing=0.0, roll=0.0):
    """Which way the net points. lift: 0 behind, 90 up, 180 ahead, 270 down. swing: + to his left."""
    a = math.radians(lift)
    way, up = Vector((0, math.cos(a), math.sin(a))), Vector((0, math.sin(a), -math.cos(a)))
    around = Quaternion(way, math.radians(roll)).to_matrix()
    return turn(yaw=swing) @ around @ frame(way, up) @ frame(REST_WAY, REST_UP).transposed()


HANDS_APART = -0.074  # the left hand holds the pole this far behind the right


def reaches(k: Keeper, states, side):
    """What one arm has to do in each pose: shoulder, chest, spine, grip, pole direction, elbow hint."""
    rows = []
    for st in states:
        k.load(st)
        way = k.delta["Net"] @ REST_WAY
        grip = k.net_grip + way * (HANDS_APART if side > 0 else 0)
        k.raise_shoulder(side, grip)
        chest = k.d(M + "Spine2")
        hint = chest @ Vector((side * 0.75, 0.30, -0.75))
        spine = k.chest_point(0, 0, 0.55)
        rows.append([np.array(x) for x in (k.pos(k.arms[side].names[0]), chest, spine, grip, way, hint)])
    return [np.array(c) for c in zip(*rows)]


def ease(k: Keeper, s):
    """Shift a key pose a little so that this keeper's own arms hold the net comfortably."""
    pinned = s["flat"] == 1
    name = "pinned" if pinned else (s["grip"], s["net"])
    size = np.array((0.03, 0.03, 0.02, 7, 8) if pinned else (0.03, 0.03, 0.03, 10, 12))

    def shifted(d):
        d = [float(x) for x in d]
        if pinned:  # the hoop must stay where the game expects it
            (gx, gy, gz), (hx, hy, hz), (pitch, roll, yaw) = s["grip"], s["hips"], s["body"]
            return {**s, "grip": (gx + d[0], gy, gz), "hips": (hx, hy + d[1], hz + d[2]), "body": (pitch + d[3], roll, yaw + d[4])}
        (x, y, z), (lift, swing, roll) = s["grip"], s["net"]
        return {**s, "grip": (x + d[0], y + d[1], z + d[2]), "net": (lift + d[3], swing + d[4], roll)}

    def strain(shifts):
        states, extra = [], []
        for d in shifts:
            k.short = 0
            stand(k, shifted(d))
            states.append(k.save())
            way = np.array(k.delta["Net"] @ REST_WAY)
            o = np.array(k.net_grip)
            low = min(o[2], (o + way * NET["pole"])[2], (o - way * NET["butt"])[2])
            body = k.torso_points() - o
            clear = np.linalg.norm(body - np.clip(body @ way, -NET["butt"], NET["pole"])[:, None] * way, axis=1).min()
            room = np.linalg.norm(body - way * HANDS_APART, axis=1).min() if s["both"] >= 0.9 else 1
            extra.append((max(0, 0.016 - clear) / 0.004) ** 2 + (max(0, 0.080 - room) / 0.012) ** 2 + (k.short / 0.004) ** 2 + (0 if pinned else (max(0, 0.02 - low) / 0.006) ** 2))
        total = np.array(extra) + 0.4 * ((np.array(shifts) / size) ** 2).sum(1)
        for side in (-1, 1) if s["both"] >= 0.9 else (-1,):
            total += k.arms[side].holds(*reaches(k, states, side))[0].reshape(len(shifts), -1).min(1)
        return total

    if name not in k.eased:
        rng = np.random.default_rng(1)
        best, spread = np.zeros(5), size * 0.7
        score = strain([best])[0]
        for _ in range(9):
            tries = np.clip(best + rng.normal(size=(40, 5)) * spread, -1.6 * size, 1.6 * size)
            scores = strain(tries)
            if scores.min() < score:
                best, score = tries[scores.argmin()], scores.min()
            spread = spread * 0.75
        k.eased[name] = best
    return shifted(k.eased[name])


def solve_arms(k: Keeper, states, loop):
    """Fill in both arms for every frame. Returns the finished states."""
    right = k.arms[-1].grip(*reaches(k, states, -1), loop)
    left = k.arms[1].grip(*reaches(k, states, 1), loop) if any(st[4]["both"] > 0 for st in states) else None
    k.short = float(right[3].max())
    done = []
    for i, st in enumerate(states):
        k.load(st)
        way = k.delta["Net"] @ REST_WAY
        k.raise_shoulder(-1, k.net_grip)
        k.set_arm(-1, *(mat(right[q][i]) for q in range(3)))
        k.fingers(-1, {"grip": 1})
        pose_left(k, None if left is None else [mat(left[q][i]) for q in range(3)], way)
        if left is not None and st[4]["both"] > 0.99:
            k.short = max(k.short, float(left[3][i]))
        done.append(k.save())
    return done


def pose_left(k: Keeper, held, way):
    """The left arm: on the pole, on his hip, at his chin, flat on the ground, or hanging free."""
    want = k.left
    a, h = k.arms[1], k.hands[1]
    chest, hips, head = k.d(M + "Spine2"), k.d(M + "Hips"), k.d(M + "Head")
    both = want["both"]
    if want.get("keep"):  # Meshy's own arm swing
        up, fore, hand = (k.d(a.names[q]) for q in (0, 1, 3))
        k.set_arm(1, up, fore, blend(fore, hand, 0.5))
        k.fingers(1, {"relaxed": 1})
        return
    options = []
    rest = frame(Vector(h.fwd), Vector(h.palm)).transposed()
    aim = lambda fingers, palm: frame(fingers, palm) @ rest
    def along(at, hint):  # where the fingers point if the wrist stays straight
        fore = a.place(np.array(k.pos(a.names[0])), np.array(at), np.array(hint), np.array(0.0))[2]
        return Vector(fore @ h.fwd)
    free = max(0.0, 1 - want["hip"] - want["chin"] - want["plant"])
    target = k.chest_point(*want["left"])
    if free > 0:
        options.append((free, target, chest @ Vector((0.75, 0.55, -0.45)), None, "relaxed"))
    if want["hip"] > 0:
        at = k.pos(M + "Hips") + hips @ (Vector((0.172, 0.012, 0.482)) - k.head[M + "Hips"])
        options.append((want["hip"], at, chest @ Vector((0.9, 0.55, 0.1)), aim(hips @ Vector((-0.28, -0.80, -0.55)), hips @ Vector((-0.95, 0.25, 0.1))), "relaxed"))
    if want["chin"] > 0:
        chin = k.pos(M + "Head") + head @ (Vector((0.045, -0.098, 0.690)) - k.head[M + "Head"])
        at = chin + chest @ Vector((0.06, -0.03, -0.09))
        hint = chest @ Vector((0.55, -0.35, -0.85))
        fingers = along(at, hint) + head @ Vector((-0.50, -0.05, 0.75))
        turned = aim(fingers, head @ Vector((-0.45, 0.85, -0.3)))
        options.append((want["chin"], chin - turned @ Vector(h.tip("Index", "point")), hint, turned, "point"))
    if want["plant"] > 0:
        at, hint = Vector((target.x, target.y, 0.046)), Vector((0.6, 0.5, 0.6))
        flat = along(at, hint)
        flat.z = -0.12 * flat.length
        options.append((want["plant"], at, hint, aim(flat, Vector((0, 0, -1))), "rest"))
    wrist, elbow, shapes, done, hand = Vector(), Vector(), {}, 0.0, None
    for w, at, hint, _, shape in options:
        wrist += at * w
        elbow += hint * w
        shapes[shape] = shapes.get(shape, 0) + w
    k.raise_shoulder(1, wrist, 0.8)
    solved = a.place(np.array(k.pos(a.names[0])), np.array(wrist), np.array(elbow), np.array(0.0))
    upper, fore = mat(solved[1]), mat(solved[2])
    loose = fore @ Quaternion(Vector(a.updown), math.radians(want["flop"])).to_matrix()
    for w, _, _, turned, _ in options:
        this = loose if turned is None else turned
        done += w
        hand = this if hand is None else blend(hand, this, w / done)
    if both > 0 and held:
        upper, fore, hand = (blend(x, y, both) for x, y in zip((upper, fore, hand), held))
        shapes = {n: w * (1 - both) for n, w in shapes.items()}
        shapes["grip"] = both
        if both > 0.999:
            k.delta.pop(M + "LeftShoulder", None)
            k.raise_shoulder(1, k.net_grip + way * HANDS_APART)
    k.set_arm(1, upper, fore, hand)
    k.fingers(1, shapes)


# ---------------------------------------------------------------- key poses

STAND = dict(
    hips=(0, 0, 0.455), body=(3, 0, 0), bend=4, head=(0, 0, 0),
    lf=(0.085, -0.02, 0.0, 0, 8), rf=(-0.09, 0.03, 0.0, 0, 8),      # ball of foot x, y, height, heel lift, toes out
    grip=(-0.154, -0.107, 0.576), world=0, net=(52, -12, 0), flat=0, size=1.0,
    left=(0.235, -0.015, 0.425), flop=0, both=0, hip=0, chin=0, plant=0,
)
# The net held up high, clear of his face.
CHASE = {**STAND, "body": (10, 0, 0), "grip": (-0.180, -0.090, 0.530), "net": (107, -14, 0)}
# Leaning on the net, hoop flat on the ground ahead.
PINNED = dict(
    hips=(0, 0.01, 0.400), body=(22, 0, 7), bend=20, head=(13, 0, 2),
    lf=(0.09, -0.14, 0, 0, 10), rf=(-0.10, 0.16, 0, 28, 14),
    grip=(-0.035, -0.175, 0.437), world=1, net=(228, -1, 0), flat=1, size=NET["big"], both=1,
)
LYING = dict(
    hips=(0, 0.06, 0.105), body=(-88, 0, 0), bend=5, head=(-72, 0, 0),
    lf=(0.12, -0.30, 0.075, -35, 28), rf=(-0.10, -0.20, 0.0, 0, 14),
    grip=(-0.220, 0.078, 0.536), world=0, net=(180, -134, 0), flat=0, size=1.0, left=(0.30, 0.0, 0.66), both=0, plant=1,
)


def motion(*keys):
    """[(time, changes)] -> [(time, whole pose)]. Each key keeps whatever it doesn't change."""
    full, last = [], dict(STAND)
    for t, change in keys:
        last = {**last, **change}
        full.append((t, dict(last)))
    return full


def through(full):
    """A smooth function of time that passes through every key pose."""
    last = full[0][1]
    times = [t for t, _ in full]

    def at(t):
        t = min(max(t, times[0]), times[-1])
        i = max(0, min(len(times) - 2, sum(1 for x in times if x <= t) - 1))
        h = times[i + 1] - times[i]
        u = (t - times[i]) / h
        out = {}
        for name in last:
            cols = [v[name] if isinstance(v[name], tuple) else (v[name],) for _, v in full]
            vals = []
            for c in range(len(cols[0])):
                y = [col[c] for col in cols]
                slope = [0.0] * len(y)
                for j in range(1, len(y) - 1):  # smooth, and never overshoots a key
                    a, b = (y[j] - y[j - 1]) / (times[j] - times[j - 1]), (y[j + 1] - y[j]) / (times[j + 1] - times[j])
                    slope[j] = 2 * a * b / (a + b) if a * b > 0 else 0.0
                vals.append((2 * u**3 - 3 * u**2 + 1) * y[i] + (u**3 - 2 * u**2 + u) * h * slope[i]
                            + (3 * u**2 - 2 * u**3) * y[i + 1] + (u**3 - u**2) * h * slope[i + 1])
            out[name] = tuple(vals) if len(vals) > 1 else vals[0]
        return out

    at.seconds = times[-1]
    return at


def stand(k: Keeper, s):
    """Body, legs, head and net. The arms come later."""
    k.clear()
    k.root_offset = Vector(s["hips"]) - k.head[M + "Hips"]
    pitch, roll, yaw = s["body"]
    for name, part in (("Hips", -0.4), ("Spine", 0.0), ("Spine1", 0.4), ("Spine2", 0.8)):
        k.delta[M + name] = turn(pitch + s["bend"] * part, roll, yaw * (1 + part * 0.5))
    chest, hips = k.delta[M + "Spine2"], k.delta[M + "Hips"]
    pitch, roll, yaw = s["head"]
    for lift in range(0, 45):  # lying down, a bun or a ponytail props the head up
        look = turn(pitch + lift, roll, yaw)
        k.delta[M + "Neck"], k.delta[M + "Head"] = blend(chest, look, 0.5), look
        if pitch > -40 or k.pos(M + "Head").z + (k.skull @ np.array(look)[2]).min() > -0.015:
            break
    for side, key, n in ((1, "lf", "Left"), (-1, "rf", "Right")):
        x, y, z, heel, out = s[key]
        ball, ankle = k.head[M + n + "ToeBase"], k.head[M + n + "Foot"]
        flat = turn(yaw=side * (out - 20))  # his feet already point out 20 degrees at rest
        foot = flat @ turn(pitch=heel)
        target = Vector((x, y, z + ball.z)) + foot @ (ankle - ball)
        k.reach(M + n + "UpLeg", M + n + "Leg", M + n + "Foot", target, hips @ Vector((side * 0.18, -1, 0.1)))
        k.delta[M + n + "Foot"] = foot
        k.delta[M + n + "ToeBase"] = flat @ turn(pitch=heel * 0.2 if heel > 0 else heel)
    net = net_turn(*s["net"])
    level = turn(yaw=s["net"][1]) @ net_turn(180)
    k.net_grip = k.chest_point(*s["grip"]).lerp(Vector(s["grip"]), s["world"])
    k.net_size = s["size"]
    k.delta["Net"], k.delta["NetHead"] = net, blend(net, level, s["flat"])
    k.left = {n: s[n] for n in ("left", "flop", "both", "hip", "chin", "plant")}


def borrow(k: Keeper, posed, ready, bob):
    """A Meshy pose with the net added: on his shoulder off duty, up and forward when chasing."""
    carry = ease(k, CHASE if ready else STAND)
    k.short = 0
    k.clear()
    for name, (rot, _) in posed.items():
        if name in k.head and not any(x in name for x in ("RightArm", "RightForeArm", "RightHand", "RightShoulder")):
            k.delta[name] = rot
    k.root_offset = posed[M + "Hips"][1] - k.head[M + "Hips"]
    level = blend(Matrix.Identity(3), k.d(M + "Spine2"), 0.35 if ready else 0.6)
    lift, swing, _ = carry["net"]
    k.net_grip = k.chest_point(*carry["grip"])
    k.delta["Net"] = k.delta["NetHead"] = level @ net_turn(lift + bob, swing)
    k.net_size = 1.0
    k.left = dict(keep=True, both=0)


def idle():
    """Loop: left hand on his hip, weight shifting, glancing about."""
    at = lambda **c: dict(hip=1, **c)
    return motion(
        (0.0, at(hips=(0.012, 0, 0.452), body=(2, 1, 2), head=(0, 0, 4))),
        (0.9, dict(hips=(0.016, 0, 0.456), body=(1, 1.5, 3), bend=2, head=(-1, 1, 16))),
        (1.6, dict(hips=(0.008, 0, 0.452), body=(3, 1, 0), bend=5, head=(1, 0, 8))),
        (2.5, dict(hips=(-0.010, 0, 0.455), body=(1, -1.5, -3), bend=2, head=(0, -2, -16))),
        (3.2, dict(hips=(-0.004, 0, 0.451), body=(3, -0.5, -1), bend=5, head=(2, 0, -8))),
        (4.0, at(hips=(0.012, 0, 0.452), body=(2, 1, 2), bend=4, head=(0, 0, 4))),
    )


def curious():
    """Loop: 'hmm?' Finger to his cheek, leaning in, head tilting as he looks around."""
    return motion(
        (0.0, dict(chin=1, hips=(0, -0.015, 0.445), body=(8, 0, 4), bend=6, head=(4, 8, 6), lf=(0.085, -0.08, 0, 0, 10), rf=(-0.09, 0.05, 0, 0, 12))),
        (0.5, dict(body=(10, 1, 9), head=(7, 10, 18), hips=(0.008, -0.022, 0.443))),
        (1.0, dict(body=(8, 0, 2), head=(3, 6, 2), hips=(0, -0.015, 0.446))),
        (1.5, dict(body=(10, -1, -5), head=(6, 4, -14), hips=(-0.008, -0.022, 0.443))),
        (2.0, dict(body=(8, 0, 4), head=(4, 8, 6), hips=(0, -0.015, 0.445))),
    )


def net_swing():
    """Over his right shoulder, then over and down. The hoop lands at 0.30 s."""
    return motion(
        (0.00, dict(body=(10, 0, -6), bend=8, hips=(0, 0, 0.44), lf=(0.085, -0.06, 0, 0, 8), rf=(-0.09, 0.10, 0, 20, 10),
                    grip=(-0.182, -0.090, 0.520), net=(118, -25, 0), both=0.5, head=(4, 0, 0))),
        (0.13, dict(body=(8, -3, -27), bend=-6, hips=(-0.012, 0.04, 0.44), grip=(-0.093, -0.178, 0.741), net=(47, -3, 0), both=1,
                    lf=(0.09, -0.19, 0.06, -12, 8), rf=(-0.10, 0.13, 0, 6, 16), size=1.15, head=(2, 0, -4))),
        (0.18, dict(body=(11, 0, -14), bend=4, grip=(-0.020, -0.215, 0.706), net=(80, 2, 0), size=1.3)),
        (0.22, dict(body=(14, 0, -4), bend=12, hips=(0, 0.01, 0.42), grip=(-0.013, -0.285, 0.608), net=(128, -10, 0), size=1.5,
                    lf=(0.09, -0.17, 0.02, -6, 10), flat=0.35)),
        (0.30, {**PINNED, "body": (28, 0, 8), "bend": 24, "hips": (0, -0.005, 0.382), "head": (14, 0, 0)}),
        (0.38, {**PINNED, "body": (25, 0, 7), "bend": 22, "hips": (0, 0.005, 0.391)}),
        (0.50, PINNED),
    )


def hold_net():
    """Loop: he wrestles the pole while whatever is underneath struggles."""
    lean = lambda **k: {**PINNED, **k}
    return motion(
        (0.00, PINNED),
        (0.22, lean(hips=(0.014, 0.022, 0.405), body=(19, 4, 11), grip=(-0.031, -0.169, 0.441), head=(13, 6, 6))),
        (0.45, lean(hips=(-0.004, 0.0, 0.390), body=(25, 0, 5), grip=(-0.035, -0.180, 0.433), head=(14, -2, 2))),
        (0.68, lean(hips=(-0.010, 0.016, 0.403), body=(20, -4, 6), grip=(-0.039, -0.169, 0.441), head=(13, -7, -4))),
        (0.90, PINNED),
    )


def slip():
    """The foot shoots forward, he hangs in the air, lands on his back and bounces."""
    return motion(
        (0.00, dict(body=(8, 0, 0), lf=(0.085, -0.12, 0, -8, 8), rf=(-0.09, 0.12, 0, 35, 8), hips=(0, 0, 0.45))),
        (0.10, dict(body=(-14, 0, 6), bend=16, hips=(0, 0.01, 0.45), lf=(0.09, -0.29, 0.09, -30, 6), rf=(-0.09, 0.02, 0.0, 20, 8),
                    grip=(-0.262, -0.100, 0.662), net=(80, -34, 0), left=(0.31, -0.09, 0.73), flop=-15, head=(4, 0, 0))),
        (0.24, dict(body=(-52, 0, 4), bend=26, hips=(0, 0.06, 0.45), lf=(0.10, -0.40, 0.42, -62, 6), rf=(-0.09, -0.30, 0.24, -40, 8),
                    grip=(-0.350, -0.070, 0.770), net=(74, -70, 0), left=(0.31, -0.06, 0.80), flop=-35, head=(-14, 0, 0))),
        (0.36, dict(body=(-80, 0, 0), bend=22, hips=(0, 0.07, 0.25), lf=(0.11, -0.36, 0.44, -75, 8), rf=(-0.10, -0.33, 0.33, -60, 10),
                    grip=(-0.276, 0.060, 0.630), net=(115, -109, 0), left=(0.32, -0.02, 0.74), flop=-10, head=(-46, 0, 0))),
        (0.44, {**LYING, "bend": 16, "lf": (0.11, -0.34, 0.34, -72, 10), "rf": (-0.10, -0.32, 0.24, -55, 12),
                "head": (-70, 0, 0), "net": (172, -128, 0)}),
        (0.56, {**LYING, "hips": (0, 0.06, 0.165), "bend": 12, "head": (-58, 0, 0), "lf": (0.115, -0.37, 0.16, -60, 16),
                "rf": (-0.10, -0.29, 0.10, -30, 12), "net": (176, -132, 0), "plant": 0.6}),
        (0.70, {**LYING, "lf": (0.12, -0.33, 0.10, -45, 24)}),
        (0.9, LYING),
    )


def lie_dizzy():
    """Loop: flat on his back, head rolling, chest rising."""
    on_back = lambda **k: {**LYING, **k}
    return motion(
        (0.0, LYING),
        (0.4, on_back(head=(-72, 0, 20), bend=9, left=(0.305, 0.0, 0.67))),
        (0.8, on_back(head=(-70, 0, 0), bend=4)),
        (1.2, on_back(head=(-72, 0, -20), bend=9, left=(0.30, 0.0, 0.65))),
        (1.6, LYING),
    )


def get_up():
    """Sits up, gathers his feet, pushes up with one hand and shakes it off."""
    return motion(
        (0.00, LYING),
        (0.28, dict(hips=(0, 0.05, 0.115), body=(-32, 0, 0), bend=24, head=(6, 0, 0), left=(0.24, 0.10, 0.44), grip=(-0.202, -0.014, 0.486),
                    net=(145, -73, 0), lf=(0.11, -0.27, 0.02, -10, 14), rf=(-0.10, -0.20, 0, 0, 12))),
        (0.42, dict(hips=(0.01, 0.01, 0.16), body=(12, 5, 3), bend=24, head=(16, 0, 0), plant=0.35, left=(0.24, 0.02, 0.43),
                    lf=(0.11, -0.19, 0.01, 2, 14), rf=(-0.10, -0.12, 0, 14, 12))),
        (0.52, dict(hips=(0.01, -0.02, 0.21), body=(34, 6, 4), bend=20, head=(20, 0, 0), lf=(0.11, -0.13, 0, 10, 14), rf=(-0.10, -0.07, 0, 24, 12),
                    plant=0, left=(0.225, -0.13, 0.46), flop=-8, grip=(-0.150, -0.128, 0.576), net=(112, -12, 0))),
        (0.64, dict(hips=(0.01, -0.01, 0.30), body=(38, 4, 2), lf=(0.10, -0.11, 0, 4, 12), rf=(-0.10, -0.04, 0, 12, 12))),
        (0.80, dict(hips=(0, 0.0, 0.41), body=(20, 0, 0), bend=12, head=(12, 0, 0), lf=(0.095, -0.08, 0, 0, 10), rf=(-0.095, 0.0, 0, 0, 10),
                    grip=(-0.157, -0.110, 0.577), net=(79, -15, 0), left=(0.225, -0.09, 0.43), flop=-4)),
        (0.94, dict(hips=(0, 0, 0.45), body=(5, 0, 0), bend=5, head=(4, 0, 16), net=(54, -20, 0))),
        (1.02, dict(head=(4, 0, -14))),
        (1.10, dict(STAND)),
    )


def stagger():
    """Pulled off balance: two quick steps back, arms out, then steadies himself."""
    return motion(
        (0.00, {**PINNED}),
        (0.16, dict(hips=(0, 0.10, 0.435), body=(-14, 5, 0), bend=-6, head=(-4, 4, 0), both=0, left=(0.30, -0.10, 0.70), flop=-20, size=1.2, flat=0.2,
                    world=0, grip=(-0.232, -0.124, 0.580), net=(98, -20, 0), lf=(0.09, -0.12, 0.05, -15, 10), rf=(-0.11, 0.19, 0, 10, 14))),
        (0.34, dict(hips=(0.02, 0.13, 0.44), body=(-10, -8, 0), lf=(0.11, 0.20, 0, 12, 14), size=1.0, flat=0, grip=(-0.240, -0.118, 0.610), net=(87, -32, 0),
                    rf=(-0.11, 0.16, 0.0, 0, 14), left=(0.32, -0.05, 0.65), flop=-25, head=(0, -6, 0))),
        (0.55, dict(hips=(-0.01, 0.10, 0.435), body=(8, 6, 0), bend=8, rf=(-0.11, 0.09, 0.0, 0, 14), lf=(0.11, 0.12, 0.02, 10, 12),
                    left=(0.28, -0.11, 0.52), flop=-10, grip=(-0.188, -0.126, 0.589), net=(76, -26, 0), head=(8, 4, 0))),
        (29 / 30, dict(STAND)),
    )


MOTIONS = {
    "Idle": idle, "Curious": curious, "NetSwing": net_swing, "HoldNet": hold_net,
    "Slip": slip, "Dizzy": lie_dizzy, "GetUp": get_up, "Stagger": stagger,
}
LOOPS = ("Idle", "Curious", "HoldNet", "Dizzy", "Walk", "Run")


def solve(k: Keeper, name, meshy):
    """Every frame of a motion, as finished poses. The last frame of a loop repeats its first."""
    states = []
    if name in MOTIONS:
        for base in (STAND, LYING, PINNED):
            ease(k, {**STAND, **base})
        at = through([(t, ease(k, s)) for t, s in MOTIONS[name]()])
        k.short = 0
        frames_ = round(at.seconds * FPS)
        for f in range(frames_):
            stand(k, at(f / FPS))
            states.append(k.save())
        if name not in LOOPS:
            stand(k, at(at.seconds))
            states.append(k.save())
    else:
        poses, ready = meshy[name], name == "Run"
        for f, posed in enumerate(poses):
            borrow(k, posed, ready, (5.0 if ready else 1.5) * math.sin(2 * math.tau * f / len(poses)))
            states.append(k.save())
    legs = k.short
    done = solve_arms(k, states, name in LOOPS)
    k.worst = max(legs, k.short)
    return done + done[:1] if name in LOOPS else done


def bake(arm, k: Keeper, name, meshy):
    """Key every frame of a motion and add it to the model."""
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    arm.animation_data.action = action
    states = solve(k, name, meshy)
    for f, state in enumerate(states):
        k.load(state)
        k.key(f + 1)
    track = arm.animation_data.nla_tracks.new()
    track.name = name
    strip = track.strips.new(name, 1, action)
    strip.action_frame_start, strip.action_frame_end = 1, len(states)
    arm.animation_data.action = None
    track.mute = True


def read_clip(arm, action):
    """World-space poses of one of Meshy's clips. Its last frame is one short of the first."""
    first, last = (int(round(f)) for f in action.frame_range)
    arm.animation_data.action = action
    poses = []
    for f in range(first, last + 1):
        bpy.context.scene.frame_set(f)
        bpy.context.view_layer.update()
        poses.append({
            pb.name: (pb.matrix.to_3x3().normalized() @ pb.bone.matrix_local.to_3x3().transposed(), pb.matrix.to_translation())
            for pb in arm.pose.bones})
    arm.animation_data.action = None
    for pb in arm.pose.bones:
        pb.matrix_basis = Matrix()
    bpy.context.view_layer.update()
    return poses
