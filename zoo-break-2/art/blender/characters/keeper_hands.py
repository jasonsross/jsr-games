"""Give a keeper real hands: find the fingers in his mesh, add finger bones, clean the paint,
and work out how his fingers close around the net's pole.

Works on any of the keepers, because it measures each one's own hands.
"""

import heapq
import math

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

M = "mixamorig:"
FINGERS = ("Thumb", "Index", "Middle", "Ring", "Pinky")
POLE = 0.009  # radius of the net's pole


def unit(v):
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


def smooth(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


def rot(axis, degrees):
    return np.array(Quaternion(Vector(axis), math.radians(degrees)).to_matrix())


class Hand:
    """One measured hand. All positions are in the rest pose."""

    def __init__(self, arm, mesh, side):
        self.side, self.name = side, "Left" if side > 0 else "Right"
        bones = arm.data.bones
        self.elbow = np.array(bones[M + self.name + "ForeArm"].head_local)
        self.axis = unit(np.array(bones[M + self.name + "Hand"].head_local) - self.elbow)
        self.measure(mesh)

    def measure(self, mesh, wrist_t=None):
        side = self.side
        co = np.array([v.co for v in mesh.data.vertices])
        # The mesh is split along texture seams; join those points up again.
        spot = {}
        self.spot = np.array([spot.setdefault(tuple(np.round(c, 5)), len(spot)) for c in co])
        self.co = co = np.array(list(spot))
        near = [set() for _ in co]
        for e in mesh.data.edges:
            a, b = self.spot[e.vertices[0]], self.spot[e.vertices[1]]
            if a != b:
                near[a].add(b)
                near[b].add(a)
        self.t = t = (co - self.elbow) @ self.axis  # distance down the forearm
        self.near = near
        area = (co[:, 0] * side > 0.17) & (co[:, 2] > 0.28) & (co[:, 2] < 0.58)

        # Distance along the skin from the forearm. Fingertips are its peaks.
        far = np.full(len(co), 9.0)
        queue = [(max(0.0, t[i] - 0.058), i) for i in np.where(area & (abs(t - 0.07) < 0.012))[0]]
        for d, i in queue:
            far[i] = d
        heapq.heapify(queue)
        while queue:
            d, i = heapq.heappop(queue)
            if d > far[i]:
                continue
            for j in near[i]:
                n = d + np.linalg.norm(co[i] - co[j])
                if area[j] and t[j] > 0.05 and n < far[j]:
                    far[j] = n
                    heapq.heappush(queue, (n, j))
        self.far = far = np.where(far < 9, far, 0)

        # Lower a waterline from the tips: where two islands meet is the web between two fingers.
        group, members, found = {}, {}, []
        root = lambda x: x if group[x] == x else root(group[x])
        for i in sorted(np.where(far > 0)[0], key=lambda i: -far[i]):
            group[i], members[i] = i, [i]
            for j in near[i]:
                if j not in group:
                    continue
                a, b = root(i), root(j)
                if a == b:
                    continue
                if far[a] < far[b]:
                    a, b = b, a
                if far[b] - far[i] > 0.012 and far[b] > 0.08:
                    found.append((b, far[i], list(members[b])))
                group[b] = a
                members[a] += members[b]
        longest = int(np.argmax(far))
        web = max(w for _, w, _ in found)
        rest = {i for _, _, m in found for i in m}
        found.append((longest, web, [i for i in self.above(longest, web, near) if i not in rest]))
        assert len(found) == 5, f"{self.name} hand: found {len(found)} fingers"
        found.sort(key=lambda f: far[f[0]])
        thumb, others = found[0], found[1:]

        at = lambda lo, hi: co[(t > lo) & (t < hi) & (far > 0)]
        girth = {q: np.median(np.linalg.norm(np.cross(at(q - 0.011, q + 0.011) - at(q - 0.011, q + 0.011).mean(0), self.axis), axis=1))
                 for q in np.arange(0.084, 0.115, 0.003)}
        self.wrist_t = wrist_t or min(girth, key=girth.get) + 0.004
        ring = at(self.wrist_t - 0.012, self.wrist_t + 0.012)
        self.wrist = (ring.min(0) + ring.max(0)) / 2
        self.wrist += self.axis * (self.wrist_t - (self.wrist - self.elbow) @ self.axis)

        tips = {id(f): co[f[0]] for f in found}
        knuckles = np.mean([co[f[2]].mean(0) for f in others], axis=0)
        self.fwd = unit(knuckles - self.wrist)
        spread = tips[id(thumb)] - np.mean([tips[id(f)] for f in others], axis=0)
        others.sort(key=lambda f: -tips[id(f)] @ unit(spread - spread @ self.fwd * self.fwd))
        across = tips[id(others[0])] - tips[id(others[3])]
        self.thumbward = unit(across - across @ self.fwd * self.fwd)
        self.palm = np.cross(self.fwd, self.thumbward) * side
        if self.palm @ np.array([-0.651 * side, 0.222, -0.726]) < 0:
            self.palm = -self.palm

        self.joints, self.radius, self.members, self.web = {}, {}, {}, {}
        for name, (tip, web, who) in zip(FINGERS, [thumb, *others]):
            who = np.array(who)
            pts, d = co[who], far[who]
            low = pts[d < web + 0.35 * (far[tip] - web)].mean(0)
            high = pts[d > web + 0.6 * (far[tip] - web)].mean(0)
            way = unit(high - low)
            end = low + way * ((pts - low) @ way).max()
            start = low + way * ((pts - low) @ way).min()
            free = np.linalg.norm(end - start)
            self.radius[name] = float(np.median(np.linalg.norm(np.cross(pts - low, way), axis=1)))
            if name == "Thumb":
                root_at = self.wrist + (start - self.wrist) * 0.35 + self.palm * 0.002
                self.joints[name] = [root_at, start + way * free * 0.05, start + way * free * 0.52, end]
            else:
                knuckle = start - (way * 0.6 + self.fwd * 0.4) * free * 0.30
                length = np.linalg.norm(end - knuckle)
                line = lambda s: knuckle + (end - knuckle) * s
                self.joints[name] = [knuckle, line(0.44), line(0.73), end]
                del length
            self.members[name], self.web[name] = who, web

    def above(self, tip, level, near):
        seen, todo = {tip}, [tip]
        while todo:
            for j in near[todo.pop()]:
                if j not in seen and self.far[j] > level:
                    seen.add(j)
                    todo.append(j)
        return list(seen)

    # ------------------------------------------------------------ closing around the pole

    def plan_grip(self):
        """Where the pole lies across the palm, and how far each finger curls to touch it."""
        J, n = self.joints, self.palm
        knuckles = np.mean([J[f][0] for f in FINGERS[1:]], axis=0)
        # Slightly diagonal across the palm, as people hold a stick.
        self.pole = unit(self.thumbward + 0.16 * self.fwd)
        at = knuckles - self.fwd * 0.003
        skin = self.co[(self.far > 0) & (np.linalg.norm(np.cross(self.co - at, n), axis=1) < 0.017)]
        self.grip = at + n * (((skin - at) @ n).max() + POLE * 0.7)

        self.shapes = {"rest": {}, "relaxed": {}, "grip": {}, "fist": {}, "point": {}}
        for f in FINGERS[1:]:
            j = J[f]
            hinge = unit(np.cross(unit(j[3] - j[0]), n))
            if (np.cross(hinge, unit(j[3] - j[0])) @ n) < 0:
                hinge = -hinge
            turns = self.close_finger(f, hinge)
            for shape, angles in (("rest", (0, 0, 0)), ("relaxed", (12, 30, 42)), ("grip", turns), ("fist", (70, 150, 200)),
                                  ("point", (4, 10, 14) if f == "Index" else (62, 140, 185))):
                self.shapes[shape][f] = [rot(hinge, a) for a in angles]
        self.shapes["rest"]["Thumb"] = [np.eye(3)] * 3
        self.shapes["relaxed"]["Thumb"] = [rot(self.fwd, 0), rot(self.fwd, 0), rot(self.fwd, 0)]
        self.shapes["grip"]["Thumb"] = self.close_thumb()
        self.shapes["fist"]["Thumb"] = self.shapes["point"]["Thumb"] = self.shapes["grip"]["Thumb"]

    def tip(self, f, shape):
        """Where a fingertip is, measured from the wrist, in the hand's rest directions."""
        j = self.joints[f]
        end = j[0] + sum(self.shapes[shape][f][k] @ (j[k + 1] - j[k]) for k in range(3))
        return end - self.wrist

    def close_finger(self, f, hinge):
        """Bend each joint until the finger lies on the pole, staying near a comfortable curl."""
        j, touch = self.joints[f], POLE + self.radius[f] * 0.85
        steps = [np.arange(20, 91, 5), np.arange(20, 106, 5), np.arange(10, 71, 5)]
        a, b, c = (g.ravel() for g in np.meshgrid(*steps, indexing="ij"))
        turn = np.array([rot(hinge, q) for q in range(0, 271, 5)])
        at, cost = np.tile(j[0], (len(a), 1)), ((a - 55) / 25) ** 2 + ((b - 70) / 25) ** 2 + ((c - 35) / 20) ** 2
        for k, total in enumerate((a, a + b, a + b + c)):
            end = at + turn[total // 5] @ (j[k + 1] - j[k])
            line = at[:, None] + (end - at)[:, None] * np.linspace(0.1, 1, 7)[:, None] - self.grip
            dist = np.linalg.norm(line - (line @ self.pole)[..., None] * self.pole, axis=2).min(1)
            cost = cost + (np.clip(touch - dist, 0, None) / 0.0015) ** 2 + (np.clip(dist - touch, 0, None) / 0.003) ** 2 * (k > 0)
            if k == 1:  # round the outside of the pole, not between it and the palm
                cost = cost + (np.clip(0.008 - (end - self.grip) @ self.palm, 0, None) / 0.002) ** 2
            at = end
        i = int(np.argmin(cost))
        return a[i], a[i] + b[i], a[i] + b[i] + c[i]

    def close_thumb(self):
        """Try many thumb poses; keep the most comfortable one that lies on the pole beside the fingers."""
        j, r = self.joints["Thumb"], self.radius["Thumb"]
        index = self.placed("Index", self.shapes["grip"]["Index"])
        rng = np.random.default_rng(1)
        best = (1e9, None)
        for _ in range(6000):
            a, b, c, d = rng.uniform(-60, 60), rng.uniform(-50, 50), rng.uniform(-10, 60), rng.uniform(-10, 70)
            base = rot(self.pole, a) @ rot(self.fwd, b)
            hinge = unit(np.cross(unit(j[3] - j[1]), rot(self.pole, 90) @ unit(j[3] - j[1])))
            m1 = base @ rot(hinge, c)
            m2 = m1 @ rot(hinge, d)
            pts = [j[0]]
            for m, k in ((base, 0), (m1, 1), (m2, 2)):
                pts.append(pts[-1] + m @ (j[k + 1] - j[k]))
            line = np.concatenate([pts[k] + (pts[k + 1] - pts[k]) * np.linspace(0, 1, 6)[:, None] for k in (1, 2)])
            rel = line - self.grip
            away = rel - (rel @ self.pole)[:, None] * self.pole
            dist = np.linalg.norm(away, axis=1)
            want = POLE + r * 0.9
            tip = away[-2] / dist[-2]
            fingers = np.concatenate([index[k] + (index[k + 1] - index[k]) * np.linspace(0, 1, 6)[:, None] for k in range(3)])
            clear = np.linalg.norm(line[:, None] - fingers[None], axis=2).min()
            cost = (
                (np.clip(want - dist, 0, None).max() / 0.002) ** 2
                + ((dist[-2] - want) / 0.004) ** 2
                + (np.clip((r + self.radius["Index"]) * 0.85 - clear, 0, None) / 0.002) ** 2
                + 2.5 * (1 - tip @ self.palm)
                + (a * a + b * b + c * c + d * d) / 60**2 * 0.7
            )
            if cost < best[0]:
                best = (cost, [base, m1, m2])
        self.thumb_cost = best[0]
        return best[1]

    def placed(self, finger, turns):
        j = self.joints[finger]
        pts = [j[0]]
        for k in range(3):
            pts.append(pts[-1] + turns[k] @ (j[k + 1] - j[k]))
        return pts


# ---------------------------------------------------------------- changing the model

def shrink(mesh, hand: Hand, size):
    """Scale a hand about its wrist, easing in so the wrist stays joined up."""
    t = hand.t[hand.spot]
    amount = 1 + (size - 1) * smooth((t - hand.wrist_t + 0.012) / 0.03)
    inside = hand.far[hand.spot] > 0
    for v, a, use in zip(mesh.data.vertices, amount, inside):
        if use:
            v.co = Vector(hand.wrist + (np.array(v.co) - hand.wrist) * a)
    mesh.data.update()


def add_bones(arm, hands):
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm.data.edit_bones
    for h in hands:
        side = M + h.name
        old = eb.get(side + "HandMiddle4")
        if old:
            eb.remove(old)
        fore, hand = eb[side + "ForeArm"], eb[side + "Hand"]
        hand.use_connect = False
        fore.tail = hand.head = Vector(h.wrist)
        hand.tail = Vector(h.wrist + h.fwd * 0.05)
        twist = eb.new(side + "ForeArmTwist")
        twist.head, twist.tail, twist.parent = fore.head.lerp(fore.tail, 0.5), fore.tail.copy(), fore
        for f in FINGERS:
            parent = hand
            for k in range(3):
                b = eb.new(f"{side}Hand{f}{k + 1}")
                b.head, b.tail, b.parent = Vector(h.joints[f][k]), Vector(h.joints[f][k + 1]), parent
                parent = b
    bpy.ops.object.mode_set(mode="OBJECT")


def weigh(mesh, h: Hand):
    """Tie the forearm, palm and each finger to their own bones."""
    side = M + h.name
    groups = mesh.vertex_groups
    get = lambda n: groups.get(n) or groups.new(name=n)
    old = groups.get(side + "HandMiddle4")
    if old:
        groups.remove(old)
    names = [side + "ForeArm", side + "ForeArmTwist", side + "Hand"] + [f"{side}Hand{f}{k}" for f in FINGERS for k in (1, 2, 3)]
    n = len(h.co)
    W = {name: np.zeros(n) for name in names}
    hand = smooth((h.t - h.wrist_t + 0.013) / 0.026)
    twist = smooth((h.t - 0.02) / (h.wrist_t - 0.03))
    W[side + "Hand"] = hand.copy()
    W[side + "ForeArmTwist"] = (1 - hand) * twist
    W[side + "ForeArm"] = (1 - hand) * (1 - twist)
    for f in FINGERS:
        j = h.joints[f]
        r = h.radius[f]
        who = np.zeros(n, bool)
        who[h.members[f]] = True
        # How far along the finger each point is, and how strongly it follows the first bone.
        axis = unit(j[3] - j[0]) if f != "Thumb" else unit(j[3] - j[1])
        s = (h.co - j[0]) @ axis
        knee = [(j[k] - j[0]) @ axis for k in (1, 2)]
        soft = r * 1.1
        into2 = smooth((s - knee[0] + soft) / (2 * soft))
        into3 = smooth((s - knee[1] + soft) / (2 * soft))
        if f == "Thumb":
            seg = j[1] - j[0]
            u = np.clip((h.co - j[0]) @ seg / (seg @ seg), 0, 1)
            d = np.linalg.norm(h.co - j[0] - u[:, None] * seg, axis=1)
            follow = np.where(who, 1.0, 0.8 * smooth(1 - (d - r * 0.9) / (r * 1.6)) * smooth(u * 1.6))
        else:
            d = np.linalg.norm(np.cross(h.co - j[0], axis), axis=1)
            follow = np.where(who, 1.0, 0.65 * smooth(1 - (d - r * 0.7) / (r * 1.0))) * smooth((s + soft) / (2 * soft))
        follow = np.where(h.far > 0, follow, 0) * hand
        into2, into3 = np.where(who, into2, 0), np.where(who, into3, 0)
        W[side + "Hand"] = np.clip(W[side + "Hand"] - follow, 0, None)
        W[f"{side}Hand{f}1"] = follow * (1 - into2)
        W[f"{side}Hand{f}2"] = follow * into2 * (1 - into3)
        W[f"{side}Hand{f}3"] = follow * into2 * into3
    # Share each point's weights with its neighbours, so the skin folds instead of spiking.
    stack = np.array([W[name] for name in names])
    hub = [np.array(list(q)) if q else np.array([i]) for i, q in enumerate(h.near)]
    for _ in range(4):
        stack_next = stack.copy()
        for i in np.where(h.far > 0)[0]:
            stack_next[:, i] = 0.5 * stack[:, i] + 0.5 * stack[:, hub[i]].mean(1)
        stack = stack_next
    W = dict(zip(names, stack))
    use = (h.far > 0) & (h.t > 0.035)
    total = sum(W.values())
    ids = np.where(use[h.spot])[0]
    # Keep whatever the elbow already shares with the upper arm; hand over only the rest.
    upper = groups.get(side + "Arm")
    share = np.zeros(len(ids))
    for q, i in enumerate(ids):
        for g in mesh.data.vertices[i].groups:
            if upper and g.group == upper.index:
                share[q] = g.weight * (1 - smooth((h.t[h.spot[i]] - 0.035) / 0.03))
    for g in groups:
        g.remove(ids.tolist())
    for q, i in enumerate(ids):
        p = h.spot[i]
        if upper and share[q] > 1e-3:
            upper.add([int(i)], float(share[q]), "REPLACE")
        best = sorted(((W[name][p] / total[p] * (1 - share[q]), name) for name in names), reverse=True)[: 3 if share[q] > 1e-3 else 4]
        scale = (1 - share[q]) / sum(w for w, _ in best)
        for w, name in best:
            if w > 1e-3:
                get(name).add([int(i)], float(w * scale), "REPLACE")


def clean_paint(mesh, hands):
    """Lift the dark outlines painted between and at the ends of the fingers to the hand's own skin tone."""
    image = next(n.image for m in mesh.data.materials for n in m.node_tree.nodes
                 if n.type == "TEX_IMAGE" and n.image and any(l.to_socket.name == "Base Color" for o in n.outputs for l in o.links))
    w, h_ = image.size
    px = np.empty(w * h_ * 4, np.float32)
    image.pixels.foreach_get(px)
    px = px.reshape(h_, w, 4)
    uv = np.empty(len(mesh.data.loops) * 2, np.float32)
    mesh.data.uv_layers.active.data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2) * (w, h_)
    mesh.data.calc_loop_triangles()
    lum = lambda c: c @ np.array([0.3, 0.59, 0.11])
    for h in hands:
        depth = smooth((h.far - (h.wrist_t - 0.045)) / 0.03)
        amount = np.full((h_, w), 0.0, np.float32)
        for tri in mesh.data.loop_triangles:
            spots = h.spot[list(tri.vertices)]
            if depth[spots].max() <= 0 or h.t[spots].min() < h.wrist_t - 0.02:
                continue
            p = uv[list(tri.loops)]
            lo, hi = np.floor(p.min(0) - 2).astype(int), np.ceil(p.max(0) + 2).astype(int)
            lo, hi = np.maximum(lo, 0), np.minimum(hi, (w - 1, h_ - 1))
            gx, gy = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1))
            e1, e2 = p[1] - p[0], p[2] - p[0]
            det = e1[0] * e2[1] - e1[1] * e2[0]
            if abs(det) < 1e-6:
                continue
            dx, dy = gx + 0.5 - p[0][0], gy + 0.5 - p[0][1]
            b = (dx * e2[1] - dy * e2[0]) / det
            c = (dy * e1[0] - dx * e1[1]) / det
            edge = 2.0 / max(1.0, math.sqrt(abs(det)))  # spill two pixels over the seams
            inside = (b > -edge) & (c > -edge) & (b + c < 1 + edge)
            v = np.clip(depth[spots[0]] * (1 - b - c) + depth[spots[1]] * b + depth[spots[2]] * c, 0, 1)
            cell = amount[gy, gx]
            amount[gy, gx] = np.where(inside, np.maximum(cell, v), cell)
        mask = amount > 0
        c = px[mask][:, :3]
        L = lum(c)
        tone = np.median(c[(L > np.percentile(L, 55)) & (L < np.percentile(L, 92))], axis=0)
        dark = smooth((0.98 - L / lum(tone)) / 0.16) * 0.9 * amount[mask]
        px[mask, :3] = c * (1 - dark[:, None]) + tone * dark[:, None]
    fixed = bpy.data.images.new("albedo", w, h_, alpha=False)
    fixed.colorspace_settings.name = image.colorspace_settings.name
    fixed.pixels.foreach_set(px.ravel())
    fixed.update()
    fixed.pack()
    for m in mesh.data.materials:
        for n in m.node_tree.nodes:
            if n.type == "TEX_IMAGE" and n.image == image:
                n.image = fixed


def fit(arm, mesh, size=1.0):
    """Do all of the above to a keeper in his rest pose. Returns {side: Hand}."""
    hands = [Hand(arm, mesh, 1), Hand(arm, mesh, -1)]
    even = sum(h.wrist_t for h in hands) / 2
    for h in hands:
        h.measure(mesh, even)
        if size != 1:
            shrink(mesh, h, size)
    if size != 1:
        for h in hands:
            h.measure(mesh, even)
    clean_paint(mesh, hands)
    add_bones(arm, hands)
    for h in hands:
        h.plan_grip()
        weigh(mesh, h)
    return {h.side: h for h in hands}
