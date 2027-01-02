import { afterEach, expect, it, vi } from 'vitest';
import { Sounds } from './Sounds';

afterEach(() => vi.unstubAllGlobals());

it('wakes the sound on an iPhone: with the silent switch on, and after a call', () => {
  const node = () => ({ gain: {}, threshold: {}, ratio: {}, connect: (to: unknown) => to });
  const ctx = { state: 'suspended', sampleRate: 10, createGain: node, createDynamicsCompressor: node, createBuffer: () => ({ getChannelData: () => [] }), resume: vi.fn(async () => void (ctx.state = 'running')) };
  const audioSession = { type: 'auto' };
  vi.stubGlobal('navigator', { audioSession });
  vi.stubGlobal('AudioContext', function () { return ctx; });
  const s = new Sounds();
  s.unlock();
  expect(audioSession.type).toBe('playback');
  expect(s.state).toBe('on');
  ctx.state = 'interrupted';
  s.unlock();
  expect(ctx.resume).toHaveBeenCalledTimes(2);
  expect(s.state).toBe('on');
});
