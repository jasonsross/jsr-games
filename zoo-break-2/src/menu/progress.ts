import { STOPS } from './campaign';

const KEY = 'zb2_progress';
interface Progress {
  won: string[];
  /** For grown-ups: every finished level can be played. */
  all: boolean;
}

/** What's been won, kept in this browser. Without storage (a private window), the game still works and just forgets. */
export function progress(): Progress {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return { won: Array.isArray(p.won) ? p.won.filter((id: unknown) => STOPS.some((s) => s.id === id)) : [], all: p.all === true };
  } catch {
    return { won: [], all: false };
  }
}

function keep(p: Progress): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // Nowhere to keep it
  }
}

export function win(id: string): void {
  const p = progress();
  if (!p.won.includes(id)) keep({ ...p, won: [...p.won, id] });
}
export const openAll = (all: boolean): void => keep({ ...progress(), all });
export const startOver = (): void => keep({ won: [], all: false });

/** The first level is always open, and each one opens the next. */
export function isOpen(id: string, p = progress()): boolean {
  const i = STOPS.findIndex((s) => s.id === id);
  return i >= 0 && !!STOPS[i].ready && (i === 0 || p.all || p.won.includes(id) || p.won.includes(STOPS[i - 1].id));
}

/** Where the monkey stands on the map: the first open level still to win, or else the last one won. */
export function here(p = progress()): string {
  return (STOPS.find((s) => isOpen(s.id, { ...p, all: false }) && !p.won.includes(s.id)) ?? [...STOPS].reverse().find((s) => p.won.includes(s.id)) ?? STOPS[0]).id;
}

/** The level after this one, if it can be played yet. */
export function nextAfter(id: string): string | undefined {
  const s = STOPS[STOPS.findIndex((x) => x.id === id) + 1];
  return s?.ready && STOPS.some((x) => x.id === id) ? s.id : undefined;
}
