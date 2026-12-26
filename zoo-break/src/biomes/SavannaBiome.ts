import type { Vec2 } from '../layout';
import { BaseBiome, BiomeLighting } from './BaseBiome';

export class SavannaBiome extends BaseBiome {
  readonly id = 'savanna' as const;
  readonly label = 'Savanna (Day)';

  readonly lighting: BiomeLighting = {
    bgColor: 0x6f943c,
    fogColor: 0xa6bd64,
    hemiSky: 0xfff9de,
    hemiGround: 0x527236,
    hemiIntensity: 1.25,
    sunColor: 0xffe8ae,
    sunIntensity: 1.65,
    exposure: 1.08,
    lampsLit: false,
    keeperFlashlight: false,
  };

  getSightRange(_x: number, _z: number, inTallGrass: boolean, _lamps: Vec2[]): number {
    return inTallGrass ? 1.2 : 3.25;
  }

  getStealthStatus(_x: number, _z: number, inTallGrass: boolean, _lamps: Vec2[]) {
    if (inTallGrass) return { text: 'Hidden in Grass', variant: 'hidden' as const };
    return { text: 'Exposed', variant: 'default' as const };
  }
}
