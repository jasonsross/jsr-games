import { describe, expect, it } from 'vitest';
import { Pace } from './pace';

describe('the pace of pictures', () => {
  for (const [hz, want] of [[60, 60], [90, 90], [120, 60], [144, 72]]) {
    it(`is even on a ${hz} Hz screen`, () => {
      const pace = new Pace();
      const shown: number[] = [];
      for (let i = 0; i < 300; i++) if (pace.due((i * 1000) / hz + (i % 3) * 0.1)) shown.push((i * 1000) / hz);
      const gaps = shown.slice(1).map((t, i) => t - shown[i]);
      expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(0.01);
      expect(1000 / gaps[0]).toBeCloseTo(want, 3);
      expect(Math.abs(pace.screen - hz)).toBeLessThan(4);
    });
  }
});
