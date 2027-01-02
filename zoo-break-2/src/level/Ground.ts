import { at, curve, distToSegment, LEVEL, Shape, type P } from './layout';

/** One water level for the harbour and every pool. */
export const WATER_Y = -0.42;
/** Animals that can't swim stop where the ground goes below this. */
const WADE_Y = -0.33;
const ENCLOSURE_Y = -0.2;
const WALL_R = 0.28;
/** Samples per metre. */
const RES = 6;

const smooth = (a: number, b: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export interface Round {
  x: number;
  z: number;
  r: number;
  /** Tall enough to hide behind. */
  tall: boolean;
}
export interface Box {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  tall: boolean;
}
export interface Wall {
  a: P;
  b: P;
  r: number;
}

/** A way over water with a rail along each side. `runs` is how far along each point of the line is. */
export interface Crossing {
  line: P[];
  rails: P[][];
  runs: number[];
  length: number;
  w: number;
  ice: boolean;
  height: (along: number) => number;
}

function box(x0: number, y0: number, x1: number, y1: number, tall: boolean): Box {
  const a = at([x0, y0]);
  const b = at([x1, y1]);
  return { minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minZ: Math.min(a.z, b.z), maxZ: Math.max(a.z, b.z), tall };
}

const inBox = (b: Box, x: number, z: number) => x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ;

/** The shape of the land, what's solid, and who can stand where. Worked out from the layout file. */
export class Ground {
  readonly halfX = LEVEL.size[0] / 2;
  readonly halfZ = LEVEL.size[1] / 2;
  readonly harbour = LEVEL.harbour ? new Shape(curve(LEVEL.harbour, true), true) : null;
  readonly enclosures = LEVEL.enclosures.map((e) => ({
    id: e.id,
    home: !!e.home,
    land: e.land,
    sunk: e.sunk ?? 0,
    wall: new Shape(curve(e.wall, true), true),
    pool: e.pool ? new Shape(curve(e.pool, true), true) : null,
    stream: e.stream ? { line: new Shape(curve(e.stream.pts), false), w: e.stream.w } : null,
    rocks: e.rocks.map((r) => ({ ...at(r), r: r[2] })),
  }));
  /** Rocks with a net to climb. On Rocky Coast: the lighthouse's, then the puffins' cliff. */
  readonly climbs = [
    ...(LEVEL.lighthouse ? [{ ...LEVEL.lighthouse, tower: undefined, posts: [LEVEL.lighthouse.tower] }] : []),
    ...(LEVEL.cliff ? [{ ...LEVEL.cliff, posts: [...LEVEL.cliff.crags, [...LEVEL.cliff.burrows, 1]] }] : []),
    ...(LEVEL.climbs ?? []),
  ].map((c) => ({
    rock: new Shape(curve(c.rock, true), true),
    height: c.height,
    foot: at(c.net.foot),
    top: at(c.net.top),
    /** What stands on top of it, to walk round: the tower, or the cliff's peak and its grassy bank. */
    tower: c.tower ? { ...at(c.tower), r: c.tower[2] } : null,
    posts: [...(c.posts ?? []), ...(c.tower ? [c.tower] : [])].map((p) => ({ ...at(p), r: p[2] })),
  }));
  /** Where each key floats: on the path, the boardwalk or the cliff. */
  keyHeight(m: readonly number[]): number {
    const p = at(m);
    const high = this.overBridge(p.x, p.z);
    return high ? high.y : this.height(p.x, p.z);
  }


  /** High bridges between the tops of two climbs. */
  readonly bridges = (LEVEL.bridges ?? []).map((b) => {
    const line = curve(b.pts);
    const runs = [0];
    line.forEach((p, i) => i && runs.push(runs[i - 1] + Math.hypot(p.x - line[i - 1].x, p.z - line[i - 1].z)));
    return { line, runs, length: runs[runs.length - 1], w: b.w, joins: b.joins, height: b.height };
  });
  /** The gate left open in the wall of the home you start in: +x runs along the wall. */
  readonly startGate = LEVEL.startGate ? { ...at(LEVEL.startGate.at), w: LEVEL.startGate.w } : null;
  readonly paths = LEVEL.paths.map((p) => ({ line: new Shape(curve(p.pts), false), w: p.w }));
  /** The gate the rescued animal comes out of: on its wall, turned so that its +x runs along the wall and its -z points out. */
  readonly penGate = ((gate) => {
    if (!gate) return null;
    const near = at(gate.at);
    const far = (p: P) => Math.hypot(p.x - near.x, p.z - near.z);
    const wall = this.enclosures.map((e) => e.wall).reduce((a, b) => (b.distance(near.x, near.z) < a.distance(near.x, near.z) ? b : a));
    const i = wall.pts.reduce((b, p, k) => (far(p) < far(wall.pts[b]) ? k : b), 0);
    const n = wall.pts.length;
    const [p, a, b] = [wall.pts[i], wall.pts[(i + n - 1) % n], wall.pts[(i + 1) % n]];
    let turn = Math.atan2(-(b.z - a.z), b.x - a.x);
    if (wall.contains(p.x - Math.sin(turn) * 0.6, p.z - Math.cos(turn) * 0.6)) turn += Math.PI;
    return { ...p, turn, w: gate.w, path: new Shape(curve(gate.path), false) };
  })(LEVEL.penGate);
  readonly docks = (LEVEL.docks ?? []).map((d) => box(d[0], d[1], d[2], d[3], false));
  /** Ways over an enclosure. On Rocky Coast: the otters' boardwalk, then the sea ice floating across the cove. */
  readonly crossings: Crossing[] = [
    ...(LEVEL.boardwalk ? [LEVEL.boardwalk] : []),
    ...(LEVEL.iceBridge ? [{ ...LEVEL.iceBridge, ice: true }] : []),
    ...(LEVEL.crossings ?? []),
  ].map((c: NonNullable<typeof LEVEL.crossings>[number]) => {
    const line = curve(c.pts);
    const rails: P[][] = [[], []];
    const runs = [0];
    line.forEach((p, i) => {
      const q = line[Math.min(i + 1, line.length - 1)];
      const o = line[Math.max(i - 1, 0)];
      if (i) runs.push(runs[i - 1] + Math.hypot(p.x - o.x, p.z - o.z));
      const len = Math.hypot(q.x - o.x, q.z - o.z) || 1;
      const nx = (-(q.z - o.z) / len) * (c.w / 2);
      const nz = ((q.x - o.x) / len) * (c.w / 2);
      rails[0].push({ x: p.x + nx, z: p.z + nz });
      rails[1].push({ x: p.x - nx, z: p.z - nz });
    });
    const length = runs[runs.length - 1];
    const ramp = c.ramp ?? 1.7;
    return { line, rails, runs, length, w: c.w, ice: !!c.ice, height: (along) => c.height * smooth(0, ramp, Math.min(along, length - along)) + 0.03 };
  });

  readonly rounds: Round[] = [
    ...LEVEL.trees.map((t) => ({ ...at(t), r: 0.3 + t[2] * 0.2, tall: true })),
    ...(LEVEL.shoreRocks ?? []).map((t) => ({ ...at(t), r: t[2] * 0.8, tall: false })),
    ...(LEVEL.tables ?? []).map((t) => ({ ...at(t), r: 0.55, tall: false })),
    ...(LEVEL.boulders ?? []).map((t) => ({ ...at(t), r: t[2], tall: false })),
    ...(LEVEL.lamps ?? []).map((t) => ({ ...at(t), r: 0.1, tall: false })),
  ];
  readonly boxes: Box[] = [
    ...(LEVEL.buildings ?? []).map((b) => box(b.at[0] - b.size[0] / 2, b.at[1] - b.size[1] / 2, b.at[0] + b.size[0] / 2, b.at[1] + b.size[1] / 2, true)),
    ...(LEVEL.crates ?? []).map(([x, y]) => box(x - 0.55, y - 0.5, x + 0.55, y + 0.5, true)),
    ...(LEVEL.props ?? []).map(({ at: [x, y], size: [w, d], low }) => box(x - w / 2, y - d / 2, x + w / 2, y + d / 2, !low)),
  ];
  readonly walls: Wall[] = [];

  readonly cols = LEVEL.size[0] * RES + 1;
  readonly rows = LEVEL.size[1] * RES + 1;
  private readonly heights = new Float32Array(this.cols * this.rows);

  constructor() {
    for (const e of this.enclosures) this.addWall(e.wall.pts, true, WALL_R, (x, z) => !this.crossingAt(x, z, 0.15) && !(e.home && this.startGate && Math.hypot(x - this.startGate.x, z - this.startGate.z) < this.startGate.w / 2 + 0.25));
    for (const c of this.climbs) this.addWall(c.rock.pts, true, 0.2);
    for (const r of LEVEL.ropes ?? []) this.addWall(r.map(at), false, 0.1);
    const [s0, s1] = (LEVEL.seats ?? []).map(at);
    if (s0) this.walls.push({ a: s0, b: s1, r: 0.55 });
    for (const rail of this.crossings.flatMap((c) => c.rails)) this.addWall(rail, false, 0.1);
    for (let j = 0; j < this.rows; j++) {
      for (let i = 0; i < this.cols; i++) {
        this.heights[j * this.cols + i] = this.land(i / RES - this.halfX, j / RES - this.halfZ);
      }
    }
  }

  private addWall(pts: P[], closed: boolean, r: number, keep: (x: number, z: number) => boolean = () => true): void {
    for (let i = 0; i < (closed ? pts.length : pts.length - 1); i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      if (keep((a.x + b.x) / 2, (a.z + b.z) / 2)) this.walls.push({ a, b, r });
    }
  }

  /** The crossing here, if any, and how far along its middle line this is. */
  private crossingAt(x: number, z: number, margin = 0): { crossing: Crossing; along: number } | null {
    for (const crossing of this.crossings) {
      let best = Infinity;
      let along = 0;
      for (let i = 0; i < crossing.line.length - 1; i++) {
        const hit = distToSegment(x, z, crossing.line[i], crossing.line[i + 1]);
        if (hit.d >= best) continue;
        best = hit.d;
        along = crossing.runs[i] + hit.t * (crossing.runs[i + 1] - crossing.runs[i]);
      }
      if (best <= crossing.w / 2 + margin) return { crossing, along };
    }
    return null;
  }

  private land(x: number, z: number): number {
    let y = this.harbour ? -1.5 * smooth(-0.7, 2.4, this.harbour.depth(x, z)) : 0;
    if (LEVEL.island) {
      const isl = at(LEVEL.island.at);
      const e = Math.hypot((x - isl.x) / LEVEL.island.r[0], (z - isl.z) / LEVEL.island.r[1]);
      y = Math.max(y, 0.12 - 1.5 * smooth(0.6, 1.9, e));
    }
    for (const enc of this.enclosures) {
      const inside = enc.wall.depth(x, z, 2);
      if (inside <= 0 || enc.home) continue;
      let floor = (enc.sunk ? -enc.sunk : ENCLOSURE_Y) * smooth(0, 0.3, inside);
      if (enc.land === 'snow') {
        // Snow lies unevenly and drifts up towards the walls; the pool is deep, with a steep edge.
        floor += 0.05 * Math.sin(x * 1.9 + Math.sin(z * 1.3) * 1.2) * Math.sin(z * 1.6) + 0.16 * smooth(0.1, 0.5, inside) * (1 - smooth(0.5, 1.5, inside));
        floor -= 1.25 * smooth(-0.12, 0.5, enc.pool!.depth(x, z, 2));
      } else if (enc.land === 'shingle') floor -= 1.25 * smooth(-0.5, 1.6, enc.pool!.depth(x, z, 3));
      else if (enc.pool) floor -= 0.95 * smooth(-0.35, 1.1, enc.pool.depth(x, z, 2));
      if (enc.stream) floor -= 0.85 * smooth(-0.35, 0.8, enc.stream.w / 2 - enc.stream.line.distance(x, z, 3));
      y = floor;
    }
    return y;
  }

  /** The land itself, ignoring docks, crossings and rock. */
  landHeight(x: number, z: number): number {
    const u = Math.max(0, Math.min(this.cols - 1.001, (x + this.halfX) * RES));
    const v = Math.max(0, Math.min(this.rows - 1.001, (z + this.halfZ) * RES));
    const i = Math.floor(u);
    const j = Math.floor(v);
    const h = (a: number, b: number) => this.heights[(j + b) * this.cols + i + a];
    return (h(0, 0) * (1 - u + i) + h(1, 0) * (u - i)) * (1 - v + j) + (h(0, 1) * (1 - u + i) + h(1, 1) * (u - i)) * (v - j);
  }

  /** What feet stand on. */
  height(x: number, z: number): number {
    if (this.docks.some((d) => inBox(d, x, z))) return 0.06;
    for (const c of this.climbs) if (c.rock.contains(x, z)) return c.height;
    const on = this.crossingAt(x, z);
    if (on && on.along > 0 && on.along < on.crossing.length) return Math.max(on.crossing.height(on.along), this.landHeight(x, z));
    return this.landHeight(x, z);
  }

  /** The high bridge over this spot, if any: how far along it, and how high it is here. It sags a little in the middle. */
  overBridge(x: number, z: number, margin = 0): { bridge: Ground['bridges'][number]; along: number; y: number } | null {
    for (const bridge of this.bridges) {
      let [best, along] = [Infinity, 0];
      for (let i = 0; i < bridge.line.length - 1; i++) {
        const hit = distToSegment(x, z, bridge.line[i], bridge.line[i + 1]);
        if (hit.d < best) [best, along] = [hit.d, bridge.runs[i] + hit.t * (bridge.runs[i + 1] - bridge.runs[i])];
      }
      const k = along / bridge.length;
      if (best <= bridge.w / 2 - margin) return { bridge, along, y: bridge.height - 1.4 * k * (1 - k) };
    }
    return null;
  }

  /** What someone up on rock `on` stands on here: the rock, or a bridge from it. Null is thin air, or something in the way. */
  high(on: number, x: number, z: number): number | null {
    for (const c of this.together(on).map((i) => this.climbs[i])) {
      if (c.rock.depth(x, z) > 0.4) return c.posts.every((t) => Math.hypot(x - t.x, z - t.z) > t.r + 0.38) ? c.height : null;
    }
    const over = this.overBridge(x, z, 0.3);
    return over && over.bridge.joins.includes(on) ? over.y : null;
  }

  /** The climbs whose tops you can walk between: this one, and any a bridge joins to it. */
  together(on: number): number[] {
    return [on, ...this.bridges.filter((b) => b.joins.includes(on)).flatMap((b) => b.joins.filter((i) => i !== on))];
  }

  /** Standing on something built or floating, rather than on the land. */
  built(x: number, z: number): 'wood' | 'ice' | null {
    if (this.docks.some((d) => inBox(d, x, z))) return 'wood';
    const on = this.crossingAt(x, z);
    return on && on.along > 0 && on.along < on.crossing.length && on.crossing.height(on.along) > this.landHeight(x, z) ? (on.crossing.ice ? 'ice' : 'wood') : null;
  }

  isWater(x: number, z: number): boolean {
    return this.height(x, z) < WADE_Y && !this.isDry(x, z);
  }

  /** In a yard sunk below the paths, where there's no water however low it is. */
  isDry(x: number, z: number, margin = 0): boolean {
    return this.enclosures.some((e) => e.sunk > 0 && (e.wall.contains(x, z) || (margin > 0 && e.wall.distance(x, z, margin) < margin)));
  }

  /** Inside an enclosure, off its crossing. Nobody playing should ever be here. */
  isEnclosed(x: number, z: number): boolean {
    return this.enclosures.some((e) => !e.home && e.wall.contains(x, z)) && !this.crossingAt(x, z);
  }

  private canBe(x: number, z: number, swims: boolean): boolean {
    return Math.abs(x) < this.halfX - 0.5 && Math.abs(z) < this.halfZ - 0.5 && (swims || !this.isWater(x, z));
  }

  /** Moves something round by (dx, dz), sliding along whatever is in the way. Returns true if water stopped it. */
  move(pos: P, dx: number, dz: number, r: number, swims: boolean): boolean {
    let wet = false;
    const len = Math.hypot(dx, dz);
    if (len > 0) {
      const dir = Math.atan2(dx, dz);
      for (const turn of [0, 0.4, -0.4, 0.8, -0.8, 1.25, -1.25]) {
        const go = len * Math.cos(turn);
        const x = pos.x + Math.sin(dir + turn) * go;
        const z = pos.z + Math.cos(dir + turn) * go;
        if (this.canBe(x, z, swims)) {
          pos.x = x;
          pos.z = z;
          break;
        }
        if (turn === 0) wet = !swims && this.isWater(x, z);
      }
    }
    const before = { ...pos };
    this.pushOut(pos, r);
    if (!this.canBe(pos.x, pos.z, swims) && this.canBe(before.x, before.z, swims)) Object.assign(pos, before);
    return wet;
  }

  private pushOut(pos: P, r: number): void {
    for (let pass = 0; pass < 2; pass++) {
      for (const c of this.rounds) this.pushFrom(pos, c.x, c.z, c.r + r);
      for (const w of this.walls) {
        const hit = distToSegment(pos.x, pos.z, w.a, w.b);
        if (hit.d < w.r + r) this.pushFrom(pos, hit.x, hit.z, w.r + r);
      }
      for (const b of this.boxes) {
        const cx = Math.max(b.minX, Math.min(b.maxX, pos.x));
        const cz = Math.max(b.minZ, Math.min(b.maxZ, pos.z));
        this.pushFrom(pos, cx, cz, r);
      }
      if (LEVEL.lighthouse) {
        const [tx, ty, tr] = LEVEL.lighthouse.tower;
        const t = at([tx, ty]);
        this.pushFrom(pos, t.x, t.z, tr + r);
      }
    }
  }

  private pushFrom(pos: P, x: number, z: number, min: number): void {
    const dx = pos.x - x;
    const dz = pos.z - z;
    const d = Math.hypot(dx, dz);
    if (d >= min || d < 1e-5) return;
    pos.x = x + (dx / d) * min;
    pos.z = z + (dz / d) * min;
  }

  /** Room for something this wide, not counting water. */
  isClear(x: number, z: number, r: number): boolean {
    const p = { x, z };
    this.pushOut(p, r);
    return Math.hypot(p.x - x, p.z - z) < 1e-4;
  }
}
