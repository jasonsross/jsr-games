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
  /** Speed multiplier on ice / wading shortcuts */
  iceMult: number;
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
    speed: 4.05,
    maxNets: 3,
    stealthMult: 0.88,
    iceMult: 0.9,
    netScale: 2.65,
    rigScale: 1.18,
    meta: 'Trickster · Exclusive Peel · CD: 4.0s',
    desc: 'Drops an exclusive banana peel behind you that spins out chasing keepers.',
  },
  {
    id: 'cheetah',
    name: 'Cheetah',
    emoji: '🐆',
    abilityName: 'Sprint',
    abilityIcon: '⚡',
    abilityCd: 5.5,
    speed: 4.35,
    maxNets: 3,
    stealthMult: 0.86,
    iceMult: 0.88,
    netScale: 2.75,
    rigScale: 1.16,
    meta: 'Top Speed · Loud Burst · CD: 5.5s',
    desc: 'Fastest runner with a blazing 1.1s sprint burst to break chases and dodge nets.',
  },
  {
    id: 'elephant',
    name: 'Elephant',
    emoji: '🐘',
    abilityName: 'Charge',
    abilityIcon: '💨',
    abilityCd: 6.2,
    speed: 3.45,
    maxNets: 4,
    stealthMult: 1.12,
    iceMult: 0.95,
    netScale: 3.55,
    rigScale: 1.24,
    meta: '4 Net Escapes · Heavy Tank · CD: 6.2s',
    desc: 'Charges forward to bonk keepers dizzy with 4 net escapes and heavy footsteps.',
  },
  {
    id: 'penguin',
    name: 'Penguin',
    emoji: '🐧',
    abilityName: 'Slide',
    abilityIcon: '❄️',
    abilityCd: 3.2,
    speed: 3.85,
    maxNets: 3,
    stealthMult: 0.85,
    iceMult: 1.38,
    netScale: 2.45,
    rigScale: 1.16,
    meta: 'Quick Dodge · Ice Master · CD: 3.2s',
    desc: 'Fastest cooldown belly-slide that dodges net swipes and boosts speed on Alpine ice.',
  },
  {
    id: 'chameleon',
    name: 'Chameleon',
    emoji: '🦎',
    abilityName: 'Camo',
    abilityIcon: '👁️',
    abilityCd: 8.5,
    speed: 3.85,
    maxNets: 3,
    stealthMult: 0.62,
    iceMult: 0.9,
    netScale: 2.35,
    rigScale: 1.15,
    meta: 'Best Stealth · 3.8s Ghost · CD: 8.5s',
    desc: 'Turns ghostly translucent for 3.8s at stealth pace; breaks if you bump a keeper.',
  },
];

export function getAnimalDef(id: PlayableAnimalId): PlayableAnimalDef {
  return PLAYABLE_ANIMALS.find((a) => a.id === id) ?? PLAYABLE_ANIMALS[0];
}
