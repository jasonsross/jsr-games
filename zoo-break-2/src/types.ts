export type AnimalId = 'monkey' | 'penguin' | 'elephant';

export type KeeperState = 'patrol' | 'idle' | 'curious' | 'chase' | 'dizzy';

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
  abilityShort: string;
  abilityIcon: string;
  speed: number;
  abilityCooldown: number;
  /** Target real-world height in meters when active leader (anchored to 2.10m Zookeepers). */
  targetHeight: number;
  radius: number;
}

export const ANIMAL_ROSTER: Record<AnimalId, AnimalStats> = {
  monkey: {
    id: 'monkey',
    name: 'Monkey',
    emoji: '🐒',
    abilityName: 'Banana Peel',
    abilityShort: 'Peel',
    abilityIcon: '🍌',
    speed: 6.4,
    abilityCooldown: 3.4,
    targetHeight: 1.00,
    radius: 0.44,
  },
  penguin: {
    id: 'penguin',
    name: 'Penguin',
    emoji: '🐧',
    abilityName: 'Belly Slide',
    abilityShort: 'Slide',
    abilityIcon: '❄️',
    speed: 5.8,
    abilityCooldown: 2.6,
    targetHeight: 0.95,
    radius: 0.45,
  },
  elephant: {
    id: 'elephant',
    name: 'Elephant',
    emoji: '🐘',
    abilityName: 'Charge',
    abilityShort: 'Charge',
    abilityIcon: '💨',
    speed: 5.4,
    abilityCooldown: 4.0,
    targetHeight: 2.35,
    radius: 0.72,
  },
};
