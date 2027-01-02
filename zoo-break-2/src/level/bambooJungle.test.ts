import { describe, expect, it, vi } from 'vitest';

describe('Bamboo Jungle', async () => {
  vi.stubGlobal('location', { search: '?level=bamboo-jungle' });
  vi.resetModules();
  const { at, curve, LEVEL } = await import('./layout');
  const { Ground } = await import('./Ground');
  const { Nav } = await import('./Nav');
  const ground = new Ground();
  const nav = new Nav(ground, 0.46);
  const start = at(LEVEL.start);
  const where = (p: { x: number; z: number }) => `${(p.x + ground.halfX).toFixed(1)}, ${(ground.halfZ - p.z).toFixed(1)}`;

  it('lets the monkey out of its home by the gate, and nowhere else', () => {
    const gate = at(LEVEL.startGate!.at);
    expect(nav.walk(start, gate)).toBeLessThan(6);
    expect(nav.walk(start, at(LEVEL.spots[0]))).toBeLessThan(50);
    expect(ground.isClear(gate.x, gate.z, 0.46)).toBe(true);
    for (const p of curve(LEVEL.enclosures[0].wall, true)) if (Math.hypot(p.x - gate.x, p.z - gate.z) > 1.5) expect(ground.isClear(p.x, p.z, 0.46), where(p)).toBe(false);
  });

  it('reaches every path, both ropes, the first key and the gate on foot', () => {
    const field = nav.distances(start);
    for (const to of [...LEVEL.spots.map(at), ...ground.climbs.map((c) => c.foot), at(LEVEL.keys[0].at), at(LEVEL.gates.exit), ...LEVEL.paths.flatMap((l) => curve(l.pts, false, 2))]) {
      if (Math.abs(to.z) < ground.halfZ - 1) expect(nav.from(to, field), where(to)).toBeLessThan(80);
    }
  });

  it('can be walked from the pagoda to the tree house up on the bridge, past the key', () => {
    const [bridge] = ground.bridges;
    expect(ground.together(0)).toEqual([0, 1]);
    for (const p of bridge.line) expect(ground.high(0, p.x, p.z) ?? ground.high(1, p.x, p.z), where(p)).not.toBeNull();
    for (const c of ground.climbs) expect(ground.high(ground.climbs.indexOf(c), c.top.x, c.top.z), where(c.top)).toBe(c.height);
    const key = at(LEVEL.keys[1].at);
    expect(ground.high(0, key.x, key.z)).toBeGreaterThan(1.5);
    // Not off the side
    expect(ground.high(0, key.x + 1.2, key.z)).toBeNull();
  });

  it('keeps keepers on open ground, out of the home and the other enclosures', () => {
    const stuck = LEVEL.keepers.routes.flatMap((r, i) => curve(r.pts, true).filter((p) => !ground.isClear(p.x, p.z, 0.45) || ground.isEnclosed(p.x, p.z)).map((p) => `keeper ${i + 1} at ${where(p)}`));
    expect(stuck).toEqual([]);
  });
});
