/// <reference types="vite/client" />
import type { AnimalId } from '../types';

/** A stop on the map. */
export interface Stop {
  /** The level's file name, and its picture's. */
  id: string;
  name: string;
  /** Who you free there. */
  rescue?: AnimalId | 'cheetah' | 'chameleon';
  /** Can be played. The others wait under clouds. */
  ready?: true;
}

/** One zoo, from the far end to the front gate. To add a level to the game, mark it `ready`. */
export const STOPS: readonly Stop[] = [
  { id: 'bamboo-jungle', name: 'Bamboo Jungle', ready: true },
  { id: 'rocky-coast', name: 'Rocky Coast', rescue: 'penguin', ready: true },
  { id: 'savanna', name: 'Savanna', rescue: 'elephant' },
  { id: 'big-cats', name: 'Big Cat Canyon', rescue: 'cheetah' },
  { id: 'tropical-house', name: 'Tropical House', rescue: 'chameleon' },
  { id: 'front-plaza', name: 'Front Plaza' },
];

const PICTURES = import.meta.glob<string>('./pictures/*.webp', { eager: true, import: 'default', query: '?url' });
/** A picture from src/menu/pictures, made by `npm run playtest pictures`. */
export const picture = (name: string): string | undefined => PICTURES[`./pictures/${name}.webp`];

export const levelPage = (id: string): string => `./level.html?level=${id}`;
/** The map. After winning a level, the monkey walks on from there. */
export const mapPage = (won?: string): string => `./index.html${won ? `?won=${won}` : ''}#map`;
