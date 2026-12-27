import type { Vec2 } from '../layout';

export type BiomeId = 'savanna' | 'rainforest' | 'coastal' | 'desert' | 'alpine' | 'twilight';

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

export interface BiomePalette {
  groundBase: string;
  mottleWarm: string;
  mottleCool: string;
  tuftLight: string;
  tuftDark: string;
  flowers: string[];
  pathMortar: string;
  pathStones: string[];
  pathCurb: string;
  waterColor: number;
  grassBladeColor: number;
  grassPlumeColor: number;
  fenceWood: number;
  enclosureFloor: number;
}

export abstract class BaseBiome {
  abstract readonly id: BiomeId;
  abstract readonly label: string;
  abstract readonly subtitle: string;
  abstract readonly emoji: string;
  abstract readonly lighting: BiomeLighting;
  abstract readonly palette: BiomePalette;

  abstract getSightRange(x: number, z: number, inTallGrass: boolean, lamps: Vec2[]): number;
  abstract getStealthStatus(x: number, z: number, inTallGrass: boolean, lamps: Vec2[]): {
    text: string;
    variant: 'default' | 'hidden' | 'alert';
  };
}
