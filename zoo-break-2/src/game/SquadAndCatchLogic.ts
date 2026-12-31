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
 * Target scale for the keeper's net head (base hoop radius 0.28m) when pinning an animal,
 * sized cleanly to enclose the caught animal without overshooting.
 */
export const NET_BASE_RADIUS = 0.28;

export function computeNetHeadScale(id: AnimalId): number {
  if (id === 'elephant') return 2.85; // radius ~0.80m
  if (id === 'monkey') return 2.25; // radius ~0.63m
  return 2.15; // penguin: radius ~0.60m
}

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface PinningPoleGeometry {
  hoopCenter: Vec3Like;
  hoopRadius: number;
  rimAttachPoint: Vec3Like;
  rightHandGrip: Vec3Like;
  leftHandGrip: Vec3Like;
  poleLength: number;
}

/**
 * Pure 3D geometry solver for two-handed net pinning:
 * - Centers the horizontal net hoop directly over `animalPos`.
 * - Connects the wooden pole from `rightHandGrip` -> `leftHandGrip` -> exact near edge of the hoop rim!
 */
export function computePinningPoleGeometry(
  keeperPos: Vec3Like,
  keeperYaw: number,
  animalPos: Vec3Like,
  animalId: AnimalId
): PinningPoleGeometry {
  const headScale = computeNetHeadScale(animalId);
  const hoopRadius = NET_BASE_RADIUS * headScale;
  const hoopCenter: Vec3Like = { x: animalPos.x, y: animalPos.y + 0.06, z: animalPos.z };

  const dx = hoopCenter.x - keeperPos.x;
  const dz = hoopCenter.z - keeperPos.z;
  const horizDist = Math.hypot(dx, dz) || 1;
  const dirX = dx / horizDist;
  const dirZ = dz / horizDist;

  // Rim attachment point sits on the exact near edge of the horizontal hoop facing the keeper
  const rimAttachPoint: Vec3Like = {
    x: hoopCenter.x - dirX * hoopRadius,
    y: hoopCenter.y + 0.04,
    z: hoopCenter.z - dirZ * hoopRadius,
  };

  // Right hand grips the back of the pole near keeper's right waist; Left hand grips 0.36m forward along the pole!
  const fwdX = Math.sin(keeperYaw);
  const fwdZ = Math.cos(keeperYaw);
  const rightX = -Math.cos(keeperYaw);
  const rightZ = Math.sin(keeperYaw);
  const rightHandGrip: Vec3Like = {
    x: keeperPos.x + fwdX * 0.38 + rightX * 0.14,
    y: keeperPos.y + 1.06,
    z: keeperPos.z + fwdZ * 0.38 + rightZ * 0.14,
  };

  const px = rimAttachPoint.x - rightHandGrip.x;
  const py = rimAttachPoint.y - rightHandGrip.y;
  const pz = rimAttachPoint.z - rightHandGrip.z;
  const poleLength = Math.max(0.45, Math.hypot(px, py, pz));
  const invLen = 1 / poleLength;
  const frontOffset = Math.min(0.36, poleLength * 0.42);
  const leftHandGrip: Vec3Like = {
    x: rightHandGrip.x + px * invLen * frontOffset,
    y: rightHandGrip.y + py * invLen * frontOffset,
    z: rightHandGrip.z + pz * invLen * frontOffset,
  };

  return {
    hoopCenter,
    hoopRadius,
    rimAttachPoint,
    rightHandGrip,
    leftHandGrip,
    poleLength,
  };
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
