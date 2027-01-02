import type * as THREE from 'three';
import type { BambooTools } from './bambooKit';
import { glassPanes } from './glass';
import type { Ground } from './Ground';
import type { Spot } from './kit';
import type { P } from './layout';

type Skip = (x: number, z: number) => boolean;

/** Places every so far along an outline, leaving out where `skip` says: for lengths of wall and fence. */
function along(pts: P[], step: number, skip: Skip = () => false): { x: number; z: number; turn: number }[] {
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

/** What keeps each animal in: a different kind for each, as in a real zoo. */
export function bambooHomes(ground: Ground, { group, many, random }: BambooTools): void {
  const pen = (id: string) => ground.enclosures.find((e) => e.id === id)!;
  const one: [number, number, number] = [1, 1, 1];
  /** Turns a length of wall so that its front faces the animals, and moves it this far towards them. */
  const facing = (wall: { contains: Skip }, s: { x: number; z: number; turn: number }, inward = 0) => {
    const turn = wall.contains(s.x + Math.sin(s.turn) * 0.4, s.z + Math.cos(s.turn) * 0.4) ? s.turn : s.turn + Math.PI;
    return { x: s.x + Math.sin(turn) * inward, z: s.z + Math.cos(turn) * inward, turn };
  };

  // Pandas: glass where visitors stand, round the west and east ends; a clipped hedge where nobody does
  const pandas = pen('pandas').wall;
  const glazed: Skip = (x, z) => {
    const [mx, my] = [x + ground.halfX, ground.halfZ - z];
    return my < 28.6 && (mx < 14.4 || mx > 22.6);
  };
  const isGlass = pandas.pts.map((p) => glazed(p.x, p.z));
  const n = pandas.pts.length;
  isGlass.forEach((g, i) => {
    if (!g || isGlass[(i + n - 1) % n]) return;
    const run: P[] = [];
    for (let k = i; isGlass[k % n]; k++) run.push(pandas.pts[k % n]);
    const count = Math.round(run.slice(1).reduce((far, p, k) => far + Math.hypot(p.x - run[k].x, p.z - run[k].z), 0) / 1.45);
    glassPanes(group as THREE.Group, Array.from({ length: count + 1 }, (_, k) => run[Math.round(((run.length - 1) * k) / count)]), { frame: '#7d4a2c', post: 0.1, plinth: '#b9a582' });
  });
  many('hedge', along(pandas.pts, 0.94, glazed).map((s) => ({ ...s, y: -0.04, turn: s.turn + (random() < 0.5 ? Math.PI : 0), size: [1, 0.94 + random() * 0.1, 1] })));

  // Red pandas: a yard sunk below the visitors, who look down over a handrail
  const red = pen('redpandas').wall;
  many('sunken_wall', along(red.pts, 0.8).map((s) => ({ ...facing(red, s), y: 0, size: one })));
  many('handrail', along(red.pts, 0.96).map((s) => ({ ...facing(red, s, -0.02), y: 0.08, size: one })));

  // Rhinos: a moat on the visitors' side, and heavy posts with steel cable round the rest
  const { wall: yard, stream } = pen('rhinos');
  const moat: Skip = (x, z) => stream!.line.distance(x, z) < 1;
  many('moat_kerb', along(yard.pts, 0.8, (x, z) => !moat(x, z)).map((s) => ({ ...facing(yard, s), y: 0, size: one })));
  many('cable_post', along(yard.pts, 0.96, moat).map((s) => ({ ...s, y: -0.03, size: one })));

  // Peacocks: low hoops of split bamboo, with flowers behind them
  const lawn = pen('peacocks').wall;
  many('hoop_fence', along(lawn.pts, 0.9).map((s) => ({ ...s, y: -0.02, size: one })));
  many('flower_hedge', along(lawn.pts, 0.9).map((s) => ({ ...facing(lawn, s, 0.34), y: -0.1, size: one })), 0.01);

  // The monkey: tall bamboo poles, lower at the front so that you can see in
  const home = pen('home').wall;
  const gate = ground.startGate!;
  const poles: Spot[] = along(home.pts, 0.96, (x, z) => Math.hypot(x - gate.x, z - gate.z) < gate.w / 2 + 0.5).map((s) => {
    const { turn } = facing(home, s);
    const front = Math.max(0, -Math.cos(turn));
    return { ...s, y: -0.03, size: [1.02, 1.3 - 0.62 * front, 1] };
  });
  many('pole_fence', poles);
}
