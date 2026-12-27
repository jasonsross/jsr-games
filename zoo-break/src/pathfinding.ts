import { WORLD, Vec2, isWalkable } from './layout';

const CELL = 1.25;
const COLS = Math.ceil(WORLD.width / CELL);
const ROWS = Math.ceil(WORLD.depth / CELL);

/**
 * Lightweight 2D grid A* pathfinder built from isWalkable().
 * Allows chasing keepers to route smoothly around fences, ponds, and enclosures.
 */
export class CourtyardNavGrid {
  private blocked: Uint8Array;

  constructor() {
    this.blocked = new Uint8Array(COLS * ROWS);
    this.rebuild();
  }

  rebuild(): void {
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const { x, z } = this.cellToWorld(c, r);
        this.blocked[r * COLS + c] = isWalkable(x, z, false) ? 0 : 1;
      }
    }
  }

  private worldToCell(x: number, z: number): { c: number; r: number } {
    const c = Math.max(0, Math.min(COLS - 1, Math.floor((x + WORLD.halfW) / CELL)));
    const r = Math.max(0, Math.min(ROWS - 1, Math.floor((z + WORLD.halfD) / CELL)));
    return { c, r };
  }

  private cellToWorld(c: number, r: number): Vec2 {
    return {
      x: -WORLD.halfW + (c + 0.5) * CELL,
      z: -WORLD.halfD + (r + 0.5) * CELL,
    };
  }

  private findNearestOpen(c: number, r: number): { c: number; r: number } {
    if (!this.blocked[r * COLS + c]) return { c, r };
    for (let rad = 1; rad <= 4; rad++) {
      for (let dr = -rad; dr <= rad; dr++) {
        for (let dc = -rad; dc <= rad; dc++) {
          const nc = c + dc;
          const nr = r + dr;
          if (nc >= 0 && nc < COLS && nr >= 0 && nr < ROWS && !this.blocked[nr * COLS + nc]) {
            return { c: nc, r: nr };
          }
        }
      }
    }
    return { c, r };
  }

  nearestWalkable(x: number, z: number): Vec2 {
    const raw = this.worldToCell(x, z);
    const open = this.findNearestOpen(raw.c, raw.r);
    return this.cellToWorld(open.c, open.r);
  }

  /**
   * Returns the next smooth world waypoint from `from` toward `to`.
   */
  nextStep(from: Vec2, to: Vec2): Vec2 {
    const startRaw = this.worldToCell(from.x, from.z);
    const goalRaw = this.worldToCell(to.x, to.z);
    const start = this.findNearestOpen(startRaw.c, startRaw.r);
    const goal = this.findNearestOpen(goalRaw.c, goalRaw.r);

    const startIdx = start.r * COLS + start.c;
    const goalIdx = goal.r * COLS + goal.c;
    if (startIdx === goalIdx) return to;

    const total = COLS * ROWS;
    const gScore = new Float32Array(total).fill(Infinity);
    const fScore = new Float32Array(total).fill(Infinity);
    const cameFrom = new Int32Array(total).fill(-1);
    const closed = new Uint8Array(total);
    const open: number[] = [startIdx];

    gScore[startIdx] = 0;
    fScore[startIdx] = Math.hypot(goal.c - start.c, goal.r - start.r);

    const dirs = [
      [1, 0, 1],
      [-1, 0, 1],
      [0, 1, 1],
      [0, -1, 1],
      [1, 1, 1.414],
      [-1, 1, 1.414],
      [1, -1, 1.414],
      [-1, -1, 1.414],
    ];

    let found = false;
    while (open.length > 0) {
      let bestI = 0;
      let bestF = fScore[open[0]];
      for (let i = 1; i < open.length; i++) {
        const f = fScore[open[i]];
        if (f < bestF) {
          bestF = f;
          bestI = i;
        }
      }
      const cur = open.splice(bestI, 1)[0];
      if (cur === goalIdx) {
        found = true;
        break;
      }
      closed[cur] = 1;
      const cc = cur % COLS;
      const cr = Math.floor(cur / COLS);

      for (const [dc, dr, cost] of dirs) {
        const nc = cc + dc;
        const nr = cr + dr;
        if (nc < 0 || nc >= COLS || nr < 0 || nr >= ROWS) continue;
        const nIdx = nr * COLS + nc;
        if (closed[nIdx] || this.blocked[nIdx]) continue;
        // Prevent diagonal corner-cutting through a fence!
        if (dc !== 0 && dr !== 0) {
          if (this.blocked[cr * COLS + nc] || this.blocked[nr * COLS + cc]) continue;
        }
        const tentG = gScore[cur] + cost;
        if (tentG < gScore[nIdx]) {
          cameFrom[nIdx] = cur;
          gScore[nIdx] = tentG;
          fScore[nIdx] = tentG + Math.hypot(goal.c - nc, goal.r - nr);
          if (!open.includes(nIdx)) open.push(nIdx);
        }
      }
    }

    if (!found) return to;

    // Reconstruct path and pick 2 cells ahead for smooth steering
    const chain: number[] = [];
    let cur = goalIdx;
    while (cur !== -1 && cur !== startIdx) {
      chain.push(cur);
      cur = cameFrom[cur];
    }
    if (chain.length === 0) return to;
    const pick = chain[Math.max(0, chain.length - 2)];
    return this.cellToWorld(pick % COLS, Math.floor(pick / COLS));
  }
}
