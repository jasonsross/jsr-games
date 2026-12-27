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
  floorColor?: number;
}

export interface PlazaSpec {
  x: number;
  z: number;
  r: number;
}

export interface BenchSpec {
  x: number;
  z: number;
  yaw: number;
}

export interface ZooPropSpec {
  kind: 'fountain' | 'picnic' | 'planter' | 'signpost';
  x: number;
  z: number;
  yaw?: number;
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
  /** Base keeper speed (m/s) — escalates across the 6 parks just like the original! */
  keeperSpeed: number;
  spawn: Vec2;
  gatePos: Vec2;
  freedomX: number;
  kioskPos: Vec2;
  paths: PathSegment[];
  plazas: PlazaSpec[];
  fences: FenceRun[];
  benches: BenchSpec[];
  zooProps: ZooPropSpec[];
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

interface RawNode {
  id: number;
  x: number;
  y: number;
  r: number;
}

interface RawParkBlueprint {
  id: BiomeId;
  index: number;
  name: string;
  subtitle: string;
  difficulty: string;
  worldW: number;
  worldH: number;
  keeperSpeed: number;
  treeTint: number;
  kioskPx: [number, number];
  gatePx: [number, number];
  nodes: RawNode[];
  /** [fromNodeId, toNodeId, ctrlX, ctrlY, widthPx] */
  paths: [number, number, number, number, number][];
  /** Strictly off-path scenic garden ponds in pixel coordinates */
  ponds: { x: number; y: number; rx: number; ry: number }[];
  enclosures: {
    species: SpectatorAnimalId;
    label: string;
    x: number;
    y: number;
    rx: number;
    ry: number;
    floorColor: number;
  }[];
  keyNodes: number[];
  /** Multi-node Pac-Man-style roaming circuits */
  keeperRoutes: number[][];
  itemSpots: { id: ItemId; x: number; y: number }[];
  /** Tall-grass stealth alcoves placed directly on walkway nodes/midpoints */
  grassNodes: number[];
  iceNodes?: number[];
  treesPx: [number, number, number][];
}

const PX_PER_M = 30;

/**
 * Converts an original full-scale Zoo Break node-graph park (1820x1360 up to 2220x1620 px)
 * into our 3D 76m x 56m world at 1m = 30px, filling interior blocks with real zoo exhibits,
 * plazas, benches, lampposts, fountains, picnic rest areas, flower planters, and lush parkland groves!
 */
function buildZooPark(bp: RawParkBlueprint): LevelDef {
  const cx = bp.worldW / 2;
  const cy = bp.worldH / 2;
  const toWorld = (px: number, py: number): Vec2 => ({
    x: +((px - cx) / PX_PER_M).toFixed(2),
    z: +((py - cy) / PX_PER_M).toFixed(2),
  });
  const nodeMap = new Map<number, RawNode>();
  bp.nodes.forEach((n) => nodeMap.set(n.id, n));

  const spawnNode = bp.nodes[0];
  const spawn = toWorld(spawnNode.x, spawnNode.y);
  const gatePos = toWorld(bp.gatePx[0], bp.gatePx[1]);
  const freedomX = +(gatePos.x + 2.8).toFixed(2);
  const kioskPos = toWorld(bp.kioskPx[0], bp.kioskPx[1]);

  const paths: PathSegment[] = bp.paths.map(([aId, bId, ctrlX, ctrlY, wPx]) => {
    const na = nodeMap.get(aId)!;
    const nb = nodeMap.get(bId)!;
    return {
      a: toWorld(na.x, na.y),
      ctrl: toWorld(ctrlX, ctrlY),
      b: toWorld(nb.x, nb.y),
      halfWidth: +((wPx / PX_PER_M) * 0.56).toFixed(2),
    };
  });

  const plazas: PlazaSpec[] = bp.nodes.map((n) => {
    const p = toWorld(n.x, n.y);
    return { x: p.x, z: p.z, r: +((n.r / PX_PER_M) * 0.85).toFixed(2) };
  });

  // Generous rounded-rectangle zoo exhibits that fill the blocks between walkways!
  const enclosures: EnclosureSpec[] = bp.enclosures.map((e) => {
    const p = toWorld(e.x, e.y);
    return {
      species: e.species,
      label: e.label,
      x: p.x,
      z: p.z,
      rx: +((e.rx / PX_PER_M) * 1.18).toFixed(2),
      rz: +((e.ry / PX_PER_M) * 1.18).toFixed(2),
      floorColor: e.floorColor,
    };
  });

  const ponds: PondSpec[] = bp.ponds.map((pd) => {
    const p = toWorld(pd.x, pd.y);
    const rx = +(pd.rx / PX_PER_M).toFixed(2);
    const rz = +(pd.ry / PX_PER_M).toFixed(2);
    return {
      x: p.x,
      z: p.z,
      rx,
      rz,
      rocks: [
        { x: +(p.x - rx * 0.88).toFixed(2), z: +(p.z - rz * 0.15).toFixed(2), r: 0.52 },
        { x: +(p.x + rx * 0.85).toFixed(2), z: +(p.z + rz * 0.22).toFixed(2), r: 0.46 },
      ],
      lilies:
        bp.id === 'alpine'
          ? []
          : [
              { x: +(p.x - rx * 0.22).toFixed(2), z: +(p.z - rz * 0.1).toFixed(2), r: 0.36, bloom: true },
              { x: +(p.x + rx * 0.28).toFixed(2), z: +(p.z + rz * 0.18).toFixed(2), r: 0.28 },
            ],
    };
  });

  const keys: Vec2[] = bp.keyNodes.map((nid) => {
    const n = nodeMap.get(nid)!;
    return toWorld(n.x, n.y);
  });

  const items: ItemSpawnSpec[] = bp.itemSpots.map((it) => ({
    id: it.id,
    ...toWorld(it.x, it.y),
  }));

  // Place up to 8 tall-grass stealth alcoves at curved walkway midpoints, prioritizing cover near keys
  // while staying strictly clear of keys, items & spawn!
  const avoidPts: Vec2[] = [spawn, gatePos, ...keys, ...items];
  const grassCandidates = paths
    .map((seg) => ({
      x: +(0.25 * seg.a.x + 0.5 * seg.ctrl.x + 0.25 * seg.b.x).toFixed(2),
      z: +(0.25 * seg.a.z + 0.5 * seg.ctrl.z + 0.25 * seg.b.z).toFixed(2),
    }))
    .filter((pt) => !avoidPts.some((ap) => Math.hypot(pt.x - ap.x, pt.z - ap.z) < 5.0))
    .sort((a, b) => {
      const da = Math.min(...keys.map((k) => Math.hypot(a.x - k.x, a.z - k.z)));
      const db = Math.min(...keys.map((k) => Math.hypot(b.x - k.x, b.z - k.z)));
      return da - db;
    });
  const grassPatches: GrassPatch[] = [];
  for (const pt of grassCandidates) {
    if (grassPatches.length >= 8) break;
    const nearOtherGrass = grassPatches.some((g) => Math.hypot(pt.x - g.center.x, pt.z - g.center.z) < 5.8);
    if (!nearOtherGrass) {
      grassPatches.push({
        id: `${bp.id}-g${grassPatches.length}`,
        center: { x: pt.x, z: pt.z },
        lobes: [
          { x: +(pt.x - 0.55).toFixed(2), z: +(pt.z - 0.35).toFixed(2), rx: 1.35, rz: 1.05 },
          { x: +(pt.x + 0.55).toFixed(2), z: +(pt.z + 0.35).toFixed(2), rx: 1.25, rz: 0.98 },
        ],
      });
    }
  }

  const iceZones: IceZoneSpec[] | undefined = bp.iceNodes
    ? bp.iceNodes.map((nid) => {
        const n = nodeMap.get(nid)!;
        const p = toWorld(n.x, n.y);
        return { x: p.x, z: p.z, rx: 3.1, rz: 2.2 };
      })
    : undefined;

  const keeperRoutes: Vec2[][] = bp.keeperRoutes.map((route) =>
    route.map((nid) => {
      const n = nodeMap.get(nid)!;
      return toWorld(n.x, n.y);
    })
  );

  // Helper to verify an off-path landscaping spot doesn't overlap any walkway, plaza, exhibit, or pond
  const isClearOffPath = (x: number, z: number, pad: number): boolean => {
    if (Math.hypot(x - kioskPos.x, z - kioskPos.z) < 3.4 + pad) return false;
    if (Math.hypot(x - gatePos.x, z - gatePos.z) < 4.5 + pad) return false;
    for (const pl of plazas) {
      if (Math.hypot(x - pl.x, z - pl.z) < pl.r + pad) return false;
    }
    for (const enc of enclosures) {
      if (Math.abs(x - enc.x) < enc.rx + pad && Math.abs(z - enc.z) < enc.rz + pad) return false;
    }
    for (const pd of ponds) {
      if (Math.hypot((x - pd.x) / (pd.rx + pad), (z - pd.z) / (pd.rz + pad)) < 1.05) return false;
    }
    for (const seg of paths) {
      for (let i = 0; i <= 16; i++) {
        const t = i / 16;
        const mt = 1 - t;
        const px = mt * mt * seg.a.x + 2 * mt * t * seg.ctrl.x + t * t * seg.b.x;
        const pz = mt * mt * seg.a.z + 2 * mt * t * seg.ctrl.z + t * t * seg.b.z;
        if (Math.hypot(x - px, z - pz) < seg.halfWidth + pad) return false;
      }
    }
    return true;
  };

  // Place lampposts, benches, flower planters & signposts strictly OUTSIDE walkways and plazas
  const lamps: Vec2[] = [];
  const benches: BenchSpec[] = [];
  const zooProps: ZooPropSpec[] = [];
  const shrubs: ShrubSpot[] = [];
  const placedRimPts: Vec2[] = [];

  const findClearRimSpot = (cx0: number, cz0: number, rimR: number, pad: number, startAng: number): { x: number; z: number; yaw: number } | null => {
    for (let step = 0; step < 16; step++) {
      const ang = startAng + (step / 16) * Math.PI * 2;
      const dist = rimR + pad + 0.35;
      const rx = +(cx0 + Math.cos(ang) * dist).toFixed(2);
      const rz = +(cz0 + Math.sin(ang) * dist).toFixed(2);
      if (!isClearOffPath(rx, rz, pad)) continue;
      if (placedRimPts.some((pt) => Math.hypot(pt.x - rx, pt.z - rz) < 2.2)) continue;
      placedRimPts.push({ x: rx, z: rz });
      // Face cleanly inward toward the plaza center
      const yaw = +(Math.atan2(cx0 - rx, cz0 - rz)).toFixed(2);
      return { x: rx, z: rz, yaw };
    }
    return null;
  };

  bp.nodes.forEach((n, idx) => {
    if (idx === 0 || idx >= bp.nodes.length - 1) return;
    const p = toWorld(n.x, n.y);
    const r = (n.r / PX_PER_M) * 0.85;
    if (idx % 2 === 1) {
      const lampSpot = findClearRimSpot(p.x, p.z, r, 0.75, -Math.PI * 0.75);
      if (lampSpot) lamps.push({ x: lampSpot.x, z: lampSpot.z });
      if (idx === 1 || idx === 5) {
        const signSpot = findClearRimSpot(p.x, p.z, r, 0.9, -Math.PI * 0.25);
        if (signSpot) zooProps.push({ kind: 'signpost', x: signSpot.x, z: signSpot.z, yaw: signSpot.yaw });
      }
    }
    if (idx % 2 === 0) {
      const benchSpot = findClearRimSpot(p.x, p.z, r, 1.15, -Math.PI * 0.25);
      if (benchSpot) benches.push({ x: benchSpot.x, z: benchSpot.z, yaw: benchSpot.yaw });
      const planterSpot = findClearRimSpot(p.x, p.z, r, 0.95, Math.PI * 0.75);
      if (planterSpot) zooProps.push({ kind: 'planter', x: planterSpot.x, z: planterSpot.z, yaw: planterSpot.yaw });
    }
  });

  const trees: TreeSpot[] = bp.treesPx
    .map(([tx, ty, sc]) => ({
      ...toWorld(tx, ty),
      scale: sc,
      tint: bp.treeTint,
    }))
    .filter((t) => isClearOffPath(t.x, t.z, 1.4));

  // Deterministic auto-landscaping pass: fills empty off-path pockets with fountains, picnic rest areas,
  // curated tree groves, and botanical flowerbeds/shrubs so the park feels like a lush real zoo!
  let seed = 1337 + bp.index * 997;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  let fountainsPlaced = 0;
  let picnicsPlaced = 0;
  const halfW = bp.worldW / (2 * PX_PER_M) - 2.2;
  const halfD = bp.worldH / (2 * PX_PER_M) - 2.2;

  for (let gx = -halfW; gx <= halfW; gx += 6.2) {
    for (let gz = -halfD; gz <= halfD; gz += 5.8) {
      const px = +(gx + (rand() - 0.5) * 2.4).toFixed(2);
      const pz = +(gz + (rand() - 0.5) * 2.2).toFixed(2);
      if (!isClearOffPath(px, pz, 2.2)) continue;
      if (trees.some((t) => Math.hypot(t.x - px, t.z - pz) < 4.4)) continue;
      if (zooProps.some((zp) => Math.hypot(zp.x - px, zp.z - pz) < 4.6)) continue;

      if (fountainsPlaced < 1 && Math.hypot(px, pz) < 12 && isClearOffPath(px, pz, 2.8)) {
        zooProps.push({ kind: 'fountain', x: px, z: pz });
        fountainsPlaced++;
      } else if (picnicsPlaced < 3 && Math.abs(px) < halfW - 4 && rand() < 0.24 && isClearOffPath(px, pz, 2.4)) {
        zooProps.push({ kind: 'picnic', x: px, z: pz, yaw: (rand() - 0.5) * 0.8 });
        picnicsPlaced++;
      } else if (rand() < 0.62) {
        trees.push({ x: px, z: pz, scale: +(1.15 + rand() * 0.35).toFixed(2), tint: bp.treeTint });
      } else {
        const kinds: ShrubSpot['kind'][] = ['fern', 'bush', 'flowers'];
        shrubs.push({
          x: px,
          z: pz,
          scale: +(1.05 + rand() * 0.45).toFixed(2),
          kind: kinds[Math.floor(rand() * kinds.length)],
        });
      }
    }
  }

  return {
    id: bp.id,
    index: bp.index,
    name: bp.name,
    subtitle: bp.subtitle,
    difficulty: bp.difficulty,
    keeperSpeed: bp.keeperSpeed,
    spawn,
    gatePos,
    freedomX,
    kioskPos,
    paths,
    plazas,
    fences: [],
    benches,
    zooProps,
    grassPatches,
    ponds,
    iceZones,
    enclosures,
    lamps,
    keys,
    items,
    keeperRoutes,
    trees,
    shrubs,
  };
}

/**
 * All 6 full-scale original Zoo Break parks (up to 74m x 54m!), featuring:
 * - Real zoo node-and-plaza walkway networks (Open Courtyard, Serpentine Canopy, Pier & Islands,
 *   Sandstone Labyrinth, Terrace Switchbacks, Lantern Ring)
 * - Interior fenced animal exhibits right between the walkways (zero pointless floating fences!)
 * - Strictly off-path scenic garden ponds
 * - Escalating Pac-Man-style patrolling & converging keeper rosters: 3 -> 4 -> 5 -> 5 -> 6 -> 6 keepers
 * - Escalating key progression: 1 -> 2 -> 3 -> 4 -> 4 -> 5 keys
 */
export const LEVELS: LevelDef[] = [
  // =========================================================================
  // PARK 1: SAVANNA — Open Courtyard (61m x 45m · 1 Key · 3 Keepers)
  // =========================================================================
  buildZooPark({
    id: 'savanna',
    index: 0,
    name: 'Savanna',
    subtitle: 'Open Courtyard · Diamond Loops',
    difficulty: 'Easy · 1 Key · 3 Keepers',
    worldW: 1820,
    worldH: 1360,
    keeperSpeed: 3.75,
    treeTint: 0x4e8234,
    kioskPx: [230, 310],
    gatePx: [1580, 660],
    nodes: [
      { id: 0, x: 180, y: 660, r: 92 },
      { id: 1, x: 470, y: 410, r: 78 },
      { id: 2, x: 520, y: 930, r: 78 },
      { id: 3, x: 880, y: 260, r: 82 },
      { id: 4, x: 870, y: 670, r: 104 },
      { id: 5, x: 930, y: 1090, r: 80 },
      { id: 6, x: 1260, y: 400, r: 80 },
      { id: 7, x: 1260, y: 920, r: 80 },
      { id: 8, x: 1580, y: 660, r: 96 },
      { id: 9, x: 1740, y: 660, r: 76 },
    ],
    paths: [
      [0, 1, 250, 470, 96],
      [0, 2, 240, 880, 96],
      [1, 3, 620, 260, 90],
      [1, 4, 650, 560, 94],
      [2, 4, 690, 770, 92],
      [2, 5, 670, 1080, 90],
      [3, 6, 1110, 250, 90],
      [4, 6, 1080, 540, 92],
      [4, 7, 1080, 810, 92],
      [5, 7, 1130, 1080, 90],
      [6, 8, 1490, 460, 94],
      [7, 8, 1490, 880, 94],
      [3, 4, 830, 460, 86],
      [8, 9, 1660, 660, 108],
    ],
    ponds: [
      { x: 250, y: 1120, rx: 95, ry: 60 },
      { x: 1540, y: 1120, rx: 90, ry: 58 },
    ],
    enclosures: [
      { species: 'giraffe', label: 'GIRAFFE MEADOW', x: 465, y: 660, rx: 132, ry: 82, floorColor: 0xbab067 },
      { species: 'flamingo', label: 'FLAMINGO POOL', x: 640, y: 1230, rx: 115, ry: 60, floorColor: 0x43a4bf },
      { species: 'lion', label: 'LION KOPJE', x: 1160, y: 130, rx: 118, ry: 62, floorColor: 0xc7aa6c },
      { species: 'panda', label: 'BAMBOO GROVE', x: 1270, y: 660, rx: 128, ry: 82, floorColor: 0x6aa454 },
      { species: 'otter', label: 'OTTER COVE', x: 560, y: 145, rx: 112, ry: 60, floorColor: 0x3e9fb8 },
    ],
    keyNodes: [3],
    keeperRoutes: [
      [1, 3, 6, 4],
      [4, 7, 5, 2],
      [6, 8, 7, 4, 3],
    ],
    itemSpots: [
      { id: 'box', x: 470, y: 410 },
      { id: 'espresso', x: 520, y: 930 },
      { id: 'smoke', x: 870, y: 670 },
      { id: 'duck', x: 1260, y: 400 },
      { id: 'berry', x: 1260, y: 920 },
      { id: 'whoopee', x: 930, y: 1090 },
    ],
    grassNodes: [1, 2, 4, 5, 6, 7],
    treesPx: [
      [150, 170, 1.35],
      [880, 80, 1.25],
      [1520, 190, 1.35],
      [1680, 360, 1.2],
      [1680, 960, 1.2],
      [1240, 1230, 1.28],
      [160, 960, 1.2],
    ],
  }),

  // =========================================================================
  // PARK 2: RAINFOREST — Serpentine Canopy (71m x 50m · 2 Keys · 4 Keepers)
  // =========================================================================
  buildZooPark({
    id: 'rainforest',
    index: 1,
    name: 'Rainforest',
    subtitle: 'Serpentine Canopy · Winding Trails',
    difficulty: 'Normal · 2 Keys · 4 Keepers',
    worldW: 2140,
    worldH: 1500,
    keeperSpeed: 4.20,
    treeTint: 0x3b7a34,
    kioskPx: [420, 175],
    gatePx: [1860, 740],
    nodes: [
      { id: 0, x: 180, y: 320, r: 92 },
      { id: 1, x: 250, y: 760, r: 82 },
      { id: 2, x: 440, y: 1160, r: 82 },
      { id: 3, x: 740, y: 820, r: 86 },
      { id: 4, x: 780, y: 300, r: 84 },
      { id: 5, x: 1120, y: 560, r: 96 },
      { id: 6, x: 1160, y: 1160, r: 84 },
      { id: 7, x: 1500, y: 860, r: 88 },
      { id: 8, x: 1520, y: 320, r: 84 },
      { id: 9, x: 1860, y: 740, r: 96 },
      { id: 10, x: 2040, y: 740, r: 76 },
    ],
    paths: [
      [0, 1, 150, 540, 94],
      [1, 2, 260, 1040, 92],
      [2, 3, 620, 1060, 90],
      [3, 4, 660, 540, 90],
      [4, 5, 1040, 280, 90],
      [5, 6, 1040, 920, 90],
      [6, 7, 1380, 1090, 90],
      [7, 8, 1620, 560, 90],
      [8, 9, 1810, 440, 94],
      [7, 9, 1700, 840, 88],
      [9, 10, 1950, 740, 108],
      [1, 3, 500, 790, 82],
      [3, 5, 940, 660, 80],
      [5, 7, 1320, 690, 80],
    ],
    ponds: [
      { x: 180, y: 1320, rx: 95, ry: 60 },
      { x: 1920, y: 210, rx: 95, ry: 60 },
    ],
    enclosures: [
      { species: 'panda', label: 'PANDA FALLS', x: 470, y: 455, rx: 112, ry: 72, floorColor: 0x539150 },
      { species: 'otter', label: 'RIVER OTTERS', x: 780, y: 1300, rx: 118, ry: 62, floorColor: 0x308a9e },
      { species: 'lion', label: 'CANOPY CATS', x: 1180, y: 155, rx: 112, ry: 58, floorColor: 0xb5995d },
      { species: 'giraffe', label: 'TALL CANOPY', x: 1715, y: 1220, rx: 114, ry: 68, floorColor: 0x8fa154 },
      { species: 'flamingo', label: 'LAGOON FLOCKS', x: 1290, y: 410, rx: 92, ry: 54, floorColor: 0x308a9e },
    ],
    keyNodes: [4, 7],
    keeperRoutes: [
      [1, 2, 3, 4],
      [3, 4, 5, 6],
      [5, 6, 7, 8],
      [7, 8, 9, 5, 3],
    ],
    itemSpots: [
      { id: 'smoke', x: 250, y: 760 },
      { id: 'duck', x: 440, y: 1160 },
      { id: 'espresso', x: 740, y: 820 },
      { id: 'box', x: 1120, y: 560 },
      { id: 'berry', x: 1160, y: 1160 },
      { id: 'whoopee', x: 1520, y: 320 },
    ],
    grassNodes: [1, 2, 3, 5, 6, 8],
    treesPx: [
      [140, 120, 1.4],
      [840, 110, 1.3],
      [1580, 120, 1.35],
      [1960, 1080, 1.3],
      [1400, 1340, 1.25],
      [420, 1380, 1.25],
    ],
  }),

  // =========================================================================
  // PARK 3: COASTAL — Pier & Islands (74m x 50m · 3 Keys · 5 Keepers)
  // =========================================================================
  buildZooPark({
    id: 'coastal',
    index: 2,
    name: 'Coastal',
    subtitle: 'Pier & Islands · Harbor Boardwalk',
    difficulty: 'Normal · 3 Keys · 5 Keepers',
    worldW: 2220,
    worldH: 1500,
    keeperSpeed: 4.60,
    treeTint: 0x4f9152,
    kioskPx: [310, 260],
    gatePx: [1940, 750],
    nodes: [
      { id: 0, x: 210, y: 750, r: 96 },
      { id: 1, x: 430, y: 750, r: 84 },
      { id: 2, x: 780, y: 320, r: 84 },
      { id: 3, x: 780, y: 1180, r: 84 },
      { id: 4, x: 1060, y: 750, r: 120 },
      { id: 5, x: 1380, y: 300, r: 84 },
      { id: 6, x: 1380, y: 1200, r: 84 },
      { id: 7, x: 1640, y: 750, r: 94 },
      { id: 8, x: 1940, y: 750, r: 96 },
      { id: 9, x: 2120, y: 750, r: 76 },
    ],
    paths: [
      [0, 1, 320, 750, 92],
      [1, 2, 480, 440, 84],
      [1, 3, 480, 1060, 84],
      [1, 4, 740, 750, 86],
      [2, 4, 980, 460, 84],
      [3, 4, 980, 1040, 84],
      [2, 5, 1080, 250, 82],
      [3, 6, 1080, 1250, 82],
      [4, 5, 1260, 480, 84],
      [4, 6, 1260, 1020, 84],
      [4, 7, 1350, 750, 86],
      [5, 7, 1580, 480, 84],
      [6, 7, 1580, 1020, 84],
      [7, 8, 1790, 750, 96],
      [6, 8, 1740, 1140, 86],
      [8, 9, 2030, 750, 108],
    ],
    ponds: [
      { x: 300, y: 1260, rx: 105, ry: 64 },
      { x: 1780, y: 1240, rx: 105, ry: 64 },
    ],
    enclosures: [
      { species: 'otter', label: 'SEAL PIER', x: 1060, y: 455, rx: 92, ry: 50, floorColor: 0x2480a3 },
      { species: 'flamingo', label: 'COVE BIRDS', x: 1060, y: 1045, rx: 96, ry: 52, floorColor: 0x2c8fb2 },
      { species: 'lion', label: 'ROCK PRIDE', x: 1060, y: 115, rx: 104, ry: 50, floorColor: 0xc4ab72 },
      { species: 'giraffe', label: 'CLIFF LOOKOUT', x: 1060, y: 1385, rx: 104, ry: 52, floorColor: 0xb5b572 },
      { species: 'panda', label: 'PINE RETREAT', x: 1700, y: 245, rx: 98, ry: 54, floorColor: 0x629c6e },
    ],
    keyNodes: [2, 3, 6],
    keeperRoutes: [
      [2, 4, 3, 1],
      [3, 6, 4, 2],
      [4, 5, 7, 2],
      [5, 7, 6, 4],
      [6, 7, 5, 3],
    ],
    itemSpots: [
      { id: 'balloons', x: 430, y: 750 },
      { id: 'airhorn', x: 780, y: 320 },
      { id: 'espresso', x: 780, y: 1180 },
      { id: 'smoke', x: 1060, y: 750 },
      { id: 'duck', x: 1380, y: 300 },
      { id: 'berry', x: 1640, y: 750 },
    ],
    grassNodes: [1, 2, 3, 4, 5, 6],
    treesPx: [
      [160, 180, 1.3],
      [620, 140, 1.25],
      [1980, 220, 1.35],
      [1980, 1280, 1.3],
      [620, 1360, 1.25],
      [160, 1120, 1.2],
    ],
  }),

  // =========================================================================
  // PARK 4: DESERT — Sandstone Labyrinth (74m x 52m · 4 Keys · 5 Keepers)
  // =========================================================================
  buildZooPark({
    id: 'desert',
    index: 3,
    name: 'Desert',
    subtitle: 'Sandstone Labyrinth · Oasis Blocks',
    difficulty: 'Hard · 4 Keys · 5 Keepers',
    worldW: 2220,
    worldH: 1560,
    keeperSpeed: 4.80,
    treeTint: 0x6f9642,
    kioskPx: [1880, 260],
    gatePx: [1860, 780],
    nodes: [
      { id: 0, x: 220, y: 1300, r: 88 },
      { id: 1, x: 220, y: 780, r: 80 },
      { id: 2, x: 220, y: 260, r: 82 },
      { id: 3, x: 620, y: 260, r: 80 },
      { id: 4, x: 620, y: 780, r: 88 },
      { id: 5, x: 620, y: 1300, r: 82 },
      { id: 6, x: 1020, y: 1300, r: 80 },
      { id: 7, x: 1020, y: 780, r: 102 },
      { id: 8, x: 1020, y: 260, r: 82 },
      { id: 9, x: 1420, y: 260, r: 80 },
      { id: 10, x: 1420, y: 780, r: 86 },
      { id: 11, x: 1420, y: 1300, r: 80 },
      { id: 12, x: 1860, y: 780, r: 96 },
      { id: 13, x: 2060, y: 780, r: 76 },
    ],
    paths: [
      [0, 1, 220, 1040, 88],
      [1, 2, 220, 520, 88],
      [2, 3, 420, 260, 88],
      [3, 4, 620, 520, 88],
      [1, 4, 420, 780, 88],
      [0, 5, 420, 1300, 88],
      [5, 6, 820, 1300, 88],
      [6, 7, 1020, 1040, 88],
      [4, 7, 820, 780, 88],
      [3, 8, 820, 260, 88],
      [8, 9, 1220, 260, 88],
      [9, 10, 1420, 520, 88],
      [7, 10, 1220, 780, 88],
      [6, 11, 1220, 1300, 88],
      [10, 11, 1420, 1040, 88],
      [10, 12, 1640, 780, 94],
      [11, 12, 1740, 1180, 86],
      [9, 12, 1740, 380, 86],
      [12, 13, 1960, 780, 108],
    ],
    ponds: [
      { x: 820, y: 1040, rx: 95, ry: 60 },
      { x: 1920, y: 1320, rx: 95, ry: 60 },
    ],
    enclosures: [
      { species: 'lion', label: 'DUNE PRIDE', x: 420, y: 520, rx: 96, ry: 60, floorColor: 0xc9a165 },
      { species: 'giraffe', label: 'OASIS PALMS', x: 420, y: 1040, rx: 96, ry: 60, floorColor: 0xa6a85d },
      { species: 'flamingo', label: 'MIRAGE POOL', x: 820, y: 520, rx: 94, ry: 58, floorColor: 0x31a1ad },
      { species: 'panda', label: 'SHADE COURT', x: 1220, y: 520, rx: 94, ry: 58, floorColor: 0x6fa35a },
      { species: 'otter', label: 'SPRING BASIN', x: 1220, y: 1040, rx: 94, ry: 58, floorColor: 0x31a1ad },
    ],
    keyNodes: [2, 5, 8, 10],
    keeperRoutes: [
      [1, 2, 3, 4],
      [7, 4, 5, 6],
      [4, 7, 10, 9, 8],
      [8, 9, 10, 11, 6],
      [6, 11, 12, 10, 7],
    ],
    itemSpots: [
      { id: 'whoopee', x: 220, y: 780 },
      { id: 'smoke', x: 620, y: 780 },
      { id: 'berry', x: 1020, y: 1300 },
      { id: 'airhorn', x: 1420, y: 260 },
      { id: 'espresso', x: 1420, y: 1300 },
      { id: 'box', x: 1020, y: 780 },
      { id: 'duck', x: 1640, y: 780 },
    ],
    grassNodes: [1, 3, 4, 6, 7, 9, 11],
    treesPx: [
      [140, 120, 1.25],
      [820, 100, 1.2],
      [1540, 110, 1.25],
      [1640, 1440, 1.2],
      [820, 1460, 1.2],
      [140, 1460, 1.2],
    ],
  }),

  // =========================================================================
  // PARK 5: ALPINE — Terrace Switchbacks (73m x 54m · 4 Keys · 6 Keepers)
  // =========================================================================
  buildZooPark({
    id: 'alpine',
    index: 4,
    name: 'Alpine',
    subtitle: 'Terrace Switchbacks & Ice',
    difficulty: 'Hard · 4 Keys · 6 Keepers',
    worldW: 2180,
    worldH: 1620,
    keeperSpeed: 5.00,
    treeTint: 0x356854,
    kioskPx: [240, 220],
    gatePx: [1880, 360],
    nodes: [
      { id: 0, x: 240, y: 1380, r: 92 },
      { id: 1, x: 780, y: 1380, r: 84 },
      { id: 2, x: 1360, y: 1380, r: 84 },
      { id: 3, x: 1800, y: 1260, r: 84 },
      { id: 4, x: 1640, y: 860, r: 86 },
      { id: 5, x: 1100, y: 860, r: 98 },
      { id: 6, x: 560, y: 860, r: 84 },
      { id: 7, x: 320, y: 520, r: 84 },
      { id: 8, x: 780, y: 320, r: 84 },
      { id: 9, x: 1340, y: 320, r: 86 },
      { id: 10, x: 1880, y: 360, r: 96 },
      { id: 11, x: 2050, y: 360, r: 76 },
    ],
    paths: [
      [0, 1, 510, 1380, 88],
      [1, 2, 1070, 1380, 88],
      [2, 3, 1620, 1360, 86],
      [3, 4, 1790, 1040, 86],
      [4, 5, 1370, 860, 88],
      [5, 6, 830, 860, 88],
      [6, 7, 350, 700, 86],
      [7, 8, 510, 360, 88],
      [8, 9, 1060, 320, 88],
      [9, 10, 1610, 330, 94],
      [4, 10, 1820, 620, 86],
      [10, 11, 1965, 360, 108],
      [1, 5, 940, 1120, 80],
      [2, 4, 1520, 1120, 80],
      [5, 8, 930, 580, 80],
      [4, 9, 1540, 560, 80],
    ],
    ponds: [
      { x: 1960, y: 860, rx: 95, ry: 60 },
      { x: 1920, y: 1460, rx: 95, ry: 58 },
    ],
    enclosures: [
      { species: 'panda', label: 'PINE LODGE', x: 520, y: 1120, rx: 106, ry: 64, floorColor: 0x6d9973 },
      { species: 'otter', label: 'GLACIER COVE', x: 1245, y: 1130, rx: 104, ry: 60, floorColor: 0x4c97c4 },
      { species: 'giraffe', label: 'SNOW RIDGE', x: 615, y: 590, rx: 102, ry: 58, floorColor: 0x9ab09b },
      { species: 'lion', label: 'CLIFF DEN', x: 1255, y: 585, rx: 102, ry: 58, floorColor: 0xa6a088 },
      { species: 'flamingo', label: 'HOT SPRING', x: 1060, y: 125, rx: 106, ry: 54, floorColor: 0x4c97c4 },
    ],
    keyNodes: [3, 5, 7, 9],
    keeperRoutes: [
      [1, 2, 3, 4],
      [4, 5, 6, 7],
      [6, 7, 8, 5],
      [8, 9, 10, 4],
      [5, 8, 9, 1],
      [2, 4, 9, 8],
    ],
    itemSpots: [
      { id: 'balloons', x: 780, y: 1380 },
      { id: 'duck', x: 1360, y: 1380 },
      { id: 'espresso', x: 1640, y: 860 },
      { id: 'whoopee', x: 560, y: 860 },
      { id: 'smoke', x: 1100, y: 860 },
      { id: 'berry', x: 780, y: 320 },
      { id: 'airhorn', x: 1340, y: 320 },
    ],
    grassNodes: [1, 2, 4, 6, 7, 8],
    iceNodes: [1, 5, 8, 9],
    treesPx: [
      [150, 960, 1.35],
      [520, 120, 1.3],
      [1640, 120, 1.35],
      [1980, 620, 1.3],
      [1060, 1540, 1.3],
      [160, 1520, 1.25],
    ],
  }),

  // =========================================================================
  // PARK 6: TWILIGHT FINALE — Lantern Ring (73m x 54m · 5 Keys · 6 Keepers)
  // =========================================================================
  buildZooPark({
    id: 'twilight',
    index: 5,
    name: 'Twilight',
    subtitle: 'Lantern Ring · Moonlit Finale',
    difficulty: 'Finale · 5 Keys · 6 Keepers',
    worldW: 2180,
    worldH: 1620,
    keeperSpeed: 5.20,
    treeTint: 0x2a4e42,
    kioskPx: [240, 260],
    gatePx: [1900, 810],
    nodes: [
      { id: 0, x: 220, y: 810, r: 92 },
      { id: 1, x: 500, y: 810, r: 84 },
      { id: 2, x: 665, y: 415, r: 84 },
      { id: 3, x: 1060, y: 250, r: 86 },
      { id: 4, x: 1455, y: 415, r: 84 },
      { id: 5, x: 1620, y: 810, r: 88 },
      { id: 6, x: 1455, y: 1205, r: 84 },
      { id: 7, x: 1060, y: 1370, r: 86 },
      { id: 8, x: 665, y: 1205, r: 84 },
      { id: 9, x: 1060, y: 810, r: 112 },
      { id: 10, x: 1900, y: 810, r: 96 },
      { id: 11, x: 2070, y: 810, r: 76 },
    ],
    paths: [
      [0, 1, 360, 810, 94],
      [1, 2, 495, 575, 88],
      [2, 3, 825, 245, 88],
      [3, 4, 1295, 245, 88],
      [4, 5, 1625, 575, 88],
      [5, 6, 1625, 1045, 88],
      [6, 7, 1295, 1375, 88],
      [7, 8, 825, 1375, 88],
      [8, 1, 495, 1045, 88],
      [1, 9, 780, 810, 86],
      [3, 9, 1060, 530, 86],
      [5, 9, 1340, 810, 86],
      [7, 9, 1060, 1090, 86],
      [5, 10, 1760, 810, 96],
      [6, 10, 1760, 1140, 86],
      [10, 11, 1985, 810, 108],
    ],
    ponds: [
      { x: 830, y: 585, rx: 74, ry: 52 },
      { x: 1290, y: 1035, rx: 74, ry: 54 },
    ],
    enclosures: [
      { species: 'panda', label: 'LANTERN GROVE', x: 1290, y: 585, rx: 90, ry: 56, floorColor: 0x345749 },
      { species: 'otter', label: 'MOON KOI POOL', x: 830, y: 1035, rx: 90, ry: 56, floorColor: 0x1f4c6e },
      { species: 'flamingo', label: 'DUSK LAGOON', x: 1060, y: 88, rx: 106, ry: 48, floorColor: 0x1f4c6e },
      { species: 'lion', label: 'NIGHT PRIDE', x: 1060, y: 1532, rx: 106, ry: 48, floorColor: 0x59503d },
      { species: 'giraffe', label: 'STAR MEADOW', x: 1840, y: 495, rx: 98, ry: 54, floorColor: 0x495c41 },
    ],
    keyNodes: [2, 4, 6, 8, 9],
    keeperRoutes: [
      [2, 3, 4, 1],
      [3, 4, 5, 6],
      [5, 6, 7, 8],
      [7, 8, 1, 2],
      [9, 5, 4, 3, 1],
      [4, 3, 9, 7, 6],
    ],
    itemSpots: [
      { id: 'box', x: 1060, y: 250 },
      { id: 'airhorn', x: 1455, y: 415 },
      { id: 'balloons', x: 1060, y: 1370 },
      { id: 'whoopee', x: 1060, y: 810 },
      { id: 'duck', x: 665, y: 415 },
      { id: 'smoke', x: 665, y: 1205 },
      { id: 'espresso', x: 1455, y: 1205 },
    ],
    grassNodes: [1, 2, 4, 6, 8, 9],
    treesPx: [
      [220, 1400, 1.35],
      [1900, 200, 1.35],
      [1900, 1420, 1.35],
      [520, 180, 1.25],
      [520, 1440, 1.25],
      [1620, 1440, 1.25],
    ],
  }),
];

export function getLevelById(id: BiomeId): LevelDef {
  return LEVELS.find((l) => l.id === id) ?? LEVELS[0];
}
