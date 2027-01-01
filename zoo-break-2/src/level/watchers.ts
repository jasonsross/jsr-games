import * as THREE from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { AnimatedRig } from '../entities/CharacterController';
import { topOf } from './cove';
import { WATER_Y, type Ground } from './Ground';
import { at, curve, type P } from './layout';
import type { Animal } from './Sounds';

export const WILD = ['puffin', 'puffin_fly', 'sea_lion', 'sea_lion_rest', 'sea_lion_swim'] as const;
export type Wild = Record<(typeof WILD)[number], THREE.Object3D>;

interface Watcher {
  kind: Animal;
  /** Seconds of cheering left. */
  cheering: number;
  body: THREE.Object3D;
  mixer: THREE.AnimationMixer | null;
  clips: { idle?: THREE.AnimationAction; cheer?: THREE.AnimationAction };
  y: number;
  phase: number;
  /** In the water: no hopping. */
  afloat?: boolean;
  /** Goes round and round instead of standing still. */
  round?: { pts: (P & { y?: number })[]; speed: number; length: number };
}

/** The animals watching from their enclosures. They cheer when something good happens. */
export class Watchers {
  readonly group = new THREE.Group();
  private readonly all: Watcher[] = [];
  /** Called when one of them drops into the water. */
  onDive: (at: THREE.Vector3) => void = () => {};
  /** The penguin you rescue. */
  readonly captive: THREE.Object3D;

  constructor(private readonly ground: Ground, penguin: AnimatedRig, otter: AnimatedRig, wild: Wild, solid: THREE.Object3D[]) {
    let wildKind: Animal = 'sea_lion';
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
      const w: Watcher = { kind: rig === penguin ? 'penguin' : rig ? 'otter' : wildKind, cheering: 0, body, mixer, clips: { idle: clip('Idle'), cheer: rig === penguin ? undefined : clip('Action') }, y: body.position.y, phase: this.all.length * 1.7 };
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
    this.captive = place(copy(penguin), [18, 22.1], 0.9, undefined, penguin);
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
    // Otters: on a log, by the holt with a pup, looking up at the boardwalk; two lying back in the water and two swimming
    place(copy(otter), [30.4, 18.35], 0.3, 0.2, otter);
    place(copy(otter), [32.1, 21.1], 0.2, undefined, otter);
    place(copy(otter), [32.75, 20.85], -0.3, undefined, otter).scale.setScalar(0.58);
    place(copy(otter), [37.2, 19.6], -1.1, undefined, otter);
    const wet = (clip: string, pts: number[][], speed: number, size: number) => {
      const body = copy(otter);
      body.scale.setScalar(size);
      body.rotation.order = 'YXZ';
      place(body, pts[0], 0, WATER_Y, otter);
      const w = this.all[this.all.length - 1];
      const a = otter.actions[clip]?.getClip();
      if (a) {
        w.clips.idle?.stop();
        w.clips.idle = w.mixer!.clipAction(a);
        w.clips.cheer = undefined;
        w.clips.idle.play();
      }
      const line = curve(pts, true, 0.2);
      Object.assign(w, { afloat: true, round: { pts: line, speed, length: line.length } });
    };
    wet('Float', [[27.4, 15.5], [29.6, 15.6], [31.6, 14.7], [32.6, 14.5], [31.4, 13.9], [29.6, 14.9], [28, 14.9]], 0.2, 0.95);
    wet('Float', [[38, 17.3], [40, 16.9], [41.1, 17.6], [41.3, 19.3], [40.4, 20.3], [40.6, 18.6], [39.9, 17.3]], 0.24, 1);
    wet('Swim', [[27.2, 15.9], [29, 15.9], [31, 15.3], [33, 14.4], [32, 13.9], [30.4, 14.4], [28.6, 14.5]], 0.85, 0.9);
    wet('Swim', [[37.7, 17.6], [39.3, 17.2], [41.2, 17.1], [41.5, 19], [40.7, 20.6], [40.2, 19.4], [39.2, 17.9]], 0.95, 0.97);
    // Whoever lives in the cove stands on whatever is really there: rock, ledge or beach.
    const top = topOf(solid);
    const settle = (name: keyof Wild, m: number[], yaw: number, size = 1) => {
      const p = at(m);
      wildKind = name.startsWith('puffin') ? 'puffin' : 'sea_lion';
      const body = wild[name].clone();
      body.scale.setScalar(size);
      place(body, m, yaw, Math.max(top(p.x, p.z)?.y ?? -9, ground.landHeight(p.x, p.z)) - 0.02);
    };
    settle('sea_lion_rest', [34.3, 58.7], 0.9);
    settle('sea_lion', [35.7, 59.2], 0.35, 1.05);
    settle('sea_lion', [38.2, 57.2], -0.5, 0.85);
    settle('sea_lion_rest', [29.4, 60.4], -0.7, 0.9);
    settle('sea_lion', [41.6, 59.8], -0.9, 0.75);
    settle('sea_lion_rest', [36.2, 64.7], 1.3);
    settle('sea_lion', [38.8, 64.4], 0.2, 0.95);
    settle('sea_lion_rest', [40.9, 64.2], -0.4, 0.55);
    for (const [x, y, yaw, size] of [[7.5, 58.5, 0.3, 1], [10.4, 58.2, -0.4, 0.95], [10.7, 59.6, 0.9, 1], [7.1, 59.5, 0.8, 0.9], [8, 61.5, 0.1, 1], [9.7, 61.7, 0.6, 0.95], [12.7, 59.1, 0.5, 1], [13.1, 60.3, 1.1, 1.05], [12.3, 61.2, 0.2, 0.9], [12.4, 62.5, 1.2, 1], [12, 63.8, 0.7, 0.95], [16.4, 68.9, 0.3, 1], [15.3, 68.6, 0.9, 0.9]]) settle('puffin', [x, y], yaw, size);
    // Always something going on: sea lions racing round, puffins dropping off the cliff to dive
    const lap = (body: THREE.Object3D, pts: number[][], speed: number, from = 0) => {
      body.rotation.order = 'YXZ';
      place(body, pts[0], 0, 0);
      const line = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(at(p).x, p[2], at(p).z)), true);
      const length = Math.round(line.getLength() / 0.2);
      const spaced = line.getSpacedPoints(length);
      const first = Math.floor(from * length);
      this.all[this.all.length - 1].round = { pts: [...spaced.slice(first, length), ...spaced.slice(0, first)], speed, length };
    };
    const swim = WATER_Y - 0.28;
    const laps = [[25.6, 61, swim], [26, 57.2, swim], [30, 56.4, swim - 0.5], [34, 55.7, swim], [38.2, 55.1, swim], [42, 56.5, swim - 0.4], [44, 58.6, swim], [43.2, 61, swim], [40, 61.8, swim - 0.5], [36, 62, swim + 0.1], [32, 62.4, swim], [28, 63, swim - 0.4]];
    wildKind = 'sea_lion';
    for (const from of [0, 0.1, 0.45, 0.72]) lap(wild.sea_lion_swim.clone(), laps, 2.4, from);
    const dive = [[11.8, 60.4, 3.5], [13.6, 60.7, 3.1], [15, 60.9, 1.3], [15.7, 61, -0.6], [16.2, 61.8, -1.1], [16.6, 63, -0.8], [16.2, 64.4, -0.45], [15.2, 65.2, 0.6], [13.8, 65.5, 2.4], [12, 64.9, 4], [11.2, 63, 4.5], [11.1, 61.3, 4.2]];
    wildKind = 'puffin';
    for (const from of [0, 0.3, 0.68]) lap(wild.puffin_fly.clone(), dive, 2.1, from);
  }

  /** Walks the rescued penguin out through the gate: 0 is where it waits, 1 is outside. Returns where it is. */
  lead(k: number): THREE.Vector3 {
    const w = this.all.find((a) => a.body === this.captive)!;
    const path = this.ground.penGate.path.pts;
    const from = path[Math.floor(k * (path.length - 1))];
    const to = path[Math.min(path.length - 1, Math.floor(k * (path.length - 1)) + 1)];
    const f = (k * (path.length - 1)) % 1;
    w.body.position.x = from.x + (to.x - from.x) * f;
    w.body.position.z = from.z + (to.z - from.z) * f;
    w.y = this.ground.landHeight(w.body.position.x, w.body.position.z);
    w.body.rotation.y = k > 0 && k < 1 ? Math.atan2(to.x - from.x, to.z - from.z) : 0.9;
    // A waddle on top of whatever it's doing
    w.body.rotation.x = k > 0 && k < 1 ? 0.1 : 0;
    return w.body.position;
  }

  /** Whoever you can see right now. */
  seen(inView: (p: THREE.Vector3) => boolean): { kind: Animal; at: THREE.Vector3 }[] {
    return this.all.filter((w) => w.body.visible && inView(w.body.position)).map((w) => ({ kind: w.kind, at: w.body.position }));
  }

  /** Only those you can see cheer: a party going on somewhere else would be a riddle. */
  cheer(seconds: number, inView: (p: THREE.Vector3) => boolean): void {
    for (const w of this.all) {
      if (!w.body.visible || !inView(w.body.position)) continue;
      if (w.cheering <= 0) w.clips.cheer?.reset().fadeIn(0.2).play();
      w.cheering = Math.max(w.cheering, seconds);
    }
  }

  update(time: number, dt: number): void {
    for (const w of this.all) {
      const was = w.cheering > 0;
      w.cheering -= dt;
      if (was && w.cheering <= 0) w.clips.cheer?.fadeOut(0.3);
      w.mixer?.update(dt);
      const hop = w.cheering > 0 && !w.afloat ? Math.abs(Math.sin(time * 7 + w.phase)) * 0.22 : 0;
      const sway = w.mixer ? 0 : Math.sin(time * 1.6 + w.phase) * 0.06;
      if (w.round) {
        const { pts, speed, length } = w.round;
        const k = ((time * speed) / 0.2) % length;
        const p = pts[Math.floor(k)];
        const q = pts[(Math.floor(k) + 1) % length];
        const f = k % 1;
        w.body.position.x = p.x + (q.x - p.x) * f;
        w.body.position.z = p.z + (q.z - p.z) * f;
        if (p.y !== undefined && q.y !== undefined) {
          const y = p.y + (q.y - p.y) * f;
          if (w.y > WATER_Y && y <= WATER_Y) this.onDive(w.body.position);
          w.y = y;
          // Nose down when diving, up when climbing, and a little roll
          const pitch = -Math.atan2(q.y - p.y, Math.hypot(q.x - p.x, q.z - p.z));
          w.body.rotation.x += (pitch - w.body.rotation.x) * Math.min(1, dt * 6);
          w.body.rotation.z = Math.sin(time * 2.6 + w.phase) * 0.14;
        }
        const turn = Math.atan2(q.x - p.x, q.z - p.z) - w.body.rotation.y;
        w.body.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 5);
      }
      w.body.position.y = w.y + hop;
      w.body.rotation.z = sway;
      if (w.afloat) {
        // Rocked by the water
        w.body.rotation.z = Math.sin(time * 1.2 + w.phase) * 0.05;
        w.body.position.y = w.y + Math.sin(time * 1.5 + w.phase) * 0.02;
      }
    }
  }
}
