import type { Ground } from './Ground';
import type { P } from './layout';

const CELL = 0.4;
const STEPS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.42], [1, -1, 1.42], [-1, 1, 1.42], [-1, -1, 1.42]];

/** Finds the way round walls and water for keepers. */
export class Nav {
  private readonly cols: number;
  private readonly rows: number;
  private readonly open: Uint8Array;

  constructor(private readonly ground: Ground, radius: number, swims = false) {
    this.cols = Math.floor((ground.halfX * 2) / CELL);
    this.rows = Math.floor((ground.halfZ * 2) / CELL);
    this.open = new Uint8Array(this.cols * this.rows);
    for (let i = 0; i < this.open.length; i++) {
      const p = this.middle(i);
      const inPark = Math.abs(p.x) < ground.halfX - 0.5 && Math.abs(p.z) < ground.halfZ - 0.5;
      this.open[i] = Number(
        inPark && (swims || !ground.isWater(p.x, p.z)) && !ground.isEnclosed(p.x, p.z) && ground.isClear(p.x, p.z, radius),
      );
    }
  }

  private middle(i: number): P {
    return { x: ((i % this.cols) + 0.5) * CELL - this.ground.halfX, z: (Math.floor(i / this.cols) + 0.5) * CELL - this.ground.halfZ };
  }

  private cell(p: P): number {
    const c = Math.max(0, Math.min(this.cols - 1, Math.floor((p.x + this.ground.halfX) / CELL)));
    const r = Math.max(0, Math.min(this.rows - 1, Math.floor((p.z + this.ground.halfZ) / CELL)));
    return r * this.cols + c;
  }

  /** The nearest open cell within about a metre. */
  private openCell(p: P): number {
    const start = this.cell(p);
    if (this.open[start]) return start;
    let best = -1;
    let bestD = Infinity;
    for (let dr = -3; dr <= 3; dr++) {
      for (let dc = -3; dc <= 3; dc++) {
        const i = this.cell({ x: p.x + dc * CELL, z: p.z + dr * CELL });
        const m = this.middle(i);
        const d = Math.hypot(m.x - p.x, m.z - p.z);
        if (this.open[i] && d < 1.05 && d < bestD) [best, bestD] = [i, d];
      }
    }
    return best;
  }

  /** How far every cell is from the target, going round things. Infinity when there is no way. */
  distances(to: P): Float32Array {
    const out = new Float32Array(this.open.length).fill(Infinity);
    const start = this.openCell(to);
    if (start < 0) return out;
    out[start] = 0;
    let edge = [start];
    while (edge.length) {
      const next: number[] = [];
      for (const i of edge) {
        const c = i % this.cols;
        for (const [dc, dr, cost] of STEPS) {
          const j = i + dr * this.cols + dc;
          if (c + dc < 0 || c + dc >= this.cols || j < 0 || j >= this.open.length || !this.open[j]) continue;
          // No cutting corners.
          if (dc && dr && !(this.open[i + dc] && this.open[i + dr * this.cols])) continue;
          if (out[i] + cost * CELL < out[j] - 1e-4) {
            out[j] = out[i] + cost * CELL;
            next.push(j);
          }
        }
      }
      edge = next;
    }
    return out;
  }

  /** How far it is to walk between two places. */
  walk(from: P, to: P): number {
    const i = this.openCell(from);
    return i < 0 ? Infinity : this.distances(to)[i];
  }

  /** The same, for a target whose `distances` are known. */
  from(p: P, distances: Float32Array): number {
    const i = this.openCell(p);
    return i < 0 ? Infinity : distances[i];
  }

  private straight(a: P, b: P): boolean {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.2);
    for (let i = 1; i <= n; i++) {
      if (!this.open[this.cell({ x: a.x + ((b.x - a.x) * i) / n, z: a.z + ((b.z - a.z) * i) / n })]) return false;
    }
    return true;
  }

  /** Where to head next to reach the target that `distances` was made for. */
  next(from: P, to: P, distances: Float32Array): P {
    if (this.straight(from, to)) return to;
    let i = this.openCell(from);
    if (i < 0 || distances[i] === Infinity) return to;
    let aim = this.middle(i);
    for (let n = 0; n < 12; n++) {
      let best = i;
      for (const [dc, dr] of STEPS) {
        const j = i + dr * this.cols + dc;
        if (distances[j] < distances[best]) best = j;
      }
      if (best === i) break;
      i = best;
      const p = this.middle(i);
      if (n > 0 && !this.straight(from, p)) break;
      aim = p;
    }
    return aim;
  }
}
