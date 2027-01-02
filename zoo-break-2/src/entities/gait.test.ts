import { describe, expect, it } from 'vitest';
import { ANIMAL_ROSTER } from '../types';
import { gaitRate, pickGait, STRIDE } from './gait';

describe('leg speed', () => {
  it('runs at full speed and walks when slow', () => {
    for (const id of ['monkey', 'penguin', 'elephant'] as const) {
      const { speed, targetHeight } = ANIMAL_ROSTER[id];
      expect(pickGait(speed, targetHeight, STRIDE[id], 'Walk')).toBe('Run');
      expect(pickGait(1, targetHeight, STRIDE[id], 'Run')).toBe('Walk');
    }
  });

  it('does not flicker between walk and run near the switch', () => {
    const middle = Math.sqrt(STRIDE.monkey.Walk * STRIDE.monkey.Run);
    expect(pickGait(middle, 1, STRIDE.monkey, 'Walk')).toBe('Walk');
    expect(pickGait(middle, 1, STRIDE.monkey, 'Run')).toBe('Run');
  });

  it('covers the ground the animal covers', () => {
    const { speed, targetHeight } = ANIMAL_ROSTER.monkey;
    const rate = gaitRate(speed, targetHeight, STRIDE.monkey.Run);
    expect(rate * STRIDE.monkey.Run * targetHeight).toBeCloseTo(speed, 5);
  });
});
