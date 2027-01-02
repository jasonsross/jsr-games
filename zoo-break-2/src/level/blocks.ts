import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WATER_Y, type Crossing, type Ground } from './Ground';
import { at, LEVEL, type P } from './layout';
import type { Scenery } from './Scenery';
import { SeeThrough } from './seeThrough';
import { buildLand, paintCover, plainLandMaterial } from './surface';

const paint = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 1 });
const GREY = paint('#b9b4a8');
const DARK = paint('#8d877b');
const WOOD = paint('#b08a5b');
const ROCK = paint('#9b958a');
const LEAF = paint('#6f9e58');
const RED = paint('#cf4b3a');
const WHITE = paint('#f4f0e6');
const GOLD = paint('#f2b72f');
const BLACK = paint('#33312d');
const ICE = paint('#cfe6f2');
const FROST = new THREE.MeshStandardMaterial({ color: '#c6e7f7', roughness: 0.4, flatShading: true });
const SEA = paint('#58aacb');

/** A low wall, rail or edge following a line. */
export function ribbon(pts: P[], closed: boolean, half: number, y: (p: P) => number, height: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < (closed ? pts.length : pts.length - 1); i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const g = new THREE.BoxGeometry(half * 2, height, len + half * 0.8);
    g.rotateY(Math.atan2(b.x - a.x, b.z - a.z));
    g.translate((a.x + b.x) / 2, (y(a) + y(b)) / 2 + height / 2, (a.z + b.z) / 2);
    parts.push(g);
  }
  return mergeGeometries(parts);
}

/** An empty hinge for the penguins' gate, set so that turning it by a positive angle opens it outwards. Its leaf reaches along +x. */
export function penGate(ground: Ground): { frame: THREE.Group; penDoor: THREE.Group } {
  const { x, z, turn, w } = ground.penGate!;
  const frame = new THREE.Group();
  frame.position.set(x, 0, z);
  frame.rotation.y = turn;
  const penDoor = new THREE.Group();
  penDoor.position.x = -w / 2;
  frame.add(penDoor);
  return { frame, penDoor };
}

/** Sheet ice along a crossing: uneven plates, cracked apart and floating, with open water in the cracks. */
function seaIce(c: Crossing, random: () => number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const spot = (along: number, across: number): P => {
    const i = Math.max(0, Math.min(c.line.length - 1, c.runs.findIndex((r) => r >= along)));
    const k = 0.5 - across / c.w;
    return { x: c.rails[0][i].x * (1 - k) + c.rails[1][i].x * k, z: c.rails[0][i].z * (1 - k) + c.rails[1][i].z * k };
  };
  const plate = (pts: P[], top: number) => {
    const mx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
    const mz = pts.reduce((s, p) => s + p.z, 0) / pts.length;
    const inset = pts.map((p) => {
      const k = 1 - 0.05 / Math.hypot(p.x - mx, p.z - mz);
      return new THREE.Vector2(mx + (p.x - mx) * k, -(mz + (p.z - mz) * k));
    });
    parts.push(new THREE.ExtrudeGeometry(new THREE.Shape(inset), { depth: 0.34, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1 }).rotateX(-Math.PI / 2).translate(0, top - 0.39, 0));
  };
  // Each cut across the ice: its left edge, where it splits, its right edge
  const cut = (along: number) => [-1, 0, 1].map((side) => spot(along + (random() - 0.5) * 0.7, side ? side * (c.w / 2 + 0.25 + random() * 0.75) : (random() - 0.5) * 1.5));
  let a = cut(1.3);
  for (let along = 1.3; along < c.length - 1.6; ) {
    const step = 1.3 + random() * 0.9;
    const b = cut(Math.min(along + step, c.length - 1.2));
    const top = () => c.height(c.length / 2) - 0.01 - random() * 0.025;
    // A corner knocked outwards on the open side keeps the edge from looking ruled.
    const jut = (side: number) => spot(along + step / 2, side * (c.w / 2 + 0.5 + random() * 0.8));
    if (random() < 0.3) plate([a[0], a[2], jut(1), b[2], b[0], jut(-1)], top());
    else {
      plate([a[0], a[1], b[1], b[0], jut(-1)], top());
      plate([a[1], a[2], jut(1), b[2], b[1]], top());
    }
    a = b;
    along += step;
  }
  // Bits that have broken off and drifted
  for (let i = 0; i < 14; i++) {
    const side = i % 2 ? 1 : -1;
    const m = spot(3.4 + random() * (c.length - 6.8), side * (c.w / 2 + 1.5 + random()));
    const r = 0.22 + random() * 0.45;
    const n = 5 + (i % 3);
    plate(Array.from({ length: n }, (_, k) => ({ x: m.x + Math.cos((k / n) * 6.283) * r * (0.75 + random() * 0.5), z: m.z + Math.sin((k / n) * 6.283) * r * (0.75 + random() * 0.5) })), WATER_Y + 0.12);
  }
  return mergeGeometries(parts);
}

/**
 * Everything in the level as simple shapes, for judging size, routes and difficulty.
 * `rest`: only what both looks share, such as the keys' places.
 */
export function buildBlocks(ground: Ground, rest = false): Scenery {
  const group = new THREE.Group();
  const solid: THREE.Object3D[] = [];
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = group) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    if (mat === ROCK || mat === LEAF) solid.push(m);
    if (!(rest && parent === group)) parent.add(m);
    return m;
  };
  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0);
  const tube = (r0: number, r1: number, h: number, n = 20) => new THREE.CylinderGeometry(r1, r0, h, n).translate(0, h / 2, 0);

  const cover = paintCover(ground, true);
  if (!rest) group.add(buildLand(ground, plainLandMaterial(cover)));
  const sea = add(new THREE.PlaneGeometry(...(LEVEL.size as [number, number])).rotateX(-Math.PI / 2), SEA.clone(), 0, WATER_Y, 0);
  Object.assign(sea.material, { transparent: true, opacity: 0.82 });
  sea.castShadow = false;
  const outside = add(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), paint('#8fb277'), 0, -1.7, 0);
  outside.castShadow = false;
  const { halfX, halfZ } = ground;
  for (const [x, z, w, d] of [[0, -halfZ, halfX * 2, 0.6], [0, halfZ, halfX * 2, 0.6], [-halfX, 0, 0.6, halfZ * 2], [halfX, 0, 0.6, halfZ * 2]]) add(box(w, 1.1, d), DARK, x, -0.3, z);

  // Enclosures: the walls come from the same list the rules use, so what you see is what stops you.
  const low = ground.walls.filter((w) => w.r === 0.28);
  add(mergeGeometries(low.map((w) => ribbon([w.a, w.b], false, 0.28, () => -0.3, 0.85))), GREY);
  for (const e of ground.enclosures) for (const r of e.rocks) add(new THREE.DodecahedronGeometry(r.r, 1), e.land === 'snow' ? ICE : ROCK, r.x, Math.max(ground.landHeight(r.x, r.z) + r.r * 0.25, WATER_Y + r.r * 0.05), r.z);

  const over = (c: Crossing, lift: number) => (p: P) => c.height(c.runs[[c.line, ...c.rails].map((l) => l.indexOf(p)).find((n) => n >= 0)!]) + lift;
  for (const walk of ground.crossings.filter((c) => !c.ice)) {
    add(ribbon(walk.line, false, walk.w / 2, over(walk, -0.14), 0.14), WOOD);
    for (const rail of walk.rails) {
      add(ribbon(rail, false, 0.05, over(walk, 0.5), 0.1), WOOD);
      rail.forEach((p, i) => i % 3 === 0 && add(box(0.12, 0.6, 0.12), WOOD, p.x, over(walk, 0)(p), p.z));
    }
  }
  for (const d of ground.docks) add(box(d.maxX - d.minX, 0.9, d.maxZ - d.minZ), WOOD, (d.minX + d.maxX) / 2, -0.84, (d.minZ + d.maxZ) / 2);
  for (const r of LEVEL.ropes ?? []) {
    add(ribbon(r.map(at), false, 0.05, () => 0.45, 0.1), WOOD);
    for (const p of r.map(at)) add(box(0.16, 0.8, 0.16), WOOD, p.x, 0, p.z);
  }
  for (const r of LEVEL.shoreRocks ?? []) add(new THREE.DodecahedronGeometry(r[2], 1), ROCK, at(r).x, ground.landHeight(at(r).x, at(r).z) + r[2] * 0.3, at(r).z);
  // The ice bridge: flat sea ice lying on the water, with broken chunks pushed up along both edges
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const ice of ground.crossings.filter((c) => c.ice)) {
    add(seaIce(ice, random), FROST);
    for (const rail of ice.rails) {
      rail.forEach((p, i) => {
        const r = 0.13 + random() * 0.2;
        if (i % 2 && r < 0.24) return;
        add(new THREE.DodecahedronGeometry(r, 0), FROST, p.x, over(ice, r * 0.3)(p), p.z).rotation.set(random() * 6, random() * 6, 0);
      });
    }
  }
  // Rocks to climb, with turf on top of all but the lighthouse's
  ground.climbs.forEach(({ rock, height }, i) => {
    const shape = new THREE.Shape(rock.pts.map((p) => new THREE.Vector2(p.x, -p.z)));
    if (!i && LEVEL.lighthouse) return;
    add(new THREE.ExtrudeGeometry(shape, { depth: height + 1.8, bevelEnabled: false }).rotateX(-Math.PI / 2), ROCK, 0, -1.8, 0);
    add(new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2), LEAF, 0, height + 0.01, 0);
  });
  // A pagoda on its rock: each roof smaller than the one below
  const faint: THREE.Object3D[] = [];
  for (const c of ground.climbs) {
    if (!c.tower) continue;
    const tower = new THREE.Group();
    tower.position.set(c.tower.x, c.height, c.tower.z);
    for (let i = 0; i < 3; i++) {
      const w = c.tower.r * (1.7 - i * 0.4);
      add(box(w, 1.25, w), WHITE.clone(), 0, i * 1.5, 0, tower);
      add(new THREE.ConeGeometry(w * 1.15, 0.6, 4).rotateY(Math.PI / 4), RED.clone(), 0, i * 1.5 + 1.45, 0, tower);
    }
    add(new THREE.SphereGeometry(0.18, 12, 8), GOLD.clone(), 0, 4.95, 0, tower);
    group.add(tower);
    faint.push(tower);
  }
  for (const b of ground.bridges) {
    const y = (p: P) => ground.overBridge(p.x, p.z)!.y;
    const side = (k: number) => b.line.map((p, i) => {
      const [q, o] = [b.line[Math.min(i + 1, b.line.length - 1)], b.line[Math.max(i - 1, 0)]];
      const len = Math.hypot(q.x - o.x, q.z - o.z) || 1;
      return { x: p.x - ((q.z - o.z) / len) * k, z: p.z + ((q.x - o.x) / len) * k };
    });
    b.line.forEach((p, i) => {
      const q = b.line[Math.min(i + 1, b.line.length - 1)];
      if (q !== p) add(box(b.w, 0.1, 0.3), WOOD, p.x, y(p) - 0.1, p.z).rotation.y = Math.atan2(q.x - p.x, q.z - p.z);
    });
    // Ropes, but not where the bridge lies on the rock
    for (const k of [-1, 1]) {
      const rope = side((k * b.w) / 2).filter((p) => !ground.climbs.some((c) => c.rock.contains(p.x, p.z)));
      add(ribbon(rope, false, 0.035, (p) => (ground.overBridge(p.x, p.z, -0.2)?.y ?? b.height) + 0.55, 0.07), GOLD);
      rope.forEach((p, i) => i % 4 === 0 && add(box(0.07, 0.6, 0.07), WOOD, p.x, ground.overBridge(p.x, p.z, -0.2)?.y ?? b.height, p.z));
    }
  }
  for (const [x, y, r, top] of LEVEL.cliff?.crags ?? []) add(tube(r, r * 0.5, top - 2.8, 9), ROCK, at([x, y]).x, 2.8, at([x, y]).z);
  // What the otters need: logs over the stream and a den
  for (const e of LEVEL.enclosures) {
    for (const [x, y, length, turn] of ('logs' in e && e.logs) || []) {
      const p = at([x, y]);
      const log = add(new THREE.CylinderGeometry(0.2, 0.24, length, 10).rotateZ(Math.PI / 2), WOOD, p.x, 0.02, p.z);
      log.rotation.y = (turn * Math.PI) / 180;
    }
    for (const l of ('ledges' in e && e.ledges) || []) {
      const shape = new THREE.Shape(l.pts.map(at).map((p) => new THREE.Vector2(p.x, -p.z)));
      add(new THREE.ExtrudeGeometry(shape, { depth: l.h + 1.8, bevelEnabled: false }).rotateX(-Math.PI / 2), e.land === 'snow' ? ICE : ROCK, 0, -1.8, 0);
    }
    if ('den' in e && e.den) {
      const p = at(e.den);
      add(new THREE.SphereGeometry(0.95, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), e.land === 'snow' ? ICE : LEAF, p.x, -0.25, p.z);
      add(new THREE.CircleGeometry(0.34, 16), BLACK, p.x, 0.1, p.z + 0.94);
    }
  }

  // Lighthouse on its rock
  const seeThrough = new SeeThrough();
  if (!rest) faint.forEach((o) => seeThrough.object('tower', o));
  const house = LEVEL.lighthouse;
  let lighthouse: THREE.Group | undefined;
  if (house) {
    const outline = new THREE.Shape(ground.climbs[0].rock.pts.map((p) => new THREE.Vector2(p.x, -p.z)));
    add(new THREE.ExtrudeGeometry(outline, { depth: house.height, bevelEnabled: false }).rotateX(-Math.PI / 2), ROCK);
    const [tx, ty, tr] = house.tower;
    const t = at([tx, ty]);
    lighthouse = new THREE.Group();
    lighthouse.position.set(t.x, house.height, t.z);
    for (let i = 0; i < 4; i++) add(tube(tr - i * 0.1, tr - (i + 1) * 0.1, 0.95), i % 2 ? WHITE.clone() : RED.clone(), 0, i * 0.95, 0, lighthouse);
    add(tube(0.5, 0.5, 0.6), GOLD.clone(), 0, 3.8, 0, lighthouse);
    add(new THREE.ConeGeometry(0.75, 0.6, 20), RED.clone(), 0, 4.7, 0, lighthouse);
    group.add(lighthouse);
    if (!rest) seeThrough.object('lighthouse', lighthouse);
  }

  ground.climbs.forEach(({ foot, top, height }) => {
  const net = new THREE.Group();
  const side = Math.abs(top.x - foot.x) > Math.abs(top.z - foot.z);
  net.position.set(foot.x + (side ? Math.sign(top.x - foot.x) * 0.55 : 0), 0, foot.z - (side ? 0 : 0.55));
  net.rotation.order = 'YXZ';
  net.rotation.x = -0.12;
  for (let i = 0; i < 5; i++) add(box(0.09, height + 0.15, 0.09), GOLD, -0.7 + i * 0.35, 0, 0, net);
  for (let y = 0.2; y < height + 0.1; y += 0.38) add(box(1.55, 0.09, 0.09), GOLD, 0, y, 0, net);
  net.rotation.y = Math.atan2(top.x - foot.x, top.z - foot.z) - Math.PI;
  if (!rest) group.add(net);
  });

  let lever: THREE.Group | undefined;
  if (house) {
    const y = house.height;
    const l = at(house.lever);
    add(box(0.6, 0.3, 0.45), BLACK, l.x, y, l.z);
    lever = new THREE.Group();
    lever.position.set(l.x, y + 0.25, l.z);
    add(box(0.1, 0.95, 0.1), BLACK, 0, 0, 0, lever);
    add(new THREE.SphereGeometry(0.19, 16, 12), RED, 0, 1, 0, lever);
    lever.rotation.z = 0.6;
    group.add(lever);
  }

  // The penguins' gate. It swings away from them, towards the square.
  let penDoor: THREE.Group | undefined;
  if (ground.penGate) {
    const gate = penGate(ground);
    penDoor = gate.penDoor;
    add(box(1.5, 1.3, 0.16).translate(0.75, 0, 0), RED, 0, 0, 0, penDoor);
    group.add(gate.frame);
  }

  // The home's gate, left unlatched
  let startDoor: THREE.Group | undefined;
  if (ground.startGate) {
    const { x, z, w } = ground.startGate;
    for (const k of [-1, 1]) add(box(0.3, 1.5, 0.3), DARK, x + k * (w / 2 + 0.1), 0, z);
    startDoor = new THREE.Group();
    startDoor.position.set(x - w / 2, 0, z);
    add(box(w - 0.1, 1.15, 0.14).translate(w / 2, 0.1, 0), RED, 0, 0, 0, startDoor);
    group.add(startDoor);
  }

  for (const c of (LEVEL.crates ?? []).map(at)) add(box(1.1, 1, 1), WOOD, c.x, 0, c.z);
  for (const p of LEVEL.props ?? []) add(box(p.size[0], p.low ? 0.8 : 1.3, p.size[1]), WOOD, at(p.at).x, 0, at(p.at).z);
  for (const tree of LEVEL.trees) {
    const p = at(tree);
    add(tube(0.18, 0.14, 0.9, 8), WOOD, p.x, 0, p.z);
    add(new THREE.IcosahedronGeometry(0.55 + tree[2] * 0.55, 1), LEAF, p.x, 1.1 + tree[2] * 0.5, p.z);
  }
  const roofs = { cafe: '#d98b5f', shop: '#dcb254', keepers: '#8fa6ae', kiosk: '#d9776b' } as Record<string, string>;
  for (const b of LEVEL.buildings ?? []) {
    const p = at(b.at);
    const parts = [add(box(b.size[0], 1.7, b.size[1]), WHITE, p.x, 0, p.z), add(box(b.size[0] + 0.4, 0.35, b.size[1] + 0.4), paint(roofs[b.name]), p.x, 1.7, p.z)];
    if (!rest) parts.forEach((o, i) => seeThrough.object(b.name + i, o));
  }
  for (const p of (LEVEL.tables ?? []).map(at)) add(tube(0.5, 0.5, 0.65), WHITE, p.x, 0, p.z);
  const [s0, s1] = (LEVEL.seats ?? []).map(at);
  if (s0) for (let i = 0; i < 3; i++) add(box(s1.x - s0.x, 0.3 + i * 0.25, 0.35), WOOD, (s0.x + s1.x) / 2, 0, s0.z - 0.35 + i * 0.35);

  const gate = (m: number[]) => {
    const p = at(m);
    for (const side of [-1, 1]) add(box(0.7, 2.4, 0.7), DARK, p.x + side * 2.1, 0, p.z);
    const leaves = [-1, 1].map((side) => {
      const hinge = new THREE.Group();
      hinge.position.set(p.x + side * 1.75, 0, p.z);
      add(box(1.7, 1.7, 0.16), GOLD, -side * 0.86, 0.1, 0, hinge);
      if (!rest) group.add(hinge);
      return hinge;
    });
    return [leaves[0], leaves[1]] as [THREE.Object3D, THREE.Object3D];
  };
  if (LEVEL.gates.entry) gate(LEVEL.gates.entry);
  const exitGate = gate(LEVEL.gates.exit);

  const keys = LEVEL.keys.map((k) => {
  const key = new THREE.Group();
  add(new THREE.TorusGeometry(0.24, 0.08, 10, 20), GOLD, 0, 0.35, 0, key);
  add(box(0.1, 0.65, 0.1), GOLD, 0, -0.5, 0, key);
  add(box(0.3, 0.1, 0.1), GOLD, 0.14, -0.45, 0, key);
  key.position.set(at(k.at).x, ground.keyHeight(k.at) + 1.1, at(k.at).z);
  group.add(key);
  return key;
  });

  return { group, seeThrough, solid, lever, keys, exitGate, startDoor, penDoor, lighthouse, cover, moving: [...keys, ...exitGate, ...[startDoor, penDoor, lever].filter((o) => !!o)], update: () => {} };
}
