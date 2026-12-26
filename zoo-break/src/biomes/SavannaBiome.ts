import type { Vec2 } from '../layout';
import { BaseBiome, BiomeLighting, BiomePalette } from './BaseBiome';

export class SavannaBiome extends BaseBiome {
  readonly id = 'savanna' as const;
  readonly label = 'Savanna';
  readonly subtitle = 'Golden Acacia Courtyard';
  readonly emoji = '☀️';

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

  readonly palette: BiomePalette = {
    groundBase: '#7ca242',
    mottleWarm: 'rgba(196, 206, 98, 0.24)',
    mottleCool: 'rgba(54, 92, 34, 0.2)',
    tuftLight: 'rgba(176, 206, 86, 0.44)',
    tuftDark: 'rgba(52, 86, 30, 0.36)',
    flowers: ['#fff4c2', '#f7d86c', '#f2a7b8', '#d9eef8'],
    pathMortar: '#977b55',
    pathStones: ['#e3ca9e', '#d7ba8c', '#ecd9b4', '#ccb184', '#dfc395'],
    pathCurb: '#c2aa85',
    waterColor: 0x45b3b6,
    grassBladeColor: 0x5a9e3a,
    grassPlumeColor: 0xe6d496,
    fenceWood: 0xead2b4,
    enclosureFloor: 0xc4b06a,
  };

  getSightRange(_x: number, _z: number, inTallGrass: boolean, _lamps: Vec2[]): number {
    return inTallGrass ? 1.55 : 7.2;
  }

  getStealthStatus(_x: number, _z: number, inTallGrass: boolean, _lamps: Vec2[]) {
    if (inTallGrass) return { text: 'Hidden in Grass', variant: 'hidden' as const };
    return { text: 'Exposed', variant: 'default' as const };
  }
}
