import type { Vec2 } from '../layout';

export interface BiomeLighting {
  bgColor: number;
  fogColor: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  sunColor: number;
  sunIntensity: number;
  exposure: number;
  lampsLit: boolean;
  keeperFlashlight: boolean;
}

export abstract class BaseBiome {
  abstract readonly id: 'savanna' | 'twilight';
  abstract readonly label: string;
  abstract readonly lighting: BiomeLighting;

  abstract getSightRange(x: number, z: number, inTallGrass: boolean, lamps: Vec2[]): number;
  abstract getStealthStatus(x: number, z: number, inTallGrass: boolean, lamps: Vec2[]): {
    text: string;
    variant: 'default' | 'hidden' | 'alert';
  };
}
