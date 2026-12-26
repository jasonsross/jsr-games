export type PlayableAnimalId = 'monkey' | 'cheetah' | 'elephant' | 'penguin' | 'chameleon';
export type SpectatorAnimalId = 'giraffe' | 'flamingo' | 'lion' | 'panda' | 'otter';
export type AnyAnimalId = PlayableAnimalId | SpectatorAnimalId;

export interface PlayableAnimalDef {
  id: PlayableAnimalId;
  name: string;
  emoji: string;
  abilityName: string;
  abilityIcon: string;
  abilityCd: number;
  /** Base movement speed in world m/s */
  speed: number;
  /** Number of net catches before defeat (Elephant = 4, others = 3) */
  maxNets: number;
  /** Multiplier on keeper sight & hearing range (lower = stealthier) */
  stealthMult: number;
  /** Speed multiplier when wading through ponds/streams */
  waterMult: number;
  /** Target scale of keeper's netHead when pinning this animal */
  netScale: number;
  /** Root 3D scale for hero readability */
  rigScale: number;
  /** Short stat summary for UI */
  meta: string;
  desc: string;
}

export const PLAYABLE_ANIMALS: PlayableAnimalDef[] = [
  {
    id: 'monkey',
    name: 'Monkey',
    emoji: '🐒',
    abilityName: 'Peel',
    abilityIcon: '🍌',
    abilityCd: 4.0,
    speed: 2.6,
    maxNets: 3,
    stealthMult: 0.88,
    waterMult: 0.78,
    netScale: 2.65,
    rigScale: 1.18,
    meta: 'Speed: High · Stealth: Good · CD: 4.0s',
    desc: 'Drops a banana peel behind you that trips and spins out chasing keepers.',
  },
  {
    id: 'cheetah',
    name: 'Cheetah',
    emoji: '🐆',
    abilityName: 'Sprint',
    abilityIcon: '⚡',
    abilityCd: 5.0,
    speed: 3.0,
    maxNets: 3,
    stealthMult: 0.82,
    waterMult: 0.74,
    netScale: 2.75,
    rigScale: 1.16,
    meta: 'Speed: Very High · Water: Slow · CD: 5.0s',
    desc: 'Top base speed with a blazing sprint burst to shake off chasing keepers.',
  },
  {
    id: 'elephant',
    name: 'Elephant',
    emoji: '🐘',
    abilityName: 'Charge',
    abilityIcon: '💨',
    abilityCd: 6.2,
    speed: 2.25,
    maxNets: 4,
    stealthMult: 1.05,
    waterMult: 0.92,
    netScale: 3.55,
    rigScale: 1.24,
    meta: '4 Net Escapes · Tough · CD: 6.2s',
    desc: 'Charges forward with heavy momentum, knocking any keeper in your path dizzy.',
  },
  {
    id: 'penguin',
    name: 'Penguin',
    emoji: '🐧',
    abilityName: 'Slide',
    abilityIcon: '❄️',
    abilityCd: 3.8,
    speed: 2.45,
    maxNets: 3,
    stealthMult: 0.84,
    waterMult: 1.38,
    netScale: 2.45,
    rigScale: 1.16,
    meta: 'Speed: Med · Fast in Water · CD: 3.8s',
    desc: 'Belly-slides swiftly ahead and glides faster through ponds and streams.',
  },
  {
    id: 'chameleon',
    name: 'Chameleon',
    emoji: '🦎',
    abilityName: 'Camo',
    abilityIcon: '👁️',
    abilityCd: 7.5,
    speed: 2.48,
    maxNets: 3,
    stealthMult: 0.62,
    waterMult: 0.8,
    netScale: 2.35,
    rigScale: 1.15,
    meta: 'Stealth: Best · 4s Camo · CD: 7.5s',
    desc: 'Hardest to spot passively; blends nearly invisible for 4s to slip past keepers.',
  },
];

export function getAnimalDef(id: PlayableAnimalId): PlayableAnimalDef {
  return PLAYABLE_ANIMALS.find((a) => a.id === id) ?? PLAYABLE_ANIMALS[0];
}
