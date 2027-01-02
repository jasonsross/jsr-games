import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Copies, OnScreen } from './copies';

describe('copies on the screen', () => {
  const make = () => {
    const mesh = new Copies(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 41);
    for (let i = 0; i < 41; i++) mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation((i - 20) * 2, 0, 0));
    const scene = new THREE.Scene();
    scene.add(mesh.ready());
    const camera = new THREE.PerspectiveCamera(34, 0.6, 0.5, 200);
    return { mesh, camera, screen: new OnScreen(scene) };
  };
  const at = (mesh: Copies) => Array.from({ length: mesh.count }, (_, i) => mesh.instanceMatrix.array[i * 16 + 12]);

  it('keeps every copy that can be seen, wherever the camera goes, and drops the rest', () => {
    const { mesh, camera, screen } = make();
    const view = new THREE.Frustum();
    for (let x = -40; x <= 40; x += 0.3) {
      camera.position.set(x, 14, 18);
      camera.lookAt(x, 0, 0);
      screen.update(camera);
      camera.updateMatrixWorld();
      view.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const shown = at(mesh);
      for (let i = 0; i < 41; i++) if (view.intersectsSphere(new THREE.Sphere(new THREE.Vector3((i - 20) * 2, 0, 0), 0.87))) expect(shown).toContain((i - 20) * 2);
      expect(shown.length).toBeLessThan(14);
    }
    screen.everything();
    expect(at(mesh)).toHaveLength(41);
  });

  it('shows a copy that is moved without the camera moving', () => {
    const { mesh, camera, screen } = make();
    camera.position.set(0, 14, 18);
    camera.lookAt(0, 0, 0);
    screen.update(camera);
    mesh.place(20, new THREE.Matrix4().makeScale(0, 0, 0));
    screen.update(camera);
    const i = [...Array(mesh.count).keys()].find((k) => mesh.instanceMatrix.array[k * 16] === 0);
    expect(i).toBeDefined();
  });
});
