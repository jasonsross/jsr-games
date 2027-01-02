import * as THREE from 'three';
import type { SeeThrough } from './seeThrough';

/** What the rules need from whichever look is being shown: plain blocks or finished art. */
export interface Scenery {
  group: THREE.Group;
  /** The lever, its gate and the lighthouse are only there when an animal is rescued in this level. */
  lever?: THREE.Object3D;
  /** In the same order as the layout's `keys`. */
  keys: THREE.Object3D[];
  exitGate: [THREE.Object3D, THREE.Object3D];
  /** The gate the player breaks out of. */
  startDoor?: THREE.Object3D;
  penDoor?: THREE.Object3D;
  /** Everything of these that moves, for its shadow. */
  moving: THREE.Object3D[];
  /** Turns faint whatever hides the player. */
  seeThrough: SeeThrough;
  lighthouse?: THREE.Object3D;
  /** Rocks and cliffs that animals can lie or stand on. */
  solid: THREE.Object3D[];
  /** What covers the ground, as painted by `paintCover`. */
  cover: THREE.DataTexture;
  update: (time: number, dt: number) => void;
}
