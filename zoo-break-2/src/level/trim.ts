import * as THREE from 'three';
import { MeshoptSimplifier } from 'meshoptimizer';
import { Copies } from './copies';

/**
 * A trial (?trim=5): takes out triangles too small to tell apart. `most` is how far a surface may move, in metres. On a phone
 * held upright one dot is about 14 mm where you stand.
 */
export async function trim(scene: THREE.Object3D, most: number): Promise<{ before: number; after: number }> {
  await MeshoptSimplifier.ready;
  scene.updateMatrixWorld(true);
  const shapes = new Map<THREE.BufferAttribute, { size: number; on: Set<THREE.BufferGeometry> }>();
  const m = new THREE.Matrix4();
  scene.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    const index = mesh.isMesh ? mesh.geometry.index : null;
    // What's made here rather than in Blender has no needless triangles
    if (!index || index.count < 180 || !(mesh.material as THREE.MeshStandardMaterial).map) return;
    let size = 0;
    if (mesh.isSkinnedMesh) {
      mesh.geometry.computeBoundingBox();
      mesh.computeBoundingBox();
      const across = (b: THREE.Box3) => b.getSize(new THREE.Vector3()).length();
      size = (across(mesh.boundingBox!) / across(mesh.geometry.boundingBox!)) * mesh.matrixWorld.getMaxScaleOnAxis();
    } else if (mesh instanceof Copies) for (let i = 0; i < mesh.places.length; i += 16) size = Math.max(size, m.fromArray(mesh.places, i).getMaxScaleOnAxis());
    else size = mesh.matrixWorld.getMaxScaleOnAxis();
    const s = shapes.get(index) ?? shapes.set(index, { size: 0, on: new Set() }).get(index)!;
    s.size = Math.max(s.size, size);
    s.on.add(mesh.geometry);
  });
  let [before, after] = [0, 0];
  for (const [index, { size, on }] of shapes) {
    const [geo] = on;
    const { position, normal, uv } = geo.attributes;
    const n = position.count;
    const at = new Float32Array(n * 3);
    const more = new Float32Array(n * 5);
    for (let i = 0; i < n; i++) {
      at.set([position.getX(i), position.getY(i), position.getZ(i)], i * 3);
      more.set([normal.getX(i), normal.getY(i), normal.getZ(i), uv.getX(i), uv.getY(i)], i * 5);
    }
    // As a share of the whole model, which is how the simplifier counts
    const error = most / size / MeshoptSimplifier.getScale(at, 3);
    // Turning a surface by 20 degrees, or shifting its picture by 0.4%, counts as much as moving it that far
    const weights = [error / 0.35, error / 0.35, error / 0.35, error / 0.004, error / 0.004];
    const [less] = MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(index.array), at, 3, more, 5, weights, null, 0, error);
    before += index.count / 3;
    after += less.length / 3;
    const to = new THREE.BufferAttribute(n > 65535 ? less : Uint16Array.from(less), 1);
    for (const g of on) g.setIndex(to);
  }
  return { before, after };
}
