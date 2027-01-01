import type { ObstacleCircle } from '../types';

/** A bush big enough to hide in. Distances in metres, times in seconds. */
export interface Hideout extends ObstacleCircle {
  /** Places beside the bush where an animal can stand, so can get in and out. */
  doors: { x: number; z: number }[];
}

export const HIDE = {
  /** How long you push against a bush before hopping in, so brushing past doesn't count. */
  push: 0.12,
  /** Shortest stay, and how long before you can hide again. */
  settle: 0.3,
  /** You can't dive straight back in after a keeper turns you out. */
  lockAfterFound: 1.5,
  /** Longest a keeper who saw you go in takes to reach the bush. */
  checkWalk: 4,
  /** How long he peers in before you're found: your chance to run. */
  checkLook: 0.8,
  /** His moment of surprise when you tumble out. */
  surprise: 0.45,
} as const;

export function findDoors(
  bush: ObstacleCircle,
  radius: number,
  canStand: (x: number, z: number) => boolean
): Hideout['doors'] {
  const gap = bush.r + radius + 0.05;
  return Array.from({ length: 48 }, (_, i) => (i / 48) * Math.PI * 2)
    .map((a) => ({ x: bush.x + Math.cos(a) * gap, z: bush.z + Math.sin(a) * gap }))
    .filter((d) => canStand(d.x, d.z));
}

/** Is an animal at this spot, heading this way, pressing into the bush? */
export function isPushingInto(bush: ObstacleCircle, x: number, z: number, dirX: number, dirZ: number, radius: number): boolean {
  const dx = bush.x - x;
  const dz = bush.z - z;
  const dist = Math.hypot(dx, dz);
  const speed = Math.hypot(dirX, dirZ);
  if (dist > bush.r + radius + 0.12 || speed < 0.05) return false;
  return (dx * dirX + dz * dirZ) / (dist * speed) > 0.6;
}

/** The way out that best matches where the player is steering, if any does. */
export function doorTowards(bush: Hideout, dirX: number, dirZ: number): Hideout['doors'][number] | null {
  let best = null;
  let most = 0.3;
  for (const d of bush.doors) {
    const dot = ((d.x - bush.x) * dirX + (d.z - bush.z) * dirZ) / (Math.hypot(d.x - bush.x, d.z - bush.z) * Math.hypot(dirX, dirZ));
    if (dot > most) {
      most = dot;
      best = d;
    }
  }
  return best;
}

export function nearestDoor(bush: Hideout, from: { x: number; z: number }): Hideout['doors'][number] {
  const far = (d: { x: number; z: number }) => Math.hypot(d.x - from.x, d.z - from.z);
  return bush.doors.reduce((a, b) => (far(b) < far(a) ? b : a));
}

export function farthestDoor(bush: Hideout, from: { x: number; z: number }): Hideout['doors'][number] {
  const far = (d: { x: number; z: number }) => Math.hypot(d.x - from.x, d.z - from.z);
  return bush.doors.reduce((a, b) => (far(b) > far(a) ? b : a));
}
