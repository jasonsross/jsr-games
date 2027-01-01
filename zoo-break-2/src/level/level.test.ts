import { describe, expect, it } from 'vitest';
import { Ground, WATER_Y } from './Ground';
import { at, curve, LEVEL } from './layout';
import { Nav } from './Nav';

const ground = new Ground();
const onFoot = new Nav(ground, 0.46);
const swimming = new Nav(ground, 0.46, true);
const start = at(LEVEL.start);
const net = at(LEVEL.lighthouse.net.foot);
const dock = at([25.1, 34.8]);
const landing = at([22.4, 46]);
const cliff = at(LEVEL.cliff.net.foot);
const exit = at(LEVEL.gates.exit);
const where = (p: { x: number; z: number }) => `${(p.x + ground.halfX).toFixed(1)}, ${(ground.halfZ - p.z).toFixed(1)}`;

describe('Rocky Coast', () => {
  it('can be finished: to the net and dock, swim over, then to the cliff and gate', () => {
    expect(onFoot.walk(start, net)).toBeLessThan(45);
    expect(onFoot.walk(net, dock)).toBeLessThan(20);
    expect(swimming.walk(dock, landing)).toBeLessThan(20);
    expect(onFoot.walk(landing, cliff)).toBeLessThan(30);
    expect(onFoot.walk(cliff, exit)).toBeLessThan(65);
  });

  it('needs the penguin: nobody gets to the far side on foot', () => {
    expect(onFoot.walk(start, landing)).toBe(Infinity);
    expect(onFoot.walk(start, exit)).toBe(Infinity);
  });

  it('has a key at every animal home, two on each side, and the gate comes last', () => {
    expect(LEVEL.keys.map((k) => k.home).sort()).toEqual(['otters', 'penguins', 'puffins', 'sealions']);
    const on = (home: string) => at(LEVEL.keys.find((k) => k.home === home)!.at);
    for (const home of ['penguins', 'otters']) expect(onFoot.walk(start, on(home)), home).toBeLessThan(45);
    expect(onFoot.walk(landing, on('sealions'))).toBeLessThan(55);
    // The cliff key is in the open, and so is the top of the net.
    for (const p of [on('puffins'), at(LEVEL.cliff.net.top)]) {
      expect(ground.cliff.depth(p.x, p.z)).toBeGreaterThan(0.45);
      for (const t of ground.climbs[1].posts) expect(Math.hypot(p.x - t.x, p.z - t.z) - t.r).toBeGreaterThan(0.45);
    }
  });

  it('has every path and place to stop open to walk, with no way into an enclosure', () => {
    const reach = swimming.distances(start);
    const spots = [...LEVEL.safeSpots, ...LEVEL.spots, ...LEVEL.docks.map((d) => [(d[0] + d[2]) / 2, (d[1] + d[3]) / 2])].map(at);
    for (const p of [...spots, ...LEVEL.paths.flatMap((l) => curve(l.pts, false, 2))]) {
      if (Math.abs(p.z) < ground.halfZ - 1) expect(swimming.walk(p, start), where(p)).toBeLessThan(180);
    }
    expect([...reach].filter((d) => d < Infinity).length).toBeGreaterThan(5000);
    for (const e of LEVEL.enclosures) expect(ground.isEnclosed(at(e.rocks[0]).x, at(e.rocks[0]).z)).toBe(true);
  });

  it('lets you cross the boardwalk and go round every enclosure', () => {
    const mid = at([34.9, 18.1]);
    expect(onFoot.walk(at([35, 7.5]), mid)).toBeLessThan(12);
    expect(onFoot.walk(mid, at([36.9, 28.2]))).toBeLessThan(12);
    expect(ground.height(mid.x, mid.z)).toBeCloseTo(LEVEL.boardwalk.height + 0.03, 2);
  });

  it('lets you cross the cove on the ice, which floats just above deep water', () => {
    const [south, north] = [at([21.4, 51.6]), at([21.6, 72])];
    const bridge = ground.crossings[1];
    const mid = bridge.line[Math.floor(bridge.line.length / 2)];
    expect(onFoot.walk(south, mid)).toBeLessThan(12);
    expect(onFoot.walk(south, north)).toBeLessThan(25);
    expect(ground.isWater(mid.x, mid.z)).toBe(false);
    expect(ground.height(mid.x, mid.z) - WATER_Y).toBeLessThan(0.35);
    expect(ground.landHeight(mid.x, mid.z)).toBeLessThan(-1);
    // Each side of the cove can also be walked round without it, past its key.
    for (const home of ['puffins', 'sealions']) {
      const way = at(home === 'puffins' ? [3.2, 62] : [49.7, 60]);
      expect(onFoot.walk(south, way) + onFoot.walk(way, north), home).toBeLessThan(75);
    }
  });

  it('keeps keepers on open ground all the way round', () => {
    const stuck: string[] = [];
    for (const [i, route] of LEVEL.keepers.routes.entries()) {
      for (const p of curve(route.pts, true)) {
        if (!ground.isClear(p.x, p.z, 0.45) || ground.isWater(p.x, p.z)) stuck.push(`keeper ${i + 1} at ${where(p)}`);
      }
    }
    expect(stuck).toEqual([]);
  });

  it('never lets a walker into the water or through a wall, whichever way they push', () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const p = { ...start };
    for (let i = 0; i < 60000; i++) {
      if (i % 200 === 0) Object.assign(p, [start, dock, at([34.9, 18.1]), at([11.8, 8.8]), at([20.1, 59])][(i / 200) % 5]);
      const dir = Math.floor(i / 40) * 2.4 + random();
      ground.move(p, Math.sin(dir) * 0.15, Math.cos(dir) * 0.15, 0.46, false);
      if (ground.isWater(p.x, p.z) || ground.isEnclosed(p.x, p.z) || ground.climbs.some((c) => c.rock.contains(p.x, p.z))) {
        throw new Error(`got to ${where(p)}`);
      }
    }
  });
});
