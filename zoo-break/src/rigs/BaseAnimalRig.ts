import * as THREE from 'three';

export interface AnimalAnimState {
  elapsed: number;
  moving: boolean;
  sprinting: boolean;
  hidden: boolean;
  caged: boolean;
}

/**
 * Base class for all playable 3D animal rigs.
 * Subclasses implement buildGeometry() and animateLimbs() while inheriting
 * smooth bounce, stealth crouch, sprint lean, and optional .glb model swap hooks.
 */
export abstract class BaseAnimalRig {
  readonly root = new THREE.Group();
  readonly body = new THREE.Group();

  constructor() {
    this.root.add(this.body);
  }

  abstract updateAnimation(state: AnimalAnimState): void;
}
