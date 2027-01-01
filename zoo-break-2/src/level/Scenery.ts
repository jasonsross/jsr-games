import * as THREE from 'three';

/** What the rules need from whichever look is being shown: plain blocks or finished art. */
export interface Scenery {
  group: THREE.Group;
  lever: THREE.Object3D;
  key: THREE.Object3D;
  /** Hinged at the far shore: x = 0 is down. */
  bridge: THREE.Object3D;
  bridgeLever: THREE.Object3D;
  exitGate: [THREE.Object3D, THREE.Object3D];
  penDoor: THREE.Object3D;
  flags: THREE.Object3D[];
  /** Seen through when the player is behind it. */
  lighthouse: THREE.Object3D;
  update: (time: number, dt: number) => void;
}
