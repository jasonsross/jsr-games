import { ANIMAL_ROSTER, type AnimalId } from '../types';

/**
 * The keeper's net swing and his fall. The net is part of his model, so these numbers match
 * the motions in art/blender/characters/keeper_motions.py. Times in seconds.
 */
export const NET = {
  /** The net comes down this long after he starts the swing. Move out of the way before then. */
  lands: 0.3,
  /** He stops steering this long into the swing. A sidestep after this dodges it. */
  commits: 0.1,
  swingEnds: 0.5,
  /** After a miss he's off balance; after you break free it takes him longer. */
  missRecovery: 1.0,
  breakFreeRecovery: 1.9,
  /** Near edge of the hoop in front of him, and hoop radius in the swing, in model heights. */
  rimAhead: 0.555,
  hoop: 0.17 * 1.7,
} as const;

const SLIP = 0.9;
const GET_UP = 1.1;

/** How much bigger the net gets for this animal. */
const FIT: Record<AnimalId, number> = { monkey: 1.2, penguin: 1.1, elephant: 1.9 };

/** Size of the net for this animal, in metres. `unit` is metres per model height. */
export function netFor(animal: AnimalId, unit: number): { fit: number; radius: number; reach: number } {
  const radius = NET.hoop * FIT[animal] * unit;
  return { fit: FIT[animal], radius, reach: NET.rimAhead * unit + radius };
}

/** He starts a swing when you are this close. */
export function swingDistance(animal: AnimalId): number {
  return 1.45 + ANIMAL_ROSTER[animal].radius * 0.45;
}

/** Does the hoop come down over the animal? */
export function netLandsOn(
  keeper: { x: number; z: number },
  yaw: number,
  animal: { x: number; z: number },
  net: { radius: number; reach: number }
): boolean {
  const x = keeper.x + Math.sin(yaw) * net.reach;
  const z = keeper.z + Math.cos(yaw) * net.reach;
  return Math.hypot(animal.x - x, animal.z - z) < net.radius;
}

/** Which part of the fall he is in: slips, lies there dizzy, then gets up as the time runs out. */
export function fallClip(elapsed: number, remaining: number): 'Slip' | 'Dizzy' | 'GetUp' {
  if (remaining <= GET_UP) return 'GetUp';
  return elapsed < SLIP ? 'Slip' : 'Dizzy';
}
