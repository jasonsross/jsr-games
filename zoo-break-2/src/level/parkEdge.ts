import * as THREE from 'three';
import { penGate } from './blocks';
import { WATER_Y, type Ground } from './Ground';
import type { Spot, Tools } from './kit';
import { at, LEVEL } from './layout';

/** How much land there is beyond the park on each side, in metres. */
const BEYOND = 44;
const smooth = THREE.MathUtils.smoothstep;

/** The country outside: the same ground carried on past the wall, rising into snowy hills, with the sea running through. */
function beyond(ground: Ground, x: number, z: number): number {
  const { halfX, halfZ } = ground;
  const edge = ground.landHeight(THREE.MathUtils.clamp(x, -halfX, halfX), THREE.MathUtils.clamp(z, -halfZ, halfZ));
  const out = Math.hypot(Math.max(0, Math.abs(x) - halfX), Math.max(0, Math.abs(z) - halfZ));
  const lumps = 0.65 + 0.35 * Math.sin(x * 0.17 + 1) * Math.cos(z * 0.13);
  const road = Math.min(...[LEVEL.gates.exit, LEVEL.gates.entry!].map((g) => Math.abs(x - at(g).x)));
  const open = smooth(Math.abs(z), 9, 17) * (Math.abs(z) > halfZ ? smooth(road, 2.5, 9) : 1);
  // Low to the south, where the camera looks over it
  return edge + 4.2 * lumps * smooth(out, 2, 30) * open * (z > halfZ ? 0.25 : 1);
}

/** Everything round the outside: wall, gateways, breakwater and the woods beyond. Returns the exit gate's two leaves. */
export function buildEdge(ground: Ground, land: THREE.Material, { group, put, many, random }: Tools): [THREE.Object3D, THREE.Object3D] {
  const { halfX, halfZ } = ground;
  const [w, h, step] = [(halfX + BEYOND) * 2, (halfZ + BEYOND) * 2, 2];
  const geo = new THREE.PlaneGeometry(w, h, w / step, h / step).rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, beyond(ground, pos.getX(i), pos.getZ(i)));
  // Leave out the park itself.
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

  // --- The wall, in lengths between stone pillars, with gaps for the gates and the sea ---
  const lengths: Spot[] = [];
  const pillars: Spot[] = [];
  const wall = (ax: number, az: number, bx: number, bz: number) => {
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(len / 3));
    const turn = Math.atan2(-(bz - az), bx - ax);
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      pillars.push({ x: ax + (bx - ax) * k, y: -0.05, z: az + (bz - az) * k, turn: turn + Math.floor(random() * 2) * Math.PI, size: 1 });
      if (i < n) lengths.push({ x: ax + (bx - ax) * (k + 0.5 / n), y: -0.05, z: az + (bz - az) * (k + 0.5 / n), turn: turn + Math.floor(random() * 2) * Math.PI, size: [len / n / 3, 1, 1] });
    }
  };
  const [entry, exit] = [at(LEVEL.gates.entry!), { ...at(LEVEL.gates.exit), z: -halfZ }];
  for (const [g, z] of [[entry, halfZ], [exit, -halfZ]] as const) {
    wall(-halfX, z, g.x - 2.75, z);
    wall(g.x + 2.75, z, halfX, z);
  }
  const sea = [-7.4, 6.8];
  for (const x of [-halfX, halfX]) {
    wall(x, -halfZ, x, sea[0]);
    wall(x, sea[1], x, halfZ);
  }
  many('outer_wall', lengths);
  many('outer_pillar', pillars);
  // Boulders keep the sea out of the harbour.
  const stones: Record<'moss_rock_a' | 'moss_rock_b', Spot[]> = { moss_rock_a: [], moss_rock_b: [] };
  for (const x of [-halfX, halfX]) {
    for (let z = sea[0] + 0.5; z < sea[1]; z += 0.75) stones[random() < 0.5 ? 'moss_rock_a' : 'moss_rock_b'].push({ x: x + Math.sign(x) * (random() * 1.1 - 0.1), y: WATER_Y - 0.45 + random() * 0.25, z, turn: random() * 6.28, size: 0.75 + random() * 0.5 });
  }
  for (const n of ['moss_rock_a', 'moss_rock_b'] as const) many(n, stones[n]);

  // --- Gateways. Both open outwards, away from the park ---
  const gateway = (x: number, z: number, out: number): [THREE.Object3D, THREE.Object3D] => {
    put('gate_arch', x, 0, z, out > 0 ? Math.PI : 0);
    const leaf = (side: number) => {
      const hinge = new THREE.Group();
      hinge.position.set(x + side * 1.72, 0, z);
      put('gate_leaf', 0, 0, 0, side < 0 ? 0 : Math.PI, 1, hinge);
      group.add(hinge);
      return hinge;
    };
    return [leaf(-1), leaf(1)];
  };
  gateway(entry.x, halfZ, 1);
  const leaves = gateway(exit.x, -halfZ, -1);

  // --- Woods ---
  const woods: Record<'spruce_tall' | 'spruce_wide' | 'spruce_snow' | 'spruce_young', Spot[]> = { spruce_tall: [], spruce_wide: [], spruce_snow: [], spruce_young: [] };
  const want = 300;
  const all: { x: number; z: number }[] = [];
  for (let i = 0; i < 6000 && all.length < want; i++) {
    const x = (random() - 0.5) * (halfX + 30) * 2;
    const z = (random() - 0.5) * (halfZ + 30) * 2;
    const out = Math.max(Math.abs(x) - halfX, Math.abs(z) - halfZ);
    const south = z > halfZ;
    if (out < (south ? 3.5 : 1.3) || random() > 1.15 - out / 34) continue;
    const y = beyond(ground, x, z);
    if (y < -0.12 || (Math.abs(x - exit.x) < 3.4 && z < 0) || (Math.abs(x - entry.x) < 3.4 && south) || all.some((t) => Math.hypot(t.x - x, t.z - z) < 1.3)) continue;
    all.push({ x, z });
    const kind = south ? 'spruce_young' : y > 1.1 ? 'spruce_snow' : (['spruce_tall', 'spruce_tall', 'spruce_wide', 'spruce_young'] as const)[Math.floor(random() * 4)];
    woods[kind].push({ x, y: y - 0.06, z, turn: random() * 6.28, size: 0.85 + random() * 0.5 });
  }
  for (const n of ['spruce_tall', 'spruce_wide', 'spruce_snow', 'spruce_young'] as const) many(n, woods[n], 0.012, false);
  return leaves;
}

/** The penguins' gate: two stone posts in their wall, and a leaf that swings out towards the square. */
export function buildPenGate(ground: Ground, { group, put }: Tools): THREE.Object3D {
  const { frame, penDoor } = penGate(ground);
  const { w } = ground.penGate!;
  const leaf = put('gate_leaf', 0, 0, 0, 0, 1, penDoor);
  leaf.scale.set(w / 1.72, 0.68, 1);
  for (const side of [-1, 1]) {
    const post = put('outer_pillar', side * (w / 2 + 0.2), -0.15, 0, 0, 1, frame);
    post.scale.set(0.85, 0.96, 1);
  }
  group.add(frame);
  return penDoor;
}

/** Houses, tables, lamps and a picture of who lives where. */
export function buildHouses({ put }: Tools): void {
  const names = { cafe: 'house_cafe', shop: 'house_shop', keepers: 'house_keepers', kiosk: 'house_kiosk' } as const;
  for (const b of LEVEL.buildings ?? []) put(names[b.name as keyof typeof names], at(b.at).x, 0, at(b.at).z);
  (LEVEL.tables ?? []).map(at).forEach((p, i) => put('table', p.x, 0, p.z, i * 1.3, 0.95));
  for (const [x, y, turn] of LEVEL.lamps ?? []) put('lamp', at([x, y]).x, 0, at([x, y]).z, turn);
  for (const [n, x, y, turn] of [['otter_sign', 26.2, 10.1, 0.1], ['puffin_sign', 11.9, 55.9, 0.15], ['sealion_sign', 31.3, 51.2, 0.1]] as const) put(n, at([x, y]).x, 0, at([x, y]).z, turn, 1.05);
}
