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
  difficulty: string;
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

/**
 * All 6 full-scale 48m x 34m zoo parks (matching the spacious feel of the original game!),
 * each with 5 fenced spectator enclosures, off-path scenic ponds, distinct maze topology,
 * and escalating difficulty: 1->2->3->4->4->5 keys & 1->2->2->3->3->4 keepers.
 */
const RAW_LEVELS: LevelDef[] = [
  // =========================================================================
  // PARK 1: SAVANNA (1 Key, 1 Keeper — Grand Golden-Hour Courtyard)
  // =========================================================================
  {
    id: 'savanna',
    index: 0,
    name: 'Savanna',
    subtitle: 'Golden Acacia Courtyard',
    difficulty: 'Easy · 1 Key · 1 Keeper',
    spawn: { x: -14.2, z: 2.2 },
    gatePos: { x: 15.6, z: -0.4 },
    freedomX: 16.8,
    kioskPos: { x: -9.8, z: -7.6 },
    paths: [
      // Grand central east-west promenade
      { a: { x: -15.2, z: 2.2 }, ctrl: { x: -4.0, z: 1.4 }, b: { x: 6.5, z: 0.2 }, halfWidth: 1.35 },
      { a: { x: 6.5, z: 0.2 }, ctrl: { x: 11.5, z: -0.2 }, b: { x: 17.5, z: -0.4 }, halfWidth: 1.3 },
      // Wide northern scenic loop
      { a: { x: -11.5, z: 1.8 }, ctrl: { x: -9.5, z: -5.4 }, b: { x: -2.0, z: -5.6 }, halfWidth: 1.1 },
      { a: { x: -2.0, z: -5.6 }, ctrl: { x: 5.5, z: -5.8 }, b: { x: 11.0, z: -0.3 }, halfWidth: 1.1 },
      // Southern meadow loop
      { a: { x: -8.5, z: 1.8 }, ctrl: { x: -6.5, z: 6.8 }, b: { x: 1.5, z: 6.5 }, halfWidth: 1.05 },
      { a: { x: 1.5, z: 6.5 }, ctrl: { x: 7.5, z: 6.2 }, b: { x: 10.5, z: 0.0 }, halfWidth: 1.05 },
      // Central north-south connector
      { a: { x: 0.2, z: -5.5 }, ctrl: { x: 0.4, z: 0.5 }, b: { x: 0.8, z: 6.4 }, halfWidth: 1.0 },
    ],
    fences: [
      { points: [{ x: -6.2, z: -2.2 }, { x: -3.2, z: -2.6 }, { x: -1.6, z: -1.8 }] },
      { points: [{ x: 2.4, z: -2.4 }, { x: 5.8, z: -2.6 }, { x: 7.4, z: -1.8 }] },
      { points: [{ x: -5.2, z: 3.4 }, { x: -2.2, z: 3.8 }] },
      { points: [{ x: 3.2, z: 3.4 }, { x: 6.8, z: 3.2 }] },
    ],
    grassPatches: [
      {
        id: 'sav-w',
        center: { x: -7.8, z: -2.8 },
        lobes: [
          { x: -8.1, z: -2.6, rx: 1.05, rz: 0.78 },
          { x: -7.3, z: -3.1, rx: 0.9, rz: 0.7 },
        ],
      },
      {
        id: 'sav-c',
        center: { x: 0.4, z: -1.5 },
        lobes: [
          { x: 0.2, z: -1.4, rx: 1.0, rz: 0.78 },
          { x: 0.6, z: -1.7, rx: 0.92, rz: 0.74 },
        ],
      },
      {
        id: 'sav-s',
        center: { x: -1.6, z: 6.2 },
        lobes: [
          { x: -1.9, z: 6.1, rx: 1.05, rz: 0.76 },
          { x: -1.1, z: 6.3, rx: 0.9, rz: 0.7 },
        ],
      },
      {
        id: 'sav-e',
        center: { x: 8.6, z: 3.2 },
        lobes: [
          { x: 8.3, z: 3.1, rx: 1.0, rz: 0.76 },
          { x: 9.0, z: 3.3, rx: 0.88, rz: 0.7 },
        ],
      },
      {
        id: 'sav-ne',
        center: { x: 6.8, z: -4.1 },
        lobes: [{ x: 6.8, z: -4.1, rx: 1.02, rz: 0.76 }],
      },
    ],
    ponds: [
      {
        x: 4.5,
        z: 9.4,
        rx: 2.6,
        rz: 1.45,
        rocks: [
          { x: 2.1, z: 9.1, r: 0.52 },
          { x: 6.9, z: 9.5, r: 0.48 },
        ],
        lilies: [
          { x: 4.1, z: 9.2, r: 0.38, bloom: true },
          { x: 5.2, z: 9.6, r: 0.3 },
        ],
      },
      {
        x: -13.6,
        z: -5.8,
        rx: 2.0,
        rz: 1.25,
        rocks: [{ x: -15.2, z: -5.6, r: 0.44 }],
        lilies: [{ x: -13.5, z: -5.8, r: 0.32, bloom: true }],
      },
    ],
    enclosures: [
      { species: 'giraffe', label: 'GIRAFFE MEADOW', x: -11.4, z: 7.4, rx: 2.2, rz: 1.35 },
      { species: 'lion', label: 'LION KOPJE', x: 3.8, z: -9.0, rx: 2.1, rz: 1.3 },
      { species: 'panda', label: 'BAMBOO GROVE', x: 11.4, z: -6.8, rx: 2.05, rz: 1.28 },
      { species: 'flamingo', label: 'FLAMINGO POOL', x: -3.2, z: 9.5, rx: 2.05, rz: 1.22 },
      { species: 'otter', label: 'OTTER COVE', x: -4.4, z: -9.0, rx: 2.0, rz: 1.22 },
    ],
    lamps: [
      { x: -10.2, z: 0.2 },
      { x: -2.2, z: -4.2 },
      { x: 5.2, z: -4.4 },
      { x: -2.0, z: 4.8 },
      { x: 6.4, z: 4.6 },
      { x: 12.6, z: -1.8 },
    ],
    keys: [{ x: 4.8, z: -5.5 }],
    items: [
      { id: 'box', x: -6.2, z: 1.4 },
      { id: 'espresso', x: 0.5, z: 6.2 },
      { id: 'smoke', x: -2.0, z: -5.5 },
      { id: 'berry', x: 7.8, z: 0.2 },
    ],
    keeperRoutes: [
      [
        { x: 10.6, z: -0.2 },
        { x: 5.4, z: -5.4 },
        { x: -2.0, z: -5.5 },
        { x: 0.4, z: 0.6 },
        { x: 0.8, z: 6.3 },
        { x: 8.6, z: 4.2 },
      ],
    ],
    trees: [
      { x: -15.8, z: -9.2, scale: 1.35, tint: 0x4b7f36 },
      { x: -8.2, z: -10.5, scale: 1.25, tint: 0x5c8f3b },
      { x: -0.2, z: -10.4, scale: 1.3, tint: 0x4e8234 },
      { x: 8.2, z: -10.2, scale: 1.25, tint: 0x5e913e },
      { x: 15.2, z: -8.6, scale: 1.3, tint: 0x4a7b32 },
      { x: 15.0, z: 7.8, scale: 1.2, tint: 0x629642 },
      { x: 10.4, z: 9.6, scale: 1.15, tint: 0x588a3a },
      { x: -15.6, z: 8.8, scale: 1.2, tint: 0x4c7e35 },
    ],
    shrubs: [
      { x: -4.2, z: -2.0, scale: 1.0, kind: 'fern' },
      { x: 4.0, z: -2.2, scale: 0.95, kind: 'bush' },
      { x: 4.8, z: 3.4, scale: 0.9, kind: 'flowers' },
      { x: -3.6, z: 3.5, scale: 0.95, kind: 'fern' },
    ],
  },

  // =========================================================================
  // PARK 2: RAINFOREST (2 Keys, 2 Keepers — Winding Canopy Maze)
  // =========================================================================
  {
    id: 'rainforest',
    index: 1,
    name: 'Rainforest',
    subtitle: 'Emerald Fern Canopy',
    difficulty: 'Normal · 2 Keys · 2 Keepers',
    spawn: { x: -14.4, z: -5.2 },
    gatePos: { x: 15.6, z: 4.2 },
    freedomX: 16.8,
    kioskPos: { x: 0.0, z: -8.8 },
    paths: [
      { a: { x: -15.0, z: -5.2 }, ctrl: { x: -6.0, z: -5.8 }, b: { x: 3.0, z: -5.2 }, halfWidth: 1.2 },
      { a: { x: 3.0, z: -5.2 }, ctrl: { x: 10.5, z: -5.0 }, b: { x: 11.8, z: 4.2 }, halfWidth: 1.15 },
      { a: { x: -11.0, z: -5.2 }, ctrl: { x: -11.4, z: 1.2 }, b: { x: -9.5, z: 5.8 }, halfWidth: 1.15 },
      { a: { x: -9.5, z: 5.8 }, ctrl: { x: -1.0, z: 6.2 }, b: { x: 11.8, z: 4.2 }, halfWidth: 1.2 },
      { a: { x: -3.2, z: -5.4 }, ctrl: { x: -3.0, z: 0.4 }, b: { x: -2.8, z: 5.9 }, halfWidth: 1.05 },
      { a: { x: 4.2, z: -5.2 }, ctrl: { x: 4.4, z: 0.0 }, b: { x: 4.8, z: 5.2 }, halfWidth: 1.05 },
      { a: { x: -11.0, z: 0.4 }, ctrl: { x: 0.5, z: 0.2 }, b: { x: 11.2, z: 0.2 }, halfWidth: 1.02 },
      { a: { x: 11.8, z: 4.2 }, ctrl: { x: 14.8, z: 4.2 }, b: { x: 17.5, z: 4.2 }, halfWidth: 1.3 },
    ],
    fences: [
      { points: [{ x: -8.2, z: -2.4 }, { x: -5.2, z: -2.4 }, { x: -5.2, z: -1.2 }] },
      { points: [{ x: -0.8, z: -2.4 }, { x: 2.2, z: -2.4 }, { x: 2.2, z: -1.2 }] },
      { points: [{ x: 6.8, z: -2.2 }, { x: 9.2, z: -2.2 }] },
      { points: [{ x: -7.5, z: 2.8 }, { x: -5.0, z: 2.8 }] },
      { points: [{ x: 0.4, z: 2.6 }, { x: 2.8, z: 2.6 }] },
    ],
    grassPatches: [
      { id: 'rf-1', center: { x: -7.2, z: 0.4 }, lobes: [{ x: -7.2, z: 0.4, rx: 1.2, rz: 0.9 }] },
      { id: 'rf-2', center: { x: -3.0, z: -2.6 }, lobes: [{ x: -3.0, z: -2.6, rx: 1.15, rz: 0.85 }] },
      { id: 'rf-3', center: { x: 1.2, z: 0.3 }, lobes: [{ x: 1.2, z: 0.3, rx: 1.25, rz: 0.9 }] },
      { id: 'rf-4', center: { x: 4.6, z: 2.8 }, lobes: [{ x: 4.6, z: 2.8, rx: 1.15, rz: 0.85 }] },
      { id: 'rf-5', center: { x: 9.6, z: -3.2 }, lobes: [{ x: 9.6, z: -3.2, rx: 1.15, rz: 0.85 }] },
    ],
    ponds: [
      {
        x: -14.0,
        z: 8.6,
        rx: 2.4,
        rz: 1.4,
        rocks: [{ x: -16.0, z: 8.4, r: 0.46 }],
        lilies: [{ x: -13.8, z: 8.5, r: 0.36, bloom: true }],
      },
      {
        x: 13.8,
        z: -8.6,
        rx: 2.2,
        rz: 1.35,
        rocks: [{ x: 15.6, z: -8.4, r: 0.45 }],
        lilies: [{ x: 13.6, z: -8.5, r: 0.34, bloom: true }],
      },
    ],
    enclosures: [
      { species: 'panda', label: 'PANDA FALLS', x: -9.0, z: -9.2, rx: 2.15, rz: 1.3 },
      { species: 'otter', label: 'RIVER OTTERS', x: -5.8, z: 9.4, rx: 2.15, rz: 1.25 },
      { species: 'lion', label: 'CANOPY CATS', x: 6.4, z: -9.2, rx: 2.1, rz: 1.28 },
      { species: 'giraffe', label: 'TALL CANOPY', x: 8.2, z: 9.2, rx: 2.15, rz: 1.3 },
      { species: 'flamingo', label: 'LAGOON FLOCKS', x: 1.4, z: 9.4, rx: 2.0, rz: 1.22 },
    ],
    lamps: [
      { x: -8.0, z: -6.5 },
      { x: 2.5, z: -6.5 },
      { x: -6.2, z: 7.0 },
      { x: 5.5, z: 6.6 },
      { x: 12.6, z: 2.2 },
    ],
    keys: [
      { x: -3.0, z: 5.8 },
      { x: 10.6, z: -3.2 },
    ],
    items: [
      { id: 'smoke', x: -7.5, z: -5.2 },
      { id: 'duck', x: -3.0, z: 0.4 },
      { id: 'berry', x: 4.5, z: 5.1 },
      { id: 'box', x: 4.2, z: -5.2 },
      { id: 'espresso', x: -9.8, z: 5.6 },
    ],
    keeperRoutes: [
      [
        { x: 4.2, z: -5.2 },
        { x: -3.2, z: -5.4 },
        { x: -3.0, z: 0.4 },
        { x: -2.8, z: 5.8 },
        { x: 4.6, z: 5.2 },
      ],
      [
        { x: 11.6, z: 4.2 },
        { x: 11.2, z: 0.2 },
        { x: 10.2, z: -4.2 },
        { x: 4.2, z: -5.2 },
        { x: 4.4, z: 0.2 },
        { x: 4.8, z: 5.2 },
      ],
    ],
    trees: [
      { x: -16.2, z: -9.5, scale: 1.38, tint: 0x3b7a34 },
      { x: -3.5, z: -10.5, scale: 1.3, tint: 0x45883b },
      { x: 10.2, z: -10.4, scale: 1.35, tint: 0x367530 },
      { x: 16.0, z: -3.2, scale: 1.25, tint: 0x428438 },
      { x: 14.8, z: 9.2, scale: 1.25, tint: 0x3f8035 },
      { x: -16.0, z: 1.5, scale: 1.25, tint: 0x3b7a34 },
    ],
    shrubs: [
      { x: -6.8, z: -2.0, scale: 1.0, kind: 'fern' },
      { x: 0.8, z: -2.0, scale: 1.0, kind: 'fern' },
      { x: 7.8, z: 2.4, scale: 0.95, kind: 'flowers' },
    ],
  },

  // =========================================================================
  // PARK 3: COASTAL (3 Keys, 2 Keepers — Grand Harbor Boardwalk & Cove)
  // =========================================================================
  {
    id: 'coastal',
    index: 2,
    name: 'Coastal',
    subtitle: 'Sunlit Cove Boardwalk',
    difficulty: 'Normal · 3 Keys · 2 Keepers',
    spawn: { x: -14.5, z: 0.0 },
    gatePos: { x: 15.6, z: 0.0 },
    freedomX: 16.8,
    kioskPos: { x: -7.5, z: -8.8 },
    paths: [
      // North harbor boardwalk
      { a: { x: -15.2, z: 0.0 }, ctrl: { x: -10.5, z: -5.8 }, b: { x: 0.0, z: -5.8 }, halfWidth: 1.22 },
      { a: { x: 0.0, z: -5.8 }, ctrl: { x: 10.2, z: -5.8 }, b: { x: 12.2, z: 0.0 }, halfWidth: 1.2 },
      // South harbor boardwalk
      { a: { x: -15.2, z: 0.0 }, ctrl: { x: -10.5, z: 5.8 }, b: { x: 0.0, z: 5.8 }, halfWidth: 1.22 },
      { a: { x: 0.0, z: 5.8 }, ctrl: { x: 10.2, z: 5.8 }, b: { x: 12.2, z: 0.0 }, halfWidth: 1.2 },
      // Three cross-piers
      { a: { x: -7.2, z: -5.4 }, ctrl: { x: -7.2, z: 0.0 }, b: { x: -7.2, z: 5.4 }, halfWidth: 1.08 },
      { a: { x: 0.0, z: -5.8 }, ctrl: { x: 0.0, z: 0.0 }, b: { x: 0.0, z: 5.8 }, halfWidth: 1.05 },
      { a: { x: 7.2, z: -5.4 }, ctrl: { x: 7.2, z: 0.0 }, b: { x: 7.2, z: 5.4 }, halfWidth: 1.08 },
      // Exit causeway
      { a: { x: 12.2, z: 0.0 }, ctrl: { x: 14.8, z: 0.0 }, b: { x: 17.5, z: 0.0 }, halfWidth: 1.3 },
    ],
    fences: [
      { points: [{ x: -5.2, z: -2.2 }, { x: -2.0, z: -2.2 }] },
      { points: [{ x: -5.2, z: 2.2 }, { x: -2.0, z: 2.2 }] },
      { points: [{ x: 2.0, z: -2.2 }, { x: 5.2, z: -2.2 }] },
      { points: [{ x: 2.0, z: 2.2 }, { x: 5.2, z: 2.2 }] },
    ],
    grassPatches: [
      { id: 'co-1', center: { x: -10.4, z: -3.2 }, lobes: [{ x: -10.4, z: -3.2, rx: 1.15, rz: 0.85 }] },
      { id: 'co-2', center: { x: -10.4, z: 3.2 }, lobes: [{ x: -10.4, z: 3.2, rx: 1.15, rz: 0.85 }] },
      { id: 'co-3', center: { x: 0.0, z: 0.0 }, lobes: [{ x: 0.0, z: 0.0, rx: 1.2, rz: 0.9 }] },
      { id: 'co-4', center: { x: 9.8, z: -3.2 }, lobes: [{ x: 9.8, z: -3.2, rx: 1.15, rz: 0.85 }] },
      { id: 'co-5', center: { x: 9.8, z: 3.2 }, lobes: [{ x: 9.8, z: 3.2, rx: 1.15, rz: 0.85 }] },
    ],
    ponds: [
      {
        x: -3.6,
        z: 0.0,
        rx: 2.05,
        rz: 1.45,
        rocks: [
          { x: -5.4, z: 0.0, r: 0.42 },
          { x: -1.8, z: 0.1, r: 0.42 },
        ],
        lilies: [{ x: -3.5, z: 0.0, r: 0.34, bloom: true }],
      },
      {
        x: 3.6,
        z: 0.0,
        rx: 2.05,
        rz: 1.45,
        rocks: [
          { x: 1.8, z: 0.0, r: 0.42 },
          { x: 5.4, z: -0.1, r: 0.42 },
        ],
        lilies: [{ x: 3.6, z: 0.0, r: 0.34, bloom: true }],
      },
    ],
    enclosures: [
      { species: 'otter', label: 'SEAL PIER', x: -1.8, z: -9.3, rx: 2.15, rz: 1.25 },
      { species: 'flamingo', label: 'COVE BIRDS', x: 4.8, z: -9.3, rx: 2.15, rz: 1.25 },
      { species: 'lion', label: 'ROCK PRIDE', x: -8.2, z: 9.3, rx: 2.1, rz: 1.25 },
      { species: 'giraffe', label: 'CLIFF LOOKOUT', x: 0.0, z: 9.3, rx: 2.2, rz: 1.28 },
      { species: 'panda', label: 'PINE RETREAT', x: 8.2, z: 9.3, rx: 2.1, rz: 1.25 },
    ],
    lamps: [
      { x: -7.2, z: -7.0 },
      { x: 0.0, z: -7.0 },
      { x: 7.2, z: -7.0 },
      { x: -7.2, z: 7.0 },
      { x: 7.2, z: 7.0 },
    ],
    keys: [
      { x: -7.2, z: 0.0 },
      { x: 0.0, z: -5.8 },
      { x: 0.0, z: 5.8 },
    ],
    items: [
      { id: 'balloons', x: -7.2, z: -5.2 },
      { id: 'airhorn', x: 7.2, z: 0.0 },
      { id: 'espresso', x: -10.8, z: 3.4 },
      { id: 'duck', x: 0.0, z: -2.4 },
      { id: 'smoke', x: 7.2, z: 5.2 },
    ],
    keeperRoutes: [
      [
        { x: 7.2, z: -5.4 },
        { x: 11.8, z: 0.0 },
        { x: 7.2, z: -5.2 },
        { x: 0.0, z: -5.8 },
        { x: -7.2, z: -5.4 },
        { x: -7.2, z: 0.0 },
      ],
      [
        { x: 11.8, z: 0.0 },
        { x: 7.2, z: 5.4 },
        { x: 0.0, z: 5.8 },
        { x: -7.2, z: 5.4 },
        { x: 0.0, z: 0.0 },
      ],
    ],
    trees: [
      { x: -16.0, z: -8.6, scale: 1.25, tint: 0x5d9a54 },
      { x: 12.6, z: -8.8, scale: 1.3, tint: 0x5d9a54 },
      { x: 14.5, z: 8.6, scale: 1.25, tint: 0x5d9a54 },
      { x: -15.6, z: 8.6, scale: 1.2, tint: 0x5d9a54 },
    ],
    shrubs: [
      { x: -12.5, z: -5.5, scale: 0.9, kind: 'flowers' },
      { x: 12.2, z: 5.5, scale: 0.9, kind: 'fern' },
    ],
  },

  // =========================================================================
  // PARK 4: DESERT (4 Keys, 3 Keepers — Sandstone Canyon Switchbacks)
  // =========================================================================
  {
    id: 'desert',
    index: 3,
    name: 'Desert',
    subtitle: 'Sandstone Oasis Canyon',
    difficulty: 'Hard · 4 Keys · 3 Keepers',
    spawn: { x: -14.4, z: 5.6 },
    gatePos: { x: 15.6, z: -4.8 },
    freedomX: 16.8,
    kioskPos: { x: -11.5, z: -8.4 },
    paths: [
      { a: { x: -15.0, z: 5.6 }, ctrl: { x: -4.0, z: 5.8 }, b: { x: 11.2, z: 5.4 }, halfWidth: 1.2 },
      { a: { x: -11.5, z: -5.4 }, ctrl: { x: 0.0, z: -5.6 }, b: { x: 17.5, z: -4.8 }, halfWidth: 1.2 },
      { a: { x: -11.5, z: 5.6 }, ctrl: { x: -11.5, z: 0.0 }, b: { x: -11.5, z: -5.4 }, halfWidth: 1.1 },
      { a: { x: -4.2, z: 5.6 }, ctrl: { x: -4.2, z: 0.0 }, b: { x: -4.2, z: -5.5 }, halfWidth: 1.05 },
      { a: { x: 3.6, z: 5.5 }, ctrl: { x: 3.6, z: 0.0 }, b: { x: 3.6, z: -5.4 }, halfWidth: 1.05 },
      { a: { x: 11.2, z: 5.4 }, ctrl: { x: 11.4, z: 0.2 }, b: { x: 11.4, z: -5.0 }, halfWidth: 1.1 },
      { a: { x: -11.5, z: 0.1 }, ctrl: { x: 0.0, z: 0.1 }, b: { x: 11.4, z: 0.1 }, halfWidth: 1.02 },
    ],
    fences: [
      { points: [{ x: -9.4, z: -2.4 }, { x: -6.4, z: -2.4 }, { x: -6.4, z: -1.4 }] },
      { points: [{ x: -2.0, z: -2.5 }, { x: 1.4, z: -2.5 }] },
      { points: [{ x: 6.0, z: -2.4 }, { x: 9.0, z: -2.4 }] },
      { points: [{ x: -9.2, z: 2.6 }, { x: -6.2, z: 2.6 }] },
      { points: [{ x: -2.0, z: 2.6 }, { x: 1.4, z: 2.6 }] },
      { points: [{ x: 6.0, z: 2.6 }, { x: 9.0, z: 2.6 }] },
    ],
    grassPatches: [
      { id: 'de-1', center: { x: -11.4, z: 0.1 }, lobes: [{ x: -11.4, z: 0.1, rx: 1.15, rz: 0.85 }] },
      { id: 'de-2', center: { x: -4.2, z: 0.1 }, lobes: [{ x: -4.2, z: 0.1, rx: 1.15, rz: 0.85 }] },
      { id: 'de-3', center: { x: 3.6, z: 0.1 }, lobes: [{ x: 3.6, z: 0.1, rx: 1.15, rz: 0.85 }] },
      { id: 'de-4', center: { x: 11.2, z: 0.1 }, lobes: [{ x: 11.2, z: 0.1, rx: 1.15, rz: 0.85 }] },
    ],
    ponds: [
      {
        x: 0.0,
        z: 9.4,
        rx: 2.5,
        rz: 1.35,
        rocks: [
          { x: -2.2, z: 9.2, r: 0.48 },
          { x: 2.2, z: 9.3, r: 0.48 },
        ],
        lilies: [{ x: 0.0, z: 9.4, r: 0.34, bloom: true }],
      },
    ],
    enclosures: [
      { species: 'lion', label: 'DUNE PRIDE', x: -4.4, z: -9.2, rx: 2.15, rz: 1.28 },
      { species: 'giraffe', label: 'OASIS PALMS', x: -8.6, z: 9.3, rx: 2.2, rz: 1.28 },
      { species: 'flamingo', label: 'MIRAGE POOL', x: 3.2, z: -9.2, rx: 2.1, rz: 1.25 },
      { species: 'panda', label: 'SHADE COURT', x: 10.6, z: -9.0, rx: 2.05, rz: 1.25 },
      { species: 'otter', label: 'SPRING BASIN', x: 8.6, z: 9.3, rx: 2.15, rz: 1.25 },
    ],
    lamps: [
      { x: -8.0, z: -6.8 },
      { x: 0.0, z: -6.8 },
      { x: 7.8, z: -6.6 },
      { x: -4.2, z: 7.0 },
      { x: 7.6, z: 6.8 },
    ],
    keys: [
      { x: -11.4, z: -5.4 },
      { x: -4.2, z: 0.1 },
      { x: 3.6, z: 5.5 },
      { x: 11.2, z: 0.1 },
    ],
    items: [
      { id: 'whoopee', x: -4.2, z: 5.6 },
      { id: 'smoke', x: -4.2, z: -5.4 },
      { id: 'berry', x: 0.0, z: 0.1 },
      { id: 'airhorn', x: 3.6, z: -5.4 },
      { id: 'espresso', x: 11.2, z: 5.2 },
    ],
    keeperRoutes: [
      [
        { x: -4.2, z: -5.4 },
        { x: -4.2, z: 5.6 },
        { x: -11.5, z: 5.6 },
        { x: -11.5, z: -5.4 },
      ],
      [
        { x: 3.6, z: -5.4 },
        { x: 3.6, z: 5.5 },
        { x: -4.2, z: 5.5 },
        { x: -4.2, z: 0.1 },
        { x: 3.6, z: 0.1 },
      ],
      [
        { x: 11.4, z: -5.0 },
        { x: 11.2, z: 5.4 },
        { x: 3.6, z: 5.4 },
        { x: 3.6, z: -5.4 },
      ],
    ],
    trees: [
      { x: -16.0, z: -9.0, scale: 1.2, tint: 0x7b9e46 },
      { x: 15.6, z: -8.8, scale: 1.25, tint: 0x7b9e46 },
      { x: 15.4, z: 8.6, scale: 1.2, tint: 0x7b9e46 },
      { x: -15.8, z: 9.0, scale: 1.15, tint: 0x7b9e46 },
    ],
    shrubs: [
      { x: -7.8, z: 0.1, scale: 0.9, kind: 'bush' },
      { x: 7.4, z: 0.1, scale: 0.9, kind: 'flowers' },
    ],
  },

  // =========================================================================
  // PARK 5: ALPINE (4 Keys, 3 Keepers — Snowy Pine Ridge + Natural Ice Trails)
  // =========================================================================
  {
    id: 'alpine',
    index: 4,
    name: 'Alpine',
    subtitle: 'Snowy Pine Ridge & Ice',
    difficulty: 'Hard · 4 Keys · 3 Keepers',
    spawn: { x: -14.5, z: 0.0 },
    gatePos: { x: 15.6, z: 0.0 },
    freedomX: 16.8,
    kioskPos: { x: -9.6, z: -8.8 },
    paths: [
      // Central alpine highway (with 3 natural icy trail patches!)
      { a: { x: -15.2, z: 0.0 }, ctrl: { x: 0.0, z: 0.0 }, b: { x: 17.5, z: 0.0 }, halfWidth: 1.25 },
      // North snowy ridge loop
      { a: { x: -10.8, z: 0.0 }, ctrl: { x: -9.5, z: -6.2 }, b: { x: 0.0, z: -6.2 }, halfWidth: 1.15 },
      { a: { x: 0.0, z: -6.2 }, ctrl: { x: 9.5, z: -6.2 }, b: { x: 11.2, z: 0.0 }, halfWidth: 1.15 },
      // South pine ridge loop
      { a: { x: -10.8, z: 0.0 }, ctrl: { x: -9.5, z: 6.2 }, b: { x: 0.0, z: 6.2 }, halfWidth: 1.15 },
      { a: { x: 0.0, z: 6.2 }, ctrl: { x: 9.5, z: 6.2 }, b: { x: 11.2, z: 0.0 }, halfWidth: 1.15 },
      // Cross trails
      { a: { x: -3.8, z: -6.0 }, ctrl: { x: -3.8, z: 0.0 }, b: { x: -3.8, z: 6.0 }, halfWidth: 1.05 },
      { a: { x: 4.2, z: -6.0 }, ctrl: { x: 4.2, z: 0.0 }, b: { x: 4.2, z: 6.0 }, halfWidth: 1.05 },
    ],
    fences: [
      { points: [{ x: -8.2, z: -2.6 }, { x: -5.8, z: -2.6 }] },
      { points: [{ x: -1.8, z: -2.6 }, { x: 2.2, z: -2.6 }] },
      { points: [{ x: 6.2, z: -2.6 }, { x: 8.6, z: -2.6 }] },
      { points: [{ x: -8.2, z: 2.6 }, { x: -5.8, z: 2.6 }] },
      { points: [{ x: -1.8, z: 2.6 }, { x: 2.2, z: 2.6 }] },
      { points: [{ x: 6.2, z: 2.6 }, { x: 8.6, z: 2.6 }] },
    ],
    grassPatches: [
      { id: 'al-1', center: { x: -7.5, z: -4.2 }, lobes: [{ x: -7.5, z: -4.2, rx: 1.15, rz: 0.85 }] },
      { id: 'al-2', center: { x: -7.5, z: 4.2 }, lobes: [{ x: -7.5, z: 4.2, rx: 1.15, rz: 0.85 }] },
      { id: 'al-3', center: { x: 0.2, z: 0.0 }, lobes: [{ x: 0.2, z: 0.0, rx: 1.2, rz: 0.85 }] },
      { id: 'al-4', center: { x: 8.0, z: -4.2 }, lobes: [{ x: 8.0, z: -4.2, rx: 1.15, rz: 0.85 }] },
      { id: 'al-5', center: { x: 8.0, z: 4.2 }, lobes: [{ x: 8.0, z: 4.2, rx: 1.15, rz: 0.85 }] },
    ],
    iceZones: [
      { x: -6.8, z: 0.0, rx: 1.7, rz: 1.05 },
      { x: 0.2, z: -6.2, rx: 1.9, rz: 1.0 },
      { x: 7.4, z: 0.0, rx: 1.7, rz: 1.05 },
    ],
    ponds: [
      {
        x: 9.8,
        z: -9.2,
        rx: 2.3,
        rz: 1.3,
        rocks: [
          { x: 7.8, z: -9.0, r: 0.45 },
          { x: 11.8, z: -9.1, r: 0.45 },
        ],
        lilies: [],
      },
    ],
    enclosures: [
      { species: 'panda', label: 'PINE LODGE', x: -8.6, z: 9.3, rx: 2.15, rz: 1.28 },
      { species: 'otter', label: 'GLACIER COVE', x: 0.0, z: 9.4, rx: 2.15, rz: 1.25 },
      { species: 'giraffe', label: 'SNOW RIDGE', x: -2.2, z: -9.4, rx: 2.15, rz: 1.28 },
      { species: 'lion', label: 'CLIFF DEN', x: 4.0, z: -9.4, rx: 2.1, rz: 1.25 },
      { species: 'flamingo', label: 'HOT SPRING', x: 8.6, z: 9.3, rx: 2.15, rz: 1.25 },
    ],
    lamps: [
      { x: -8.5, z: -1.8 },
      { x: 0.0, z: -7.5 },
      { x: 0.0, z: 7.5 },
      { x: 8.5, z: 1.8 },
      { x: 12.8, z: -1.8 },
    ],
    keys: [
      { x: -3.8, z: 0.0 },
      { x: 0.0, z: -6.2 },
      { x: 0.0, z: 6.2 },
      { x: 11.0, z: 0.0 },
    ],
    items: [
      { id: 'balloons', x: -3.8, z: 5.8 },
      { id: 'duck', x: 4.2, z: -5.8 },
      { id: 'espresso', x: -3.8, z: -5.8 },
      { id: 'whoopee', x: 4.2, z: 0.0 },
      { id: 'smoke', x: 4.2, z: 5.8 },
    ],
    keeperRoutes: [
      [
        { x: 0.0, z: -6.2 },
        { x: 10.6, z: -3.0 },
        { x: 11.0, z: 0.0 },
        { x: 4.2, z: 0.0 },
        { x: -3.8, z: -5.8 },
      ],
      [
        { x: 11.0, z: 0.0 },
        { x: 10.2, z: 4.2 },
        { x: 0.0, z: 6.2 },
        { x: -3.8, z: 5.8 },
        { x: -3.8, z: 0.0 },
      ],
      [
        { x: 4.2, z: 5.8 },
        { x: 4.2, z: -5.8 },
        { x: -3.8, z: -5.8 },
        { x: -3.8, z: 5.8 },
      ],
    ],
    trees: [
      { x: -16.0, z: -8.8, scale: 1.35, tint: 0x3b6e56 },
      { x: 15.2, z: -8.6, scale: 1.3, tint: 0x3b6e56 },
      { x: 15.4, z: 8.6, scale: 1.25, tint: 0x3b6e56 },
      { x: -15.8, z: 8.8, scale: 1.25, tint: 0x3b6e56 },
    ],
    shrubs: [
      { x: 0.2, z: -2.6, scale: 0.9, kind: 'bush' },
      { x: 0.2, z: 2.6, scale: 0.9, kind: 'bush' },
    ],
  },

  // =========================================================================
  // PARK 6: TWILIGHT FINALE (5 Keys, 4 Flashlight Keepers — Shadow Stealth!)
  // =========================================================================
  {
    id: 'twilight',
    index: 5,
    name: 'Twilight',
    subtitle: 'Moonlit Flashlight Finale',
    difficulty: 'Finale · 5 Keys · 4 Keepers',
    spawn: { x: -14.5, z: 5.4 },
    gatePos: { x: 15.6, z: 0.0 },
    freedomX: 16.8,
    kioskPos: { x: -11.4, z: -8.6 },
    paths: [
      { a: { x: -15.2, z: 5.4 }, ctrl: { x: -2.0, z: 5.6 }, b: { x: 11.4, z: 5.2 }, halfWidth: 1.2 },
      { a: { x: -12.0, z: -5.4 }, ctrl: { x: 0.0, z: -5.6 }, b: { x: 11.4, z: -5.2 }, halfWidth: 1.2 },
      { a: { x: -11.6, z: -5.4 }, ctrl: { x: -11.6, z: 0.0 }, b: { x: -11.6, z: 5.4 }, halfWidth: 1.12 },
      { a: { x: -4.0, z: -5.5 }, ctrl: { x: -4.0, z: 0.0 }, b: { x: -4.0, z: 5.5 }, halfWidth: 1.08 },
      { a: { x: 4.0, z: -5.4 }, ctrl: { x: 4.0, z: 0.0 }, b: { x: 4.0, z: 5.4 }, halfWidth: 1.08 },
      { a: { x: 11.4, z: -5.2 }, ctrl: { x: 11.8, z: 0.0 }, b: { x: 11.4, z: 5.2 }, halfWidth: 1.15 },
      { a: { x: -11.6, z: 0.0 }, ctrl: { x: 0.0, z: 0.0 }, b: { x: 17.5, z: 0.0 }, halfWidth: 1.12 },
    ],
    fences: [
      { points: [{ x: -9.4, z: -2.5 }, { x: -6.2, z: -2.5 }] },
      { points: [{ x: -1.8, z: -2.5 }, { x: 1.8, z: -2.5 }] },
      { points: [{ x: 6.2, z: -2.5 }, { x: 9.2, z: -2.5 }] },
      { points: [{ x: -9.4, z: 2.5 }, { x: -6.2, z: 2.5 }] },
      { points: [{ x: -1.8, z: 2.5 }, { x: 1.8, z: 2.5 }] },
      { points: [{ x: 6.2, z: 2.5 }, { x: 9.2, z: 2.5 }] },
    ],
    grassPatches: [
      { id: 'tw-1', center: { x: -11.6, z: 0.0 }, lobes: [{ x: -11.6, z: 0.0, rx: 1.15, rz: 0.85 }] },
      { id: 'tw-2', center: { x: -4.0, z: 0.0 }, lobes: [{ x: -4.0, z: 0.0, rx: 1.15, rz: 0.85 }] },
      { id: 'tw-3', center: { x: 4.0, z: 0.0 }, lobes: [{ x: 4.0, z: 0.0, rx: 1.15, rz: 0.85 }] },
      { id: 'tw-4', center: { x: 11.4, z: 0.0 }, lobes: [{ x: 11.4, z: 0.0, rx: 1.15, rz: 0.85 }] },
    ],
    ponds: [
      {
        x: -7.8,
        z: 9.4,
        rx: 2.3,
        rz: 1.3,
        rocks: [{ x: -9.8, z: 9.3, r: 0.44 }],
        lilies: [{ x: -7.8, z: 9.4, r: 0.34, bloom: true }],
      },
    ],
    enclosures: [
      { species: 'panda', label: 'LANTERN GROVE', x: -4.4, z: -9.3, rx: 2.15, rz: 1.28 },
      { species: 'otter', label: 'MOON KOI POOL', x: 3.2, z: -9.3, rx: 2.15, rz: 1.25 },
      { species: 'flamingo', label: 'DUSK LAGOON', x: 10.6, z: -9.0, rx: 2.1, rz: 1.25 },
      { species: 'lion', label: 'NIGHT PRIDE', x: 0.4, z: 9.4, rx: 2.2, rz: 1.28 },
      { species: 'giraffe', label: 'STAR MEADOW', x: 8.8, z: 9.3, rx: 2.15, rz: 1.28 },
    ],
    lamps: [
      { x: -7.8, z: -6.5 },
      { x: 0.0, z: -6.5 },
      { x: 7.8, z: -6.5 },
      { x: -7.8, z: 6.5 },
      { x: 0.0, z: 6.5 },
      { x: 7.8, z: 6.5 },
      { x: 13.0, z: -1.8 },
    ],
    keys: [
      { x: -11.6, z: -5.4 },
      { x: -4.0, z: 5.5 },
      { x: 0.0, z: -5.5 },
      { x: 4.0, z: 5.4 },
      { x: 11.4, z: -5.2 },
    ],
    items: [
      { id: 'box', x: -7.8, z: 5.4 },
      { id: 'airhorn', x: -4.0, z: -5.4 },
      { id: 'balloons', x: 11.4, z: 5.2 },
      { id: 'whoopee', x: 0.0, z: 0.0 },
      { id: 'duck', x: 4.0, z: -5.4 },
      { id: 'smoke', x: -4.0, z: 0.0 },
    ],
    keeperRoutes: [
      [
        { x: -4.0, z: -5.5 },
        { x: -11.6, z: -5.4 },
        { x: -11.6, z: 0.0 },
        { x: -4.0, z: 0.0 },
      ],
      [
        { x: 4.0, z: -5.4 },
        { x: -4.0, z: -5.5 },
        { x: -4.0, z: 5.5 },
        { x: 4.0, z: 5.4 },
      ],
      [
        { x: 11.4, z: -5.2 },
        { x: 4.0, z: -5.4 },
        { x: 4.0, z: 0.0 },
        { x: 11.4, z: 0.0 },
      ],
      [
        { x: 11.4, z: 5.2 },
        { x: 4.0, z: 5.4 },
        { x: 4.0, z: 0.0 },
        { x: 11.4, z: 0.0 },
      ],
    ],
    trees: [
      { x: -16.0, z: -9.0, scale: 1.32, tint: 0x2c4e42 },
      { x: 15.6, z: -8.6, scale: 1.28, tint: 0x2c4e42 },
      { x: 15.6, z: 8.6, scale: 1.25, tint: 0x2c4e42 },
      { x: -15.8, z: 9.0, scale: 1.22, tint: 0x2c4e42 },
    ],
    shrubs: [
      { x: -7.8, z: 0.0, scale: 0.95, kind: 'fern' },
      { x: 7.8, z: 0.0, scale: 0.95, kind: 'fern' },
    ],
  },
];

/**
 * Scales every park cleanly from the base 36m×24m design coordinates to the full
 * 48m×34m spacious park world so walkways, enclosures, stealth loops, and sightlines
 * match the expansive scale of the original Zoo Break!
 */
function scaleLevel(lvl: LevelDef, sx = 1.33, sz = 1.38): LevelDef {
  const sVec = (v: Vec2): Vec2 => ({ x: +(v.x * sx).toFixed(2), z: +(v.z * sz).toFixed(2) });
  return {
    ...lvl,
    spawn: sVec(lvl.spawn),
    gatePos: sVec(lvl.gatePos),
    freedomX: +(lvl.freedomX * sx).toFixed(2),
    kioskPos: sVec(lvl.kioskPos),
    paths: lvl.paths.map((p) => ({
      a: sVec(p.a),
      ctrl: sVec(p.ctrl),
      b: sVec(p.b),
      halfWidth: +(p.halfWidth * 1.12).toFixed(2),
    })),
    fences: lvl.fences.map((f) => ({ points: f.points.map(sVec) })),
    grassPatches: lvl.grassPatches.map((gp) => ({
      id: gp.id,
      center: sVec(gp.center),
      lobes: gp.lobes.map((l) => ({
        x: +(l.x * sx).toFixed(2),
        z: +(l.z * sz).toFixed(2),
        rx: +(l.rx * 1.15).toFixed(2),
        rz: +(l.rz * 1.15).toFixed(2),
      })),
    })),
    ponds: lvl.ponds.map((p) => ({
      x: +(p.x * sx).toFixed(2),
      z: +(p.z * sz).toFixed(2),
      rx: +(p.rx * 1.24).toFixed(2),
      rz: +(p.rz * 1.24).toFixed(2),
      rocks: p.rocks.map((r) => ({ x: +(r.x * sx).toFixed(2), z: +(r.z * sz).toFixed(2), r: +(r.r * 1.12).toFixed(2) })),
      lilies: p.lilies.map((l) => ({
        x: +(l.x * sx).toFixed(2),
        z: +(l.z * sz).toFixed(2),
        r: +(l.r * 1.12).toFixed(2),
        bloom: l.bloom,
      })),
    })),
    iceZones: lvl.iceZones?.map((iz) => ({
      x: +(iz.x * sx).toFixed(2),
      z: +(iz.z * sz).toFixed(2),
      rx: +(iz.rx * 1.22).toFixed(2),
      rz: +(iz.rz * 1.18).toFixed(2),
    })),
    enclosures: lvl.enclosures.map((e) => ({
      ...e,
      x: +(e.x * sx).toFixed(2),
      z: +(e.z * sz).toFixed(2),
      rx: +(e.rx * 1.22).toFixed(2),
      rz: +(e.rz * 1.22).toFixed(2),
    })),
    lamps: lvl.lamps.map(sVec),
    keys: lvl.keys.map(sVec),
    items: lvl.items.map((it) => ({ id: it.id, ...sVec(it) })),
    keeperRoutes: lvl.keeperRoutes.map((route) => route.map(sVec)),
    trees: lvl.trees.map((t) => ({ ...t, ...sVec(t), scale: +(t.scale * 1.08).toFixed(2) })),
    shrubs: lvl.shrubs.map((s) => ({ ...s, ...sVec(s) })),
  };
}

export const LEVELS: LevelDef[] = RAW_LEVELS.map((l) => scaleLevel(l));

export function getLevelById(id: BiomeId): LevelDef {
  return LEVELS.find((l) => l.id === id) ?? LEVELS[0];
}
