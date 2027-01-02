import { along, facing, runs, type Skip } from './edges';
import { glassPanes } from './glass';
import type { Ground } from './Ground';
import type { Tools } from './kit';
import { distToSegment, type P } from './layout';
import { glassWall } from './penguinHome';

/** What keeps each animal in on Rocky Coast. The penguins' glass is in penguinHome.ts. */
export function coastEdges(ground: Ground, { group, many, random }: Tools): void {
  const one: [number, number, number] = [1, 1, 1];
  const pen = (id: string) => ground.enclosures.find((e) => e.id === id)!.wall;
  /** Where the way in, over or out is, and the lengths beside it that would stick out into it. */
  const open = (pts: P[]): Skip => {
    const walls = ground.walls.filter((w) => w.r === 0.28 && pts.includes(w.a));
    return (x, z) => walls.every((w) => distToSegment(x, z, w.a, w.b).d > 0.02);
  };
  const gaps = (pts: P[], half: number, also: Skip = () => false): Skip => {
    const none = open(pts);
    const wide = pts.filter((p) => none(p.x, p.z));
    return (x, z) => none(x, z) || wide.some((p) => Math.hypot(p.x - x, p.z - z) < half) || also(x, z);
  };

  // Penguins: blocks of ice, with snow on top. Glass at the front, and a gate for the keepers
  const penguins = pen('penguins');
  const glass = glassWall(penguins.pts);
  const panes = penguins.pts.filter((_, i) => glass[i]);
  const door = ground.penGate!;
  const ice = along(penguins.pts, 0.94, gaps(penguins.pts, 0.4, (x, z) => Math.hypot(x - door.x, z - door.z) < door.w / 2 + 0.65 || panes.some((p) => Math.hypot(p.x - x, p.z - z) < 0.15)));
  many('ice_wall', ice.map((s) => ({ ...s, y: -0.02, turn: s.turn + (random() < 0.5 ? Math.PI : 0), size: [1, 0.95 + random() * 0.14, 1] })));

  // Otters: a low fence of woven willow
  const otters = pen('otters');
  many('willow_fence', along(otters.pts, 0.98, gaps(otters.pts, 0.45)).map((s) => ({ ...s, y: -0.02, size: one })));

  // Puffins and sea lions: a sea wall with rope rails, and glass where the seats face the sea lions' water
  const cove = pen('cove');
  const show: Skip = (x, z) => {
    const [mx, my] = [x + ground.halfX, ground.halfZ - z];
    return mx > 25.2 && mx < 44.6 && my < 56.5;
  };
  for (const posts of runs(cove.pts, show, 1.7)) glassPanes(group, posts, { frame: '#2f5f86', post: 0.085, plinth: '#b5b0a4' });
  many('rope_rail', along(cove.pts, 0.96, gaps(cove.pts, 0.45, show)).map((s) => ({ ...facing(cove, s), y: -0.02, size: one })));
}
