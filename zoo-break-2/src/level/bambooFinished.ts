import * as THREE from 'three';
import { bambooEdge } from './bambooEdge';
import type { BambooParts } from './bambooKit';
import { plantBamboo } from './bambooLand';
import { WATER_Y, type Ground } from './Ground';
import type { Spot } from './kit';
import { dice, hangKeys, makeTools } from './kitTools';
import { at, LEVEL, ROCKY, type P } from './layout';
import { clock, JUNGLE_FLOOR, landMaterial, waterMaterial } from './materials';
import type { Scenery } from './Scenery';
import { buildLand, paintCover, paintDepth } from './surface';

/** Places every so far along an outline, leaving out where `skip` says: for stones and lengths of fence. */
function along(pts: P[], step: number, skip: (x: number, z: number) => boolean, from = 0): { x: number; z: number; turn: number }[] {
  const out = [];
  let next = step / 2 + from;
  let run = 0;
  for (let i = 0; i < pts.length; i++) {
    const [a, b] = [pts[i], pts[(i + 1) % pts.length]];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    for (; next < run + len; next += step) {
      const k = (next - run) / len;
      const [x, z] = [a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k];
      if (!skip(x, z)) out.push({ x, z, turn: -Math.atan2(b.z - a.z, b.x - a.x) });
    }
    run += len;
  }
  return out;
}

/** Bamboo Jungle's finished look. The plants are in bambooLand.ts, and the walls and forest outside in bambooEdge.ts. */
export function buildBamboo(ground: Ground, { kit, grass, sand, waves, light }: BambooParts): Scenery {
  const group = new THREE.Group();
  const random = dice(23);
  const { tools, seeThrough, settle } = makeTools(ground, kit, group, random, ['jungle_leaf', 'home_gate', 'stone_lantern', 'net', 'bamboo_fence', 'bridge_post', 'bridge_tread']);
  const { put, many } = tools;

  // --- Land and water ---
  const cover = paintCover(ground);
  const land = landMaterial(cover, grass, sand, JUNGLE_FLOOR);
  group.add(buildLand(ground, land));
  const exitGate = bambooEdge(ground, land, tools);
  const pools = new THREE.Mesh(new THREE.PlaneGeometry(...(LEVEL.size as [number, number])).rotateX(-Math.PI / 2), waterMaterial(paintDepth(ground, () => 0), waves, light));
  pools.position.y = WATER_Y;
  group.add(pools);

  // --- Enclosures: a row of stones with a bamboo fence on top. The rhinos get two rows of stone ---
  const gate = ground.startGate!;
  const atGate = (by: number) => (x: number, z: number) => Math.hypot(x - gate.x, z - gate.z) < gate.w / 2 + by;
  const fence: Spot[] = [];
  for (const e of ground.enclosures) {
    const rows = e.land === 'mud' ? 2 : 1;
    const stones: Record<'a' | 'b' | 'c', Spot[]> = { a: [], b: [], c: [] };
    for (let row = 0; row < rows; row++) {
      for (const s of along(e.wall.pts, 0.5, atGate(0.35), row * 0.25)) {
        stones[(['a', 'b', 'c'] as const)[Math.floor(random() * 3)]].push({
          x: s.x, y: -0.03 + row * 0.33 + random() * 0.04, z: s.z, turn: s.turn + (random() - 0.5) * 0.3 + (random() < 0.5 ? Math.PI : 0),
          size: [1 + random() * 0.15, rows === 2 ? 1.1 + random() * 0.25 : 0.95 + random() * 0.15, 1.1 - row * 0.12],
        });
      }
    }
    for (const k of ['a', 'b', 'c'] as const) many(`wall_stone_${k}`, stones[k]);
    if (rows === 1) fence.push(...along(e.wall.pts, 0.96, atGate(0.5)).map((s) => ({ ...s, y: 0.24, size: [1, 1, 1] as [number, number, number] })));
  }
  many('bamboo_fence', fence);

  // --- The monkey's gate: its leaf swings out towards the path ---
  const startDoor = new THREE.Group();
  startDoor.position.set(gate.x - gate.w / 2, 0, gate.z);
  put('home_gate', 0, 0, 0, 0, 1, startDoor).scale.x = gate.w / 2.02;
  group.add(startDoor);
  for (const k of [-1, 1]) put('bridge_post', gate.x + k * (gate.w / 2 + 0.1), 0, gate.z, 0, 1.35);

  // --- The two high places and the bridge between them ---
  const [pagoda, stump] = ground.climbs;
  put('pagoda_rock', pagoda.tower!.x, 0, pagoda.tower!.z);
  put('pagoda', pagoda.tower!.x, pagoda.height, pagoda.tower!.z);
  const outline = LEVEL.climbs![1].rock;
  put('tree_stump', at([outline.reduce((s, p) => s + p[0], 0) / outline.length, 0]).x, 0, at([0, 34.3]).z);
  const branch = LEVEL.climbs![1].posts![0];
  put('stump_branch', at(branch).x, stump.height, at(branch).z, 0.4);
  for (const c of ground.climbs) {
    const face = Math.atan2(c.foot.x - c.top.x, c.foot.z - c.top.z);
    let hang = { ...c.top };
    while (c.rock.depth(hang.x, hang.z) > -0.1) hang = { x: hang.x + Math.sin(face) * 0.05, z: hang.z + Math.cos(face) * 0.05 };
    const net = put('net', hang.x + Math.sin(face) * 0.12, 0, hang.z + Math.cos(face) * 0.12, face);
    net.rotation.order = 'YXZ';
    net.rotation.x = -0.1;
    net.scale.y = c.height / ROCKY.lighthouse.height;
  }

  const rope = new THREE.MeshStandardMaterial({ color: '#c9a566', roughness: 1 });
  const line = (pts: THREE.Vector3[], r: number) => {
    const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 4, r, 6), rope);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  };
  const lanterns: { o: THREE.Object3D; turn: number }[] = [];
  const hang = (x: number, y: number, z: number, size = 0.8) => void lanterns.push({ o: put('paper_lantern', x, y, z, random() * 6, size), turn: random() * 6 });
  const onLand = (p: P) => ground.climbs.some((c) => c.rock.depth(p.x, p.z) > 0.15);
  for (const b of ground.bridges) {
    const spot = (d: number) => {
      const i = Math.max(1, b.runs.findIndex((r) => r >= d));
      const k = (d - b.runs[i - 1]) / (b.runs[i] - b.runs[i - 1]);
      const [p, q] = [b.line[i - 1], b.line[i]];
      const len = Math.hypot(q.x - p.x, q.z - p.z);
      const here = { x: p.x + (q.x - p.x) * k, z: p.z + (q.z - p.z) * k };
      return { ...here, y: ground.overBridge(here.x, here.z)?.y ?? b.height, side: { x: -(q.z - p.z) / len, z: (q.x - p.x) / len } };
    };
    const treads: Spot[] = [];
    let ends = [Infinity, -Infinity];
    for (let d = 0.1; d < b.length; d += 0.27) {
      const p = spot(d);
      if (onLand(p)) continue;
      ends = [Math.min(ends[0], d), Math.max(ends[1], d)];
      const q = spot(Math.min(d + 0.1, b.length - 0.01));
      treads.push({ x: p.x, y: p.y - 0.05 + random() * 0.01, z: p.z, turn: Math.atan2(-p.side.z, p.side.x) + Math.PI + (random() - 0.5) * 0.05, tilt: Math.atan2(q.y - p.y, 0.1), size: [b.w + 0.06 + random() * 0.08, 1, 1] });
    }
    many('bridge_tread', treads);
    for (const k of [-1, 1]) {
      const edge = (d: number, up: number) => {
        const p = spot(d);
        return new THREE.Vector3(p.x + p.side.x * k * (b.w / 2), p.y + up, p.z + p.side.z * k * (b.w / 2));
      };
      const n = 14;
      const steps = Array.from({ length: n + 1 }, (_, i) => ends[0] + ((ends[1] - ends[0]) * i) / n);
      for (const d of ends) put('bridge_post', edge(d, 0).x, edge(d, -0.1).y, edge(d, 0).z);
      line(steps.map((d) => edge(d, -0.08)), 0.045);
      // The hand rope dips a little between its ties
      line(steps.flatMap((d, i) => (i < n ? [edge(d, 0.74), edge(d + (steps[1] - steps[0]) / 2, 0.7)] : [edge(d, 0.74)])), 0.034);
      line(steps.map((d) => edge(d, 0.34)), 0.018);
      steps.slice(1, -1).forEach((d, i) => {
        line([edge(d, -0.06), edge(d, 0.34), edge(d, 0.73)], 0.02);
        const p = edge(d, 0.72);
        const out = spot(d).side;
        if (i % 2 === (k > 0 ? 0 : 1)) hang(p.x + out.x * k * 0.12, p.y, p.z + out.z * k * 0.12);
      });
    }
  }

  // --- Buildings, lanterns, signs, seats ---
  for (const b of LEVEL.buildings ?? []) {
    const p = at(b.at);
    put('tea_house', p.x, 0, p.z);
    for (const k of [-1, 1]) hang(p.x + k * (b.size[0] / 2 + 0.22), 1.55, p.z + b.size[1] / 2 + 0.24, 0.72);
  }
  for (const k of [-1, 1]) hang(exitGate[0].position.x + 1.76 + k * 1.25, 2.72, -ground.halfZ + 0.3, 1);
  for (const [x, y, turn] of LEVEL.lamps ?? []) put('stone_lantern', at([x, y]).x, -0.02, at([x, y]).z, turn, 1.1);
  for (const [n, x, y, turn] of [['rhino_sign', 24.5, 8.15, 0.1], ['peacock_sign', 24.4, 12.45, -0.1], ['panda_sign', 7.5, 21, 0.35], ['panda_sign', 29.1, 23, -0.3], ['redpanda_sign', 2.9, 28.6, 0.15]] as const) put(n, at([x, y]).x, 0, at([x, y]).z, turn, 1.05);
  (LEVEL.tables ?? []).forEach((t, i) => put('bamboo_bench', at(t).x, 0, at(t).z, [0.1, Math.PI - 0.15, 0.1][i % 3], 1.05));
  (LEVEL.crates ?? []).map(at).forEach((c, i) => {
    put('crate', c.x, 0, c.z, (random() - 0.5) * 0.25, 1.12);
    if (i % 2 === 0) put('barrel', c.x + 0.05, 0.99, c.z, random() * 6, 0.62);
  });

  // --- Things for the animals ---
  const into = (n: 'panda_frame' | 'climbing_tree' | 'hay' | 'rubbing_post', x: number, y: number, turn = 0, size = 1) => {
    const p = at([x, y]);
    return put(n, p.x, ground.landHeight(p.x, p.z) - 0.02, p.z, turn, size);
  };
  into('panda_frame', 13.1, 29, 0);
  into('climbing_tree', 3.4, 34.9, 0.5);
  into('hay', 24.3, 5.3, 0.4, 0.9);
  into('rubbing_post', 33.2, 3.9);
  const [fx, fy] = LEVEL.enclosures[0].rocks[0];
  put('monkey_frame', at([fx, fy]).x, 0, at([fx, fy]).z, 0.15);
  LEVEL.enclosures.forEach((e) => (('logs' in e && e.logs) || []).forEach(([x, y, long, turn]) => {
    const p = at([x, y]);
    const box = new THREE.Box3().setFromObject(kit.mossy_log).getSize(new THREE.Vector3());
    put('mossy_log', p.x, ground.landHeight(p.x, p.z) - 0.02, p.z, (turn * Math.PI) / 180 + (box.z > box.x ? Math.PI / 2 : 0), long / Math.max(box.x, box.z));
  }));

  plantBamboo(ground, tools);
  const keys = hangKeys(ground, kit.golden_key, group);
  const air = drifting(group, random, ground);
  settle();

  return {
    group, seeThrough, solid: [], keys, exitGate, startDoor, cover, moving: [...keys, ...exitGate, startDoor],
    update(time) {
      clock.value = time;
      for (const { o, turn } of lanterns) o.rotation.set(Math.sin(time * 1.3 + turn) * 0.07, turn, Math.sin(time * 1.7 + turn * 2) * 0.09);
      air(time);
    },
  };
}

/** Always something in the air: bamboo leaves spinning down, and butterflies over the flowers. */
function drifting(group: THREE.Group, random: () => number, ground: Ground): (time: number) => void {
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute([-0.11, 0, 0, 0, 0.01, 0.022, 0.11, 0, 0, 0, 0.01, -0.022], 3));
  shape.setIndex([0, 1, 2, 0, 2, 3]);
  shape.computeVertexNormals();
  const leaves = Array.from({ length: 90 }, () => ({ x: (random() - 0.5) * ground.halfX * 2, z: (random() - 0.5) * ground.halfZ * 2, high: 4 + random() * 2.5, phase: random() * 40, speed: 0.35 + random() * 0.25 }));
  const fall = new THREE.InstancedMesh(shape, new THREE.MeshStandardMaterial({ color: '#c6cf5e', roughness: 1, side: THREE.DoubleSide }), leaves.length);
  fall.boundingSphere = new THREE.Sphere(new THREE.Vector3(), ground.halfZ * 1.5);
  group.add(fall);

  const wing = new THREE.Shape([[0, -0.05], [0.07, -0.1], [0.11, -0.06], [0.085, -0.005], [0.14, 0.04], [0.13, 0.1], [0.07, 0.11], [0, 0.03]].map(([x, y]) => new THREE.Vector2(x, y)));
  const wings = new THREE.ShapeGeometry(wing).rotateX(-Math.PI / 2);
  const homes = [[26.4, 12.9], [9.4, 5.2], [20.6, 8.4], [30.3, 24.6], [7.6, 29], [14.6, 11.2], [21.6, 22.4], [20.6, 41.4]].map(at);
  const tints = ['#ffb13d', '#6cc4f5', '#ffe066', '#ff8fb0'];
  const flies = homes.map((home, i) => {
    const mat = new THREE.MeshStandardMaterial({ color: tints[i % tints.length], emissive: tints[i % tints.length], emissiveIntensity: 0.25, roughness: 1, side: THREE.DoubleSide });
    const g = new THREE.Group();
    const pair = [1, -1].map((s) => {
      const w = new THREE.Mesh(wings, mat);
      w.scale.x = s;
      g.add(w);
      return w;
    });
    g.scale.setScalar(1.25);
    group.add(g);
    return { g, pair, home, i };
  });
  const [m, q, e, v, one] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Euler(), new THREE.Vector3(), new THREE.Vector3(1, 1, 1)];
  return (time) => {
    leaves.forEach((l, i) => {
      const t = (time * l.speed + l.phase) % l.high;
      e.set(Math.sin(t * 2.3 + i) * 0.7, t * 1.7 + i, Math.cos(t * 2.9 + i) * 0.6);
      m.compose(v.set(l.x + Math.sin(t * 1.9 + i) * 0.5 + t * 0.25, l.high - t + 0.03, l.z + Math.cos(t * 1.4 + i) * 0.4), q.setFromEuler(e), one);
      fall.setMatrixAt(i, m);
    });
    fall.instanceMatrix.needsUpdate = true;
    for (const { g, pair, home, i } of flies) {
      const t = time * 0.5 + i * 5;
      const where = (k: number) => [home.x + Math.sin(k) * 1.3 + Math.sin(k * 2.7) * 0.5, home.z + Math.cos(k * 0.8) * 1.1 + Math.sin(k * 2.1) * 0.4];
      const [[x, z], [nx, nz]] = [where(t), where(t + 0.05)];
      g.position.set(x, 1.05 + Math.sin(t * 2.3) * 0.3 + Math.sin(time * 7 + i) * 0.05, z);
      g.rotation.y = Math.atan2(nx - x, nz - z) + Math.PI;
      const flap = 0.25 + Math.abs(Math.sin(time * 9 + i)) * 1.05;
      pair[0].rotation.z = flap;
      pair[1].rotation.z = -flap;
    }
  };
}
