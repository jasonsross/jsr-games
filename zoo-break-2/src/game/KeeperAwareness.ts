import type { ObstacleBox, ObstacleCircle } from '../types';

/** Tuning for how keepers notice, follow and give up. Distances in metres, times in seconds. */
export const KEEPER = {
  patrolSpeed: 2.6,
  chaseSpeed: 4.15,
  /** While chasing, he notices you this close even outside his view cone, unless cover is in the way. */
  closeSense: 3.6,
  /** He guesses where you went for this long after losing sight, so a quick corner doesn't shake him. */
  followThrough: 0.4,
  /** Out of sight this long, the chase is over. */
  giveUpAfter: 2.1,
  giveUpDistance: 9.2,
  /** Close enough to the last-seen spot to stop and look. */
  arrive: 0.7,
  /** Longest he walks towards that spot, in case something is in the way. */
  searchWalk: 3.0,
  searchLook: 1.8,
} as const;

function segmentHitsCircle(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, r: number): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return false;
  const t = Math.max(0, Math.min(1, ((cx - ax) * dx + (cz - az) * dz) / lenSq));
  return (ax + dx * t - cx) ** 2 + (az + dz * t - cz) ** 2 < r * r;
}

function segmentHitsBox(ax: number, az: number, bx: number, bz: number, box: ObstacleBox): boolean {
  let enter = 0;
  let leave = 1;
  for (const [a, d, min, max] of [
    [ax, bx - ax, box.minX, box.maxX],
    [az, bz - az, box.minZ, box.maxZ],
  ]) {
    if (Math.abs(d) < 1e-9) {
      if (a < min || a > max) return false;
      continue;
    }
    const t0 = (min - a) / d;
    const t1 = (max - a) / d;
    enter = Math.max(enter, Math.min(t0, t1));
    leave = Math.min(leave, Math.max(t0, t1));
  }
  return enter < leave;
}

/** True when nothing that blocks sight stands between the two points. */
export function isSightClear(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  circles: readonly ObstacleCircle[],
  boxes: readonly ObstacleBox[]
): boolean {
  return (
    !circles.some((c) => c.blocksSight && segmentHitsCircle(ax, az, bx, bz, c.x, c.z, c.r * 0.92)) &&
    !boxes.some((b) => b.blocksSight && segmentHitsBox(ax, az, bx, bz, b))
  );
}

export interface ChaseMemory {
  /** Where he last knew you were. */
  x: number;
  z: number;
  /** Seconds since he last noticed you. */
  unseenFor: number;
}

/** Updates what a chasing keeper knows. Returns true when he should stop chasing and search. */
export function updateChase(
  memory: ChaseMemory,
  noticed: boolean,
  keeper: { x: number; z: number },
  player: { x: number; z: number },
  dt: number
): boolean {
  memory.unseenFor = noticed ? 0 : memory.unseenFor + dt;
  if (memory.unseenFor <= KEEPER.followThrough) {
    memory.x = player.x;
    memory.z = player.z;
  }
  const reachedSpot =
    memory.unseenFor > KEEPER.followThrough &&
    Math.hypot(memory.x - keeper.x, memory.z - keeper.z) < KEEPER.arrive;
  return (
    reachedSpot ||
    memory.unseenFor >= KEEPER.giveUpAfter ||
    Math.hypot(player.x - keeper.x, player.z - keeper.z) > KEEPER.giveUpDistance
  );
}
