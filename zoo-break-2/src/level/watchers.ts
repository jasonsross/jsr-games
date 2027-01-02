import * as THREE from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { AnimatedRig } from '../entities/CharacterController';
import { topOf } from './cove';
import { WATER_Y, type Ground } from './Ground';
import { at, type P } from './layout';

export interface Watcher {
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

/** What a level's own file needs to put its animals in their places. */
export interface Stage {
  ground: Ground;
  /** Stands a body at map `m`. Without `y` it stands on the land. With a rig it moves, and cheers with that rig's Action if `cheers`. */
  place: (body: THREE.Object3D, m: number[], yaw: number, y?: number, rig?: AnimatedRig, cheers?: boolean) => THREE.Object3D;
  copy: (rig: AnimatedRig) => THREE.Object3D;
  /** How high the rock or ledge here is. */
  topOf: (x: number, z: number) => number;
  /** The one placed last. */
  newest: () => Watcher;
}
/** Fills a level with its animals. Returns the one to be rescued, if there is one. */
export type Cast = (stage: Stage) => THREE.Object3D | null;

/** The animals watching from their enclosures. They cheer when something good happens. */
export class Watchers {
  readonly group = new THREE.Group();
  private readonly all: Watcher[] = [];
  /** Called when one of them drops into the water. */
  onDive: (at: THREE.Vector3) => void = () => {};
  /** The penguin you rescue. */
  captive: THREE.Object3D | null = null;

  constructor(private readonly ground: Ground, solid: THREE.Object3D[], cast?: Cast) {
    const top = topOf(solid);
    const place = (body: THREE.Object3D, m: number[], yaw: number, y?: number, rig?: AnimatedRig, cheers = false) => {
      const p = at(m);
      body.position.set(p.x, y ?? Math.max(ground.landHeight(p.x, p.z), ground.isDry(p.x, p.z) ? -9 : WATER_Y - 0.12), p.z);
      body.rotation.y = yaw;
      this.group.add(body);
      const mixer = rig ? new THREE.AnimationMixer(body) : null;
      const clip = (name: string) => {
        const a = rig?.actions[name]?.getClip();
        return a && mixer ? mixer.clipAction(a) : undefined;
      };
      const w: Watcher = { cheering: 0, body, mixer, clips: { idle: clip('Idle'), cheer: cheers ? clip('Action') : undefined }, y: body.position.y, phase: this.all.length * 1.7 };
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
    this.captive = cast?.({ place, copy, topOf: (x, z) => top(x, z)?.y ?? -9, newest: () => this.all[this.all.length - 1], ground }) ?? null;
  }

  /** Walks the rescued penguin out through the gate: 0 is where it waits, 1 is outside. Returns where it is. */
  lead(k: number): THREE.Vector3 {
    const w = this.all.find((a) => a.body === this.captive)!;
    const path = this.ground.penGate!.path.pts;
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
