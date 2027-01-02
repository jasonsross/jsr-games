// Finds places for lamps, trees and boulders that keep every path clear, and prints them to paste into the layout.
//
//   node tools/level/find-gaps.mjs [trees] [boulders]      how many more of each to look for (default 20 and 12)
//
// Look at the result on the map before keeping it: it knows what is solid, not what looks good or blocks a view.
import { createServer } from 'vite';

const [wantTrees = 20, wantRocks = 12] = process.argv.slice(2).map(Number);
const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const { Ground } = await vite.ssrLoadModule('/src/level/Ground.ts');
const { at, LEVEL } = await vite.ssrLoadModule('/src/level/layout.ts');

const g = new Ground();
const { halfX, halfZ } = g;
let seed = 5;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const round = (v) => +v.toFixed(2);
const map = (p) => [round(p.x + halfX), round(halfZ - p.z)];
/** How far this is from the nearest path, square or stopping place. Negative on one. */
const gap = (x, z) => {
  let d = Math.hypot(x - at(LEVEL.square).x, z - at(LEVEL.square).z) - LEVEL.square[2];
  for (const p of g.paths) d = Math.min(d, p.line.distance(x, z, 3) - p.w / 2);
  for (const s of LEVEL.spots) d = Math.min(d, Math.hypot(x - at(s).x, z - at(s).z) - s[2]);
  return d;
};
const taken = [];
const free = (x, z, r, apart, edge) =>
  Math.abs(x) < halfX - edge - r && Math.abs(z) < halfZ - edge - r && gap(x, z) > r + 0.1 && g.isClear(x, z, r + 0.12) && !g.isWater(x, z) &&
  g.harbour.depth(x, z, 5) < -0.5 && !g.enclosures.some((e) => e.wall.contains(x, z)) && !g.climbs.some((c) => c.rock.contains(x, z)) &&
  taken.every((t) => Math.hypot(t.x - x, t.z - z) > apart + t.r + r);
const look = (want, size, apart, edge, near = Infinity) => {
  const found = [];
  for (let i = 0; i < 9000 && found.length < want; i++) {
    const [x, z] = [(random() - 0.5) * 2 * halfX, (random() - 0.5) * 2 * halfZ];
    const [value, r] = size();
    if (gap(x, z) > near || !free(x, z, r, apart, edge)) continue;
    taken.push({ x, z, r });
    found.push([...map({ x, z }), value]);
  }
  return found;
};
const trees = look(wantTrees, () => { const s = round(0.5 + random() * 0.7); return [s, 0.3 + s * 0.2]; }, 0.5, 0.25);
const boulders = look(wantRocks, () => { const r = round(0.28 + random() * 0.3); return [r, r]; }, 0.25, 0.1, 1.1);
const lamps = [...LEVEL.lamps];
for (const p of g.paths) {
  const pts = p.line.pts;
  let run = 4;
  for (let i = 1; i < pts.length - 1; i++) {
    run += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    if (run < 8) continue;
    const [dx, dz] = [pts[i + 1].x - pts[i - 1].x, pts[i + 1].z - pts[i - 1].z];
    const out = (p.w / 2 + 0.25) / Math.hypot(dx, dz);
    for (const s of [1, -1]) {
      const [x, z] = [pts[i].x - dz * s * out, pts[i].z + dx * s * out];
      if (gap(x, z) < 0.14 || !g.isClear(x, z, 0.2) || g.isEnclosed(x, z) || g.isWater(x, z) || Math.abs(x) > halfX - 1 || Math.abs(z) > halfZ - 1) continue;
      if (lamps.some((l) => Math.hypot(at(l).x - x, at(l).z - z) < 6)) continue;
      lamps.push([...map({ x, z }), round(Math.atan2(z - pts[i].z, pts[i].x - x))]);
      run = 0;
      break;
    }
  }
}
console.log(JSON.stringify({ trees, boulders, lamps: lamps.slice(LEVEL.lamps.length) }));
await vite.close();
