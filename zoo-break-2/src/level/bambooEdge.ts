import * as THREE from 'three';
import type { BambooTools } from './bambooKit';
import type { Ground } from './Ground';
import type { Spot } from './kit';
import { at, LEVEL } from './layout';

/** How much land there is beyond the park on each side, in metres. */
const BEYOND = 44;
const smooth = THREE.MathUtils.smoothstep;

/** Green hills outside, with a road out through them from the gate. */
function beyond(ground: Ground, x: number, z: number): number {
  const out = Math.hypot(Math.max(0, Math.abs(x) - ground.halfX), Math.max(0, Math.abs(z) - ground.halfZ));
  const lumps = 0.65 + 0.35 * Math.sin(x * 0.17 + 1) * Math.cos(z * 0.13);
  const road = z < -ground.halfZ ? smooth(Math.abs(x - at(LEVEL.gates.exit).x), 2.5, 9) : 1;
  // Low to the south, where the camera looks over it
  return 5 * lumps * smooth(out, 2, 30) * road * (z > ground.halfZ ? 0.2 : 1);
}

/** Everything round the outside: the garden wall, the great gate, and the forest beyond. Returns the gate's two leaves. */
export function bambooEdge(ground: Ground, land: THREE.Material, { group, put, many, random }: BambooTools): [THREE.Object3D, THREE.Object3D] {
  const { halfX, halfZ } = ground;
  const [w, h, step] = [(halfX + BEYOND) * 2, (halfZ + BEYOND) * 2, 2];
  const geo = new THREE.PlaneGeometry(w, h, w / step, h / step).rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, beyond(ground, pos.getX(i), pos.getZ(i)));
  const index = geo.index!;
  const keep: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const t = [0, 1, 2].map((k) => index.getX(i + k));
    const x = t.reduce((s, k) => s + pos.getX(k), 0) / 3;
    const z = t.reduce((s, k) => s + pos.getZ(k), 0) / 3;
    if (Math.abs(x) > halfX || Math.abs(z) > halfZ) keep.push(...t);
  }
  geo.setIndex(keep);
  geo.computeVertexNormals();
  const country = new THREE.Mesh(geo, land);
  country.receiveShadow = true;
  group.add(country);

  const lengths: Spot[] = [];
  const pillars: Spot[] = [];
  const wall = (ax: number, az: number, bx: number, bz: number) => {
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(len / 3));
    const turn = Math.atan2(-(bz - az), bx - ax);
    for (let i = 0; i <= n; i++) {
      pillars.push({ x: ax + ((bx - ax) * i) / n, y: -0.04, z: az + ((bz - az) * i) / n, turn, size: 1 });
      const k = (i + 0.5) / n;
      if (i < n) lengths.push({ x: ax + (bx - ax) * k, y: -0.04, z: az + (bz - az) * k, turn: turn + Math.floor(random() * 2) * Math.PI, size: [len / n / 3, 1, 1] });
    }
  };
  const exit = { x: at(LEVEL.gates.exit).x, z: -halfZ };
  wall(-halfX, halfZ, halfX, halfZ);
  wall(-halfX, -halfZ, exit.x - 2.85, -halfZ);
  wall(exit.x + 2.85, -halfZ, halfX, -halfZ);
  for (const x of [-halfX, halfX]) wall(x, -halfZ, x, halfZ);
  many('garden_wall', lengths);
  many('garden_pillar', pillars);

  put('jungle_gate', exit.x, 0, exit.z);
  const leaf = (side: number) => {
    const hinge = new THREE.Group();
    hinge.position.set(exit.x + side * 1.76, 0, exit.z);
    put('jungle_leaf', 0, 0, 0, side < 0 ? 0 : Math.PI, 1, hinge);
    group.add(hinge);
    return hinge;
  };
  const leaves: [THREE.Object3D, THREE.Object3D] = [leaf(-1), leaf(1)];

  // --- Forest: groves of one kind at a time, as bamboo grows ---
  const kinds = ['bamboo_tall', 'bamboo_old', 'fig_tree', 'bamboo_gold', 'maple_a', 'bamboo_slim', 'taro', 'tree_fern'] as const;
  const woods = Object.fromEntries(kinds.map((k) => [k, [] as Spot[]])) as Record<(typeof kinds)[number], Spot[]>;
  const all: { x: number; z: number }[] = [];
  for (let i = 0; i < 6000 && all.length < 300; i++) {
    const x = (random() - 0.5) * (halfX + 22) * 2;
    const z = (random() - 0.5) * (halfZ + 22) * 2;
    const out = Math.max(Math.abs(x) - halfX, Math.abs(z) - halfZ);
    const south = z > halfZ;
    if (out < (south ? 2.4 : 1.5) || (south && out > 9) || random() > 1.2 - out / 22) continue;
    if ((Math.abs(x - exit.x) < 3.6 && z < 0) || all.some((t) => Math.hypot(t.x - x, t.z - z) < 1.45)) continue;
    all.push({ x, z });
    const grove = Math.sin(x * 0.31 + 2) * Math.sin(z * 0.27 + Math.sin(x * 0.2)) + random() * 0.3;
    const kind = south ? (random() < 0.6 ? 'taro' : 'tree_fern') : grove > 0.55 ? 'fig_tree' : grove > 0.3 ? 'bamboo_gold' : grove > -0.1 ? 'bamboo_tall' : grove > -0.6 ? 'bamboo_old' : 'maple_a';
    woods[kind].push({ x, y: beyond(ground, x, z) - 0.06, z, turn: random() * 6.28, size: south ? 0.9 : 0.95 + random() * 0.4 });
  }
  for (const n of kinds) many(n, woods[n], 0.02, false);
  return leaves;
}
