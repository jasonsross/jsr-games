import * as THREE from 'three';
import type { AnimatedRig } from '../entities/CharacterController';
import { WATER_Y } from './Ground';
import { at, curve } from './layout';
import type { Cast } from './watchers';

export const WILD = ['puffin', 'puffin_fly', 'sea_lion', 'sea_lion_rest', 'sea_lion_swim'] as const;
export type Wild = Record<(typeof WILD)[number], THREE.Object3D>;

/** Rocky Coast's animals, each in its place. */
export function coastAnimals(penguin: AnimatedRig, otter: AnimatedRig, wild: Wild): Cast {
  return ({ ground, place, copy, topOf, newest }) => {
    const captive = place(copy(penguin), [18, 22.1], 0.9, undefined, penguin);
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
      const w = newest();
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
    place(copy(otter), [30.4, 18.35], 0.3, 0.2, otter, true);
    place(copy(otter), [32.1, 21.1], 0.2, undefined, otter, true);
    place(copy(otter), [32.75, 20.85], -0.3, undefined, otter, true).scale.setScalar(0.58);
    place(copy(otter), [37.2, 19.6], -1.1, undefined, otter, true);
    const wet = (clip: string, pts: number[][], speed: number, size: number) => {
      const body = copy(otter);
      body.scale.setScalar(size);
      body.rotation.order = 'YXZ';
      place(body, pts[0], 0, WATER_Y, otter, true);
      const w = newest();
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
    const settle = (name: keyof Wild, m: number[], yaw: number, size = 1) => {
      const p = at(m);
      const body = wild[name].clone();
      body.scale.setScalar(size);
      place(body, m, yaw, Math.max(topOf(p.x, p.z), ground.landHeight(p.x, p.z)) - 0.02);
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
      newest().round = { pts: [...spaced.slice(first, length), ...spaced.slice(0, first)], speed, length };
    };
    const swim = WATER_Y - 0.28;
    const laps = [[25.6, 61, swim], [26, 57.2, swim], [30, 56.4, swim - 0.5], [34, 55.7, swim], [38.2, 55.1, swim], [42, 56.5, swim - 0.4], [44, 58.6, swim], [43.2, 61, swim], [40, 61.8, swim - 0.5], [36, 62, swim + 0.1], [32, 62.4, swim], [28, 63, swim - 0.4]];
    for (const from of [0, 0.1, 0.45, 0.72]) lap(wild.sea_lion_swim.clone(), laps, 2.4, from);
    const dive = [[11.8, 60.4, 3.5], [13.6, 60.7, 3.1], [15, 60.9, 1.3], [15.7, 61, -0.6], [16.2, 61.8, -1.1], [16.6, 63, -0.8], [16.2, 64.4, -0.45], [15.2, 65.2, 0.6], [13.8, 65.5, 2.4], [12, 64.9, 4], [11.2, 63, 4.5], [11.1, 61.3, 4.2]];
    for (const from of [0, 0.3, 0.68]) lap(wild.puffin_fly.clone(), dive, 2.1, from);
    return captive;
  };
}
