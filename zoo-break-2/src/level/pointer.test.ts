import { describe, expect, it } from 'vitest';
import { Ground } from './Ground';
import { Guide } from './Guide';
import { at, LEVEL, type P } from './layout';
import { markerAt } from './pointer';

describe('the marker', () => {
  it('sits over what it is for, and under it only at the top of the screen', () => {
    expect(markerAt(800, 400, [400, 200], [600, 300], 0, false)).toEqual({ x: 600, y: 230, turn: 90, inView: true });
    expect(markerAt(800, 400, [400, 200], [600, 60], 0, false)).toEqual({ x: 600, y: 130, turn: -90, inView: true });
  });

  it('stays beside the animal and on the screen when the thing is out of sight', () => {
    for (const [w, h] of [[400, 730], [844, 390], [1400, 800]]) {
      for (let a = -3; a < 3.2; a += 0.3) {
        for (const thing of [null, [w + 200, 50]] as const) {
          const m = markerAt(w, h, [w / 2, h / 2], thing, a, false);
          expect(m.inView).toBe(false);
          expect(m.x > 50 && m.x < w - 50 && m.y > 50 && m.y < h - 50).toBe(true);
          expect(Math.atan2(m.y - h / 2, m.x - w / 2)).toBeCloseTo(a, 5);
        }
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
