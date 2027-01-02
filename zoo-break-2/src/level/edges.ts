import type { P } from './layout';

export type Skip = (x: number, z: number) => boolean;

/** Places every so far along an outline, leaving out where `skip` says: for lengths of wall and fence. */
export function along(pts: P[], step: number, skip: Skip = () => false): { x: number; z: number; turn: number }[] {
  const out = [];
  let next = step / 2;
  let run = 0;
  for (let i = 0; i < pts.length; i++) {
    const [a, b] = [pts[i], pts[(i + 1) % pts.length]];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    for (; next < run + len; next += step) {
      const k = (next - run) / len;
      const [x, z] = [a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k];
      if (!skip(x, z)) out.push({ x, z, turn: -Math.atan2(b.z - a.z, b.x - a.x) });
    }
    run += len;
  }
  return out;
}

/** Turns a length of wall so that its front faces the animals, and moves it this far towards them. */
export function facing(wall: { contains: Skip }, s: { x: number; z: number; turn: number }, inward = 0): { x: number; z: number; turn: number } {
  const turn = wall.contains(s.x + Math.sin(s.turn) * 0.4, s.z + Math.cos(s.turn) * 0.4) ? s.turn : s.turn + Math.PI;
  return { x: s.x + Math.sin(turn) * inward, z: s.z + Math.cos(turn) * inward, turn };
}

/** The stretches of an outline where `here` is true, as places for posts about this far apart. */
export function runs(pts: P[], here: Skip, apart: number): P[][] {
  const yes = pts.map((p) => here(p.x, p.z));
  const n = pts.length;
  const out: P[][] = [];
  yes.forEach((g, i) => {
    if (!g || yes[(i + n - 1) % n]) return;
    const run: P[] = [];
    for (let k = i; yes[k % n]; k++) run.push(pts[k % n]);
    const count = Math.max(1, Math.round(run.slice(1).reduce((far, p, k) => far + Math.hypot(p.x - run[k].x, p.z - run[k].z), 0) / apart));
    out.push(Array.from({ length: count + 1 }, (_, k) => run[Math.round(((run.length - 1) * k) / count)]));
  });
  return out;
}
