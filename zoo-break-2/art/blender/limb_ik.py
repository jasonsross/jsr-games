"""Pose a skeleton from where its hands and feet must be, instead of guessing joint angles.

Every rotation here is a change from the rest pose, in world space (character faces -Y, Z up).
`Pose` works out the joints itself, so nothing depends on bone roll or a scene update.
"""

import math

from mathutils import Matrix, Quaternion, Vector


def turn(pitch=0.0, roll=0.0, yaw=0.0) -> Matrix:
    """Degrees. +pitch bows forward, +roll leans to the character's left, +yaw turns to its left."""
    return (
        Quaternion((0, 0, 1), math.radians(yaw))
        @ Quaternion((0, 1, 0), math.radians(roll))
        @ Quaternion((1, 0, 0), math.radians(pitch))
    ).to_matrix()


def blend(a: Matrix, b: Matrix, t: float) -> Matrix:
    return a.to_quaternion().slerp(b.to_quaternion(), t).to_matrix()


def frame(direction: Vector, side: Vector) -> Matrix:
    """Axes built from a direction and a rough sideways vector, as matrix columns."""
    y = direction.normalized()
    x = (side - side.dot(y) * y).normalized()
    return Matrix((x, y, x.cross(y))).transposed()


class Pose:
    def __init__(self, arm):
        self.arm = arm
        self.rest = {b.name: b.matrix_local.to_3x3() for b in arm.data.bones}
        self.head = {b.name: b.head_local.copy() for b in arm.data.bones}
        self.parent = {b.name: b.parent.name if b.parent else None for b in arm.data.bones}
        self.order = [b.name for b in arm.data.bones]  # parents come first
        self.clear()

    def clear(self):
        self.delta = {}
        self.root_offset = Vector((0, 0, 0))
        self.short = 0.0  # furthest any limb fell short of its target

    def d(self, name) -> Matrix:
        """World rotation of a bone; follows its parent unless set."""
        while name:
            if name in self.delta:
                return self.delta[name]
            name = self.parent[name]
        return Matrix.Identity(3)

    def pos(self, name) -> Vector:
        p = self.parent[name]
        if not p:
            return self.head[name] + self.root_offset
        return self.pos(p) + self.d(p) @ (self.head[name] - self.head[p])

    def reach(self, upper, lower, end, target: Vector, pole: Vector):
        """Two-joint reach: put `end` on `target`, with the elbow or knee pointing along `pole`."""
        a, b, c = self.head[upper], self.head[lower], self.head[end]
        l1, l2 = (b - a).length, (c - b).length
        start = self.pos(upper)
        to = target - start
        dist = min(max(to.length, abs(l1 - l2) * 1.02), (l1 + l2) * 0.997)
        self.short = max(self.short, to.length - dist)
        to.normalize()
        out = (pole - pole.dot(to) * to).normalized()
        along = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist)
        joint = start + to * along + out * math.sqrt(max(0.0, l1 * l1 - along * along))
        tip = start + to * dist
        rest_out = (b - a) - (b - a).dot((c - a).normalized()) * (c - a).normalized()
        rest_side = rest_out.cross(c - a)
        side = out.cross(to)
        self.delta[upper] = frame(joint - start, side) @ frame(b - a, rest_side).transposed()
        self.delta[lower] = frame(tip - joint, side) @ frame(c - b, rest_side).transposed()

    def key(self, f):
        for name in self.order:
            p = self.parent[name]
            up = self.d(p) if p else Matrix.Identity(3)
            local = self.rest[name].transposed() @ up.transposed() @ self.d(name) @ self.rest[name]
            pb = self.arm.pose.bones[name]
            pb.rotation_mode = "QUATERNION"
            q = local.to_quaternion()
            if pb.rotation_quaternion.dot(q) < 0:
                q.negate()
            pb.rotation_quaternion = q
            pb.location = self.rest[name].transposed() @ self.root_offset if not p else (0, 0, 0)
            pb.scale = (1, 1, 1)
            pb.keyframe_insert("location", frame=f)
            pb.keyframe_insert("rotation_quaternion", frame=f)


def step(phase, duty, sweep, lift, retract=0.25):
    """One limb's cycle. Returns (forward offset, height, stance progress or None, swing progress or None).

    While planted it moves back in a straight line at ground speed, so it cannot slide.
    """
    phase %= 1.0
    if phase < duty:
        u = phase / duty
        return sweep * (0.5 - u), 0.0, u, None
    u = (phase - duty) / (1 - duty)
    m = -sweep * (1 - duty) / duty * retract
    a, b = -sweep / 2, sweep / 2
    h = (2 * u**3 - 3 * u**2 + 1) * a + (u**3 - 2 * u**2 + u) * m + (3 * u**2 - 2 * u**3) * b + (u**3 - u**2) * m
    return h, lift * math.sin(math.pi * u) ** 1.3, None, u
