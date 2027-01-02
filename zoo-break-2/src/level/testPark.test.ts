import { describe, expect, it, vi } from 'vitest';

/** The code must not lean on any one place: this park has no harbour, lighthouse, lever or rescue. */
describe('a level with only the basics', async () => {
  vi.stubGlobal('location', { search: '?level=test-park' });
  vi.resetModules();
  const { at, curve, LEVEL } = await import('./layout');
  const { Ground } = await import('./Ground');
  const { Nav } = await import('./Nav');
  const ground = new Ground();
  const nav = new Nav(ground, 0.46);
  const start = at(LEVEL.start);

  it('is the one that was asked for', () => expect(LEVEL.name).toBe('Test Park'));

  it('can be finished on foot', () => {
    for (const to of [...LEVEL.spots, LEVEL.climbs![0].net.foot, LEVEL.keys[0].at, LEVEL.gates.exit]) expect(nav.walk(start, at(to)), String(to)).toBeLessThan(80);
  });

  it('keeps keepers on open ground', () => {
    for (const r of LEVEL.keepers.routes) for (const p of curve(r.pts, true)) expect(ground.isClear(p.x, p.z, 0.45) && !ground.isWater(p.x, p.z), `${p.x + 16}, ${17 - p.z}`).toBe(true);
  });

  it('has nobody to rescue, and dry land where there is no harbour', () => {
    expect(ground.penGate).toBeNull();
    expect(ground.height(start.x, start.z)).toBe(0);
  });
});
