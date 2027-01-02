import { describe, expect, it, vi } from 'vitest';

describe.each(['rocky-coast', 'bamboo-jungle'])('what visitors use in %s', async (level) => {
  vi.stubGlobal('location', { search: `?level=${level}` });
  vi.resetModules();
  const { at, LEVEL } = await import('./layout');
  const { Ground } = await import('./Ground');
  const ground = new Ground();
  const props = [
    ...(LEVEL.props ?? []).map((p) => ({ name: p.name, at: p.at, ...at(p.at), w: p.size[0] / 2, d: p.size[1] / 2 })),
    ...(LEVEL.tables ?? []).map((t) => ({ name: 'table or bench', at: t.slice(0, 2), ...at(t), w: 0.5, d: 0.5 })),
  ];

  it('stands beside the paths, clear of walls, trees, lamps and everything else', () => {
    const wrong: string[] = [];
    for (const p of props) {
      const name = `${p.name} at ${p.at}`;
      const points = [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => ({ x: p.x + i * p.w, z: p.z + j * p.d })));
      const near = (f: (q: { x: number; z: number }) => number) => Math.min(...points.map((q) => f(q)));
      const path = near((q) => Math.min(...ground.paths.map((l) => l.line.distance(q.x, q.z) - l.w / 2), ...(LEVEL.square ? [Math.hypot(q.x - at(LEVEL.square).x, q.z - at(LEVEL.square).z) - LEVEL.square[2]] : [])));
      if (path < -0.25) wrong.push(`${name}: ${(-path).toFixed(2)} m into a path`);
      const wall = near((q) => Math.min(...ground.enclosures.map((e) => (e.wall.contains(q.x, q.z) ? -1 : e.wall.distance(q.x, q.z)))));
      if (wall < 0.3) wrong.push(`${name}: ${wall.toFixed(2)} m from an enclosure`);
      if (points.some((q) => ground.landHeight(q.x, q.z) < -0.12)) wrong.push(`${name}: in the water`);
      for (const r of ground.rounds) if (Math.hypot(p.x - r.x, p.z - r.z) > 0.01 && near((q) => Math.hypot(q.x - r.x, q.z - r.z) - r.r) < 0) wrong.push(`${name}: into something round at ${(r.x + ground.halfX).toFixed(1)}, ${(ground.halfZ - r.z).toFixed(1)}`);
      if (ground.boxes.filter((b) => p.x + p.w > b.minX && p.x - p.w < b.maxX && p.z + p.d > b.minZ && p.z - p.d < b.maxZ).length > 1) wrong.push(`${name}: into something square`);
    }
    expect(wrong).toEqual([]);
  });
});
