import type { BiomeId } from '../biomes/BaseBiome';
import type { SpectatorAnimalId } from '../animals/AnimalCatalog';
import type { ItemId } from '../items/ItemCatalog';
import type { FenceRun, GrassPatch, PathSegment, ShrubSpot, TreeSpot, Vec2 } from '../layout';

export interface PondSpec {
  x: number;
  z: number;
  rx: number;
  rz: number;
  rocks: { x: number; z: number; r: number }[];
  lilies: { x: number; z: number; r: number; bloom?: boolean }[];
}

export interface EnclosureSpec {
  species: SpectatorAnimalId;
  label: string;
  x: number;
  z: number;
  rx: number;
  rz: number;
}

export interface IceZoneSpec {
  x: number;
  z: number;
  rx: number;
  rz: number;
}

export interface ItemSpawnSpec {
  id: ItemId;
  x: number;
  z: number;
}

export interface LevelDef {
  id: BiomeId;
  index: number;
  name: string;
  subtitle: string;
  spawn: Vec2;
  gatePos: Vec2;
  freedomX: number;
  kioskPos: Vec2;
  paths: PathSegment[];
  fences: FenceRun[];
  grassPatches: GrassPatch[];
  /** Strictly OFF-PATH scenic ponds (never puddles on cobblestones!) */
  ponds: PondSpec[];
  /** Optional Alpine natural icy trail patches */
  iceZones?: IceZoneSpec[];
  enclosures: EnclosureSpec[];
  lamps: Vec2[];
  keys: Vec2[];
  items: ItemSpawnSpec[];
  keeperRoutes: Vec2[][];
  trees: TreeSpot[];
  shrubs: ShrubSpot[];
}

export const LEVELS: LevelDef[] = [
  // =========================================================================
  // LEVEL 1: SAVANNA COURTYARD (1 Key, 1 Keeper — Classic Golden-Hour Opener)
  // =========================================================================
  {
    id: 'savanna',
    index: 0,
    name: 'Savanna',
    subtitle: 'Golden Acacia Courtyard',
    spawn: { x: -5.4, z: 1.55 },
    gatePos: { x: 6.95, z: -0.25 },
    freedomX: 7.75,
    kioskPos: { x: -3.55, z: -3.25 },
    paths: [
      { a: { x: -6.1, z: 1.65 }, ctrl: { x: -1.1, z: 0.72 }, b: { x: 3.1, z: 0.12 }, halfWidth: 1.02 },
      { a: { x: -3.45, z: 0.95 }, ctrl: { x: -1.65, z: -2.55 }, b: { x: 1.35, z: -2.05 }, halfWidth: 0.74 },
      { a: { x: 1.35, z: -2.05 }, ctrl: { x: 3.15, z: -1.65 }, b: { x: 4.55, z: -0.35 }, halfWidth: 0.78 },
      { a: { x: 3.1, z: 0.12 }, ctrl: { x: 5.05, z: -0.1 }, b: { x: 8.6, z: -0.25 }, halfWidth: 0.96 },
    ],
    fences: [
      { points: [{ x: -2.75, z: -0.62 }, { x: -1.85, z: -1.16 }, { x: -0.55, z: -1.06 }, { x: 0.15, z: -0.58 }] },
      { points: [{ x: -6.2, z: 2.72 }, { x: -3.9, z: 2.45 }, { x: -1.35, z: 2.2 }] },
      { points: [{ x: 3.2, z: 2.35 }, { x: 4.7, z: 1.7 }, { x: 6.05, z: 1.25 }] },
      { points: [{ x: -6.2, z: 0.25 }, { x: -5.4, z: -1.2 }, { x: -4.7, z: -2.2 }] },
    ],
    grassPatches: [
      {
        id: 'center-patch',
        center: { x: -0.3, z: 0.12 },
        lobes: [
          { x: -0.92, z: -0.04, rx: 0.88, rz: 0.62 },
          { x: 0.05, z: 0.26, rx: 0.94, rz: 0.68 },
          { x: 0.72, z: -0.02, rx: 0.7, rz: 0.52 },
        ],
      },
      {
        id: 'east-patch',
        center: { x: 3.2, z: 1.0 },
        lobes: [
          { x: 2.68, z: 0.95, rx: 0.64, rz: 0.52 },
          { x: 3.35, z: 0.82, rx: 0.76, rz: 0.56 },
          { x: 3.68, z: 1.18, rx: 0.6, rz: 0.46 },
        ],
      },
      {
        id: 'west-hedge',
        center: { x: -4.15, z: -0.85 },
        lobes: [
          { x: -4.35, z: -0.55, rx: 0.66, rz: 0.5 },
          { x: -3.9, z: -1.05, rx: 0.65, rz: 0.48 },
        ],
      },
    ],
    ponds: [
      {
        x: 0.48,
        z: 2.85,
        rx: 2.02,
        rz: 1.18,
        rocks: [
          { x: -1.25, z: 2.48, r: 0.46 },
          { x: -0.78, z: 3.74, r: 0.36 },
          { x: 1.48, z: 3.78, r: 0.42 },
          { x: 2.28, z: 2.68, r: 0.38 },
        ],
        lilies: [
          { x: 0.02, z: 2.52, r: 0.32, bloom: true },
          { x: 0.96, z: 2.86, r: 0.26 },
          { x: 0.54, z: 3.26, r: 0.22 },
        ],
      },
    ],
    enclosures: [
      { species: 'giraffe', label: 'GIRAFFE MEADOW', x: -3.9, z: 3.4, rx: 1.58, rz: 0.96 },
      { species: 'lion', label: 'LION KOPJE', x: 3.2, z: -3.45, rx: 1.42, rz: 0.88 },
    ],
    lamps: [
      { x: -3.55, z: -0.15 },
      { x: 0.95, z: -1.3 },
      { x: 3.45, z: -1.55 },
      { x: 5.55, z: 0.85 },
    ],
    keys: [{ x: 2.32, z: -2.02 }],
    items: [
      { id: 'box', x: -1.75, z: 0.62 },
      { id: 'espresso', x: 1.1, z: -2.1 },
    ],
    keeperRoutes: [
      [
        { x: 4.55, z: -0.25 },
        { x: 2.25, z: -0.05 },
        { x: 0.72, z: -0.45 },
        { x: 0.6, z: -1.75 },
        { x: 2.85, z: -1.6 },
        { x: 4.35, z: -0.45 },
      ],
    ],
    trees: [
      { x: -6.6, z: -2.6, scale: 1.12, tint: 0x4b7f36 },
      { x: -5.9, z: -4.1, scale: 1.0, tint: 0x5c8f3b },
      { x: -1.8, z: -4.15, scale: 1.18, tint: 0x4e8234 },
      { x: 1.1, z: -4.25, scale: 1.02, tint: 0x5e913e },
      { x: 5.6, z: -3.8, scale: 1.15, tint: 0x4a7b32 },
      { x: 7.4, z: -3.1, scale: 0.96, tint: 0x629642 },
      { x: 7.2, z: 2.85, scale: 0.92, tint: 0x588a3a },
      { x: -6.8, z: 3.9, scale: 0.9, tint: 0x4c7e35 },
    ],
    shrubs: [
      { x: -1.55, z: -0.78, scale: 0.88, kind: 'fern' },
      { x: -0.9, z: -0.75, scale: 0.76, kind: 'bush' },
      { x: -2.1, z: -0.74, scale: 0.66, kind: 'flowers' },
      { x: 4.85, z: 2.45, scale: 1.05, kind: 'fern' },
      { x: 5.35, z: 2.0, scale: 0.72, kind: 'flowers' },
    ],
  },

  // =========================================================================
  // LEVEL 2: RAINFOREST CANOPY (2 Keys, 2 Keepers — Winding Twin-Loop Jungle)
  // =========================================================================
  {
    id: 'rainforest',
    index: 1,
    name: 'Rainforest',
    subtitle: 'Emerald Fern Canopy',
    spawn: { x: -5.8, z: -1.6 },
    gatePos: { x: 6.95, z: 1.1 },
    freedomX: 7.75,
    kioskPos: { x: 0.1, z: -3.55 },
    paths: [
      { a: { x: -6.1, z: -1.6 }, ctrl: { x: -2.6, z: -1.9 }, b: { x: 1.2, z: -1.5 }, halfWidth: 0.92 },
      { a: { x: -4.2, z: -1.65 }, ctrl: { x: -4.5, z: 1.1 }, b: { x: -1.4, z: 1.85 }, halfWidth: 0.86 },
      { a: { x: -1.4, z: 1.85 }, ctrl: { x: 2.0, z: 2.0 }, b: { x: 5.1, z: 1.15 }, halfWidth: 0.92 },
      { a: { x: 1.2, z: -1.5 }, ctrl: { x: 3.8, z: -1.4 }, b: { x: 5.1, z: 1.15 }, halfWidth: 0.86 },
      { a: { x: 0.2, z: -1.55 }, ctrl: { x: 0.3, z: 0.2 }, b: { x: 0.4, z: 1.85 }, halfWidth: 0.78 },
      { a: { x: 5.1, z: 1.15 }, ctrl: { x: 6.8, z: 1.1 }, b: { x: 8.6, z: 1.1 }, halfWidth: 0.96 },
    ],
    fences: [
      { points: [{ x: -2.6, z: -0.35 }, { x: -1.4, z: -0.35 }, { x: -1.2, z: 0.55 }] },
      { points: [{ x: 1.75, z: -0.3 }, { x: 3.1, z: -0.25 }, { x: 3.3, z: 0.55 }] },
    ],
    grassPatches: [
      {
        id: 'rf-west',
        center: { x: -2.9, z: 0.85 },
        lobes: [
          { x: -3.15, z: 0.75, rx: 0.75, rz: 0.58 },
          { x: -2.55, z: 1.05, rx: 0.7, rz: 0.52 },
        ],
      },
      {
        id: 'rf-mid',
        center: { x: 0.35, z: 0.15 },
        lobes: [
          { x: 0.25, z: 0.15, rx: 0.72, rz: 0.65 },
          { x: 0.6, z: -0.1, rx: 0.6, rz: 0.5 },
        ],
      },
      {
        id: 'rf-east',
        center: { x: 3.7, z: -0.95 },
        lobes: [
          { x: 3.5, z: -1.1, rx: 0.72, rz: 0.52 },
          { x: 4.05, z: -0.75, rx: 0.65, rz: 0.5 },
        ],
      },
    ],
    ponds: [
      {
        x: -4.9,
        z: 3.15,
        rx: 1.75,
        rz: 1.05,
        rocks: [
          { x: -6.3, z: 2.9, r: 0.4 },
          { x: -3.5, z: 3.5, r: 0.38 },
        ],
        lilies: [
          { x: -5.1, z: 3.1, r: 0.3, bloom: true },
          { x: -4.4, z: 3.3, r: 0.24 },
        ],
      },
    ],
    enclosures: [
      { species: 'panda', label: 'PANDA FALLS', x: -3.6, z: -3.55, rx: 1.5, rz: 0.92 },
      { species: 'otter', label: 'RIVER OTTERS', x: 2.8, z: 3.55, rx: 1.55, rz: 0.92 },
    ],
    lamps: [
      { x: -3.2, z: -2.5 },
      { x: 1.5, z: -2.4 },
      { x: -0.8, z: 2.75 },
      { x: 4.8, z: 2.25 },
    ],
    keys: [
      { x: -1.45, z: 1.85 },
      { x: 3.55, z: -1.05 },
    ],
    items: [
      { id: 'banana', x: -2.6, z: -1.7 },
      { id: 'duck', x: 0.35, z: 0.5 },
      { id: 'berry', x: 2.4, z: 1.85 },
    ],
    keeperRoutes: [
      [
        { x: 1.2, z: -1.5 },
        { x: -2.2, z: -1.7 },
        { x: -4.1, z: -0.2 },
        { x: -1.4, z: 1.85 },
        { x: 0.35, z: 0.1 },
      ],
      [
        { x: 5.0, z: 1.1 },
        { x: 4.3, z: -0.6 },
        { x: 1.6, z: -1.5 },
        { x: 0.5, z: 1.8 },
        { x: 3.4, z: 1.65 },
      ],
    ],
    trees: [
      { x: -6.9, z: -3.4, scale: 1.18, tint: 0x3b7a34 },
      { x: -1.9, z: -4.2, scale: 1.12, tint: 0x45883b },
      { x: 3.4, z: -4.0, scale: 1.2, tint: 0x367530 },
      { x: 6.8, z: -2.6, scale: 1.1, tint: 0x428438 },
      { x: 6.4, z: 3.5, scale: 1.0, tint: 0x3f8035 },
      { x: -1.8, z: 4.1, scale: 0.96, tint: 0x3b7a34 },
    ],
    shrubs: [
      { x: -1.8, z: 0.1, scale: 0.9, kind: 'fern' },
      { x: 2.4, z: 0.15, scale: 0.92, kind: 'fern' },
      { x: 4.6, z: -2.2, scale: 0.8, kind: 'flowers' },
    ],
  },

  // =========================================================================
  // LEVEL 3: COASTAL BOARDWALK (2 Keys, 2 Keepers — Dual Pier & Lagoon)
  // =========================================================================
  {
    id: 'coastal',
    index: 2,
    name: 'Coastal',
    subtitle: 'Sunlit Cove Boardwalk',
    spawn: { x: -5.6, z: 0.1 },
    gatePos: { x: 6.95, z: 0.0 },
    freedomX: 7.75,
    kioskPos: { x: -2.5, z: -3.55 },
    paths: [
      { a: { x: -6.1, z: 0.1 }, ctrl: { x: -3.4, z: -2.1 }, b: { x: 0.2, z: -2.0 }, halfWidth: 0.92 },
      { a: { x: 0.2, z: -2.0 }, ctrl: { x: 3.4, z: -1.95 }, b: { x: 5.2, z: 0.0 }, halfWidth: 0.9 },
      { a: { x: -6.1, z: 0.1 }, ctrl: { x: -3.2, z: 2.15 }, b: { x: 0.3, z: 2.05 }, halfWidth: 0.92 },
      { a: { x: 0.3, z: 2.05 }, ctrl: { x: 3.4, z: 1.95 }, b: { x: 5.2, z: 0.0 }, halfWidth: 0.9 },
      { a: { x: -2.2, z: -1.5 }, ctrl: { x: -2.2, z: 0.0 }, b: { x: -2.2, z: 1.6 }, halfWidth: 0.78 },
      { a: { x: 2.5, z: -1.55 }, ctrl: { x: 2.5, z: 0.0 }, b: { x: 2.5, z: 1.6 }, halfWidth: 0.78 },
      { a: { x: 5.2, z: 0.0 }, ctrl: { x: 6.8, z: 0.0 }, b: { x: 8.6, z: 0.0 }, halfWidth: 0.96 },
    ],
    fences: [
      { points: [{ x: -0.95, z: -0.75 }, { x: 1.15, z: -0.75 }] },
      { points: [{ x: -0.95, z: 0.78 }, { x: 1.15, z: 0.78 }] },
    ],
    grassPatches: [
      {
        id: 'co-nw',
        center: { x: -3.4, z: -1.3 },
        lobes: [{ x: -3.4, z: -1.3, rx: 0.78, rz: 0.56 }],
      },
      {
        id: 'co-sw',
        center: { x: -3.2, z: 1.35 },
        lobes: [{ x: -3.2, z: 1.35, rx: 0.78, rz: 0.56 }],
      },
      {
        id: 'co-ne',
        center: { x: 3.6, z: -1.25 },
        lobes: [{ x: 3.6, z: -1.25, rx: 0.76, rz: 0.55 }],
      },
      {
        id: 'co-se',
        center: { x: 3.6, z: 1.25 },
        lobes: [{ x: 3.6, z: 1.25, rx: 0.76, rz: 0.55 }],
      },
    ],
    ponds: [
      {
        x: 0.1,
        z: 0.0,
        rx: 1.45,
        rz: 0.72,
        rocks: [
          { x: -1.15, z: 0.0, r: 0.34 },
          { x: 1.35, z: 0.05, r: 0.34 },
        ],
        lilies: [{ x: 0.15, z: 0.05, r: 0.25, bloom: true }],
      },
    ],
    enclosures: [
      { species: 'flamingo', label: 'COVE FLAMINGOS', x: 1.5, z: -3.55, rx: 1.58, rz: 0.9 },
      { species: 'otter', label: 'SEAL PIER', x: -1.6, z: 3.55, rx: 1.58, rz: 0.9 },
    ],
    lamps: [
      { x: -2.2, z: -2.6 },
      { x: 2.5, z: -2.6 },
      { x: -2.2, z: 2.65 },
      { x: 2.5, z: 2.65 },
    ],
    keys: [
      { x: 0.2, z: -2.0 },
      { x: 0.3, z: 2.05 },
    ],
    items: [
      { id: 'balloons', x: -2.2, z: 0.0 },
      { id: 'airhorn', x: 2.5, z: 0.0 },
      { id: 'espresso', x: -4.2, z: 1.1 },
    ],
    keeperRoutes: [
      [
        { x: 2.5, z: -1.6 },
        { x: 5.0, z: 0.0 },
        { x: 2.5, z: -1.5 },
        { x: 0.2, z: -2.0 },
        { x: -2.2, z: -1.6 },
      ],
      [
        { x: 5.0, z: 0.0 },
        { x: 2.5, z: 1.6 },
        { x: 0.3, z: 2.05 },
        { x: -2.2, z: 1.6 },
        { x: -2.2, z: -0.2 },
      ],
    ],
    trees: [
      { x: -6.8, z: -3.2, scale: 1.05, tint: 0x5d9a54 },
      { x: 5.4, z: -3.6, scale: 1.1, tint: 0x5d9a54 },
      { x: 5.6, z: 3.5, scale: 1.05, tint: 0x5d9a54 },
      { x: -6.4, z: 3.5, scale: 1.0, tint: 0x5d9a54 },
    ],
    shrubs: [
      { x: -4.4, z: -2.5, scale: 0.8, kind: 'flowers' },
      { x: 4.5, z: 2.6, scale: 0.85, kind: 'fern' },
    ],
  },

  // =========================================================================
  // LEVEL 4: DESERT OASIS (2 Keys, 2 Keepers — Canyon Switchbacks)
  // =========================================================================
  {
    id: 'desert',
    index: 3,
    name: 'Desert',
    subtitle: 'Sandstone Oasis Canyon',
    spawn: { x: -5.7, z: 1.75 },
    gatePos: { x: 6.95, z: -1.35 },
    freedomX: 7.75,
    kioskPos: { x: -4.4, z: -3.3 },
    paths: [
      { a: { x: -6.0, z: 1.75 }, ctrl: { x: -2.0, z: 1.8 }, b: { x: 1.4, z: 1.7 }, halfWidth: 0.92 },
      { a: { x: 1.4, z: 1.7 }, ctrl: { x: 4.2, z: 1.6 }, b: { x: 4.8, z: -0.2 }, halfWidth: 0.88 },
      { a: { x: -4.2, z: 1.75 }, ctrl: { x: -4.2, z: 0.0 }, b: { x: -4.0, z: -1.7 }, halfWidth: 0.84 },
      { a: { x: -4.0, z: -1.7 }, ctrl: { x: -0.5, z: -1.85 }, b: { x: 3.6, z: -1.5 }, halfWidth: 0.9 },
      { a: { x: -0.8, z: -1.75 }, ctrl: { x: -0.8, z: 0.0 }, b: { x: -0.8, z: 1.75 }, halfWidth: 0.8 },
      { a: { x: 3.6, z: -1.5 }, ctrl: { x: 5.8, z: -1.4 }, b: { x: 8.6, z: -1.35 }, halfWidth: 0.96 },
    ],
    fences: [
      { points: [{ x: -2.85, z: -0.45 }, { x: -2.05, z: -0.45 }, { x: -2.05, z: 0.65 }] },
      { points: [{ x: 0.65, z: -0.5 }, { x: 2.45, z: -0.5 }, { x: 2.45, z: 0.55 }] },
    ],
    grassPatches: [
      { id: 'de-w', center: { x: -3.7, z: 0.0 }, lobes: [{ x: -3.7, z: 0.0, rx: 0.72, rz: 0.64 }] },
      { id: 'de-m', center: { x: -0.8, z: 0.1 }, lobes: [{ x: -0.8, z: 0.1, rx: 0.72, rz: 0.64 }] },
      { id: 'de-e', center: { x: 4.1, z: 0.55 }, lobes: [{ x: 4.1, z: 0.55, rx: 0.72, rz: 0.58 }] },
    ],
    ponds: [
      {
        x: 1.55,
        z: 3.45,
        rx: 1.75,
        rz: 0.96,
        rocks: [
          { x: 0.0, z: 3.3, r: 0.42 },
          { x: 3.1, z: 3.4, r: 0.4 },
        ],
        lilies: [{ x: 1.5, z: 3.4, r: 0.28, bloom: true }],
      },
    ],
    enclosures: [
      { species: 'lion', label: 'DUNE PRIDE', x: 1.4, z: -3.55, rx: 1.55, rz: 0.9 },
      { species: 'giraffe', label: 'OASIS PALMS', x: -3.4, z: 3.55, rx: 1.55, rz: 0.9 },
    ],
    lamps: [
      { x: -4.0, z: -2.5 },
      { x: -0.8, z: -2.6 },
      { x: 2.8, z: 2.45 },
      { x: 5.5, z: -2.4 },
    ],
    keys: [
      { x: -3.9, z: -1.7 },
      { x: 3.2, z: 1.55 },
    ],
    items: [
      { id: 'whoopee', x: -0.8, z: 1.65 },
      { id: 'box', x: 1.2, z: -1.75 },
      { id: 'berry', x: 4.5, z: -0.3 },
    ],
    keeperRoutes: [
      [
        { x: -0.8, z: -1.75 },
        { x: -0.8, z: 1.7 },
        { x: -4.1, z: 1.7 },
        { x: -3.9, z: -1.7 },
      ],
      [
        { x: 4.7, z: -1.4 },
        { x: 4.7, z: 0.2 },
        { x: 2.2, z: 1.65 },
        { x: -0.6, z: 1.65 },
        { x: -0.6, z: -1.65 },
        { x: 3.5, z: -1.5 },
      ],
    ],
    trees: [
      { x: -6.8, z: -2.8, scale: 1.0, tint: 0x7b9e46 },
      { x: 5.6, z: -3.8, scale: 1.05, tint: 0x7b9e46 },
      { x: 6.2, z: 3.2, scale: 0.98, tint: 0x7b9e46 },
      { x: -6.6, z: 3.7, scale: 0.95, tint: 0x7b9e46 },
    ],
    shrubs: [
      { x: 1.5, z: 0.0, scale: 0.85, kind: 'bush' },
      { x: -2.4, z: 0.1, scale: 0.8, kind: 'flowers' },
    ],
  },

  // =========================================================================
  // LEVEL 5: ALPINE RIDGE (3 Keys, 2 Keepers — Natural Icy Trail Patches!)
  // =========================================================================
  {
    id: 'alpine',
    index: 4,
    name: 'Alpine',
    subtitle: 'Snowy Pine Ridge & Ice',
    spawn: { x: -5.8, z: 0.0 },
    gatePos: { x: 6.95, z: 0.0 },
    freedomX: 7.75,
    kioskPos: { x: -3.8, z: -3.55 },
    paths: [
      { a: { x: -6.1, z: 0.0 }, ctrl: { x: -1.0, z: 0.0 }, b: { x: 8.6, z: 0.0 }, halfWidth: 0.94 },
      { a: { x: -4.0, z: 0.0 }, ctrl: { x: -3.8, z: -2.1 }, b: { x: 0.0, z: -2.1 }, halfWidth: 0.84 },
      { a: { x: 0.0, z: -2.1 }, ctrl: { x: 3.8, z: -2.1 }, b: { x: 4.2, z: 0.0 }, halfWidth: 0.84 },
      { a: { x: -4.0, z: 0.0 }, ctrl: { x: -3.8, z: 2.1 }, b: { x: 0.0, z: 2.1 }, halfWidth: 0.84 },
      { a: { x: 0.0, z: 2.1 }, ctrl: { x: 3.8, z: 2.1 }, b: { x: 4.2, z: 0.0 }, halfWidth: 0.84 },
    ],
    fences: [
      { points: [{ x: -2.1, z: -1.1 }, { x: 2.1, z: -1.1 }] },
      { points: [{ x: -2.1, z: 1.1 }, { x: 2.1, z: 1.1 }] },
    ],
    grassPatches: [
      { id: 'al-w', center: { x: -3.2, z: -1.4 }, lobes: [{ x: -3.2, z: -1.4, rx: 0.72, rz: 0.55 }] },
      { id: 'al-e', center: { x: 3.2, z: 1.4 }, lobes: [{ x: 3.2, z: 1.4, rx: 0.72, rz: 0.55 }] },
      { id: 'al-c', center: { x: 0.0, z: 0.0 }, lobes: [{ x: 0.0, z: 0.0, rx: 0.78, rz: 0.55 }] },
    ],
    iceZones: [
      { x: -1.6, z: 0.0, rx: 1.05, rz: 0.7 },
      { x: 1.8, z: 0.0, rx: 1.05, rz: 0.7 },
    ],
    ponds: [
      {
        x: 3.5,
        z: -3.45,
        rx: 1.55,
        rz: 0.88,
        rocks: [
          { x: 2.1, z: -3.4, r: 0.38 },
          { x: 4.8, z: -3.3, r: 0.38 },
        ],
        lilies: [],
      },
    ],
    enclosures: [
      { species: 'panda', label: 'PINE LODGE', x: -3.2, z: 3.55, rx: 1.55, rz: 0.9 },
      { species: 'otter', label: 'GLACIER COVE', x: 2.6, z: 3.55, rx: 1.55, rz: 0.9 },
    ],
    lamps: [
      { x: -4.2, z: -1.1 },
      { x: 0.0, z: -3.0 },
      { x: 0.0, z: 3.0 },
      { x: 4.8, z: 1.2 },
    ],
    keys: [
      { x: 0.0, z: -2.1 },
      { x: 0.0, z: 2.1 },
      { x: 4.1, z: 0.0 },
    ],
    items: [
      { id: 'balloons', x: -2.8, z: 1.85 },
      { id: 'duck', x: 2.6, z: -1.85 },
      { id: 'espresso', x: -1.8, z: -2.05 },
    ],
    keeperRoutes: [
      [
        { x: 0.0, z: -2.1 },
        { x: 4.0, z: -1.5 },
        { x: 4.1, z: 0.0 },
        { x: -3.6, z: 0.0 },
        { x: -3.8, z: -1.9 },
      ],
      [
        { x: 4.1, z: 0.0 },
        { x: 3.6, z: 2.0 },
        { x: 0.0, z: 2.1 },
        { x: -3.6, z: 1.8 },
        { x: -3.8, z: 0.0 },
      ],
    ],
    trees: [
      { x: -6.8, z: -3.2, scale: 1.15, tint: 0x3b6e56 },
      { x: 0.0, z: -4.3, scale: 1.15, tint: 0x3b6e56 },
      { x: 6.4, z: -3.2, scale: 1.1, tint: 0x3b6e56 },
      { x: 6.6, z: 3.3, scale: 1.05, tint: 0x3b6e56 },
      { x: -6.5, z: 3.4, scale: 1.05, tint: 0x3b6e56 },
    ],
    shrubs: [
      { x: 0.0, z: -1.1, scale: 0.78, kind: 'bush' },
      { x: 0.0, z: 1.1, scale: 0.78, kind: 'bush' },
    ],
  },

  // =========================================================================
  // LEVEL 6: TWILIGHT FINALE (3 Keys, 3 Flashlight Keepers — Shadow Stealth!)
  // =========================================================================
  {
    id: 'twilight',
    index: 5,
    name: 'Twilight',
    subtitle: 'Moonlit Flashlight Finale',
    spawn: { x: -5.8, z: 1.65 },
    gatePos: { x: 6.95, z: -0.1 },
    freedomX: 7.75,
    kioskPos: { x: -3.8, z: -3.5 },
    paths: [
      { a: { x: -6.1, z: 1.65 }, ctrl: { x: -1.2, z: 1.75 }, b: { x: 4.4, z: 1.45 }, halfWidth: 0.92 },
      { a: { x: -5.4, z: -1.65 }, ctrl: { x: -0.6, z: -1.8 }, b: { x: 4.4, z: -1.5 }, halfWidth: 0.92 },
      { a: { x: -4.8, z: -1.65 }, ctrl: { x: -4.8, z: 0.0 }, b: { x: -4.8, z: 1.65 }, halfWidth: 0.84 },
      { a: { x: -0.2, z: -1.75 }, ctrl: { x: -0.2, z: 0.0 }, b: { x: -0.2, z: 1.75 }, halfWidth: 0.82 },
      { a: { x: 4.4, z: -1.5 }, ctrl: { x: 4.7, z: 0.0 }, b: { x: 4.4, z: 1.45 }, halfWidth: 0.88 },
      { a: { x: 4.5, z: -0.1 }, ctrl: { x: 6.5, z: -0.1 }, b: { x: 8.6, z: -0.1 }, halfWidth: 0.96 },
    ],
    fences: [
      { points: [{ x: -3.4, z: -0.55 }, { x: -1.6, z: -0.55 }, { x: -1.6, z: 0.55 }, { x: -3.4, z: 0.55 }] },
      { points: [{ x: 1.3, z: -0.55 }, { x: 3.1, z: -0.55 }, { x: 3.1, z: 0.55 }, { x: 1.3, z: 0.55 }] },
    ],
    grassPatches: [
      { id: 'tw-w', center: { x: -4.8, z: 0.0 }, lobes: [{ x: -4.8, z: 0.0, rx: 0.72, rz: 0.65 }] },
      { id: 'tw-m', center: { x: -0.2, z: 0.0 }, lobes: [{ x: -0.2, z: 0.0, rx: 0.74, rz: 0.65 }] },
      { id: 'tw-e', center: { x: 4.3, z: 0.0 }, lobes: [{ x: 4.3, z: 0.0, rx: 0.72, rz: 0.62 }] },
    ],
    ponds: [
      {
        x: -2.4,
        z: 3.55,
        rx: 1.65,
        rz: 0.9,
        rocks: [
          { x: -3.8, z: 3.4, r: 0.36 },
          { x: -1.0, z: 3.6, r: 0.36 },
        ],
        lilies: [{ x: -2.4, z: 3.55, r: 0.26, bloom: true }],
      },
    ],
    enclosures: [
      { species: 'flamingo', label: 'DUSK LAGOON', x: 2.2, z: -3.55, rx: 1.55, rz: 0.9 },
      { species: 'lion', label: 'NIGHT PRIDE', x: 2.2, z: 3.55, rx: 1.55, rz: 0.9 },
    ],
    lamps: [
      { x: -2.5, z: -2.4 },
      { x: 2.2, z: -2.35 },
      { x: -2.5, z: 2.4 },
      { x: 2.2, z: 2.35 },
      { x: 5.4, z: -1.25 },
    ],
    keys: [
      { x: -4.6, z: -1.65 },
      { x: 2.1, z: -1.65 },
      { x: 2.4, z: 1.55 },
    ],
    items: [
      { id: 'box', x: -2.4, z: 1.7 },
      { id: 'airhorn', x: -0.2, z: -1.7 },
      { id: 'balloons', x: 4.4, z: 1.3 },
      { id: 'whoopee', x: -0.2, z: 1.65 },
    ],
    keeperRoutes: [
      [
        { x: -4.7, z: -1.65 },
        { x: -0.2, z: -1.75 },
        { x: -0.2, z: 1.7 },
        { x: -4.7, z: 1.65 },
      ],
      [
        { x: 4.4, z: -1.5 },
        { x: -0.2, z: -1.7 },
        { x: -0.2, z: 1.65 },
        { x: 4.4, z: 1.45 },
      ],
      [
        { x: 4.5, z: 0.0 },
        { x: 4.4, z: -1.45 },
        { x: 2.2, z: -1.6 },
        { x: 4.4, z: 1.4 },
      ],
    ],
    trees: [
      { x: -6.8, z: -3.2, scale: 1.15, tint: 0x2c4e42 },
      { x: -0.4, z: -4.2, scale: 1.15, tint: 0x2c4e42 },
      { x: 6.2, z: -3.2, scale: 1.1, tint: 0x2c4e42 },
      { x: 6.4, z: 3.3, scale: 1.05, tint: 0x2c4e42 },
      { x: -6.6, z: 3.6, scale: 1.0, tint: 0x2c4e42 },
    ],
    shrubs: [
      { x: -2.5, z: 0.0, scale: 0.85, kind: 'fern' },
      { x: 2.2, z: 0.0, scale: 0.85, kind: 'fern' },
    ],
  },
];

export function getLevelById(id: BiomeId): LevelDef {
  return LEVELS.find((l) => l.id === id) ?? LEVELS[0];
}
