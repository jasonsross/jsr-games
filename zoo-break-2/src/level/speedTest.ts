import * as THREE from 'three';

/** What one part of the picture costs, in milliseconds. */
export type Costs = Record<string, number>;

/**
 * Times the graphics chip on the picture as it stands: once whole, then with one part left out at a time. The difference is
 * what that part costs. Waiting for a dot to come back makes sure the chip has really finished.
 */
export async function speedTest(renderer: THREE.WebGLRenderer, scene: THREE.Scene, draw: () => void, resize: () => void, sun: { skip: boolean }): Promise<Costs> {
  const gl = renderer.getContext();
  const dot = new Uint8Array(4);
  const time = async () => {
    const all: number[] = [];
    for (let i = 0; i < 14; i++) {
      await new Promise((next) => setTimeout(next, 4));
      const from = performance.now();
      draw();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, dot);
      all.push(performance.now() - from);
    }
    return all.slice(3).sort((a, b) => a - b)[5];
  };
  const without = async (test: (o: THREE.Mesh, code: string) => boolean) => {
    const off: THREE.Object3D[] = [];
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && o.visible && !Array.isArray(mesh.material) && test(mesh, String(mesh.material.onBeforeCompile) + String(mesh.material.customProgramCacheKey))) off.push(o);
    });
    for (const o of off) o.visible = false;
    const t = await time();
    for (const o of off) o.visible = true;
    return all - t;
  };
  const all = await time();
  const costs: Costs = { 'whole picture': all };
  const plant = (code: string) => code.includes('aRoot') || code.includes('sway');
  costs.ground = await without((_, code) => code.includes('uCover'));
  costs.plants = await without((_, code) => plant(code));
  costs['animals and keepers'] = await without((o) => !!(o as THREE.SkinnedMesh).isSkinnedMesh);
  costs['everything built'] = await without((o, code) => !(o as THREE.SkinnedMesh).isSkinnedMesh && !code.includes('uCover') && !plant(code));
  sun.skip = true;
  costs['moving shadows'] = all - (await time());
  sun.skip = false;
  // Half the dots each way: what's saved is what the dots cost, and the rest is shapes
  const { width, height } = renderer.domElement;
  const ratio = renderer.getPixelRatio();
  renderer.setPixelRatio(1);
  renderer.setSize(width / 2, height / 2, false);
  costs['three quarters of the dots'] = all - (await time());
  renderer.setPixelRatio(ratio);
  resize();
  return costs;
}
