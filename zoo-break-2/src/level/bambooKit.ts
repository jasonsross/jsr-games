import type * as THREE from 'three';
import type { ModelLoader } from '../ModelLoader';
import type { Tools } from './kit';
import { loadKit, loadPictures, type Pictures } from './kitTools';

/** What grows in a warm, misty bamboo forest. */
const PLANTS = ['bamboo_tall', 'bamboo_old', 'bamboo_gold', 'bamboo_slim', 'bamboo_young', 'bamboo_shoots', 'fig_tree', 'maple_a', 'maple_b', 'banana_plant', 'tree_fern', 'taro', 'ginger', 'azalea_pink', 'azalea_white', 'orchid', 'fallen_leaves', 'lotus', 'jungle_rock_a', 'jungle_rock_b'] as const;
const BUILT = ['pagoda', 'pagoda_rock', 'tree_stump', 'stump_branch', 'bridge_tread', 'bridge_post', 'paper_lantern', 'stone_lantern', 'home_gate', 'garden_wall', 'garden_pillar', 'jungle_gate', 'jungle_leaf', 'tea_house', 'panda_sign', 'redpanda_sign', 'peacock_sign', 'rhino_sign', 'panda_frame', 'climbing_tree', 'monkey_frame', 'bamboo_bench', 'hay', 'rubbing_post', 'sunken_wall', 'moat_kerb', 'handrail', 'cable_post', 'pole_fence', 'hoop_fence', 'hedge', 'flower_hedge'] as const;
/** What visitors use, placed by the layout's `props`. */
const FITTINGS = ['snack_cart', 'map_board', 'planter', 'bin', 'drinking_fountain', 'viewer', 'pushchair'] as const;
export type Fitting = (typeof FITTINGS)[number];
/** Shared with Rocky Coast. */
const COAST = ['grass', 'fern', 'rock_c', 'net', 'mossy_log'] as const;

export type Plant = (typeof PLANTS)[number] | 'grass' | 'fern' | 'rock_c';
export type BambooName = (typeof PLANTS)[number] | (typeof BUILT)[number] | Fitting | (typeof COAST)[number] | 'golden_key';
export type BambooTools = Tools<BambooName>;
export interface BambooParts extends Pictures {
  kit: Record<BambooName, THREE.Group>;
}

export async function loadBamboo(loader: ModelLoader, each: (share: number) => void): Promise<BambooParts> {
  const models = [...[...PLANTS, ...BUILT, ...FITTINGS].map((n) => ['jungle', n] as const), ...COAST.map((n) => ['coast', n] as const), ['courtyard', 'golden_key'] as const];
  const [pictures, kit] = await Promise.all([loadPictures(), loadKit<BambooName>(loader, models, each)]);
  return { ...pictures, kit };
}
