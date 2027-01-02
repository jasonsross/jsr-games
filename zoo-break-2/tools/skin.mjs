// Poses a GLB's skin without a 3D engine, to measure where it touches the ground.
import { readRows } from './glb.mjs';

const TYPES = { 5121: [1, 'readUInt8', 255], 5123: [2, 'readUInt16LE', 65535], 5126: [4, 'readFloatLE', 1] };
const SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

function read({ json, bin }, index) {
  const acc = json.accessors[index];
  const view = json.bufferViews[acc.bufferView];
  const [size, method, full] = TYPES[acc.componentType];
  const n = SIZES[acc.type];
  const stride = view.byteStride ?? n * size;
  const start = (view.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const out = new Float64Array(acc.count * n);
  for (let i = 0; i < acc.count; i++) {
    for (let k = 0; k < n; k++) out[i * n + k] = bin[method](start + i * stride + k * size) / (acc.normalized ? full : 1);
  }
  return out;
}

// Column-major 4x4, as in glTF.
function multiply(a, b) {
  const o = new Float64Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }
  return o;
}

function compose([tx, ty, tz], [x, y, z, w], [sx, sy, sz]) {
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

const REST = { translation: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] };

export class Skin {
  constructor(glb) {
    this.glb = glb;
    this.nodes = glb.json.nodes;
    this.parent = new Map(this.nodes.flatMap((n, i) => (n.children ?? []).map((c) => [c, i])));
    const node = this.nodes.find((n) => n.skin !== undefined);
    const skin = glb.json.skins[node.skin];
    this.joints = skin.joints;
    this.inverse = read(glb, skin.inverseBindMatrices);
    this.parts = glb.json.meshes[node.mesh].primitives.map(({ attributes: a }) => ({
      at: read(glb, a.POSITION), joint: read(glb, a.JOINTS_0), weight: read(glb, a.WEIGHTS_0),
    }));
    this.top = this.joints[0];
    while (this.parent.has(this.top)) this.top = this.parent.get(this.top);
    const rest = this.points(null, 0);
    let low = Infinity, high = -Infinity;
    for (const [y] of rest) { low = Math.min(low, y); high = Math.max(high, y); }
    this.ground = low;
    this.height = high - low;
  }

  local(anim, t) {
    const found = new Map();
    for (const c of anim?.channels ?? []) {
      const s = anim.samplers[c.sampler];
      const keys = this.cached(s.input), rows = this.cached(s.output);
      let i = keys.findIndex(([k]) => k >= t - 1e-6);
      if (i < 0) i = keys.length - 1;
      const h = Math.max(0, i - 1);
      const u = i === h ? 0 : Math.min(1, Math.max(0, (t - keys[h][0]) / (keys[i][0] - keys[h][0])));
      const sign = c.target.path === 'rotation' && rows[h].reduce((n, v, k) => n + v * rows[i][k], 0) < 0 ? -1 : 1;
      let v = rows[h].map((a, k) => a * (1 - u) + sign * rows[i][k] * u);
      if (c.target.path === 'rotation') { const l = Math.hypot(...v); v = v.map((x) => x / l); }
      found.set(`${c.target.node} ${c.target.path}`, v);
    }
    return (i, p) => found.get(`${i} ${p}`) ?? this.nodes[i][p] ?? REST[p];
  }

  cached(index) {
    this.rows ??= new Map();
    if (!this.rows.has(index)) this.rows.set(index, readRows(this.glb, index));
    return this.rows.get(index);
  }

  /** [height, forward] of every point of the skin. */
  points(anim, t) {
    const local = this.local(anim, t);
    const world = new Map();
    const of = (i) => {
      if (!world.has(i)) {
        const m = compose(local(i, 'translation'), local(i, 'rotation'), local(i, 'scale'));
        world.set(i, this.parent.has(i) ? multiply(of(this.parent.get(i)), m) : m);
      }
      return world.get(i);
    };
    const pose = this.joints.map((j, k) => multiply(of(j), this.inverse.subarray(k * 16, k * 16 + 16)));
    const out = [];
    for (const { at, joint, weight } of this.parts) {
      for (let i = 0; i < at.length / 3; i++) {
        let y = 0, z = 0, total = 0;
        for (let k = 0; k < 4; k++) {
          const w = weight[i * 4 + k];
          if (!w) continue;
          const m = pose[joint[i * 4 + k]];
          y += w * (m[1] * at[i * 3] + m[5] * at[i * 3 + 1] + m[9] * at[i * 3 + 2] + m[13]);
          z += w * (m[2] * at[i * 3] + m[6] * at[i * 3 + 1] + m[10] * at[i * 3 + 2] + m[14]);
          total += w;
        }
        out.push([y / total, z / total]);
      }
    }
    return out;
  }

  /** Lowest point of the front half and of the back half, after tipping by `tip` and lifting by `lift`. */
  lowest(anim, t, lift, tip) {
    const c = Math.cos(tip), s = Math.sin(tip);
    this.posed ??= new Map();
    const key = `${anim.name} ${t}`;
    if (!this.posed.has(key)) this.posed.set(key, this.points(anim, t));
    const front = { y: Infinity, z: 0 }, back = { y: Infinity, z: 0 };
    for (const [y0, z0] of this.posed.get(key)) {
      const y = (y0 - this.ground) * c - z0 * s + lift;
      const z = (y0 - this.ground) * s + z0 * c;
      const half = z > 0 ? front : back;
      if (y < half.y) { half.y = y; half.z = z; }
    }
    return { front, back };
  }

  /** Adds the lift and tip to the node above the whole skeleton. */
  move(anim, times, lift, tip, addRows) {
    const input = addRows(this.glb, times.map((t) => [t]), 'SCALAR');
    const shift = [], turn = [];
    times.forEach((t, i) => {
      const local = this.local(anim, t);
      const [x, y, z] = local(this.top, 'translation');
      const c = Math.cos(tip[i]), s = Math.sin(tip[i]);
      const up = y - this.ground;
      shift.push([x, up * c - z * s + lift[i] + this.ground, up * s + z * c]);
      // Multiply by a turn about the sideways axis.
      const a = Math.sin(tip[i] / 2), b = Math.cos(tip[i] / 2);
      const [qx, qy, qz, qw] = local(this.top, 'rotation');
      turn.push([b * qx + a * qw, b * qy - a * qz, b * qz + a * qy, b * qw - a * qx]);
    });
    anim.channels = anim.channels.filter((c) => c.target.node !== this.top || c.target.path === 'scale');
    for (const [path, rows, type] of [['translation', shift, 'VEC3'], ['rotation', turn, 'VEC4']]) {
      anim.samplers.push({ input, output: addRows(this.glb, rows, type), interpolation: 'LINEAR' });
      anim.channels.push({ sampler: anim.samplers.length - 1, target: { node: this.top, path } });
    }
  }
}
