import { describe, expect, it } from 'vitest';
import { ANIMAL_ROSTER, type AnimalId } from '../types';
import { fallClip, NET, netFor, netLandsOn, swingDistance } from './KeeperNet';

const ANIMALS: AnimalId[] = ['monkey', 'penguin', 'elephant'];
const UNIT = 2.1;

describe('keeper net', () => {
  it('catches an animal that stands still where the swing starts', () => {
    for (const a of ANIMALS) {
      expect(netLandsOn({ x: 0, z: 0 }, 0, { x: 0, z: swingDistance(a) }, netFor(a, UNIT))).toBe(true);
    }
  });

  it('can be dodged by a small animal that sidesteps once he has committed', () => {
    const net = netFor('monkey', UNIT);
    const step = ANIMAL_ROSTER.monkey.speed * (NET.lands - NET.commits);
    expect(netLandsOn({ x: 0, z: 0 }, 0, { x: step, z: net.reach }, net)).toBe(false);
  });

  it('opens wide enough to go over each animal', () => {
    for (const a of ANIMALS) expect(netFor(a, UNIT).radius).toBeGreaterThan(ANIMAL_ROSTER[a].radius);
  });
});

describe('keeper fall', () => {
  it('slips, lies dizzy, then gets up', () => {
    const total = 3.2;
    const seen: string[] = [];
    for (let t = 0; t < total; t += 0.05) {
      const clip = fallClip(t, total - t);
      if (seen[seen.length - 1] !== clip) seen.push(clip);
    }
    expect(seen).toEqual(['Slip', 'Dizzy', 'GetUp']);
  });
});
