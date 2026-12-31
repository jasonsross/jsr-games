import { describe, expect, it } from 'vitest';
import { ANIMAL_ROSTER } from '../types';
import { isSightClear, KEEPER, updateChase } from './KeeperAwareness';

const tree = { x: 0, z: 0, r: 0.6, blocksSight: true };
const wall = { minX: -2, maxX: 2, minZ: -0.4, maxZ: 0.4, blocksSight: true };

describe('cover', () => {
  it('trees and walls hide you, low props do not', () => {
    expect(isSightClear(0, -2, 0, 2, [tree], [])).toBe(false);
    expect(isSightClear(0, -2, 0, 2, [], [wall])).toBe(false);
    expect(isSightClear(0, -2, 0, 2, [{ ...tree, blocksSight: false }], [{ ...wall, blocksSight: false }])).toBe(true);
  });

  it('only hides you when it is in the way', () => {
    expect(isSightClear(1.5, -2, 1.5, 2, [tree], [])).toBe(true);
    expect(isSightClear(3, -2, 3, 2, [], [wall])).toBe(true);
    expect(isSightClear(-3, 1, 3, 1, [], [wall])).toBe(true);
    expect(isSightClear(0, -3, 0, -1, [tree], [wall])).toBe(true);
  });
});

describe('losing a chasing keeper', () => {
  const chase = () => ({ x: 0, z: 0, unseenFor: 0 });

  it('follows you while he can see you', () => {
    const m = chase();
    expect(updateChase(m, true, { x: 0, z: 0 }, { x: 3, z: 1 }, 0.1)).toBe(false);
    expect(m).toEqual({ x: 3, z: 1, unseenFor: 0 });
  });

  it('heads for where he last saw you, not where you are now', () => {
    const m = chase();
    updateChase(m, true, { x: -4, z: 0 }, { x: 0, z: 0 }, 0.1);
    updateChase(m, false, { x: -4, z: 0 }, { x: 0, z: 1 }, 0.3);
    expect(updateChase(m, false, { x: -4, z: 0 }, { x: 0, z: 4 }, 0.3)).toBe(false);
    expect(m.z).toBe(1);
  });

  it('starts searching at the spot, or when time or distance runs out', () => {
    expect(updateChase({ x: 0, z: 0, unseenFor: 0.5 }, false, { x: 0.5, z: 0 }, { x: 5, z: 0 }, 0.1)).toBe(true);
    expect(updateChase({ x: 5, z: 0, unseenFor: 2.05 }, false, { x: 0, z: 0 }, { x: 5, z: 0 }, 0.1)).toBe(true);
    expect(updateChase(chase(), true, { x: 0, z: 0 }, { x: 9.5, z: 0 }, 0.1)).toBe(true);
  });
});

it('every animal is a little faster than a chasing keeper, never by much', () => {
  for (const a of Object.values(ANIMAL_ROSTER)) {
    expect(a.speed).toBeGreaterThan(KEEPER.chaseSpeed);
    expect(a.speed).toBeLessThan(KEEPER.chaseSpeed * 1.15);
  }
});
