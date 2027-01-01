import { WATER_Y, type Ground } from './Ground';
import type { Name, Spot, Tools } from './kit';
import { at, LEVEL } from './layout';
import { snowPatch } from './surface';

type Zone = 'snow' | 'stream' | 'front' | 'shore' | 'cliff' | 'woods';

/** Which part of the park this is. Each has its own trees and plants, so you can tell where you are. */
function zoneOf(ground: Ground, x: number, z: number): Zone {
  const mx = x + ground.halfX;
  const my = ground.halfZ - z;
  if (ground.enclosures[0].wall.distance(x, z, 4) < 2.6 || (mx < 6 && my > 11 && my < 32)) return 'snow';
  if (my < 10) return 'front';
  if (my < 29 && mx > 22) return 'stream';
  if (my < 53.5) return 'shore';
  return mx < 23 && my < 73 ? 'cliff' : 'woods';
}

/** Trees for each part, most common first, with what grows at their feet. */
const TREES: Record<Zone, { trees: Name[]; under: Name[] }> = {
  snow: { trees: ['spruce_snow', 'spruce_snow', 'spruce_snow_young'], under: ['spruce_snow_young', 'juniper'] },
  stream: { trees: ['birch_a', 'birch_b', 'spruce_young', 'birch_a'], under: ['fern', 'fern', 'spruce_young'] },
  front: { trees: ['spruce_wide', 'pine_upright', 'spruce_tall'], under: ['heather', 'juniper', 'heather'] },
  shore: { trees: ['pine_bent', 'pine_bent', 'pine_upright'], under: ['juniper', 'heather'] },
  cliff: { trees: ['pine_bent', 'spruce_young', 'pine_bent'], under: ['juniper', 'heather', 'cotton_grass'] },
  woods: { trees: ['spruce_tall', 'spruce_wide', 'spruce_tall', 'birch_b'], under: ['spruce_young', 'fern', 'juniper'] },
};
/** Flowers and grasses that come up in drifts: [which, how often]. */
const DRIFTS: Record<Zone, [Name, number][]> = {
  snow: [['cotton_grass', 0.035], ['arctic_poppy', 0.03]],
  stream: [['fern', 0.05], ['arctic_poppy', 0.02]],
  front: [['heather', 0.085], ['arctic_poppy', 0.03]],
  shore: [['thrift', 0.1], ['marram', 0.12]],
  cliff: [['heather', 0.06], ['cotton_grass', 0.05], ['thrift', 0.03]],
  woods: [['fern', 0.06], ['cotton_grass', 0.03], ['arctic_poppy', 0.025]],
};
const WIND: Partial<Record<Name, number>> = {
  grass: 0.14, marram: 0.16, thrift: 0.08, arctic_poppy: 0.1, cotton_grass: 0.14, fern: 0.06, reeds: 0.09, heather: 0.03, juniper: 0.02,
  birch_a: 0.025, birch_b: 0.025, pine_bent: 0.014, pine_upright: 0.012, spruce_tall: 0.012, spruce_wide: 0.012, spruce_young: 0.02, spruce_snow: 0.01, spruce_snow_young: 0.015,
};

/** Plants the whole park. `extra` are spots already chosen elsewhere, such as on the lighthouse rock and the cliff. */
export function buildLandscape(ground: Ground, { many, random, light }: Tools, extra: [Name, Spot][]): void {
  const beds = new Map<Name, Spot[]>();
  const plant = (n: Name, s: Spot) => void (beds.get(n) ?? beds.set(n, []).get(n)!).push(s);
  for (const [n, s] of extra) plant(n, s);

  const noise = (x: number, z: number) => Math.sin(x * 0.9 + Math.sin(z * 0.7) * 1.3) * Math.sin(z * 1.1 + Math.sin(x * 0.5) * 1.7);
  const pathGap = (x: number, z: number) => {
    let d = Math.min(Math.hypot(x - at(LEVEL.square).x, z - at(LEVEL.square).z) - LEVEL.square[2], ground.penGate.path.distance(x, z, 2) - ground.penGate.w / 2);
    for (const p of ground.paths) d = Math.min(d, p.line.distance(x, z, 3) - p.w / 2);
    for (const s of LEVEL.spots) d = Math.min(d, Math.hypot(x - at(s).x, z - at(s).z) - s[2]);
    return d;
  };
  const inBuilding = (x: number, z: number, by: number) => ground.boxes.some((b) => x > b.minX - by && x < b.maxX + by && z > b.minZ - by && z < b.maxZ + by);
  const free = (x: number, z: number, room: number) =>
    pathGap(x, z) > room && ground.enclosures.every((e) => e.wall.distance(x, z, 2) > room + 0.3) && !inBuilding(x, z, room) && Math.abs(x) < ground.halfX - 0.4 - room && Math.abs(z) < ground.halfZ - 0.4 - room && !ground.climbs.some((c) => c.rock.contains(x, z));

  // --- Trees, each with a little group of plants round it ---
  LEVEL.trees.forEach((tree, i) => {
    const p = at(tree);
    const { trees, under } = TREES[zoneOf(ground, p.x, p.z)];
    plant(trees[Math.floor(random() * trees.length)], { x: p.x, y: -0.04, z: p.z, turn: zoneOf(ground, p.x, p.z) === 'shore' ? (random() - 0.5) * 0.9 : random() * 6.28, size: 0.66 + tree[2] * 0.32 });
    const from = random() * 6.28;
    for (let k = 0; k < (light ? 2 : 4); k++) {
      const a = from + k * 1.25 + random() * 0.5;
      const far = 0.72 + random() * 0.45;
      const q = { x: p.x + Math.cos(a) * far, z: p.z + Math.sin(a) * far };
      if (free(q.x, q.z, 0.18)) plant(under[(i + k) % under.length], { ...q, y: -0.03, turn: random() * 6.28, size: 0.55 + random() * 0.4 });
    }
  });
  LEVEL.boulders.forEach((b, i) => {
    const p = at(b);
    plant(i % 2 ? 'moss_rock_b' : 'moss_rock_a', { x: p.x, y: 0, z: p.z, turn: random() * 6.28, size: b[2] * 1.05 });
    for (let k = 0; k < 3; k++) {
      const a = random() * 6.28;
      const q = { x: p.x + Math.cos(a) * b[2] * 1.35, z: p.z + Math.sin(a) * b[2] * 1.35 };
      if (free(q.x, q.z, 0.1)) plant(k ? 'grass' : DRIFTS[zoneOf(ground, p.x, p.z)][0][0], { ...q, y: -0.02, turn: a, size: 0.8 + random() * 0.4 });
    }
  });
  // Washed up on the beaches
  for (const [x, y, turn] of [[13.9, 33.9, 0.4], [38.9, 34.2, -0.3], [11.8, 46.9, 2.9], [34.6, 46.9, 0.2]]) plant('driftwood', { ...at([x, y]), y: ground.landHeight(at([x, y]).x, at([x, y]).z) - 0.02, turn, size: 0.85 });

  // --- Ground cover ---
  const tries = (light ? 2.6 : 5.4) * LEVEL.size[0] * LEVEL.size[1];
  for (let i = 0; i < tries; i++) {
    const x = (random() - 0.5) * (LEVEL.size[0] - 1);
    const z = (random() - 0.5) * (LEVEL.size[1] - 1);
    const pick = random();
    const y = ground.landHeight(x, z);
    const pen = ground.enclosures.find((e) => e.wall.contains(x, z));
    const shore = ground.harbour.depth(x, z, 5);
    const spot: Spot = { x, y: y - 0.01, z, turn: random() * 6.28, size: 0.8 + random() * 0.6 };
    // The otters' home is planted in otterHome.ts.
    if (y < WATER_Y + 0.1 || pen?.land === 'snow' || pen?.land === 'grass' || ground.docks.some((d) => x > d.minX - 0.3 && x < d.maxX + 0.3 && z > d.minZ - 0.3 && z < d.maxZ + 0.3)) continue;
    if (pen) {
      if (pick < 0.008) plant('starfish', spot);
      else if (pick < 0.03) plant('shell', spot);
      else if (pick < 0.2) plant('rock_c', { ...spot, size: 0.05 + random() ** 3 * 0.24 });
      continue;
    }
    if (shore > -0.95) {
      if (shore > -0.45 && pick > 0.35) continue;
      if (pick < 0.02) plant('starfish', { ...spot, y: y + 0.005 });
      else if (pick < 0.06) plant('shell', { ...spot, y: y + 0.005, size: 1 + random() * 0.5 });
      else if (pick < 0.11) plant('rock_c', { ...spot, size: 0.06 + random() * 0.1 });
      else if (pick < 0.3 && shore < -0.3 && noise(x * 1.4, z * 1.4) > 0) plant('marram', spot);
      continue;
    }
    const gap = pathGap(x, z);
    if (gap < 0.12 || ground.climbs.some((c) => c.rock.contains(x, z)) || inBuilding(x, z, 0.1)) continue;
    const wall = Math.min(...ground.enclosures.map((e) => e.wall.distance(x, z, 1)));
    if (wall < 0.3) continue;
    const white = snowPatch(ground, x, z) > 0;
    if (white && pick > 0.16) continue;
    const thick = noise(x, z);
    // Thicker in patches, beside paths and against walls; open lawn in between.
    if (pick < 0.3 + 0.35 * Number(thick > 0.1) + 0.3 * Number(gap < 0.45 || wall < 0.6)) plant('grass', spot);
    // Each kind of flower keeps to its own drifts.
    if (white || gap < 0.25) continue;
    DRIFTS[zoneOf(ground, x, z)].forEach(([n, often], k) => {
      const here = noise(x * 0.8 + k * 9 + 3, z * 0.8 - k * 5);
      if (here > 0.4 && random() < often * (gap < 1.3 ? 3 : 1.5)) plant(n, { ...spot, size: 0.75 + random() * 0.5 });
    });
  }
  const noShadow = new Set<Name>(['grass', 'arctic_poppy', 'starfish', 'shell', 'cotton_grass', 'heather', ...(light ? (['thrift', 'fern'] as const) : [])]);
  for (const [n, spots] of beds) many(n, spots, WIND[n] ?? 0, !noShadow.has(n));
}
