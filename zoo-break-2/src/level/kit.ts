import type * as THREE from 'three';
import type { COVE_KIT } from './cove';
import type { ICE_KIT } from './penguinHome';

export const COAST = ['rock_a', 'rock_b', 'rock_c', 'crag', 'lighthouse', 'dock', 'plank', 'net', 'lever_base', 'lever_arm', 'boat', 'buoy', 'lifebuoy', 'post', 'grass', 'marram', 'thrift', 'starfish', 'shell'] as const;
/** What grows on a cold northern coast. */
export const FLORA = ['spruce_tall', 'spruce_wide', 'spruce_young', 'spruce_snow', 'spruce_snow_young', 'pine_bent', 'pine_upright', 'birch_a', 'birch_b', 'juniper', 'heather', 'fern', 'cotton_grass', 'arctic_poppy', 'reeds', 'moss_rock_a', 'moss_rock_b', 'driftwood'] as const;
/** Houses, gates, walls and signs, and the otters' stream. */
export const PARK = ['house_cafe', 'house_shop', 'house_keepers', 'house_kiosk', 'gate_arch', 'gate_leaf', 'outer_wall', 'outer_pillar', 'lamp', 'table', 'otter_sign', 'puffin_sign', 'sealion_sign', 'waterfall_rocks', 'otter_holt', 'mossy_log', 'willow_fence', 'rope_rail'] as const;
/** What visitors use, placed by the layout's `props`. */
export const FITTINGS = ['lobster_pots', 'boat_planter', 'anchor', 'coast_map', 'cocoa_cart', 'harbour_bench', 'barrel_bin', 'harbour_fountain'] as const;
/** The same in every park. */
export const JUNGLE = ['viewer', 'pushchair'] as const;
export type Fitting = (typeof FITTINGS)[number] | (typeof JUNGLE)[number];
export const COURTYARD = ['golden_key'] as const;

export type Name = (typeof COAST)[number] | (typeof FLORA)[number] | (typeof PARK)[number] | Fitting | (typeof COURTYARD)[number] | (typeof ICE_KIT)[number] | (typeof COVE_KIT)[number];

export interface Spot {
  x: number;
  y: number;
  z: number;
  turn: number;
  size: number | [number, number, number];
  tilt?: number;
}

export interface Tools<N extends string = Name> {
  group: THREE.Group;
  kit: Record<N, THREE.Group>;
  put: (n: N, x: number, y: number, z: number, turn?: number, size?: number, parent?: THREE.Object3D) => THREE.Object3D;
  /** Many copies of one model, drawn together. `wind`: how far they lean, in metres, at 1 m high. */
  many: (n: N, spots: Spot[], wind?: number, shadow?: boolean) => void;
  random: () => number;
}
