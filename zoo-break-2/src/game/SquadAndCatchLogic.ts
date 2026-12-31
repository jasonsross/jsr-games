import { ANIMAL_ROSTER, type AnimalId } from '../types';

export const FOLLOWER_SCALE = 0.66;
export const FOLLOWER_MAX_HEIGHT_RATIO = 0.78;
export const TRAP_TAPS_REQUIRED = 6;

/**
 * Computes the visual scale multiplier for a squad member so the active leader
 * is ALWAYS 1.0x and EVERY trailing follower is visibly smaller than the active leader
 * (including a 2.35m Elephant trailing behind a 1.00m Monkey!).
 */
export function computeFollowerTargetScale(
  id: AnimalId,
  activeLeader: AnimalId,
  elephantRescued: boolean
): number {
  if (id === 'elephant' && !elephantRescued) {
    return 0.86;
  }
  if (id === activeLeader) {
    return 1.0;
  }
  const leaderH = ANIMAL_ROSTER[activeLeader].targetHeight;
  const memberH = ANIMAL_ROSTER[id].targetHeight;
  const maxRelativeScale = (leaderH * FOLLOWER_MAX_HEIGHT_RATIO) / Math.max(0.1, memberH);
  return Math.min(FOLLOWER_SCALE, maxRelativeScale);
}

/**
 * Target scale for the keeper's net head (hoop + woven scoop) when pinning an animal,
 * matching Zoo Break 1's per-species dynamic net resizing.
 */
export function computeNetHeadScale(id: AnimalId): number {
  if (id === 'elephant') return 3.1;
  if (id === 'monkey') return 2.15;
  return 2.05; // penguin
}

export interface TapEscapeResult {
  taps: number;
  target: number;
  escaped: boolean;
  needsSoftReset: boolean;
}

/**
 * Pure, deterministic state machine for squad snake ordering, Elephant rescue,
 * and keeper net-pinning / tap-to-escape progression.
 */
export class SquadAndCatchState {
  squadOrder: AnimalId[] = ['monkey', 'penguin'];
  elephantRescued = false;
  maxNetEscapes = 3;
  netEscapes = 3;

  isTrapped = false;
  trapTaps = 0;
  readonly trapTarget = TRAP_TAPS_REQUIRED;

  get activeAnimal(): AnimalId {
    return this.squadOrder[0];
  }

  reset(): void {
    this.squadOrder = ['monkey', 'penguin'];
    this.elephantRescued = false;
    this.maxNetEscapes = 3;
    this.netEscapes = 3;
    this.isTrapped = false;
    this.trapTaps = 0;
  }

  rescueElephant(): boolean {
    if (this.elephantRescued) return false;
    this.elephantRescued = true;
    if (!this.squadOrder.includes('elephant')) {
      this.squadOrder.push('elephant');
    }
    this.maxNetEscapes = 4;
    this.netEscapes = Math.min(4, this.netEscapes + 1);
    return true;
  }

  /**
   * Reorders the snake squad:
   * - If `target` is omitted (Tab / Q / Touch Switch): rotates the current leader to the back
   *   so EVERY unlocked animal is cycled cleanly (`A -> B -> C -> A`).
   * - If `target` is specified (1/2/3 or squad button): promotes `target` to index 0.
   */
  switchAnimal(target?: AnimalId): boolean {
    if (this.isTrapped) return false;
    if (this.squadOrder.length <= 1) return false;

    if (!target) {
      const prevLeader = this.squadOrder.shift()!;
      this.squadOrder.push(prevLeader);
      return true;
    }

    const idx = this.squadOrder.indexOf(target);
    if (idx <= 0) return false; // locked (-1) or already leader (0)
    this.squadOrder.splice(idx, 1);
    this.squadOrder.unshift(target);
    return true;
  }

  startTrap(): boolean {
    if (this.isTrapped) return false;
    this.isTrapped = true;
    this.trapTaps = 0;
    return true;
  }

  tapEscape(): TapEscapeResult {
    if (!this.isTrapped) {
      return { taps: 0, target: this.trapTarget, escaped: false, needsSoftReset: false };
    }
    this.trapTaps += 1;
    if (this.trapTaps < this.trapTarget) {
      return {
        taps: this.trapTaps,
        target: this.trapTarget,
        escaped: false,
        needsSoftReset: false,
      };
    }

    this.isTrapped = false;
    this.netEscapes = Math.max(0, this.netEscapes - 1);
    let needsSoftReset = false;
    if (this.netEscapes === 0) {
      needsSoftReset = true;
      this.netEscapes = this.maxNetEscapes;
    }
    return {
      taps: this.trapTarget,
      target: this.trapTarget,
      escaped: true,
      needsSoftReset,
    };
  }
}
