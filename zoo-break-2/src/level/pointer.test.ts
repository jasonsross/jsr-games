import { describe, expect, it } from 'vitest';
import { Ground } from './Ground';
import { Guide } from './Guide';
import { at, LEVEL, type P } from './layout';
import { markerAt, ROOM } from './pointer';

describe('the marker', () => {
  const sizes = [[400, 730], [844, 390], [1400, 800]] as const;
  const buttons = (w: number, h: number) => [
    { left: 14, top: 14, right: 250, bottom: 62 }, { left: w - 66, top: 14, right: w - 14, bottom: 130 },
    { left: w - 210, top: h - 116, right: w - 22, bottom: h - 24 }, { left: 22, top: h - 160, right: 158, bottom: h - 24 },
  ];

  it('is gone when the thing can be seen, and back when a button hides it', () => {
    expect(markerAt(800, 400, [400, 200], [600, 300], 0.5, [], null)).toBeNull();
    expect(markerAt(800, 400, [400, 200], [820, 200], 0, [], null)).not.toBeNull();
    expect(markerAt(800, 400, [400, 200], [760, 40], -0.4, buttons(800, 400), null)).not.toBeNull();
  });

  it('sits at the edge, straight towards the thing', () => {
    expect(markerAt(800, 400, [400, 200], null, 0, [], null)).toEqual({ x: 800 - ROOM, y: 200, turn: 0 });
    for (const [w, h] of sizes) {
      for (let a = -3; a < 3.2; a += 0.1) {
        const m = markerAt(w, h, [w / 2, h / 2], null, a, [], null)!;
        expect(Math.atan2(m.y - h / 2, m.x - w / 2)).toBeCloseTo(a, 5);
        expect(Math.min(m.x, m.y, w - m.x, h - m.y)).toBeCloseTo(ROOM, 5);
      }
    }
  });

  it('never covers a button, and stays at the edge', () => {
    for (const [w, h] of sizes) {
      const areas = buttons(w, h);
      let before = null;
      for (let a = -3.1; a < 3.2; a += 0.02) {
        const m = (before = markerAt(w, h, [w / 2, h / 2], null, a, areas, before))!;
        expect(Math.min(m.x, m.y, w - m.x, h - m.y)).toBeCloseTo(ROOM, 5);
        for (const b of areas) expect(m.x > b.left - 32 && m.x < b.right + 32 && m.y > b.top - 32 && m.y < b.bottom + 32, `${w}x${h} at ${a.toFixed(2)}`).toBe(false);
      }
    }
  });
});

describe('the way it points', () => {
  const ground = new Ground();
  const keys = LEVEL.keys.map((k) => at(k.at));
  const guide = new Guide(ground, keys, at(LEVEL.gates.exit));
  const lever = at(LEVEL.lighthouse!.lever);

  it('always leads there, however roundabout, without walking into anything', () => {
    for (const [freed, got] of [[false, [0, 0, 0, 0]], [false, [1, 1, 0, 0]], [true, [1, 1, 0, 0]], [true, [1, 1, 1, 0]], [true, [1, 1, 1, 1]]] as const) {
      for (let x = 3; x < 50; x += 6) {
        for (let y = 3; y < 78; y += 5) {
          for (const swims of freed ? [false, true] : [false]) {
            const pos: P = at([x, y]);
            if (!ground.isClear(pos.x, pos.z, 0.5) || ground.isEnclosed(pos.x, pos.z) || ground.climbs.some((c) => c.rock.contains(pos.x, pos.z)) || ground.isWater(pos.x, pos.z) || (!freed && y > 34)) continue;
            guide.forget();
            const who = { pos, rock: -1, got: got.map(Boolean), lever: freed ? null : lever, swimmer: freed };
            let goal = guide.next({ ...who, swims });
            const first = goal.p;
            let steps = 0;
            const close = () => Math.hypot(goal.at.x - pos.x, goal.at.z - pos.z) < (goal.climb >= 0 ? 1.8 : 0.8);
            for (; steps < 1500 && !close(); steps++) {
              const d = Math.hypot(goal.way.x - pos.x, goal.way.z - pos.z) || 1;
              // Whoever it takes: the game shows who to switch to at the water.
              ground.move(pos, ((goal.way.x - pos.x) / d) * 0.12, ((goal.way.z - pos.z) / d) * 0.12, 0.45, swims || goal.swim);
              goal = guide.next({ ...who, swims: swims || ground.isWater(pos.x, pos.z) });
            }
            expect(steps, `from ${x}, ${y} to the ${first}, having ${got}`).toBeLessThan(1500);
          }
        }
      }
    }
  }, 60000);
});
