import type { Vec2 } from '../layout';
import { BaseBiome, BiomeId, BiomeLighting, BiomePalette } from './BaseBiome';
import { SavannaBiome } from './SavannaBiome';
import { TwilightBiome } from './TwilightBiome';

export class RainforestBiome extends BaseBiome {
  readonly id = 'rainforest' as const;
  readonly label = 'Rainforest';
  readonly subtitle = 'Emerald Fern Canopy';
  readonly emoji = '🌿';

  readonly lighting: BiomeLighting = {
    bgColor: 0x3b6e3c,
    fogColor: 0x5c8f58,
    hemiSky: 0xdff7d8,
    hemiGround: 0x2d5430,
    hemiIntensity: 1.2,
    sunColor: 0xeaffc8,
    sunIntensity: 1.48,
    exposure: 1.04,
    lampsLit: false,
    keeperFlashlight: false,
  };

  readonly palette: BiomePalette = {
    groundBase: '#457c3b',
    mottleWarm: 'rgba(116, 174, 78, 0.24)',
    mottleCool: 'rgba(26, 64, 34, 0.25)',
    tuftLight: 'rgba(114, 186, 84, 0.45)',
    tuftDark: 'rgba(24, 62, 32, 0.4)',
    flowers: ['#ff7fa8', '#ffd859', '#9ef0a8', '#ff9f68'],
    pathMortar: '#6a5b46',
    pathStones: ['#b6a98e', '#a99c81', '#c4b89e', '#9e9278', '#b0a388'],
    pathCurb: '#8e8268',
    waterColor: 0x2b9aa0,
    grassBladeColor: 0x38883c,
    grassPlumeColor: 0x9ce278,
    fenceWood: 0xb68a5c,
    enclosureFloor: 0x5a8e4c,
  };

  getSightRange(_x: number, _z: number, inTallGrass: boolean, _lamps: Vec2[]): number {
    return inTallGrass ? 1.4 : 6.9;
  }

  getStealthStatus(_x: number, _z: number, inTallGrass: boolean, _lamps: Vec2[]) {
    if (inTallGrass) return { text: 'Hidden in Ferns', variant: 'hidden' as const };
    return { text: 'Exposed', variant: 'default' as const };
  }
}

export class CoastalBiome extends BaseBiome {
  readonly id = 'coastal' as const;
  readonly label = 'Coastal';
  readonly subtitle = 'Sunlit Cove Boardwalk';
  readonly emoji = '🌊';

  readonly lighting: BiomeLighting = {
    bgColor: 0x5da9b8,
    fogColor: 0xaad8e6,
    hemiSky: 0xf4fbff,
    hemiGround: 0x6d9986,
    hemiIntensity: 1.3,
    sunColor: 0xfff3d4,
    sunIntensity: 1.65,
    exposure: 1.1,
    lampsLit: false,
    keeperFlashlight: false,
  };

  readonly palette: BiomePalette = {
    groundBase: '#95b268',
    mottleWarm: 'rgba(232, 214, 152, 0.34)',
    mottleCool: 'rgba(78, 128, 86, 0.2)',
    tuftLight: 'rgba(182, 204, 118, 0.44)',
    tuftDark: 'rgba(72, 112, 66, 0.34)',
    flowers: ['#fff6d6', '#98e2ff', '#ffd18a', '#f7b2c4'],
    pathMortar: '#846542',
    pathStones: ['#d8b98c', '#cfa97a', '#e3c79e', '#c69f6f', '#d4b284'],
    pathCurb: '#a88459',
    waterColor: 0x2692b8,
    grassBladeColor: 0x62a256,
    grassPlumeColor: 0xf0e1b0,
    fenceWood: 0xdcc4a2,
    enclosureFloor: 0xd9c792,
  };

  getSightRange(_x: number, _z: number, inTallGrass: boolean, _lamps: Vec2[]): number {
    return inTallGrass ? 1.55 : 7.4;
  }

  getStealthStatus(_x: number, _z: number, inTallGrass: boolean, _lamps: Vec2[]) {
    if (inTallGrass) return { text: 'Hidden in Reeds', variant: 'hidden' as const };
    return { text: 'Exposed', variant: 'default' as const };
  }
}

export class DesertBiome extends BaseBiome {
  readonly id = 'desert' as const;
  readonly label = 'Desert';
  readonly subtitle = 'Sandstone Oasis Canyon';
  readonly emoji = '🏜️';

  readonly lighting: BiomeLighting = {
    bgColor: 0xc99c58,
    fogColor: 0xe6c385,
    hemiSky: 0xfff6dc,
    hemiGround: 0x9c7240,
    hemiIntensity: 1.28,
    sunColor: 0xffdf99,
    sunIntensity: 1.72,
    exposure: 1.1,
    lampsLit: false,
    keeperFlashlight: false,
  };

  readonly palette: BiomePalette = {
    groundBase: '#cfa663',
    mottleWarm: 'rgba(244, 214, 146, 0.28)',
    mottleCool: 'rgba(162, 114, 58, 0.22)',
    tuftLight: 'rgba(218, 188, 108, 0.42)',
    tuftDark: 'rgba(138, 102, 54, 0.34)',
    flowers: ['#ffd166', '#f28482', '#a8c66c', '#fff3cf'],
    pathMortar: '#8f623c',
    pathStones: ['#e4b986', '#d9a874', '#edc697', '#cf9c68', '#dfb27e'],
    pathCurb: '#b88652',
    waterColor: 0x35a8ad,
    grassBladeColor: 0x7da449,
    grassPlumeColor: 0xf4dc96,
    fenceWood: 0xc99864,
    enclosureFloor: 0xd9b372,
  };

  getSightRange(_x: number, _z: number, inTallGrass: boolean, _lamps: Vec2[]): number {
    return inTallGrass ? 1.55 : 7.5;
  }

  getStealthStatus(_x: number, _z: number, inTallGrass: boolean, _lamps: Vec2[]) {
    if (inTallGrass) return { text: 'Hidden in Oasis Brush', variant: 'hidden' as const };
    return { text: 'Exposed', variant: 'default' as const };
  }
}

export class AlpineBiome extends BaseBiome {
  readonly id = 'alpine' as const;
  readonly label = 'Alpine';
  readonly subtitle = 'Snowy Pine Ridge & Ice';
  readonly emoji = '❄️';

  readonly lighting: BiomeLighting = {
    bgColor: 0x9eb8c7,
    fogColor: 0xcbe0ec,
    hemiSky: 0xf4fbff,
    hemiGround: 0x7c97a8,
    hemiIntensity: 1.32,
    sunColor: 0xfff8ea,
    sunIntensity: 1.52,
    exposure: 1.08,
    lampsLit: false,
    keeperFlashlight: false,
  };

  readonly palette: BiomePalette = {
    groundBase: '#cfdce3',
    mottleWarm: 'rgba(248, 252, 255, 0.42)',
    mottleCool: 'rgba(138, 168, 188, 0.24)',
    tuftLight: 'rgba(235, 246, 252, 0.5)',
    tuftDark: 'rgba(92, 134, 114, 0.36)',
    flowers: ['#a8e2ff', '#ffffff', '#d2f0ff', '#8bc9a8'],
    pathMortar: '#6a7482',
    pathStones: ['#b6c2cf', '#a8b5c4', '#c5d0dc', '#9ba8b8', '#b0bcc9'],
    pathCurb: '#8796a8',
    waterColor: 0x4ca2cf,
    grassBladeColor: 0x4e8668,
    grassPlumeColor: 0xe2f3fa,
    fenceWood: 0xc2ab92,
    enclosureFloor: 0xb7c7c2,
  };

  getSightRange(_x: number, _z: number, inTallGrass: boolean, _lamps: Vec2[]): number {
    return inTallGrass ? 1.55 : 7.3;
  }

  getStealthStatus(_x: number, _z: number, inTallGrass: boolean, _lamps: Vec2[]) {
    if (inTallGrass) return { text: 'Hidden in Pines', variant: 'hidden' as const };
    return { text: 'Exposed', variant: 'default' as const };
  }
}

export const ALL_BIOMES: BaseBiome[] = [
  new SavannaBiome(),
  new RainforestBiome(),
  new CoastalBiome(),
  new DesertBiome(),
  new AlpineBiome(),
  new TwilightBiome(),
];

export function getBiomeById(id: BiomeId): BaseBiome {
  return ALL_BIOMES.find((b) => b.id === id) ?? ALL_BIOMES[0];
}
