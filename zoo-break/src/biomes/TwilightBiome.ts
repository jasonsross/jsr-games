import type { Vec2 } from '../layout';
import { BaseBiome, BiomeLighting } from './BaseBiome';

export class TwilightBiome extends BaseBiome {
  readonly id = 'twilight' as const;
  readonly label = 'Twilight (Night)';

  readonly lighting: BiomeLighting = {
    bgColor: 0x1b2b3d,
    fogColor: 0x22364d,
    hemiSky: 0x6c90c9,
    hemiGround: 0x182534,
    hemiIntensity: 0.72,
    sunColor: 0x99b9eb,
    sunIntensity: 0.65,
    exposure: 0.94,
    lampsLit: true,
    keeperFlashlight: true,
  };

  private isLitByLamp(x: number, z: number, lamps: Vec2[]): boolean {
    return lamps.some((l) => Math.hypot(x - l.x, z - l.z) < 2.25);
  }

  getSightRange(x: number, z: number, inTallGrass: boolean, lamps: Vec2[]): number {
    if (inTallGrass) return 1.15;
    return this.isLitByLamp(x, z, lamps) ? 4.0 : 2.35;
  }

  getStealthStatus(x: number, z: number, inTallGrass: boolean, lamps: Vec2[]) {
    if (inTallGrass) return { text: 'Hidden in Grass', variant: 'hidden' as const };
    if (this.isLitByLamp(x, z, lamps)) return { text: 'Lit by Lantern!', variant: 'alert' as const };
    return { text: 'In Shadow', variant: 'hidden' as const };
  }
}
