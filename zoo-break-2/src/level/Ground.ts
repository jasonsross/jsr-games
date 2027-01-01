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
  readonly harbour = new Shape(curve(LEVEL.harbour, true), true);
  readonly enclosures = LEVEL.enclosures.map((e) => ({
    id: e.id,
    land: e.land,
    wall: new Shape(curve(e.wall, true), true),
    pool: 'pool' in e && e.pool ? new Shape(curve(e.pool, true), true) : null,
    stream: 'stream' in e && e.stream ? { line: new Shape(curve(e.stream.pts), false), w: e.stream.w } : null,
    rocks: e.rocks.map((r) => ({ ...at(r), r: r[2] })),
  }));
  /** Rocks with a net to climb: the lighthouse's, then the puffins' cliff. */
  readonly climbs = [LEVEL.lighthouse, LEVEL.cliff].map((c) => ({
    rock: new Shape(curve(c.rock, true), true),
    height: c.height,
    foot: at(c.net.foot),
    top: at(c.net.top),
  }));
  readonly rock = this.climbs[0].rock;
  readonly cliff = this.climbs[1].rock;
  readonly quay = LEVEL.quay.map((q) => curve(q));
  /** The part of the bridge that lifts. */
  readonly bridge = box(LEVEL.bridge.x - LEVEL.bridge.w / 2, LEVEL.bridge.from, LEVEL.bridge.x + LEVEL.bridge.w / 2, LEVEL.bridge.to, false);
  bridgeDown = false;
  /** The raised bridge stands across its gap in the harbour wall. */
  private readonly bridgeWall: Wall = { a: { x: this.bridge.minX, z: this.bridge.minZ }, b: { x: this.bridge.maxX, z: this.bridge.minZ }, r: 0.25 };
  readonly paths = LEVEL.paths.map((p) => ({ line: new Shape(curve(p.pts), false), w: p.w }));
  readonly docks = LEVEL.docks.map((d) => box(d[0], d[1], d[2], d[3], false));
  readonly board = curve(LEVEL.boardwalk.pts);
  private readonly boardLength = this.board.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - this.board[i].x, p.z - this.board[i].z), 0);

  readonly rounds: Round[] = [
    ...LEVEL.trees.map((t) => ({ ...at(t), r: 0.3 + t[2] * 0.2, tall: true })),
    ...LEVEL.shoreRocks.map((t) => ({ ...at(t), r: t[2] * 0.8, tall: false })),
    ...LEVEL.tables.map((t) => ({ ...at(t), r: 0.55, tall: false })),
  ];
  readonly boxes: Box[] = [
    ...LEVEL.buildings.map((b) => box(b.at[0] - b.size[0] / 2, b.at[1] - b.size[1] / 2, b.at[0] + b.size[0] / 2, b.at[1] + b.size[1] / 2, true)),
    ...LEVEL.crates.map(([x, y]) => box(x - 0.55, y - 0.5, x + 0.55, y + 0.5, true)),
  ];
  readonly walls: Wall[] = [];
  /** Both edges of the boardwalk, for its handrails. */
  readonly rails: P[][] = [[], []];

  readonly cols = LEVEL.size[0] * RES + 1;
  readonly rows = LEVEL.size[1] * RES + 1;
  private readonly heights = new Float32Array(this.cols * this.rows);

  constructor() {
    const half = LEVEL.boardwalk.w / 2;
    for (const e of this.enclosures) this.addWall(e.wall.pts, true, WALL_R, (x, z) => this.boardAt(x, z).d > half + 0.15);
    for (const c of this.climbs) this.addWall(c.rock.pts, true, 0.2);
    for (const q of this.quay) this.addWall(q, false, 0.25);
    for (const r of LEVEL.ropes) this.addWall(r.map(at), false, 0.1);
    const [s0, s1] = LEVEL.seats.map(at);
    this.walls.push({ a: s0, b: s1, r: 0.55 });
    this.board.forEach((p, i) => {
      const q = this.board[Math.min(i + 1, this.board.length - 1)];
      const o = this.board[Math.max(i - 1, 0)];
      const len = Math.hypot(q.x - o.x, q.z - o.z) || 1;
      const nx = (-(q.z - o.z) / len) * half;
      const nz = ((q.x - o.x) / len) * half;
      this.rails[0].push({ x: p.x + nx, z: p.z + nz });
      this.rails[1].push({ x: p.x - nx, z: p.z - nz });
    });
    for (const rail of this.rails) this.addWall(rail, false, 0.1);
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

  /** Nearest point on the boardwalk's middle line, and how far along it that is. */
  private boardAt(x: number, z: number): { d: number; along: number } {
    let best = { d: Infinity, along: 0 };
    let run = 0;
    for (let i = 0; i < this.board.length - 1; i++) {
      const a = this.board[i];
      const b = this.board[i + 1];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const hit = distToSegment(x, z, a, b);
      if (hit.d < best.d) best = { d: hit.d, along: run + hit.t * len };
      run += len;
    }
    return best;
  }

  /** Height of the boardwalk `along` metres from its start: a ramp at each end. */
  boardHeight(along: number): number {
    return LEVEL.boardwalk.height * smooth(0, 1.7, Math.min(along, this.boardLength - along)) + 0.03;
  }

  private land(x: number, z: number): number {
    let y = -1.5 * smooth(-0.7, 2.4, this.harbour.depth(x, z));
    const isl = at(LEVEL.island.at);
    const e = Math.hypot((x - isl.x) / LEVEL.island.r[0], (z - isl.z) / LEVEL.island.r[1]);
    y = Math.max(y, 0.12 - 1.5 * smooth(0.6, 1.9, e));
    for (const enc of this.enclosures) {
      const inside = enc.wall.depth(x, z, 2);
      if (inside <= 0) continue;
      let floor = ENCLOSURE_Y * smooth(0, 0.3, inside);
      if (enc.pool) floor -= 0.95 * smooth(-0.35, 1.1, enc.pool.depth(x, z, 2));
      if (enc.stream) floor -= 0.6 * smooth(-0.35, 0.6, enc.stream.w / 2 - enc.stream.line.distance(x, z, 3));
      y = floor;
    }
    return y;
  }

  /** The land itself, ignoring docks, boardwalk and rock. */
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
    if (this.bridgeDown && inBox(this.bridge, x, z)) return 0.06;
    for (const c of this.climbs) if (c.rock.contains(x, z)) return c.height;
    const b = this.boardAt(x, z);
    if (b.d < LEVEL.boardwalk.w / 2 && b.along > 0 && b.along < this.boardLength) return this.boardHeight(b.along);
    return this.landHeight(x, z);
  }

  isWater(x: number, z: number): boolean {
    return this.height(x, z) < WADE_Y;
  }

  /** Inside an enclosure, off the boardwalk. Nobody playing should ever be here. */
  isEnclosed(x: number, z: number): boolean {
    return this.enclosures.some((e) => e.wall.contains(x, z)) && this.boardAt(x, z).d > LEVEL.boardwalk.w / 2;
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
      for (const w of this.bridgeDown ? this.walls : [...this.walls, this.bridgeWall]) {
        const hit = distToSegment(pos.x, pos.z, w.a, w.b);
        if (hit.d < w.r + r) this.pushFrom(pos, hit.x, hit.z, w.r + r);
      }
      for (const b of this.boxes) {
        const cx = Math.max(b.minX, Math.min(b.maxX, pos.x));
        const cz = Math.max(b.minZ, Math.min(b.maxZ, pos.z));
        this.pushFrom(pos, cx, cz, r);
      }
      const [tx, ty, tr] = LEVEL.lighthouse.tower;
      const t = at([tx, ty]);
      this.pushFrom(pos, t.x, t.z, tr + r);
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
