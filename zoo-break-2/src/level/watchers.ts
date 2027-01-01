import * as THREE from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { AnimatedRig } from '../entities/CharacterController';
import { WATER_Y, type Ground } from './Ground';
import { at, curve, type P } from './layout';

/** Simple stand-ins until the real sea lion and puffin are made. */
function standIn(parts: [number, number, number, number, number, number, string][]): THREE.Group {
  const g = new THREE.Group();
  for (const [x, y, z, rx, ry, rz, color] of parts) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshStandardMaterial({ color, roughness: 0.9 }));
    m.position.set(x, y, z);
    m.scale.set(rx, ry, rz);
    m.castShadow = true;
    g.add(m);
  }
  return g;
}
const seaLion = () =>
  standIn([[0, 0.32, -0.25, 0.34, 0.3, 0.8, '#6b5a4c'], [0, 0.65, 0.35, 0.25, 0.45, 0.27, '#75634f'], [0, 1.1, 0.48, 0.2, 0.2, 0.24, '#75634f'], [0, 1.05, 0.7, 0.1, 0.08, 0.1, '#3b322b'], [0.4, 0.14, 0.2, 0.28, 0.05, 0.14, '#55473b'], [-0.4, 0.14, 0.2, 0.28, 0.05, 0.14, '#55473b'], [0, 0.12, -1.05, 0.3, 0.05, 0.2, '#55473b']]);
const puffin = () =>
  standIn([[0, 0.28, 0, 0.17, 0.24, 0.17, '#2b2b30'], [0, 0.27, 0.06, 0.13, 0.2, 0.14, '#f7f5ef'], [0, 0.56, 0.02, 0.14, 0.14, 0.14, '#2b2b30'], [0, 0.55, 0.07, 0.12, 0.11, 0.11, '#f7f5ef'], [0, 0.53, 0.2, 0.04, 0.07, 0.1, '#ee7a2d'], [0.07, 0.03, 0.05, 0.05, 0.03, 0.08, '#ee7a2d'], [-0.07, 0.03, 0.05, 0.05, 0.03, 0.08, '#ee7a2d']]);

interface Watcher {
  body: THREE.Object3D;
  mixer: THREE.AnimationMixer | null;
  clips: { idle?: THREE.AnimationAction; cheer?: THREE.AnimationAction };
  y: number;
  phase: number;
  /** Goes round and round instead of standing still. */
  round?: { pts: P[]; speed: number; length: number };
}

/** The animals watching from their enclosures. They cheer when something good happens. */
export class Watchers {
  readonly group = new THREE.Group();
  private readonly all: Watcher[] = [];
  private cheering = 0;
  /** The penguin you rescue. */
  readonly captive: THREE.Object3D;

  constructor(ground: Ground, penguin: AnimatedRig, otter: AnimatedRig) {
    const place = (body: THREE.Object3D, m: number[], yaw: number, y?: number, rig?: AnimatedRig) => {
      const p = at(m);
      body.position.set(p.x, y ?? Math.max(ground.landHeight(p.x, p.z), WATER_Y - 0.12), p.z);
      body.rotation.y = yaw;
      this.group.add(body);
      const mixer = rig ? new THREE.AnimationMixer(body) : null;
      const clip = (name: string) => {
        const a = rig?.actions[name]?.getClip();
        return a && mixer ? mixer.clipAction(a) : undefined;
      };
      const w: Watcher = { body, mixer, clips: { idle: clip('Idle'), cheer: rig === penguin ? undefined : clip('Action') }, y: body.position.y, phase: this.all.length * 1.7 };
      w.clips.idle?.play();
      mixer?.update(w.phase);
      this.all.push(w);
      return body;
    };
    const copy = (rig: AnimatedRig) => {
      const holder = new THREE.Group();
      holder.add(clone(rig.scene));
      return holder;
    };
    this.captive = place(copy(penguin), [18.2, 24], 0.9, undefined, penguin);
    place(copy(penguin), [10, 24], 0.3, undefined, penguin);
    place(copy(penguin), [14.6, 15.8], -0.4, undefined, penguin);
    // The rest of the colony: up on the ice, by the den, and one chick
    place(copy(penguin), [14.5, 24], 0.1, 0.32, penguin);
    place(copy(penguin), [12.7, 26.2], -0.35, 0.97, penguin).scale.setScalar(0.92);
    place(copy(penguin), [16, 26.9], 0.1, 1.42, penguin);
    place(copy(penguin), [15.7, 25.35], 0.5, 0.52, penguin).scale.setScalar(0.88);
    place(copy(penguin), [10.2, 21.9], 0.6, undefined, penguin).scale.setScalar(0.95);
    const chick = place(copy(penguin), [9.7, 21.1], 0.9, undefined, penguin);
    chick.scale.setScalar(0.5);
    chick.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.material = (m.material as THREE.MeshStandardMaterial).clone();
      (m.material as THREE.MeshStandardMaterial).color.set('#c9ccd4');
    });
    // One swims laps, one waddles about by the glass
    const round = (pts: number[][], speed: number, clip: string, y?: number) => {
      place(copy(penguin), pts[0], 0, y, penguin);
      const w = this.all[this.all.length - 1];
      const line = curve(pts, true, 0.2);
      w.round = { pts: line, speed, length: line.length };
      const a = penguin.actions[clip]?.getClip();
      if (a) {
        w.clips.idle?.stop();
        w.clips.idle = w.mixer!.clipAction(a);
        w.clips.idle.play();
      }
    };
    round([[10.6, 19.6], [12.4, 17.9], [14.7, 18.8], [16, 21.2], [14.8, 22.3], [12.4, 21.6]], 1.5, 'Swim', WATER_Y - 0.28);
    round([[12.2, 14.4], [15, 15.2], [17.3, 17.5], [16.9, 17.9], [14.7, 15.8], [12.2, 14.9]], 0.5, 'Walk');
    place(copy(otter), [29.9, 16.8], -0.5, undefined, otter);
    place(copy(otter), [40.6, 20.2], -2.2, undefined, otter);
    place(seaLion(), [37.4, 57.9], 0.3, 0.85);
    place(seaLion(), [32.4, 56.4], -0.5);
    place(seaLion(), [36.8, 62.8], 0.9);
    place(seaLion(), [41.8, 63], -0.9);
    place(puffin(), [13, 59.6], 0.5, 2.8);
    place(puffin(), [7.8, 60], 0.2, 2.8);
    place(puffin(), [12.2, 65.4], -0.4, 2.8);
    place(puffin(), [15.4, 69.2], 0.5, 1.4);
    place(puffin(), [19, 57.6], 0.9);
  }

  cheer(seconds: number): void {
    if (this.cheering <= 0) for (const w of this.all) if (w.clips.cheer) w.clips.cheer.reset().fadeIn(0.2).play();
    this.cheering = Math.max(this.cheering, seconds);
  }

  update(time: number, dt: number): void {
    const was = this.cheering > 0;
    this.cheering -= dt;
    if (was && this.cheering <= 0) for (const w of this.all) w.clips.cheer?.fadeOut(0.3);
    for (const w of this.all) {
      w.mixer?.update(dt);
      const hop = this.cheering > 0 ? Math.abs(Math.sin(time * 7 + w.phase)) * 0.22 : 0;
      const sway = w.mixer ? 0 : Math.sin(time * 1.6 + w.phase) * 0.06;
      if (w.round) {
        const { pts, speed, length } = w.round;
        const k = ((time * speed) / 0.2) % length;
        const p = pts[Math.floor(k)];
        const q = pts[(Math.floor(k) + 1) % length];
        const f = k % 1;
        w.body.position.x = p.x + (q.x - p.x) * f;
        w.body.position.z = p.z + (q.z - p.z) * f;
        const turn = Math.atan2(q.x - p.x, q.z - p.z) - w.body.rotation.y;
        w.body.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 5);
      }
      w.body.position.y = w.y + hop;
      w.body.rotation.z = sway;
    }
  }
}
