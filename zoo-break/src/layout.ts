export interface Vec2 {
  x: number;
  z: number;
}

export interface PathSegment {
  a: Vec2;
  ctrl: Vec2;
  b: Vec2;
  halfWidth: number;
}

export interface GrassPatch {
  id: string;
  center: Vec2;
  lobes: { x: number; z: number; rx: number; rz: number }[];
}

export interface FenceRun {
  points: Vec2[];
}

export interface TreeSpot {
  x: number;
  z: number;
  scale: number;
  tint: number;
}

export interface ShrubSpot {
  x: number;
  z: number;
  scale: number;
  kind: 'fern' | 'bush' | 'flowers';
}

export interface EnclosureDef {
  name: string;
  species: 'giraffe';
  x: number;
  z: number;
  rx: number;
  rz: number;
}

export const WORLD = {
  width: 76,
  depth: 56,
  halfW: 38,
  halfD: 28,
};

export const SPAWN: Vec2 = { x: -5.8, z: 1.55 };
export const KEY_POS: Vec2 = { x: 1.85, z: -1.75 };
export const ITEM_SPOT: Vec2 = { x: -2.45, z: 1.05 };
export const GATE_POS: Vec2 = { x: 6.1, z: -0.25 };
export const FREEDOM_X = 7.1;

export const ENCLOSURE: EnclosureDef = {
  name: 'Giraffe Meadow',
  species: 'giraffe',
  x: -3.75,
  z: 3.72,
  rx: 1.7,
  rz: 1.02,
};

export const LAMPS: Vec2[] = [
  { x: -4.65, z: 0.45 },
  { x: -0.55, z: -2.75 },
  { x: 2.95, z: -2.35 },
  { x: 4.95, z: 0.95 },
];

export const POND = {
  x: 1.35,
  z: 2.55,
  rx: 1.85,
  rz: 1.25,
  rocks: [
    { x: -0.15, z: 1.85, r: 0.42 },
    { x: -0.45, z: 2.3, r: 0.28 },
    { x: 2.95, z: 2.15, r: 0.46 },
    { x: 2.65, z: 3.15, r: 0.34 },
    { x: 0.35, z: 3.45, r: 0.3 },
  ],
  lilies: [
    { x: 0.85, z: 2.45, r: 0.28, bloom: true },
    { x: 1.78, z: 2.75, r: 0.24, bloom: false },
    { x: 1.4, z: 2.05, r: 0.2, bloom: false },
  ],
};

// Curved cobblestone courtyard walkways (world XZ coordinates)
export const PATHS: PathSegment[] = [
  { a: { x: -6.4, z: 1.7 }, ctrl: { x: -1.8, z: 0.9 }, b: { x: 1.6, z: 0.25 }, halfWidth: 1.05 },
  { a: { x: 1.6, z: 0.25 }, ctrl: { x: 4.1, z: -0.15 }, b: { x: 6.5, z: -0.25 }, halfWidth: 1.05 },
  { a: { x: -4.4, z: 1.15 }, ctrl: { x: -3.2, z: -1.4 }, b: { x: -0.6, z: -1.9 }, halfWidth: 0.86 },
  { a: { x: -0.6, z: -1.9 }, ctrl: { x: 2.5, z: -2.05 }, b: { x: 4.2, z: -0.2 }, halfWidth: 0.86 },
  { a: { x: -0.6, z: -1.9 }, ctrl: { x: 0.6, z: -0.8 }, b: { x: 1.6, z: 0.25 }, halfWidth: 0.8 },
  { a: { x: 6.3, z: -0.25 }, ctrl: { x: 7.4, z: -0.35 }, b: { x: 8.6, z: -0.55 }, halfWidth: 1.0 },
];

// Organic tall-grass alcoves tucked cleanly on the walkable side of fences & pond edges
export const GRASS_PATCHES: GrassPatch[] = [
  {
    id: 'bend-alcove',
    center: { x: -1.45, z: 0.15 },
    lobes: [
      { x: -1.95, z: 0.2, rx: 0.88, rz: 0.56 },
      { x: -1.25, z: 0.05, rx: 0.82, rz: 0.56 },
      { x: -0.78, z: 0.28, rx: 0.68, rz: 0.48 },
    ],
  },
  {
    id: 'pond-reeds',
    center: { x: 3.1, z: 0.92 },
    lobes: [
      { x: 2.65, z: 0.88, rx: 0.76, rz: 0.54 },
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
];

// Solid blocking wooden two-rail fences (block movement, pathfinding, line-of-sight & net captures!)
export const FENCES: FenceRun[] = [
  // Central fern planter divider between upper & lower paths
  {
    points: [
      { x: -2.75, z: -0.62 },
      { x: -1.85, z: -1.16 },
      { x: -0.55, z: -1.06 },
      { x: 0.15, z: -0.58 },
    ],
  },
  // Lower path guardrail separating path from Giraffe Meadow & pond
  {
    points: [
      { x: -6.2, z: 2.72 },
      { x: -3.9, z: 2.45 },
      { x: -1.35, z: 2.2 },
    ],
  },
  // East pond edge fence connecting toward exit wall
  {
    points: [
      { x: 3.2, z: 2.35 },
      { x: 4.7, z: 1.7 },
      { x: 6.05, z: 1.25 },
    ],
  },
  // Upper-left enclosure railing near kiosk
  {
    points: [
      { x: -6.2, z: 0.25 },
      { x: -5.4, z: -1.2 },
      { x: -4.7, z: -2.2 },
    ],
  },
];

export const KIOSK_POS: Vec2 = { x: -3.55, z: -3.25 };
export const BARRELS: Vec2[] = [
  { x: -4.85, z: -3.0 },
  { x: -5.25, z: -2.55 },
];

export const KEEPER_ROUTE: Vec2[] = [
  { x: 4.55, z: -0.25 },
  { x: 2.25, z: -0.05 },
  { x: 0.72, z: -0.45 },
  { x: 0.6, z: -1.75 },
  { x: 2.85, z: -1.6 },
  { x: 4.35, z: -0.45 },
];

export const TREES: TreeSpot[] = [
  { x: -6.6, z: -2.6, scale: 1.12, tint: 0x4b7f36 },
  { x: -5.9, z: -4.1, scale: 1.0, tint: 0x5c8f3b },
  { x: -1.8, z: -4.15, scale: 1.18, tint: 0x4e8234 },
  { x: 1.1, z: -4.25, scale: 1.02, tint: 0x5e913e },
  { x: 4.2, z: -3.8, scale: 1.15, tint: 0x4a7b32 },
  { x: 7.4, z: -3.1, scale: 0.96, tint: 0x629642 },
  { x: 7.2, z: 2.85, scale: 0.92, tint: 0x588a3a },
  { x: -6.8, z: 3.9, scale: 0.9, tint: 0x4c7e35 },
];

export const SHRUBS: ShrubSpot[] = [
  { x: -1.55, z: -0.78, scale: 0.88, kind: 'fern' },
  { x: -0.9, z: -0.75, scale: 0.76, kind: 'bush' },
  { x: -2.1, z: -0.74, scale: 0.66, kind: 'flowers' },
  { x: -2.35, z: -3.15, scale: 0.75, kind: 'flowers' },
  { x: 4.85, z: 2.45, scale: 1.05, kind: 'fern' },
  { x: 5.35, z: 2.0, scale: 0.72, kind: 'flowers' },
  { x: 5.15, z: -2.6, scale: 0.95, kind: 'fern' },
  { x: 3.5, z: -3.05, scale: 0.82, kind: 'bush' },
  { x: -0.4, z: -3.2, scale: 0.88, kind: 'fern' },
];

export function quadPoint(seg: PathSegment, t: number): Vec2 {
  const mt = 1 - t;
  return {
    x: mt * mt * seg.a.x + 2 * mt * t * seg.ctrl.x + t * t * seg.b.x,
    z: mt * mt * seg.a.z + 2 * mt * t * seg.ctrl.z + t * t * seg.b.z,
  };
}

export function distToSegment(x: number, z: number, seg: PathSegment): number {
  let minD = Infinity;
  const steps = 18;
  for (let i = 0; i <= steps; i++) {
    const p = quadPoint(seg, i / steps);
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < minD) minD = d;
  }
  return minD;
}

export function distToLineSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

function ccw(ax: number, az: number, bx: number, bz: number, cx: number, cz: number): number {
  return (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
}

export function segmentsIntersect(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  dx: number,
  dz: number
): boolean {
  const d1 = ccw(ax, az, bx, bz, cx, cz);
  const d2 = ccw(ax, az, bx, bz, dx, dz);
  const d3 = ccw(cx, cz, dx, dz, ax, az);
  const d4 = ccw(cx, cz, dx, dz, bx, bz);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

import type { LevelDef } from './levels/LevelCatalog';

let activeLevel: LevelDef | null = null;

export function setActiveLevel(level: LevelDef): void {
  activeLevel = level;
}

export function isNearFence(x: number, z: number, clearance = 0.34): boolean {
  const fences = activeLevel ? activeLevel.fences : FENCES;
  for (const run of fences) {
    for (let i = 0; i < run.points.length - 1; i++) {
      const a = run.points[i];
      const b = run.points[i + 1];
      if (distToLineSegment(x, z, a.x, a.z, b.x, b.z) < clearance) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Returns true if there is an unobstructed line of sight between (x1, z1) and (x2, z2),
 * blocked by solid fences, the keeper kiosk, fenced animal enclosures, and active smoke clouds.
 */
export function hasLineOfSight(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  smokeClouds?: { x: number; z: number; r: number }[]
): boolean {
  const fences = activeLevel ? activeLevel.fences : FENCES;
  for (const run of fences) {
    for (let i = 0; i < run.points.length - 1; i++) {
      const a = run.points[i];
      const b = run.points[i + 1];
      if (segmentsIntersect(x1, z1, x2, z2, a.x, a.z, b.x, b.z)) {
        return false;
      }
    }
  }
  const kiosk = activeLevel ? activeLevel.kioskPos : KIOSK_POS;
  if (distToLineSegment(kiosk.x, kiosk.z, x1, z1, x2, z2) < 1.05) return false;
  if (activeLevel) {
    for (const enc of activeLevel.enclosures) {
      if (distToLineSegment(enc.x, enc.z, x1, z1, x2, z2) < Math.min(enc.rx, enc.rz) * 0.95) return false;
    }
  } else {
    if (distToLineSegment(ENCLOSURE.x, ENCLOSURE.z, x1, z1, x2, z2) < 1.05) return false;
  }
  if (smokeClouds && smokeClouds.length > 0) {
    for (const cloud of smokeClouds) {
      if (distToLineSegment(cloud.x, cloud.z, x1, z1, x2, z2) < cloud.r) return false;
    }
  }
  return true;
}

export function isPointInPond(x: number, z: number, pad = 0): boolean {
  if (activeLevel) {
    for (const pond of activeLevel.ponds) {
      const nx = (x - pond.x) / (pond.rx + pad);
      const nz = (z - pond.z) / (pond.rz + pad);
      if (nx * nx + nz * nz < 1) return true;
    }
    return false;
  }
  const nx = (x - POND.x) / (POND.rx + pad);
  const nz = (z - POND.z) / (POND.rz + pad);
  return nx * nx + nz * nz < 1;
}

export function isPointInEnclosure(x: number, z: number, pad = 0.25): boolean {
  if (activeLevel) {
    for (const enc of activeLevel.enclosures) {
      const nx = (x - enc.x) / (enc.rx + pad);
      const nz = (z - enc.z) / (enc.rz + pad);
      if (nx * nx + nz * nz < 1) return true;
    }
    return false;
  }
  const nx = (x - ENCLOSURE.x) / (ENCLOSURE.rx + pad);
  const nz = (z - ENCLOSURE.z) / (ENCLOSURE.rz + pad);
  return nx * nx + nz * nz < 1;
}

export function isPointInIce(x: number, z: number): boolean {
  if (!activeLevel?.iceZones) return false;
  for (const zne of activeLevel.iceZones) {
    const nx = (x - zne.x) / zne.rx;
    const nz = (z - zne.z) / zne.rz;
    if (nx * nx + nz * nz <= 1.0) return true;
  }
  return false;
}

export function isPointInTallGrass(x: number, z: number): GrassPatch | null {
  const patches = activeLevel ? activeLevel.grassPatches : GRASS_PATCHES;
  for (const patch of patches) {
    for (const lobe of patch.lobes) {
      const nx = (x - lobe.x) / lobe.rx;
      const nz = (z - lobe.z) / lobe.rz;
      if (nx * nx + nz * nz <= 1.0) return patch;
    }
  }
  return null;
}

export function isWalkable(x: number, z: number, gateOpen: boolean, floating = false): boolean {
  const gate = activeLevel ? activeLevel.gatePos : GATE_POS;
  if (x < -WORLD.halfW + 0.55 || z < -WORLD.halfD + 0.8 || z > WORLD.halfD - 0.65) return false;
  if (!gateOpen && x > gate.x - 0.35) return false;
  if (gateOpen && x > WORLD.halfW - 0.25) return false;
  if (gateOpen && x > gate.x - 0.35 && Math.abs(z - gate.z) > 1.15) return false;

  // Balloons item lets the player float smoothly over fences, ponds & enclosures!
  if (floating) return true;

  const kiosk = activeLevel ? activeLevel.kioskPos : KIOSK_POS;
  if (isPointInPond(x, z, 0.26)) return false;
  if (isPointInEnclosure(x, z, 0.26)) return false;
  if (Math.hypot(x - kiosk.x, z - kiosk.z) < 1.1) return false;
  if (isNearFence(x, z, 0.32)) return false;

  // Strictly walkable on the cobblestone path network + circular plazas + spawn/key pads
  // (tall grass patches never let players clip off-path into the meadow!)
  const paths = activeLevel ? activeLevel.paths : PATHS;
  for (const seg of paths) {
    if (distToSegment(x, z, seg) <= seg.halfWidth + 0.14) return true;
  }
  if (activeLevel?.plazas) {
    for (const pl of activeLevel.plazas) {
      if (Math.hypot(x - pl.x, z - pl.z) <= pl.r + 0.14) return true;
    }
  }

  const spawn = activeLevel ? activeLevel.spawn : SPAWN;
  if (Math.hypot(x - spawn.x, z - spawn.z) < 1.35) return true;

  const keys = activeLevel ? activeLevel.keys : [KEY_POS];
  for (const k of keys) {
    if (Math.hypot(x - k.x, z - k.z) < 1.05) return true;
  }

  return false;
}

export function normalizeAngleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function detectMobileTouch(): boolean {
  return (
    window.matchMedia('(pointer: coarse)').matches ||
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0
  );
}
