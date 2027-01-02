import * as THREE from 'three';

/**
 * Hands every animal's and keeper's pose to the graphics chip before any drawing starts. three.js does it halfway through,
 * as it comes to each one, and once more for the shadows. iPhones draw a picture in small tiles, and may have to put the whole
 * picture away and fetch it back for each of those: with a dozen animals about, that was 48 times a picture.
 */
export class Poses {
  private readonly all = new Map<THREE.Skeleton, { update: () => void; on: THREE.Object3D[] }>();

  /** Call when everybody is in the scene. Anybody who comes later is still drawn properly, just the slower way. */
  constructor(private readonly renderer: THREE.WebGLRenderer, scene: THREE.Object3D) {
    scene.traverse((o) => {
      const { isSkinnedMesh, skeleton } = o as THREE.SkinnedMesh;
      if (!isSkinnedMesh) return;
      const known = this.all.get(skeleton);
      if (known) return void known.on.push(o);
      this.all.set(skeleton, { update: skeleton.update.bind(skeleton), on: [o] });
      skeleton.update = () => {};
    });
  }

  /** Before each picture, when all is in its place. `layers`: what the camera draws, so that nobody off the screen is sent. */
  send(layers: THREE.Layers): void {
    for (const [skeleton, { update, on }] of this.all) {
      if (!on.some((o) => o.layers.test(layers) && shown(o))) continue;
      if (!skeleton.boneTexture) skeleton.computeBoneTexture();
      update();
      this.renderer.initTexture(skeleton.boneTexture!);
    }
  }
}

function shown(o: THREE.Object3D | null): boolean {
  for (; o; o = o.parent) if (!o.visible) return false;
  return true;
}
