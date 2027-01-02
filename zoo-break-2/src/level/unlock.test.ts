import { afterEach, expect, it, vi } from 'vitest';
import { Sounds } from './Sounds';

afterEach(() => vi.unstubAllGlobals());

it('wakes the sound on an iPhone: with the silent switch on, and after a call', () => {
  const node = () => ({ gain: {}, threshold: {}, ratio: {}, connect: (to: unknown) => to });
  const ctx = { state: 'suspended', currentTime: 0, close: vi.fn(async () => {}), sampleRate: 10, createGain: node, createDynamicsCompressor: node, createBuffer: () => ({ getChannelData: () => [] }), resume: vi.fn(async () => void (ctx.state = 'running')) };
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
  // Claims to run, but its clock stands still
  expect(ctx.close).not.toHaveBeenCalled();
  vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 1000);
  s.unlock();
  expect(ctx.close).toHaveBeenCalledOnce();
  expect(s.state).toBe('on');
});
