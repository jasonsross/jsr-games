import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { P } from './layout';

/** Viewing glass: panes between posts standing at these places. `plinth`: what it all stands on. */
export function glassPanes(group: THREE.Group, posts: P[], look: { frame: string; post?: number; plinth?: string }): void {
  const pane = new THREE.MeshStandardMaterial({ color: '#cfeefa', roughness: 0.06, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide });
  const shine = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide });
  const frame = new THREE.MeshStandardMaterial({ color: look.frame, roughness: 0.55 });
  const plinth = look.plinth ? new THREE.MeshStandardMaterial({ color: look.plinth, roughness: 0.95 }) : null;
  const thick = look.post ?? 0.075;
  const made: THREE.Mesh[] = [];
  const beam = (a: P, b: P, y: number, h: number, d: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(Math.hypot(b.x - a.x, b.z - a.z), h, d), mat);
    m.position.set((a.x + b.x) / 2, y, (a.z + b.z) / 2);
    m.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
    made.push(m);
    return m;
  };
  posts.forEach((p, k) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(thick, thick * 1.2, 1.35, 12).translate(0, 0.62, 0), frame);
    post.position.set(p.x, 0, p.z);
    post.castShadow = true;
    made.push(post);
    if (!k) return;
    const a = posts[k - 1];
    beam(a, p, 0.74, 0.92, 0.03, pane);
    for (const y of [0.29, 1.2]) beam(a, p, y, 0.08, 0.1, frame).castShadow = true;
    if (plinth) beam(a, p, 0.1, 0.32, 0.26, plinth).receiveShadow = true;
    // A slanting streak of light on each pane
    const s = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.95), shine);
    const f = 0.3 + (k % 3) * 0.14;
    s.position.set(a.x + (p.x - a.x) * f, 0.74, a.z + (p.z - a.z) * f);
    s.rotation.set(0, -Math.atan2(p.z - a.z, p.x - a.x), -0.42, 'YXZ');
    s.translateZ(0.03);
    made.push(s);
  });
  // Joined up, so that each material is drawn in one go
  for (const mat of new Set(made.map((m) => m.material as THREE.Material))) {
    const some = made.filter((m) => m.material === mat);
    const all = new THREE.Mesh(mergeGeometries(some.map((m) => (m.updateMatrix(), m.geometry.applyMatrix4(m.matrix)))), mat);
    all.castShadow = some[0].castShadow;
    all.receiveShadow = some[0].receiveShadow;
    group.add(all);
  }
}
