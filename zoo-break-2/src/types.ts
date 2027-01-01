export type AnimalId = 'monkey' | 'penguin' | 'elephant';

export type KeeperState = 'patrol' | 'idle' | 'curious' | 'chase' | 'search' | 'swing' | 'stagger' | 'dizzy';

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
  /** Small enough to hide in a bush. */
  canHide: boolean;
}

export const ANIMAL_ROSTER: Record<AnimalId, AnimalStats> = {
  monkey: {
    id: 'monkey',
    name: 'Monkey',
    emoji: '🐒',
    abilityName: 'Banana Peel',
    abilityShort: 'Peel',
    abilityIcon: '🍌',
    speed: 4.4,
    abilityCooldown: 3.4,
    targetHeight: 1.28,
    radius: 0.46,
    canHide: true,
  },
  penguin: {
    id: 'penguin',
    name: 'Penguin',
    emoji: '🐧',
    abilityName: 'Belly Slide',
    abilityShort: 'Slide',
    abilityIcon: '❄️',
    speed: 4.4,
    abilityCooldown: 2.6,
    targetHeight: 1.10,
    radius: 0.46,
    canHide: true,
  },
  elephant: {
    id: 'elephant',
    name: 'Elephant',
    emoji: '🐘',
    abilityName: 'Charge',
    abilityShort: 'Charge',
    abilityIcon: '💨',
    speed: 4.4,
    abilityCooldown: 4.0,
    targetHeight: 1.85,
    radius: 0.64,
    canHide: false,
  },
};
