import type * as THREE from 'three';
import { loadRig } from '../entities/CharacterController';
import type { ModelLoader } from '../ModelLoader';
import { coastAnimals, WILD, type Wild } from './coastAnimals';
import { BAMBOO_RIGS, bambooAnimals, type BambooRigs } from './bambooAnimals';
import { buildBamboo } from './bambooFinished';
import { loadBamboo } from './bambooKit';
import { buildFinished, loadParts } from './finished';
import type { Ground } from './Ground';
import type { Scenery } from './Scenery';
import type { Cast } from './watchers';
import type { AnimatedRig } from '../entities/CharacterController';

/** The light and the air. */
export interface Mood {
  sky: string;
  sun: string;
  /** Light from above and light thrown back by the ground. */
  above: string;
  below: string;
  /** Mist: its colour, where it starts and where it hides everything, in metres from the camera. */
  mist?: [string, number, number];
}
const AFTERNOON: Mood = { sky: '#cfe3e0', sun: '#ffd390', above: '#eef2fa', below: '#cfa56a' };

/** Ties a level's loader to its builder, whatever parts they share. */
const art = <P,>(load: (loader: ModelLoader, each: (share: number) => void) => Promise<P>, build: (ground: Ground, parts: P) => Scenery) => async (loader: ModelLoader, each: (share: number) => void) => {
  const parts = await load(loader, each);
  return (ground: Ground) => build(ground, parts);
};

/** What makes a level more than its plain shapes: its animals, its finished art and its mood. */
export interface Look {
  animals: (loader: ModelLoader, penguin: Promise<AnimatedRig>) => Promise<Cast>;
  /** Fetches the art, and gives back what builds the level from it. */
  art?: (loader: ModelLoader, each: (share: number) => void) => Promise<(ground: Ground) => Scenery>;
  mood?: Mood;
}

/** By the level's file name. A level without one here can be played in plain shapes, with empty enclosures. */
export const LOOKS: Record<string, Look> = {
  'bamboo-jungle': {
    animals: async (loader) => {
      const rigs = Object.entries(BAMBOO_RIGS).map(async ([n, [dir, height]]) => [n, await loadRig(loader, `./models/${dir}/${n}.glb`, height)] as const);
      return bambooAnimals(Object.fromEntries(await Promise.all(rigs)) as BambooRigs);
    },
    art: art(loadBamboo, buildBamboo),
    // Early sun through the mist
    mood: { sky: '#d6e6cf', sun: '#ffdf9e', above: '#f0f6e6', below: '#a9a862', mist: ['#d6e6cf', 23, 66] },
  },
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
    art: art(loadParts, buildFinished),
  },
};

export const moodOf = (look?: Look): Mood => look?.mood ?? AFTERNOON;
