import rockyCoast from '../../art/levels/rocky-coast.json';
import bambooJungle from '../../art/levels/bamboo-jungle.json';
import testPark from '../../art/levels/test-park.json';

/** Map metres: x right, y up the screen. */
type M = number[];
/** A rock with a net up it. `posts` are [x, y, radius] to walk round on top. */
export interface Climb {
  rock: M[];
  height: number;
  net: { foot: M; top: M };
  posts?: M[];
  /** A tall building on top, [x, y, radius], to walk round. */
  tower?: M;
}
export interface Enclosure {
  id: string;
  /** The player starts in here, and gets out by the `startGate`. */
  home?: boolean;
  land: string;
  /** How far its floor is below the paths, in metres. A yard sunk below the water's level stays dry. */
  sunk?: number;
  wall: M[];
  rocks: M[];
  pool?: M[];
  stream?: { w: number; pts: M[] };
  logs?: M[];
  ledges?: { h: number; pts: M[] }[];
  den?: M;
}
/** A level as written in art/levels. What has a question mark can be left out. */
export interface LevelFile {
  name: string;
  size: M;
  start: M;
  gates: { entry?: M; exit: M };
  /** A gate left unlatched in the home's wall. It swings open when you walk up to it. */
  startGate?: { at: M; w: number };
  paths: { w: number; pts: M[] }[];
  /** Places to stop: [x, y, radius]. */
  spots: M[];
  keys: { home: string; at: M }[];
  /** The marker shows the keys in the order above, for a level that teaches one thing at a time. They can still be taken in any order. */
  keysInOrder?: boolean;
  keepers: { patrolSpeed: number; chaseSpeed: number; noticeTime: number; routes: { /** Less than 1 for someone easy to slip past. */ slow?: number; start: number; pauses: number[]; pts: M[] }[] };
  enclosures: Enclosure[];
  trees: M[];
  /** A paved square: [x, y, radius]. */
  square?: M;
  climbs?: Climb[];
  /** High bridges from the top of one of the `climbs` to another. Keys on their line float above them. */
  bridges?: { w: number; joins: M; height: number; pts: M[] }[];
  /** Ways over an enclosure or water. */
  crossings?: { w: number; height: number; ramp?: number; ice?: boolean; pts: M[] }[];
  harbour?: M[];
  island?: { at: M; r: M };
  docks?: M[];
  shoreRocks?: M[];
  ropes?: M[][];
  seats?: M[];
  crates?: M[];
  boulders?: M[];
  tables?: M[];
  /** What visitors use, such as bins and a snack cart: the middle, its size, and which way it's turned. `low`: keepers see over it. */
  props?: { name: string; at: M; size: M; turn?: number; low?: boolean }[];
  lamps?: M[];
  buildings?: { name: string; at: M; size: M }[];
  /** The gate the rescued animal comes out of. Without one, nobody is rescued in this level. */
  penGate?: { at: M; w: number; path: M[] };
  /** Rocky Coast's own, from before levels had `climbs` and `crossings`. */
  lighthouse?: { rock: M[]; height: number; tower: M; net: { foot: M; top: M }; lever: M };
  cliff?: { rock: M[]; height: number; net: { foot: M; top: M }; crags: M[]; burrows: M };
  boardwalk?: { w: number; height: number; pts: M[] };
  iceBridge?: { w: number; height: number; ramp: number; pts: M[] };
}

/** Every level there is, by the name of its file in art/levels. */
export const LEVELS: Record<string, LevelFile> = { 'bamboo-jungle': bambooJungle, 'rocky-coast': rockyCoast, 'test-park': testPark };

/** A point on the ground in the game: x right, z towards the camera. */
export interface P {
  x: number;
  z: number;
}

/** Which level this page plays: `?level=` in the address, or else the page's own `data-level`. */
export const LEVEL_ID = ((id) => (id in LEVELS ? id : 'rocky-coast'))(new URLSearchParams(globalThis.location?.search).get('level') ?? globalThis.document?.body.dataset.level ?? '');
export const LEVEL = LEVELS[LEVEL_ID];
/** The same, for the files that only ever build Rocky Coast and use all of its parts. */
export const ROCKY = rockyCoast;

/** Map to game. The middle of the map is the origin. */
export function at(m: readonly number[]): P {
  return { x: m[0] - LEVEL.size[0] / 2, z: LEVEL.size[1] / 2 - m[1] };
}

/** A smooth curve through the points, about `step` metres between samples. */
export function curve(pts: readonly (readonly number[])[], closed = false, step = 0.4): P[] {
  const n = pts.length;
  const get = (i: number) => at(closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  const out: P[] = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, d] = [get(i - 1), get(i), get(i + 1), get(i + 2)];
    const count = Math.max(1, Math.round(Math.hypot(c.x - b.x, c.z - b.z) / step));
    for (let k = 0; k < count; k++) {
      const t = k / count;
      const f = (p: number, q: number, r: number, s: number) =>
        q + 0.5 * t * (r - p + t * (2 * p - 5 * q + 4 * r - s + t * (3 * (q - r) + s - p)));
      out.push({ x: f(a.x, b.x, c.x, d.x), z: f(a.z, b.z, c.z, d.z) });
    }
  }
  if (!closed) out.push(get(n - 1));
  return out;
}

export function distToSegment(x: number, z: number, a: P, b: P): { d: number; t: number; x: number; z: number } {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  const px = a.x + dx * t;
  const pz = a.z + dz * t;
  return { d: Math.hypot(x - px, z - pz), t, x: px, z: pz };
}

/** A line or outline that can tell how far away a point is. */
export class Shape {
  private readonly minX: number;
  private readonly maxX: number;
  private readonly minZ: number;
  private readonly maxZ: number;

  constructor(readonly pts: P[], readonly closed: boolean) {
    this.minX = Math.min(...pts.map((p) => p.x));
    this.maxX = Math.max(...pts.map((p) => p.x));
    this.minZ = Math.min(...pts.map((p) => p.z));
    this.maxZ = Math.max(...pts.map((p) => p.z));
  }

  /** Distance to the line, or at least `far` when it's further than that. */
  distance(x: number, z: number, far = 6): number {
    const bx = Math.max(this.minX - x, 0, x - this.maxX);
    const bz = Math.max(this.minZ - z, 0, z - this.maxZ);
    if (Math.hypot(bx, bz) > far) return far;
    let best = Infinity;
    const n = this.pts.length;
    for (let i = 0; i < (this.closed ? n : n - 1); i++) {
      best = Math.min(best, distToSegment(x, z, this.pts[i], this.pts[(i + 1) % n]).d);
    }
    return best;
  }

  contains(x: number, z: number): boolean {
    if (x < this.minX || x > this.maxX || z < this.minZ || z > this.maxZ) return false;
    let inside = false;
    for (let i = 0, j = this.pts.length - 1; i < this.pts.length; j = i++) {
      const a = this.pts[i];
      const b = this.pts[j];
      if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
    }
    return inside;
  }

  /** How far inside the outline a point is; negative outside. */
  depth(x: number, z: number, far = 6): number {
    return this.contains(x, z) ? this.distance(x, z, far) : -this.distance(x, z, far);
  }
}
