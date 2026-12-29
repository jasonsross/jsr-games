export type AnimalId = 'monkey' | 'penguin';

export type KeeperState = 'patrol' | 'curious' | 'chase' | 'dizzy';

export type QualityTier = 'high' | 'mobile';

export type GameStatus = 'loading' | 'playing' | 'paused' | 'won';

export interface GameSettings {
  volume: number; // 0..1
  muted: boolean;
  reducedMotion: boolean;
  quality: QualityTier;
}

export interface ObstacleCircle {
  x: number;
  z: number;
  r: number;
  blocksSight?: boolean;
}

export interface ObstacleBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  blocksSight?: boolean;
}

export interface AnimalStats {
  id: AnimalId;
  name: string;
  emoji: string;
  abilityName: string;
  abilityIcon: string;
  speed: number;
  abilityCooldown: number;
  scale: number;
  radius: number;
}

export const ANIMAL_ROSTER: Record<AnimalId, AnimalStats> = {
  monkey: {
    id: 'monkey',
    name: 'Monkey',
    emoji: '🐒',
    abilityName: 'Banana Peel',
    abilityIcon: '🍌',
    speed: 6.2,
    abilityCooldown: 3.8,
    scale: 1.18,
    radius: 0.44,
  },
  penguin: {
    id: 'penguin',
    name: 'Penguin',
    emoji: '🐧',
    abilityName: 'Belly Slide',
    abilityIcon: '❄️',
    speed: 5.6,
    abilityCooldown: 2.8,
    scale: 1.16,
    radius: 0.45,
  },
};
