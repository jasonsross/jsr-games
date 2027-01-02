import type { AnimatedRig } from '../entities/CharacterController';
import { curve } from './layout';
import type { Cast } from './watchers';

export const BAMBOO_RIGS = { panda: ['characters', 1.5], red_panda: ['jungle', 0.86], peacock_fan: ['jungle', 1.9], peacock: ['jungle', 1.25], peahen: ['jungle', 1.1], rhino: ['jungle', 1.42] } as const;
export type BambooRigs = Record<keyof typeof BAMBOO_RIGS, AnimatedRig>;

/** Bamboo Jungle's animals, each in its place, with somebody always on the move. */
export function bambooAnimals(rigs: BambooRigs): Cast {
  return ({ ground, place, copy, newest }) => {
    const stand = (n: keyof BambooRigs, m: number[], yaw: number, size = 1, up?: number) => {
      const body = copy(rigs[n]);
      body.scale.setScalar(size);
      return place(body, m, yaw, up, rigs[n], true);
    };
    /** Walks round and round a loop on the map. `late`: how many metres behind the loop's start it sets off. */
    const walk = (n: keyof BambooRigs, pts: number[][], speed: number, size = 1, late = 0) => {
      const line = curve(pts, true, 0.2);
      const k = Math.round(late / 0.2) % line.length;
      const round = [...line.slice(line.length - k), ...line.slice(0, line.length - k)];
      stand(n, pts[0], 0, size);
      const w = newest();
      w.round = { pts: round, speed, length: line.length };
      const a = rigs[n].actions.Walk?.getClip();
      if (!a) return;
      w.clips.idle?.stop();
      w.clips.idle = w.mixer!.clipAction(a);
      w.clips.idle.play();
      // Nobody cheers in mid-stride.
      w.clips.cheer = undefined;
    };

    // Pandas: a mother and her young one, one sunning itself by the pool, and one off to find more bamboo
    stand('panda', [14.3, 24.1], 0.2);
    stand('panda', [15.3, 24.6], -0.5, 0.55);
    stand('panda', [25.6, 22.9], -0.5);
    stand('panda', [20.4, 22], 0.3, 0.95);
    walk('panda', [[10.5, 23.2], [12.6, 22.4], [13, 24], [15.7, 26.9], [14.6, 27.3], [11.4, 26.7], [10.3, 25]], 0.55);
    // Red pandas: one up in the tree, one on the log, two about
    const tree = [3.4, 34.9];
    stand('red_panda', [tree[0] + 0.04, tree[1] - 0.14], 0.6, 0.92, ground.landHeight(0, 0) - 0.4);
    stand('red_panda', [2.1, 33.3], 0.9);
    stand('red_panda', [5.3, 39.2], 0.5, 0.6);
    walk('red_panda', [[5, 37.7], [6, 39.2], [7.3, 40], [7.4, 39.4], [6.3, 37.9], [5.4, 37]], 0.5);
    // Peacocks: one showing off, one strolling, and a mother with two chicks
    stand('peacock_fan', [25.3, 15.5], 0.12);
    walk('peacock', [[26.9, 14.6], [28, 15], [28.3, 16], [27.5, 16.7], [26.7, 16.2], [26.6, 15.3]], 0.42, 0.95);
    stand('peahen', [24.4, 14.3], 0.5, 0.95);
    for (const late of [0, 0.5]) walk('peahen', [[24.9, 14.1], [25.7, 14], [25.8, 14.4], [25.1, 14.5]], 0.25, 0.4, late);
    // Rhinos: one in the mud, and a mother out walking with her calf behind her
    stand('rhino', [27, 4.2], 0.75, 1, ground.landHeight(0, 0) - 0.62);
    const round = [[29.9, 4.9], [31.3, 5.1], [32.1, 4.5], [32, 3.5], [31, 2.9], [29.9, 3.7]];
    walk('rhino', round, 0.5);
    walk('rhino', round, 0.5, 0.5, 2.5);
    return null;
  };
}
