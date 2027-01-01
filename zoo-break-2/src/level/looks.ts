import type * as THREE from 'three';
import { loadRig } from '../entities/CharacterController';
import type { ModelLoader } from '../ModelLoader';
import { coastAnimals, WILD, type Wild } from './coastAnimals';
import { bambooAnimals } from './bambooAnimals';
import { buildFinished, loadParts, type Parts } from './finished';
import type { Ground } from './Ground';
import type { Scenery } from './Scenery';
import type { Cast } from './watchers';
import type { AnimatedRig } from '../entities/CharacterController';

/** What makes a level more than its plain shapes: its animals and its finished art. */
export interface Look {
  animals: (loader: ModelLoader, penguin: Promise<AnimatedRig>) => Promise<Cast>;
  art?: { load: (loader: ModelLoader, each: (share: number) => void) => Promise<Parts>; build: (ground: Ground, parts: Parts) => Scenery };
}

/** By the level's file name. A level without one here can be played in plain shapes, with empty enclosures. */
export const LOOKS: Record<string, Look> = {
  'bamboo-jungle': { animals: async (loader) => bambooAnimals(await loadRig(loader, './models/characters/panda.glb', 1.5)) },
  'rocky-coast': {
    animals: async (loader, penguin) => {
      const wild = WILD.map(async (n) => {
        const body = (await loader.loadAsync(`./models/coast/${n}.glb`)).scene as THREE.Object3D;
        body.traverse((o) => (o.castShadow = o.receiveShadow = true));
        return [n, body] as const;
      });
      const otter = loadRig(loader, './models/characters/otter.glb', 0.95);
      return coastAnimals(await penguin, await otter, Object.fromEntries(await Promise.all(wild)) as unknown as Wild);
    },
    art: { load: loadParts, build: buildFinished },
  },
};
