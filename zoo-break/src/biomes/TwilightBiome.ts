import type { Vec2 } from '../layout';
import { BaseBiome, BiomeLighting, BiomePalette } from './BaseBiome';

export class TwilightBiome extends BaseBiome {
  readonly id = 'twilight' as const;
  readonly label = 'Twilight';
  readonly subtitle = 'Moonlit Flashlight Finale';
  readonly emoji = '🌙';

  readonly lighting: BiomeLighting = {
    bgColor: 0x1b2b3d,
    fogColor: 0x22364d,
    hemiSky: 0x6c90c9,
    hemiGround: 0x182534,
    hemiIntensity: 0.78,
    sunColor: 0x99b9eb,
    sunIntensity: 0.68,
    exposure: 0.98,
    lampsLit: true,
    keeperFlashlight: true,
  };

  readonly palette: BiomePalette = {
    groundBase: '#335246',
    mottleWarm: 'rgba(72, 110, 96, 0.24)',
    mottleCool: 'rgba(20, 38, 42, 0.28)',
    tuftLight: 'rgba(92, 140, 114, 0.42)',
    tuftDark: 'rgba(20, 42, 36, 0.4)',
    flowers: ['#a8e6ff', '#ffe29a', '#c9b4ff', '#8be4c8'],
    pathMortar: '#474f5e',
    pathStones: ['#8691a4', '#798598', '#95a0b2', '#6f7b8e', '#808ca0'],
    pathCurb: '#697485',
    waterColor: 0x245d82,
    grassBladeColor: 0x2e6e58,
    grassPlumeColor: 0x95c7c4,
    fenceWood: 0x8f8272,
    enclosureFloor: 0x455c4a,
  };

  private isLitByLamp(x: number, z: number, lamps: Vec2[]): boolean {
    return lamps.some((l) => Math.hypot(x - l.x, z - l.z) < 2.25);
  }

  getSightRange(x: number, z: number, inTallGrass: boolean, lamps: Vec2[]): number {
    if (inTallGrass) return 1.45;
    return this.isLitByLamp(x, z, lamps) ? 6.8 : 3.4;
  }

  getStealthStatus(x: number, z: number, inTallGrass: boolean, lamps: Vec2[]) {
    if (inTallGrass) return { text: 'Hidden in Grass', variant: 'hidden' as const };
    if (this.isLitByLamp(x, z, lamps)) return { text: 'Lit by Lantern!', variant: 'alert' as const };
    return { text: 'In Shadow', variant: 'hidden' as const };
  }
}
