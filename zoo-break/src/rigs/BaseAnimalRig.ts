import * as THREE from 'three';

export interface AnimalAnimState {
  elapsed: number;
  moving: boolean;
  sprinting: boolean;
  hidden: boolean;
  caged: boolean;
  sliding?: boolean;
  charging?: boolean;
  cheer?: boolean;
  camoAlpha?: number;
}

/**
 * Base class for ALL 3D articulated animal rigs (both playable and spectator species).
 * Subclasses build sculpted toon-shaded + ink-outlined geometry and animate limbs,
 * while inheriting shared opacity/camo control and future .glb swap hooks.
 */
export abstract class BaseAnimalRig {
  readonly root = new THREE.Group();
  readonly body = new THREE.Group();
  private lastAlpha = 1;

  constructor() {
    this.root.add(this.body);
  }

  abstract updateAnimation(state: AnimalAnimState): void;

  /**
   * Smoothly adjusts translucency for Chameleon Camo or stealth feedback.
   * Properly flags material.needsUpdate when toggling transparency so Three.js recompiles shaders!
   */
  setAlpha(alpha: number): void {
    if (Math.abs(alpha - this.lastAlpha) < 0.01) return;
    this.lastAlpha = alpha;
    const transparent = alpha < 0.98;
    this.root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh || !m.material) return;
      if (m.userData.isOutline) {
        m.visible = !transparent;
        return;
      }
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) {
        if (mat.transparent !== transparent) {
          mat.transparent = transparent;
          mat.depthWrite = !transparent;
          mat.needsUpdate = true;
        }
        mat.opacity = alpha;
      }
    });
  }
}
