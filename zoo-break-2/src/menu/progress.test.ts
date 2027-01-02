import { beforeEach, describe, expect, it, vi } from 'vitest';
import { STOPS } from './campaign';
import { here, isOpen, nextAfter, openAll, progress, startOver, win } from './progress';
import { LEVELS } from '../level/layout';

const box = new Map<string, string>();
beforeEach(() => {
  box.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => box.set(k, v) });
});

describe('progress', () => {
  it('starts at the first level, and each win opens the next', () => {
    expect(STOPS.filter((s) => isOpen(s.id)).map((s) => s.id)).toEqual(['bamboo-jungle']);
    expect(here()).toBe('bamboo-jungle');
    win('bamboo-jungle');
    expect(isOpen('rocky-coast')).toBe(true);
    expect(here()).toBe('rocky-coast');
    win('rocky-coast');
    win('rocky-coast');
    expect(progress().won).toEqual(['bamboo-jungle', 'rocky-coast']);
    expect(here()).toBe('rocky-coast');
  });

  it('never opens a level that is not built', () => {
    STOPS.forEach((s) => win(s.id));
    openAll(true);
    expect(STOPS.filter((s) => isOpen(s.id)).every((s) => s.ready)).toBe(true);
    expect(nextAfter('bamboo-jungle')).toBe('rocky-coast');
    expect(nextAfter('front-plaza')).toBeUndefined();
    expect(nextAfter('test-park')).toBeUndefined();
  });

  it('lets grown-ups open everything or start over', () => {
    openAll(true);
    expect(isOpen('rocky-coast')).toBe(true);
    expect(here()).toBe('bamboo-jungle');
    startOver();
    expect(isOpen('rocky-coast')).toBe(false);
  });

  it('survives rubbish and no storage', () => {
    box.set('zb2_progress', '{oops');
    expect(here()).toBe('bamboo-jungle');
    box.set('zb2_progress', '{"won":["gone",3]}');
    expect(progress().won).toEqual([]);
    vi.stubGlobal('localStorage', undefined);
    win('bamboo-jungle');
    expect(here()).toBe('bamboo-jungle');
  });

  it('has a layout for every level that can be played', () => {
    for (const s of STOPS) if (s.ready) expect(Object.keys(LEVELS)).toContain(s.id);
  });
});
