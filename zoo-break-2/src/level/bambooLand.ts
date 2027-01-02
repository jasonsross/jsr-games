import type { BambooTools, Plant } from './bambooKit';
import { WATER_Y, type Ground } from './Ground';
import type { Spot } from './kit';
import { at, LEVEL } from './layout';

type Zone = 'court' | 'grove' | 'fruit' | 'forest' | 'front';

/** Which part of the park this is, at map x and y. Each has its own trees and plants, so you can tell where you are. */
function zoneOf(mx: number, my: number): Zone {
  if (my < 9) return 'front';
  if (my > 32.5) return 'forest';
  if (mx < 9) return 'grove';
  return mx > 28.5 ? 'fruit' : 'court';
}

/** How tall each is, in metres, so that none is planted where it would hide a path behind it. */
const TALL = { bamboo_tall: 4.9, bamboo_old: 4.2, bamboo_gold: 3.9, fig_tree: 4, bamboo_slim: 2.5, maple_a: 2.5, maple_b: 2.5, banana_plant: 2.2, tree_fern: 2, bamboo_young: 1.2 } as const;
type Tree = keyof typeof TALL;
/** Trees for each part, in the order they take turns, with what grows at their feet. */
const ZONES: Record<Zone, { trees: Tree[]; under: Plant[]; drifts: [Plant, number][] }> = {
  // Golden bamboo and red maples, to go with the pagoda
  court: { trees: ['maple_a', 'bamboo_gold', 'maple_b', 'bamboo_slim'], under: ['azalea_pink', 'fern', 'azalea_white', 'fern'], drifts: [['azalea_pink', 0.03], ['orchid', 0.03], ['azalea_white', 0.018]] },
  // Nothing but bamboo, old and young
  grove: { trees: ['bamboo_tall', 'bamboo_old', 'bamboo_tall', 'bamboo_slim'], under: ['bamboo_young', 'bamboo_shoots', 'fern', 'bamboo_young'], drifts: [['fern', 0.05], ['bamboo_shoots', 0.014], ['orchid', 0.03]] },
  // Warm and wet: bananas, figs, tree ferns, and red torch ginger
  fruit: { trees: ['banana_plant', 'fig_tree', 'tree_fern', 'banana_plant'], under: ['taro', 'ginger', 'taro', 'fern'], drifts: [['taro', 0.035], ['ginger', 0.009], ['orchid', 0.02]] },
  // Deep forest, for the last stretch
  forest: { trees: ['bamboo_old', 'maple_b', 'bamboo_tall', 'tree_fern', 'fig_tree'], under: ['fern', 'azalea_white', 'taro', 'fern'], drifts: [['fern', 0.06], ['azalea_white', 0.02], ['orchid', 0.03], ['azalea_pink', 0.014]] },
  front: { trees: ['bamboo_slim', 'tree_fern', 'maple_a', 'bamboo_slim'], under: ['azalea_pink', 'taro', 'fern', 'azalea_pink'], drifts: [['orchid', 0.035], ['azalea_pink', 0.026], ['taro', 0.016]] },
};
const WIND: Partial<Record<Plant, number>> = {
  bamboo_tall: 0.035, bamboo_old: 0.03, bamboo_gold: 0.035, bamboo_slim: 0.045, bamboo_young: 0.07, fig_tree: 0.012, maple_a: 0.022, maple_b: 0.022, banana_plant: 0.03, tree_fern: 0.035,
  taro: 0.05, ginger: 0.05, azalea_pink: 0.02, azalea_white: 0.02, orchid: 0.1, grass: 0.13, fern: 0.06,
};
/** Inside the enclosures, where nobody walks but the animals: [map x, map y, size, which]. */
const PENS: [number, number, number, Plant][] = [
  // Pandas: bamboo to eat in every corner, lotus on their pool
  [10.3, 29.5, 0.9, 'bamboo_gold'], [9.4, 24, 0.9, 'bamboo_slim'], [10.9, 21.3, 0.95, 'bamboo_shoots'], [11.6, 21, 1, 'bamboo_young'], [15.7, 30.6, 0.9, 'bamboo_slim'], [14.7, 30.5, 1.1, 'bamboo_young'], [21.2, 30.1, 1, 'azalea_pink'], [22.6, 29.9, 1, 'taro'],
  [25.6, 29, 1, 'bamboo_young'], [26.9, 27.2, 0.9, 'bamboo_slim'], [27, 23.2, 1, 'bamboo_slim'], [25.7, 21.1, 1.1, 'bamboo_young'], [21.6, 20.8, 1, 'azalea_pink'], [16.1, 20.9, 1, 'azalea_white'], [12.4, 30.1, 1, 'azalea_white'], [23.7, 21.6, 0.9, 'azalea_white'], [9.9, 25.9, 1, 'bamboo_shoots'], [20.4, 28.9, 1, 'bamboo_shoots'], [20.1, 25, 0.9, 'taro'], [25.9, 25.6, 0.85, 'taro'], [20.7, 23.2, 1, 'fern'], [21.2, 27.7, 1.2, 'fern'],
  // Red pandas: mossy and full of ferns
  [1.9, 35.3, 0.85, 'bamboo_slim'], [1.9, 36, 1, 'fern'], [4.9, 40, 0.8, 'bamboo_slim'], [5.9, 40.5, 1, 'bamboo_young'], [4.7, 36.1, 1.1, 'fern'], [3.1, 31.4, 1, 'fern'], [2.4, 30.4, 0.8, 'azalea_pink'], [7.9, 39.8, 0.8, 'azalea_pink'], [3.3, 39, 1.1, 'fern'],
  // Peacocks: a flower garden
  [28.6, 17.5, 1, 'azalea_white'], [23.7, 13.9, 0.8, 'azalea_pink'], [25.8, 17.5, 1, 'azalea_pink'], [23.3, 15.7, 1, 'orchid'], [27, 17.7, 1, 'orchid'], [28.9, 16.2, 1, 'orchid'], [24.9, 17.4, 0.9, 'ginger'],
  // Rhinos: big wet leaves round the wallow
  [23.1, 2.5, 1.2, 'taro'], [29.7, 2.1, 1.1, 'taro'], [30.5, 2.2, 1, 'fern'], [24.4, 5.1, 0.9, 'taro'], [33.5, 2.9, 0.9, 'banana_plant'], [23.3, 5.2, 0.85, 'banana_plant'], [30.3, 5.9, 0.8, 'fern'], [27.2, 5.95, 0.8, 'fern'],
  // The monkey's home
  [2.9, 5.5, 0.85, 'banana_plant'], [2.7, 3.1, 0.9, 'taro'], [9.7, 3.5, 1, 'azalea_pink'], [9.8, 5.1, 0.8, 'taro'], [4.3, 5.9, 1, 'ginger'],
];

/** Plants the whole park. */
export function plantBamboo(ground: Ground, { many, random }: BambooTools): void {
  const beds = new Map<Plant, Spot[]>();
  const plant = (n: Plant, s: Spot) => void (beds.get(n) ?? beds.set(n, []).get(n)!).push(s);
  const noise = (x: number, z: number) => Math.sin(x * 0.9 + Math.sin(z * 0.7) * 1.3) * Math.sin(z * 1.1 + Math.sin(x * 0.5) * 1.7);
  const court = { ...at(LEVEL.square!), r: LEVEL.square![2] };
  const spots = LEVEL.spots.map((s) => ({ ...at(s), r: s[2] }));
  const gate = ground.startGate!;
  const pathGap = (x: number, z: number) => Math.min(
    Math.hypot(x - court.x, z - court.z) - court.r, Math.hypot(x - gate.x, z - gate.z) - 1.5,
    ...ground.paths.map((p) => p.line.distance(x, z, 3) - p.w / 2), ...spots.map((s) => Math.hypot(x - s.x, z - s.z) - s.r), ...ground.climbs.map((c) => Math.hypot(x - c.foot.x, z - c.foot.z) - 1.2),
  );
  const onRock = (x: number, z: number, by = 0) => ground.climbs.some((c) => c.rock.contains(x, z) || (by > 0 && c.rock.distance(x, z, by + 0.1) < by));
  const solid = (x: number, z: number, by: number) => ground.boxes.some((b) => x > b.minX - by && x < b.maxX + by && z > b.minZ - by && z < b.maxZ + by) || ground.rounds.some((r) => !r.tall && Math.hypot(x - r.x, z - r.z) < r.r + by);
  const free = (x: number, z: number, room: number) =>
    pathGap(x, z) > room && ground.enclosures.every((e) => e.wall.distance(x, z, 2) > room + 0.3) && !solid(x, z, room) && !onRock(x, z, room) && Math.abs(x) < ground.halfX - 0.3 - room && Math.abs(z) < ground.halfZ - 0.3 - room;
  /** How far north of here the first path or climbable rock is: a plant taller than this over 1.25 would hide it. */
  const clear = (x: number, z: number) => {
    for (let d = 0.6; d < 7; d += 0.4) if (z - d > -ground.halfZ && (pathGap(x, z - d) < 0.1 || onRock(x, z - d))) return d;
    return 9;
  };
  /** Leaves and ferns under a tree, in an uneven ring. */
  const skirt = (x: number, z: number, under: Plant[], from: number, inside = false) => {
    for (let k = 0; k < under.length; k++) {
      const a = from + k * 1.45 + random() * 0.6;
      const far = 0.68 + random() * 0.5;
      const q = { x: x + Math.cos(a) * far, z: z + Math.sin(a) * far };
      if (inside || free(q.x, q.z, 0.25)) plant(under[k], { ...q, y: ground.landHeight(q.x, q.z) - 0.02, turn: random() * 6.28, size: 0.6 + random() * 0.35 });
    }
  };

  const turns = { court: 0, grove: 0, fruit: 0, forest: 0, front: 0 };
  for (const tree of LEVEL.trees) {
    const p = at(tree);
    const zone = zoneOf(tree[0], tree[1]);
    const { trees, under } = ZONES[zone];
    const size = 0.72 + tree[2] * 0.28;
    const most = clear(p.x, p.z) / 1.25;
    const order = trees.map((_, i) => trees[(turns[zone] + i) % trees.length]);
    const kind = order.find((t) => TALL[t] * size < most) ?? order.reduce((a, b) => (TALL[b] < TALL[a] ? b : a));
    turns[zone]++;
    plant(kind, { x: p.x, y: -0.04, z: p.z, turn: random() * 6.28, size: Math.max(0.7, Math.min(size, (most / TALL[kind]) * 1.15)) });
    skirt(p.x, p.z, under, random() * 6.28);
    if (kind.startsWith('bamboo') || kind.startsWith('maple')) for (let i = 0; i < 3; i++) {
      const q = { x: p.x + (random() - 0.5) * 2, z: p.z + (random() - 0.5) * 2 };
      if (!onRock(q.x, q.z) && !ground.isEnclosed(q.x, q.z)) plant('fallen_leaves', { ...q, y: 0.005, turn: random() * 6.28, size: 0.9 + random() * 0.5 });
    }
  }
  for (const [mx, my, size, n] of PENS) {
    const p = at([mx, my]);
    plant(n, { ...p, y: ground.landHeight(p.x, p.z) - 0.03, turn: random() * 6.28, size });
  }
  for (const [mx, my, size] of [[22.9, 25.6, 1], [23.8, 26.5, 0.8], [22.6, 24.4, 0.75], [24.2, 25, 0.7], [26.1, 6.75, 0.6], [28.7, 6.85, 0.75], [29.5, 6.7, 0.55], [32, 6.35, 0.6]]) plant('lotus', { ...at([mx, my]), y: WATER_Y + 0.012, turn: random() * 6.28, size });
  for (const e of ground.enclosures) {
    if (e.home) continue;
    e.rocks.forEach((r, i) => {
      plant(i % 2 ? 'jungle_rock_b' : 'jungle_rock_a', { x: r.x, y: ground.landHeight(r.x, r.z) - 0.04, z: r.z, turn: random() * 6.28, size: r.r });
      skirt(r.x, r.z, ['fern'], random() * 6.28, true);
    });
  }

  // --- Ground cover ---
  const tries = 5.4 * LEVEL.size[0] * LEVEL.size[1];
  for (let i = 0; i < tries; i++) {
    const x = (random() - 0.5) * (LEVEL.size[0] - 0.8);
    const z = (random() - 0.5) * (LEVEL.size[1] - 0.8);
    const [pick, turn, big] = [random(), random() * 6.28, random()];
    const y = ground.landHeight(x, z);
    const pen = ground.enclosures.find((e) => e.wall.contains(x, z));
    const spot: Spot = { x, y: y - 0.01, z, turn, size: 0.8 + big * 0.6 };
    if (y < WATER_Y + 0.08 && !ground.isDry(x, z)) continue;
    const wall = Math.min(...ground.enclosures.map((e) => e.wall.distance(x, z, 1)));
    const thick = noise(x, z);
    if (pen) {
      if (wall < 0.5) continue;
      if (pen.land === 'mud') {
        if (pick < 0.05) plant('rock_c', { ...spot, size: 0.05 + big ** 3 * 0.18 });
        else if (wall < 0.9 && pick < 0.35) plant('grass', spot);
      } else if (pick < 0.16 + 0.3 * Number(thick > 0.15) + 0.3 * Number(wall < 0.8)) plant('grass', spot);
      else if (pick > 0.985) plant('fallen_leaves', { ...spot, y: y + 0.01 });
      continue;
    }
    const gap = pathGap(x, z);
    if (onRock(x, z, 0.1) || solid(x, z, 0.1) || wall < 0.3) continue;
    // A few leaves blow onto the paths
    if (gap < 0.12) {
      if (pick < 0.012) plant('fallen_leaves', { ...spot, y: y + 0.008 });
      continue;
    }
    if (pick < 0.26 + 0.34 * Number(thick > 0.1) + 0.3 * Number(gap < 0.45 || wall < 0.6)) plant('grass', spot);
    if (gap < 0.3) continue;
    const m = [x + ground.halfX, ground.halfZ - z] as const;
    ZONES[zoneOf(...m)].drifts.forEach(([n, often], k) => {
      if (noise(x * 0.8 + k * 9 + 3, z * 0.8 - k * 5) > 0.35 && random() < often * (gap < 1.4 ? 2.6 : 1.3) && free(x, z, n === 'orchid' ? 0.15 : 0.4)) plant(n, { ...spot, size: 0.7 + big * 0.4 });
    });
  }
  const noShadow = new Set<Plant>(['grass', 'orchid', 'fallen_leaves', 'lotus']);
  for (const [n, s] of beds) many(n, s, WIND[n] ?? 0, !noShadow.has(n));
}
