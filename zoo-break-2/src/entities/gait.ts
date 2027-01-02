import type { AnimationAction } from 'three';

/** Ground speed each clip's feet were made for, in body heights per second. */
export const STRIDE = {
  monkey: { Walk: 0.86, Run: 3.44 },
  penguin: { Walk: 0.9, Run: 3.3 },
  elephant: { Walk: 0.85, Run: 3.4 },
  keeper: { Walk: 0.68, Run: 2.5 },
} as const;

type Stride = { Walk: number; Run: number };

/** Walk or run? Switches where both would be equally far from natural, with some give so it doesn't flicker. */
export function pickGait(speed: number, height: number, stride: Stride, current: string): 'Walk' | 'Run' {
  const middle = Math.sqrt(stride.Walk * stride.Run) * height;
  return speed > middle * (current === 'Run' ? 0.85 : 1.15) ? 'Run' : 'Walk';
}

/** How fast to play a clip so the feet keep up with the ground. */
export function gaitRate(speed: number, height: number, clipStride: number): number {
  return Math.min(1.9, Math.max(0.45, speed / (clipStride * height)));
}

/** Plays Walk and Run at the speed the character is really moving. */
export function matchStride(
  actions: Record<string, AnimationAction>,
  speed: number,
  height: number,
  stride: Stride
): void {
  for (const name of ['Walk', 'Run'] as const) {
    if (actions[name]) actions[name].timeScale = gaitRate(speed, height, stride[name]);
  }
}
