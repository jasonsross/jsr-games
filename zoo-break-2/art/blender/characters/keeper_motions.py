"""The keeper's net and the motions that use it.

Distances are in model heights (1.0 = 2.1 m in the game). He faces -Y, Z is up.
The net is part of the model: bone `Net` sits in his right hand and `NetHead` is the hoop.

The game relies on NET below: at the end of Net Swing, and all through Hold Net, the near rim
of the hoop is on the ground NET["rim_ahead"] in front of him.
"""

import math

import bpy
from mathutils import Matrix, Quaternion, Vector

from limb_ik import Pose, blend, frame, turn

M = "mixamorig:"
FPS = 30  # the same as Meshy's clips
NET = dict(pole=0.57, butt=0.13, hoop=0.17, bag=0.31, rim_ahead=0.51, big=1.7)

GRIP_REST = Vector((-0.31, -0.03, 0.39))  # right palm at rest
REST_WAY, REST_UP = Vector((0, -1, 0)), Vector((0, 0, 1))  # the net lies flat at rest

# Left hand at rest. The right hand mirrors it.
FINGERS = Vector((0.557, -0.308, -0.771))
PALM = Vector((-0.651, 0.222, -0.726))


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
    tube([along(-NET["butt"]), along(NET["pole"] - 0.02)], 0.0125, 8, wood, "Net")
    tube([along(-NET["butt"] - 0.004), along(-NET["butt"] + 0.05)], 0.0155, 8, grip, "Net")
    tube([along(NET["pole"] - 0.045), along(NET["pole"] + 0.004)], 0.0175, 8, brass, "Net")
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


# ---------------------------------------------------------------- posing

def net_turn(lift, swing=0.0, roll=0.0):
    """Which way the net points. lift: 0 behind, 90 up, 180 ahead, 270 down. swing: + to his left."""
    a = math.radians(lift)
    way, up = Vector((0, math.cos(a), math.sin(a))), Vector((0, math.sin(a), -math.cos(a)))
    around = Quaternion(way, math.radians(roll)).to_matrix()
    return turn(yaw=swing) @ around @ frame(way, up) @ frame(REST_WAY, REST_UP).transposed()


class Keeper(Pose):
    def hand_turn(self, side, thumb, palm):
        """Turn a hand so its thumb side points along `thumb` and its palm faces `palm`."""
        f, p = FINGERS.copy(), PALM.copy()
        if side < 0:
            f.x, p.x = -f.x, -p.x
        thumb_rest = f.cross(p) * (1 if side > 0 else -1)
        if thumb_rest.y > 0:
            thumb_rest.negate()
        return frame(thumb, palm) @ frame(thumb_rest, p).transposed()

    def hold(self, side, grip, thumb, palm, elbow):
        """Close a hand around `grip`."""
        s = "Left" if side > 0 else "Right"
        d = self.hand_turn(side, thumb, palm)
        f, p = FINGERS.copy(), PALM.copy()
        if side < 0:
            f.x, p.x = -f.x, -p.x
        wrist = grip - d @ (f.normalized() * 0.058 + p.normalized() * 0.022)
        self.reach(M + s + "Arm", M + s + "ForeArm", M + s + "Hand", wrist, elbow)
        self.delta[M + s + "Hand"] = d
        self.delta.pop(M + s + "HandMiddle4", None)

    def carry(self, grip, net, head=None, size=1.0, elbow=None, palm=None):
        """Right hand holds the net at `grip` (world)."""
        way = net @ REST_WAY
        up = net @ REST_UP
        if palm is None:
            palm = Vector((0.75, 0, 0)) + up * -0.3
        self.hold(-1, grip, way, palm, elbow or Vector((-0.8, 0.6, -0.4)))
        self.delta["Net"] = net
        self.delta["NetHead"] = head or net
        self.net_grip, self.net_size = grip, size

    def second_hand(self, along=-0.09):
        """Left hand on the end of the pole, behind the right."""
        net = self.delta["Net"]
        way = net @ REST_WAY
        self.hold(1, self.net_grip + way * along, way, Vector((-0.75, 0, 0)) + net @ REST_UP * -0.3,
                  Vector((0.8, 0.5, -0.5)))

    def chest_point(self, x, y, z):
        """A point fixed to his chest, given where it is when he stands straight."""
        n = M + "Spine2"
        return self.pos(n) + self.d(n) @ (Vector((x, y, z)) - self.head[n])

    def pos(self, name):
        if name == "Net":  # held at the grip, wherever the hand model's palm is
            return self.net_grip.copy()
        return super().pos(name)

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

    def copy_from(self, posed):
        """Start from a pose already on the skeleton: {bone: (rotation, head)}."""
        self.clear()
        for name, (rot, _) in posed.items():
            self.delta[name] = rot
        self.root_offset = posed[M + "Hips"][1] - self.head[M + "Hips"]


def read_pose(arm):
    bpy.context.view_layer.update()
    out = {}
    for pb in arm.pose.bones:
        if pb.name in ("Net", "NetHead"):
            continue
        rot = pb.matrix.to_3x3().normalized() @ pb.bone.matrix_local.to_3x3().transposed()
        out[pb.name] = (rot, pb.matrix.to_translation())
    return out


def shoulder_carry(k: Keeper, bob=0.0):
    """Off duty: the pole rests on his right shoulder, net behind."""
    chest = k.d(M + "Spine2")
    level = blend(Matrix.Identity(3), chest, 0.6)
    k.carry(k.chest_point(-0.135, -0.135, 0.545), level @ net_turn(46 + bob, swing=-24), elbow=Vector((-0.7, 0.3, -0.8)))


def ready_carry(k: Keeper, bob=0.0):
    """Chasing: net up and forward in both hands' reach."""
    chest = k.d(M + "Spine2")
    level = blend(Matrix.Identity(3), chest, 0.35)
    k.carry(k.chest_point(-0.17, -0.14, 0.50), level @ net_turn(128 + bob, swing=4), elbow=Vector((-0.8, 0.7, -0.3)))


# ---------------------------------------------------------------- new motions, as key poses

STAND = dict(
    hips=(0, 0, 0.455), body=(3, 0, 0), bend=4, head=(0, 0, 0),
    lf=(0.085, -0.02, 0.0, 0, 8), rf=(-0.09, 0.03, 0.0, 0, 8),      # ball of foot x, y, height, heel lift, toes out
    grip=(-0.135, -0.135, 0.545), world=0, net=(46, -24, 0), flat=0, size=1.0,
    left=(0.21, -0.02, 0.42), both=0,
)
# Leaning on the net, hoop flat on the ground ahead.
PINNED = dict(
    hips=(0, 0.03, 0.415), body=(20, 0, 0), bend=16, head=(20, 0, 0),
    lf=(0.09, -0.14, 0, 0, 10), rf=(-0.10, 0.17, 0, 30, 14),
    grip=(-0.05, -0.17, 0.475), world=1, net=(235, 0, 0), flat=1, size=NET["big"], both=1,
)
LYING = dict(
    hips=(0, 0.06, 0.098), body=(-88, 0, 0), bend=5, head=(-72, 0, 0),
    lf=(0.12, -0.30, 0.075, -35, 28), rf=(-0.10, -0.20, 0.0, 0, 14),
    grip=(-0.31, 0.0, 0.56), world=0, net=(180, -112, 0), flat=0, size=1.0, left=(0.31, -0.015, 0.66), both=0,
)


def motion(*keys):
    """[(time, changes)] -> a function of time. Each key keeps whatever it doesn't change."""
    full, last = [], dict(STAND)
    for t, change in keys:
        last = {**last, **change}
        full.append((t, dict(last)))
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


def apply(k: Keeper, s):
    k.clear()
    k.root_offset = Vector(s["hips"]) - k.head[M + "Hips"]
    pitch, roll, yaw = s["body"]
    for name, part in (("Hips", -0.4), ("Spine", 0.0), ("Spine1", 0.4), ("Spine2", 0.8)):
        k.delta[M + name] = turn(pitch + s["bend"] * part, roll, yaw * (1 + part * 0.5))
    chest, hips = k.delta[M + "Spine2"], k.delta[M + "Hips"]
    look = turn(*s["head"])
    k.delta[M + "Neck"], k.delta[M + "Head"] = blend(chest, look, 0.5), look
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
    grip = k.chest_point(*s["grip"]).lerp(Vector(s["grip"]), s["world"])
    elbow = chest @ Vector((-0.8, 0.5, -0.4))
    k.carry(grip, net, head=blend(net, level, s["flat"]), size=s["size"], elbow=elbow)
    if s["both"] < 0.999:
        wrist = k.chest_point(*s["left"])
        away = (wrist - k.pos(M + "LeftArm")).normalized()
        free = (wrist, frame(away, chest @ Vector((0, -1, 0))) @ frame(FINGERS, Vector((0, -1, 0))).transposed())
    if s["both"] > 0.001:
        k.second_hand()
        held = (k.pos(M + "LeftHand"), k.delta[M + "LeftHand"])
    if s["both"] <= 0.001:
        wrist, hand = free
    elif s["both"] >= 0.999:
        return
    else:
        wrist, hand = free[0].lerp(held[0], s["both"]), blend(free[1], held[1], s["both"])
    k.reach(M + "LeftArm", M + "LeftForeArm", M + "LeftHand", wrist, chest @ Vector((0.8, 0.5, -0.4)))
    k.delta[M + "LeftHand"] = hand


def net_swing():
    """Up and back, then over and down. The hoop lands at 0.30 s."""
    return motion(
        (0.00, dict(body=(10, 0, -4), bend=8, hips=(0, 0, 0.44), lf=(0.085, -0.06, 0, 0, 8), rf=(-0.09, 0.10, 0, 20, 10),
                    grip=(-0.12, -0.16, 0.56), world=1, net=(122, 4, 0), both=0.6, head=(4, 0, 0))),
        (0.15, dict(body=(-12, 0, -8), bend=-10, hips=(0, 0.05, 0.445), grip=(-0.075, 0.005, 0.86), net=(62, 0, 0), both=1,
                    lf=(0.09, -0.20, 0.07, -12, 8), rf=(-0.10, 0.13, 0, 8, 14), size=1.15)),
        (0.24, dict(body=(8, 0, 0), bend=10, hips=(0, 0.0, 0.43), grip=(-0.06, -0.17, 0.74), net=(150, 0, 0), size=1.5,
                    lf=(0.09, -0.18, 0.02, -6, 10), flat=0.35)),
        (0.30, {**PINNED, "body": (30, 0, 0), "bend": 22, "hips": (0, 0.0, 0.385), "head": (18, 0, 0)}),
        (0.38, {**PINNED, "body": (25, 0, 0), "bend": 19, "hips": (0, 0.015, 0.395)}),
        (0.50, PINNED),
    )


def hold_net():
    """Loop: he wrestles the pole while whatever is underneath struggles."""
    lean = lambda **k: {**PINNED, **k}
    return motion(
        (0.00, PINNED),
        (0.22, lean(hips=(0.018, 0.045, 0.42), body=(16, 4, 6), grip=(-0.045, -0.160, 0.482), head=(20, 6, 4))),
        (0.45, lean(hips=(-0.004, 0.01, 0.40), body=(25, 0, -2), grip=(-0.05, -0.178, 0.468), head=(20, -2, 0))),
        (0.68, lean(hips=(-0.022, 0.045, 0.42), body=(16, -4, -7), grip=(-0.055, -0.160, 0.482), head=(20, -7, -4))),
        (0.90, PINNED),
    )


def slip():
    """The foot shoots forward, he hangs in the air, lands on his back and bounces."""
    return motion(
        (0.00, dict(body=(8, 0, 0), lf=(0.085, -0.12, 0, -8, 8), rf=(-0.09, 0.12, 0, 35, 8), hips=(0, 0, 0.45))),
        (0.10, dict(body=(-14, 0, 6), bend=16, hips=(0, 0.01, 0.45), lf=(0.09, -0.33, 0.07, -30, 6), rf=(-0.09, 0.02, 0.0, 20, 8),
                    grip=(-0.27, -0.09, 0.72), net=(96, -34, 0), left=(0.31, -0.08, 0.74), head=(4, 0, 0))),
        (0.24, dict(body=(-52, 0, 4), bend=26, hips=(0, 0.06, 0.45), lf=(0.10, -0.40, 0.42, -62, 6), rf=(-0.09, -0.30, 0.24, -40, 8),
                    grip=(-0.31, -0.06, 0.80), net=(92, -70, 0), left=(0.32, -0.05, 0.82), head=(-14, 0, 0))),
        (0.36, dict(body=(-80, 0, 0), bend=22, hips=(0, 0.07, 0.25), lf=(0.11, -0.36, 0.44, -75, 8), rf=(-0.10, -0.33, 0.33, -60, 10),
                    grip=(-0.32, -0.01, 0.70), net=(140, -90, 0), left=(0.32, 0.0, 0.76), head=(-46, 0, 0))),
        (0.44, {**LYING, "bend": 16, "lf": (0.11, -0.34, 0.34, -72, 10), "rf": (-0.10, -0.32, 0.24, -55, 12),
                "head": (-70, 0, 0), "net": (172, -106, 0)}),
        (0.56, {**LYING, "hips": (0, 0.06, 0.145), "bend": 12, "head": (-58, 0, 0), "lf": (0.115, -0.37, 0.16, -60, 16),
                "rf": (-0.10, -0.29, 0.10, -30, 12), "net": (176, -110, 0)}),
        (0.70, {**LYING, "lf": (0.12, -0.33, 0.10, -45, 24)}),
        (0.9, LYING),
    )


def lie_dizzy():
    """Loop: flat on his back, head rolling, chest rising."""
    on_back = lambda **k: {**LYING, **k}
    return motion(
        (0.0, LYING),
        (0.4, on_back(head=(-72, 0, 20), bend=9, left=(0.31, -0.015, 0.68))),
        (0.8, on_back(head=(-70, 0, 0), bend=4)),
        (1.2, on_back(head=(-72, 0, -20), bend=9, left=(0.305, -0.015, 0.64))),
        (1.6, LYING),
    )


def get_up():
    """Sits up, gathers his feet, pushes up on the pole and shakes it off."""
    return motion(
        (0.00, LYING),
        (0.28, dict(hips=(0, 0.05, 0.115), body=(-32, 0, 0), bend=24, head=(6, 0, 0), left=(0.24, 0.02, 0.485), grip=(-0.25, -0.02, 0.44),
                    net=(152, -70, 0), lf=(0.11, -0.27, 0.02, -10, 14), rf=(-0.10, -0.20, 0, 0, 12))),
        (0.50, dict(hips=(0, -0.02, 0.19), body=(34, 0, 0), bend=20, head=(20, 0, 0), lf=(0.11, -0.13, 0, 12, 14), rf=(-0.10, -0.07, 0, 26, 12),
                    left=(0.15, -0.19, 0.50), grip=(-0.17, -0.17, 0.52), net=(100, 14, 0))),
        (0.78, dict(hips=(0, 0.0, 0.40), body=(20, 0, 0), bend=12, head=(12, 0, 0), lf=(0.095, -0.08, 0, 0, 10), rf=(-0.095, 0.0, 0, 0, 10),
                    grip=(-0.15, -0.15, 0.54), net=(74, -10, 0), left=(0.20, -0.09, 0.42))),
        (0.92, dict(hips=(0, 0, 0.45), body=(5, 0, 0), bend=5, head=(4, 0, 16), net=(52, -22, 0))),
        (1.01, dict(head=(4, 0, -14))),
        (1.10, dict(STAND)),
    )


def stagger():
    """Pulled off balance: two quick steps back, arms out, then steadies himself."""
    return motion(
        (0.00, {**PINNED}),
        (0.16, dict(hips=(0, 0.10, 0.435), body=(-14, 5, 0), bend=-6, head=(-4, 4, 0), both=0, left=(0.32, -0.08, 0.72), size=1.2, flat=0.2,
                    world=0, grip=(-0.25, -0.12, 0.66), net=(120, -20, 0), lf=(0.09, -0.12, 0.05, -15, 10), rf=(-0.11, 0.19, 0, 10, 14))),
        (0.34, dict(hips=(0.02, 0.13, 0.44), body=(-10, -8, 0), lf=(0.11, 0.20, 0, 12, 14), size=1.0, flat=0, net=(100, -34, 0),
                    rf=(-0.11, 0.16, 0.0, 0, 14), left=(0.33, -0.03, 0.66), head=(0, -6, 0))),
        (0.55, dict(hips=(-0.01, 0.10, 0.435), body=(8, 6, 0), bend=8, rf=(-0.11, 0.09, 0.0, 0, 14), lf=(0.11, 0.12, 0.02, 10, 12),
                    left=(0.29, -0.10, 0.52), grip=(-0.20, -0.13, 0.58), net=(74, -26, 0), head=(8, 4, 0))),
        (29 / 30, dict(STAND)),
    )


MOTIONS = {
    "NetSwing": net_swing, "HoldNet": hold_net, "Slip": slip, "Dizzy": lie_dizzy, "GetUp": get_up, "Stagger": stagger,
}
LOOPS = ("HoldNet", "Dizzy")


def bake(arm, name, frames, pose_at):
    """Key every frame. `pose_at(keeper, frame)` poses him."""
    k = Keeper(arm)
    k.clear()
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    poses = []
    for f in range(frames + 1):
        poses.append(pose_at(k, f))
    arm.animation_data.action = action
    for f, write in enumerate(poses):
        write()
        k.key(f + 1)
    track = arm.animation_data.nla_tracks.new()
    track.name = name
    strip = track.strips.new(name, 1, action)
    strip.action_frame_start, strip.action_frame_end = 1, frames + 1
    arm.animation_data.action = None
    track.mute = True
    return action


def bake_motion(arm, name):
    at = MOTIONS[name]()
    frames = round(at.seconds * FPS)
    return bake(arm, name, frames, lambda k, f: lambda: apply(k, at(f / FPS)))


def clip_reader(arm, action, period):
    """Poses of a Meshy clip. Its last frame is one short of the first, so the loop needs the wrap."""
    first = int(round(action.frame_range[0]))

    def at(f):
        arm.animation_data.action = action
        bpy.context.scene.frame_set(first + f % period)
        pose = read_pose(arm)
        arm.animation_data.action = None
        return pose

    return at


def bake_with_net(arm, name, frames, read, carry, bob):
    """An existing motion with the net added in his right hand."""
    def pose_at(k, f):
        posed = read(f)

        def write():
            k.copy_from(posed)
            for n in ("Arm", "ForeArm", "Hand", "HandMiddle4"):
                k.delta.pop(M + "Right" + n, None)
            carry(k, bob * math.sin(2 * math.tau * f / frames))
        return write

    return bake(arm, name, frames, pose_at)
