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

export const WORLD = {
  width: 16,
  depth: 10.5,
  halfW: 8,
  halfD: 5.25,
};

export const SPAWN: Vec2 = { x: -5.8, z: 1.55 };
export const KEY_POS: Vec2 = { x: 1.85, z: -1.75 };
export const GATE_POS: Vec2 = { x: 6.1, z: -0.25 };
export const FREEDOM_X = 7.1;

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
  // Main lower entrance curving around the pond to the gate
  { a: { x: -6.4, z: 1.7 }, ctrl: { x: -1.8, z: 0.9 }, b: { x: 1.6, z: 0.25 }, halfWidth: 1.05 },
  { a: { x: 1.6, z: 0.25 }, ctrl: { x: 4.1, z: -0.15 }, b: { x: 6.5, z: -0.25 }, halfWidth: 1.05 },
  // Upper stealth loop curving past the kiosk & golden key
  { a: { x: -4.4, z: 1.15 }, ctrl: { x: -3.2, z: -1.4 }, b: { x: -0.6, z: -1.9 }, halfWidth: 0.86 },
  { a: { x: -0.6, z: -1.9 }, ctrl: { x: 2.5, z: -2.05 }, b: { x: 4.2, z: -0.2 }, halfWidth: 0.86 },
  // Cross-connector between lower bend and key plaza
  { a: { x: -0.6, z: -1.9 }, ctrl: { x: 0.6, z: -0.8 }, b: { x: 1.6, z: 0.25 }, halfWidth: 0.8 },
  // Freedom road beyond exit gate
  { a: { x: 6.3, z: -0.25 }, ctrl: { x: 7.4, z: -0.35 }, b: { x: 8.6, z: -0.55 }, halfWidth: 1.0 },
];

// Organic tall-grass alcoves tucked along fence & pond edges (never flat circles on plazas!)
export const GRASS_PATCHES: GrassPatch[] = [
  {
    id: 'bend-alcove',
    center: { x: -1.65, z: -0.05 },
    lobes: [
      { x: -2.15, z: 0.05, rx: 0.95, rz: 0.68 },
      { x: -1.45, z: -0.22, rx: 0.85, rz: 0.65 },
      { x: -0.95, z: 0.15, rx: 0.72, rz: 0.56 },
    ],
  },
  {
    id: 'pond-reeds',
    center: { x: 3.1, z: 0.95 },
    lobes: [
      { x: 2.65, z: 0.92, rx: 0.78, rz: 0.58 },
      { x: 3.35, z: 0.85, rx: 0.78, rz: 0.6 },
      { x: 3.7, z: 1.25, rx: 0.62, rz: 0.5 },
    ],
  },
  {
    id: 'west-hedge',
    center: { x: -4.2, z: -0.85 },
    lobes: [
      { x: -4.45, z: -0.55, rx: 0.7, rz: 0.52 },
      { x: -3.95, z: -1.05, rx: 0.68, rz: 0.5 },
    ],
  },
];

// Rustic two-rail wooden fence runs framing garden beds & pond
export const FENCES: FenceRun[] = [
  // Central fern bed inside the curved loop
  {
    points: [
      { x: -2.75, z: -0.5 },
      { x: -1.85, z: -1.08 },
      { x: -0.5, z: -1.0 },
      { x: 0.25, z: -0.45 },
    ],
  },
  // Lower pond edge guardrail
  {
    points: [
      { x: -6.2, z: 3.1 },
      { x: -3.9, z: 2.85 },
      { x: -1.35, z: 2.35 },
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
  { x: 0.65, z: -0.45 },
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
  { x: -1.55, z: -0.68, scale: 0.9, kind: 'fern' },
  { x: -0.85, z: -0.65, scale: 0.78, kind: 'bush' },
  { x: -2.15, z: -0.62, scale: 0.68, kind: 'flowers' },
  { x: -2.35, z: -3.15, scale: 0.75, kind: 'flowers' },
  { x: -4.2, z: 3.35, scale: 0.95, kind: 'fern' },
  { x: -2.4, z: 3.2, scale: 0.85, kind: 'bush' },
  { x: 4.85, z: 2.45, scale: 1.05, kind: 'fern' },
  { x: 5.35, z: 2.0, scale: 0.72, kind: 'flowers' },
  { x: 5.15, z: -2.6, scale: 0.95, kind: 'fern' },
  { x: 3.5, z: -3.05, scale: 0.82, kind: 'bush' },
  { x: -0.4, z: -3.2, scale: 0.88, kind: 'fern' },
  { x: -5.4, z: 3.65, scale: 0.76, kind: 'flowers' },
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

export function isPointInPond(x: number, z: number, pad = 0): boolean {
  const nx = (x - POND.x) / (POND.rx + pad);
  const nz = (z - POND.z) / (POND.rz + pad);
  return nx * nx + nz * nz < 1;
}

export function isPointInTallGrass(x: number, z: number): GrassPatch | null {
  for (const patch of GRASS_PATCHES) {
    for (const lobe of patch.lobes) {
      const nx = (x - lobe.x) / lobe.rx;
      const nz = (z - lobe.z) / lobe.rz;
      if (nx * nx + nz * nz <= 1.0) return patch;
    }
  }
  return null;
}

export function isWalkable(x: number, z: number, gateOpen: boolean): boolean {
  if (x < -WORLD.halfW + 0.55 || z < -WORLD.halfD + 0.8 || z > WORLD.halfD - 0.65) return false;
  if (!gateOpen && x > GATE_POS.x - 0.35) return false;
  if (gateOpen && x > WORLD.halfW - 0.25) return false;
  if (gateOpen && x > GATE_POS.x - 0.35 && Math.abs(z - GATE_POS.z) > 0.95) return false;
  if (isPointInPond(x, z, 0.28)) return false;

  // Keep player out of the keeper kiosk footprint
  if (Math.hypot(x - KIOSK_POS.x, z - KIOSK_POS.z) < 1.15) return false;

  // Allow walking on any curved cobblestone path OR sneaking into adjacent tall-grass alcoves
  for (const seg of PATHS) {
    if (distToSegment(x, z, seg) <= seg.halfWidth + 0.12) return true;
  }
  if (isPointInTallGrass(x, z)) return true;

  // Small clearing beside kiosk & spawn
  if (Math.hypot(x - SPAWN.x, z - SPAWN.z) < 1.35) return true;
  if (Math.hypot(x - KEY_POS.x, z - KEY_POS.z) < 1.05) return true;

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
