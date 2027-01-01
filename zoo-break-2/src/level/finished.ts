import * as THREE from 'three';
import type { ModelLoader } from '../ModelLoader';
import { buildBlocks } from './blocks';
import { WATER_Y, type Ground } from './Ground';
import { buildCove, COVE_KIT } from './cove';
import { at, ROCKY as LEVEL } from './layout';
import { clock, landMaterial, sway, waterMaterial } from './materials';
import { COAST, COURTYARD, FLORA, PARK, type Name, type Spot, type Tools } from './kit';
import { buildLandscape } from './landscape';
import { buildOtterHome, SPLASH } from './otterHome';
import { buildEdge, buildHouses, buildPenGate } from './parkEdge';
import { buildPenguinHome, glassWall, ICE_KIT } from './penguinHome';
import type { Scenery } from './Scenery';
import { SeeThrough } from './seeThrough';
import { buildLand, paintDepth } from './surface';

/** The same places every time, so the level never changes between visits. */
function dice(seed: number): () => number {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

type Kit = Record<Name, THREE.Group>;
export interface Parts {
  kit: Kit;
  grass: THREE.Texture;
  sand: THREE.Texture;
  waves: THREE.Texture;
  light: THREE.Texture;
}

/** Fetches the shapes that the level is made from. `each` is called with the share that's in, up to 1. */
export async function loadParts(loader: ModelLoader, each: (share: number) => void): Promise<Parts> {
  const texture = async (name: string, colors = true) => {
    const t = await new THREE.TextureLoader().loadAsync(`./textures/${name}.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (colors) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  const names = [...COAST, ...FLORA, ...PARK, ...ICE_KIT, ...COVE_KIT];
  let done = 0;
  const load = async (dir: string, n: Name) => {
    const { scene } = await loader.loadAsync(`./models/${dir}/${n}.glb`);
    each(++done / (names.length + COURTYARD.length));
    return [n, scene] as const;
  };
  const [grass, sand, waves, light, ...loaded] = await Promise.all([
    texture('grass'),
    texture('sand_paddock'),
    texture('water_waves', false),
    texture('water_light', false),
    ...names.map((n) => load('coast', n)),
    ...COURTYARD.map((n) => load('courtyard', n)),
  ]);
  return { kit: Object.fromEntries(loaded) as Kit, grass, sand, waves, light };
}

/** The finished look: the same layout as the blocks, dressed by rule from a small kit of models. */
export function buildFinished(ground: Ground, { kit, grass: grassTex, sand: sandTex, waves, light }: Parts): Scenery {
  const plain = buildBlocks(ground, true);
  const group = new THREE.Group();
  group.add(plain.group);
  plain.group.remove(...plain.keys, plain.lighthouse!, plain.lever!, plain.penDoor!.parent!);
  const random = dice(11);
  /** Anything tall enough to hide an animal is seen through. Not gates that move, or what's too thin to hide anyone. */
  const seeThrough = new SeeThrough();
  const tall = Object.fromEntries(Object.entries(kit).map(([n, o]) => [n, !['gate_leaf', 'lamp', 'net', 'lever_arm'].includes(n) && new THREE.Box3().setFromObject(o).max.y])) as Record<Name, number | false>;
  const placed: [Name, THREE.Object3D][] = [];

  const put = (n: Name, x: number, y: number, z: number, turn = 0, size = 1, parent: THREE.Object3D = group) => {
    const o = kit[n].clone();
    o.position.set(x, y, z);
    o.rotation.y = turn;
    o.scale.setScalar(size);
    o.traverse((m) => (m.castShadow = m.receiveShadow = true));
    parent.add(o);
    if (+tall[n] * size > 0.8) placed.push([n, o]);
    return o;
  };
  /** Many copies of one model, drawn together in areas about this wide, so that whatever is out of view costs nothing. */
  const AREA = 17;
  const many = (n: Name, spots: Spot[], wind = 0, shadow = true) => {
    if (!spots.length) return;
    const areas = new Map<string, Spot[]>();
    for (const s of spots) {
      const key = spots.length > 12 ? `${Math.floor(s.x / AREA)},${Math.floor(s.z / AREA)}` : '';
      (areas.get(key) ?? areas.set(key, []).get(key)!).push(s);
    }
    for (const some of areas.values()) batch(n, some, wind, shadow);
  };
  const windy = new Map<THREE.Material, THREE.Material>();
  const batch = (n: Name, spots: Spot[], wind: number, shadow: boolean) => {
    kit[n].updateMatrixWorld(true);
    const parts: { from: THREE.Mesh; all: THREE.InstancedMesh }[] = [];
    kit[n].traverse((o) => {
      const src = o as THREE.Mesh;
      if (!src.isMesh) return;
      let mat = src.material as THREE.Material;
      let geo = src.geometry;
      if (wind) {
        // The same shape, with a note of where each copy is rooted
        geo = new THREE.BufferGeometry();
        geo.setIndex(src.geometry.index);
        for (const [k, a] of Object.entries(src.geometry.attributes)) geo.setAttribute(k, a);
        geo.setAttribute('aRoot', new THREE.InstancedBufferAttribute(new Float32Array(spots.map((s) => s.y)), 1));
        if (!windy.has(mat)) windy.set(mat, Object.assign(sway(mat.clone(), wind), { side: THREE.DoubleSide }));
        mat = windy.get(mat)!;
      }
      const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
      const q = new THREE.Quaternion();
      const e = new THREE.Euler();
      const size = new THREE.Vector3();
      spots.forEach((s, i) => {
        q.setFromEuler(e.set(s.tilt ?? 0, s.turn, 0));
        Array.isArray(s.size) ? size.set(...s.size) : size.setScalar(s.size);
        mesh.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(s.x, s.y, s.z), q, size).multiply(src.matrixWorld));
      });
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      group.add(mesh);
      parts.push({ from: src, all: mesh });
    });
    spots.forEach((s, i) => {
      const high = Array.isArray(s.size) ? s.size[1] : s.size;
      // Nobody can be behind what grows far outside the walls.
      if (+tall[n] * high < 0.8 || Math.abs(s.x) > ground.halfX + 3 || s.z < -ground.halfZ - 3 || s.z > ground.halfZ + 9) return;
      const [w, h, d] = Array.isArray(s.size) ? s.size : [s.size, s.size, s.size];
      const place = new THREE.Matrix4().compose(new THREE.Vector3(s.x, s.y, s.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(s.tilt ?? 0, s.turn, 0)), new THREE.Vector3(w, h, d));
      seeThrough.copies(n, kit[n], parts, i, place);
    });
  };

  const tools: Tools = { group, kit, put, many, random };

  // --- Land and water ---
  const cover = plain.cover;
  const land = landMaterial(cover, grassTex, sandTex);
  group.add(buildLand(ground, land));
  const exitGate = buildEdge(ground, land, tools);
  const boatAt = at([20.8, 36.4]);
  const buoys = [[28.6, 39], [14.6, 39], [38.6, 37.4], [48.6, 41], [7, 39], [36.4, 44], [24, 41.6]].map(at);
  const standing = [
    ...ground.docks.flatMap((d) => [[d.minX, d.minZ], [d.maxX, d.minZ], [d.minX, d.maxZ], [d.maxX, d.maxZ]].map(([x, z]) => ({ x, z, r: 0.2 }))),
    ...LEVEL.shoreRocks.map((r) => ({ ...at(r), r: r[2] * 0.85 })),
    ...ground.enclosures.flatMap((e) => e.rocks.map((r) => ({ ...r, r: r.r * 0.85 }))),
    ...buoys.map((b) => ({ ...b, r: 0.34 })),
    { ...SPLASH.foot, r: 0.55 },
    ...[-0.8, -0.4, 0, 0.4, 0.8].map((k) => ({ x: boatAt.x + k * 0.95, z: boatAt.z + k * 0.3, r: 0.48 })),
  ];
  const foam = (x: number, z: number) => Math.max(0, ...standing.map((s) => 1 - Math.max(0, Math.hypot(x - s.x, z - s.z) - s.r) / 0.45));
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(LEVEL.size[0] + 88, LEVEL.size[1]).rotateX(-Math.PI / 2), waterMaterial(paintDepth(ground, foam), waves, light));
  sea.position.y = WATER_Y;
  group.add(sea);

  // --- Stone ---
  for (const e of ground.enclosures) {
    const stones: Record<'a' | 'b' | 'c', Spot[]> = { a: [], b: [], c: [] };
    const walls = ground.walls.filter((w) => w.r === 0.28 && e.wall.pts.includes(w.a));
    const glass = e.id === 'penguins' ? glassWall(e.wall.pts) : [];
    for (let row = 0; row < 2; row++) {
      let run = row * 0.26;
      for (const w of walls) {
        run += Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z);
        if (run < 0.5) continue;
        run -= 0.5;
        if (row && glass[e.wall.pts.indexOf(w.a)]) continue;
        // A gap for the gate
        if (e.id === 'penguins' && Math.hypot(w.a.x - ground.penGate!.x, w.a.z - ground.penGate!.z) < ground.penGate!.w / 2 + 0.45) continue;
        stones[(['a', 'b', 'c'] as const)[Math.floor(random() * 3)]].push({
          x: w.a.x, y: -0.02 + row * 0.33 + random() * 0.05, z: w.a.z,
          turn: -Math.atan2(w.b.z - w.a.z, w.b.x - w.a.x) + (random() - 0.5) * 0.35 + (random() < 0.5 ? Math.PI : 0),
          size: [1.0 + random() * 0.15, 1.05 + random() * 0.25, 1.12 - row * 0.14],
        });
      }
    }
    for (const k of ['a', 'b', 'c'] as const) many(`wall_stone_${k}`, stones[k]);
  }
  const rocks: Record<'rock_a' | 'rock_b' | 'rock_c', Spot[]> = { rock_a: [], rock_b: [], rock_c: [] };
  for (const r of LEVEL.shoreRocks) {
    const p = at(r);
    rocks[r[2] > 0.7 ? (random() < 0.5 ? 'rock_b' : 'rock_a') : 'rock_c'].push({ x: p.x, y: ground.landHeight(p.x, p.z) + r[2] * 0.12, z: p.z, turn: random() * 6, size: r[2] * 1.05 });
  }

  const updateIce = buildPenguinHome(ground, tools);
  const penDoor = buildPenGate(ground, tools);
  buildOtterHome(ground, tools);
  buildHouses(tools);

  const cove = buildCove(ground, { kit, put, random });

  // --- Lighthouse ---
  const H = LEVEL.lighthouse.height;
  const t = at(LEVEL.lighthouse.tower);
  put('crag', t.x, 0, t.z);
  const lighthouse = put('lighthouse', t.x, H, t.z);
  lighthouse.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) m.material = (m.material as THREE.Material).clone();
  });
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: '#ffe9a8', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
  glow.position.set(t.x, H + 4.1, t.z + 0.3);
  group.add(glow);
  const top = at(LEVEL.lighthouse.net.top);
  for (const c of ground.climbs) {
    const face = Math.atan2(c.foot.x - c.top.x, c.foot.z - c.top.z);
    // The net hangs just off the rock's edge.
    let hang = { ...c.top };
    while (c.rock.depth(hang.x, hang.z) > -0.1) hang = { x: hang.x + Math.sin(face) * 0.05, z: hang.z + Math.cos(face) * 0.05 };
    const net = put('net', hang.x + Math.sin(face) * 0.12, 0, hang.z + Math.cos(face) * 0.12, face);
    net.rotation.order = 'YXZ';
    net.rotation.x = -0.1;
    net.scale.y = c.height / H;
  }
  const l = at(LEVEL.lighthouse.lever);
  put('lever_base', l.x, H, l.z);
  const lever = put('lever_arm', l.x, H + 0.3, l.z);

  // --- Harbour ---
  for (const d of ground.docks) {
    const o = put('dock', (d.minX + d.maxX) / 2, 0, (d.minZ + d.maxZ) / 2, d.maxZ < at(LEVEL.island.at).z ? Math.PI : 0);
    o.scale.set((d.maxX - d.minX) / 2.2, 1, (d.maxZ - d.minZ) / 2.6);
  }
  const boat = put('boat', boatAt.x, WATER_Y + 0.1, boatAt.z, 1.85);
  // An unseen lid just above the waterline keeps the sea out of the boat: it's there for the depth, not the eye.
  const hull = new THREE.Box3().setFromObject(kit.boat).getSize(new THREE.Vector3());
  const lid = new THREE.Mesh(new THREE.CircleGeometry(0.5, 24).rotateX(-Math.PI / 2).scale(hull.x * 0.86, 1, hull.z * 0.86), new THREE.MeshBasicMaterial({ colorWrite: false }));
  lid.position.y = -0.03;
  lid.renderOrder = 1;
  boat.add(lid);
  const floats = buoys.map((b) => put('buoy', b.x, WATER_Y, b.z));
  const ropes: THREE.BufferGeometry[] = [];
  const line = (a: THREE.Vector3, b: THREE.Vector3, drop: number, r = 0.03) => {
    const mid = a.clone().add(b).multiplyScalar(0.5);
    mid.y -= drop * 2;
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, mid, b), 10, r, 6), ropeMat);
    mesh.castShadow = true;
    group.add(mesh);
    ropes.push(mesh.geometry);
  };
  const ropeMat = new THREE.MeshStandardMaterial({ color: '#cbb07c', roughness: 1 });
  const posts: Spot[] = [];
  for (const r of LEVEL.ropes) {
    const pts = r.map(at);
    for (const p of pts) posts.push({ x: p.x, y: ground.landHeight(p.x, p.z), z: p.z, turn: random() * 6, size: 1 });
    for (let i = 1; i < pts.length; i++) {
      for (const h of [0.34, 0.62]) {
        line(new THREE.Vector3(pts[i - 1].x, ground.landHeight(pts[i - 1].x, pts[i - 1].z) + h, pts[i - 1].z), new THREE.Vector3(pts[i].x, ground.landHeight(pts[i].x, pts[i].z) + h, pts[i].z), 0.09);
      }
    }
  }
  line(new THREE.Vector3(boatAt.x + 1.2, WATER_Y + 0.5, boatAt.z + 0.3), new THREE.Vector3(ground.docks[0].minX - 0.02, 0.45, ground.docks[0].minZ + 0.2), 0.12, 0.022);

  // --- Boardwalk ---
  const walk = ground.crossings[0];
  const planks: Spot[] = [];
  let along = 0;
  let next = 0.1;
  for (let i = 1; i < walk.line.length; i++) {
    const a = walk.line[i - 1];
    const b = walk.line[i];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    while (next < along + len) {
      const k = (next - along) / len;
      const y = walk.height(next);
      planks.push({ x: a.x + (b.x - a.x) * k, y: y + (random() - 0.5) * 0.015, z: a.z + (b.z - a.z) * k, turn: Math.atan2(b.x - a.x, b.z - a.z) + (random() - 0.5) * 0.03, size: [LEVEL.boardwalk.w + 0.1 + random() * 0.08, 1, 1] });
      next += 0.285;
    }
    along += len;
  }
  many('plank', planks);
  for (const rail of walk.rails) {
    let run = 0;
    let last: THREE.Vector3 | null = null;
    rail.forEach((p, i) => {
      if (i) run += Math.hypot(p.x - rail[i - 1].x, p.z - rail[i - 1].z);
      if (i % 4 && i !== rail.length - 1) return;
      const y = walk.height(Math.min(run, along) * (along / Math.max(along, run)));
      posts.push({ x: p.x, y: y - 0.05, z: p.z, turn: random() * 6, size: 0.95 });
      const here = new THREE.Vector3(p.x, y + 0.56, p.z);
      if (last) line(last, here, 0.07);
      last = here;
    });
  }
  many('post', posts);

  // --- Things left about ---
  const boards = (spots: [number, number, number, number, number, number][], parent: THREE.Object3D) => {
    for (const [x, y, z, long, deep, upright] of spots) {
      const o = put('plank', x, y, z, 0, 1, parent);
      o.scale.set(long, 1, deep);
      if (upright) o.rotation.set(0, 0, Math.PI / 2);
    }
  };
  // Seats facing the sea lions, each row higher than the one in front
  const [s0, s1] = LEVEL.seats.map(at);
  for (let row = 0; row < 3; row++) {
    const z = s0.z - 0.4 + row * 0.42;
    const y = 0.3 + row * 0.24;
    boards([-0.12, 0.13].map((dz) => [(s0.x + s1.x) / 2, y, z + dz, s1.x - s0.x, 0.85, 0]), group);
    for (let k = 0; k <= 4; k++) put('post', s0.x + 0.2 + ((s1.x - s0.x - 0.4) * k) / 4, y - 0.87, z, k, 1);
  }
  LEVEL.crates.map(at).forEach((c, i) => {
    put('crate', c.x, 0, c.z, (random() - 0.5) * 0.25, 1.12);
    if (i % 2 === 0) put('barrel', c.x + 0.05, 0.99, c.z, random() * 6, 0.62);
  });
  const ring = at([28.8, 33.8]);
  put('lifebuoy', ring.x, -0.05, ring.z + 0.5, 0.15, 1.05);

  // --- Plants ---
  const extra: [Name, Spot][] = [];
  // A little green on top of the rock, round its edge and the foot of the tower
  for (let i = 0; i < 260; i++) {
    const p = { x: t.x - 1.1 + (random() - 0.5) * 6.4, z: t.z + 0.9 + (random() - 0.5) * 5.4 };
    const edge = ground.climbs[0].rock.depth(p.x, p.z);
    const tower = Math.hypot(p.x - t.x, p.z - t.z) - LEVEL.lighthouse.tower[2];
    const clear = Math.hypot(p.x - top.x, p.z - top.z) > 1.1 && Math.hypot(p.x - l.x, p.z - l.z) > 0.75;
    if (edge < 0.12 || !clear || !(edge < 0.5 || (tower > 0.16 && tower < 0.42))) continue;
    const s = { ...p, y: H, turn: random() * 6, size: 0.55 + random() * 0.5 };
    const pick = random();
    extra.push(pick < 0.72 ? ['grass', s] : pick < 0.93 ? ['thrift', s] : ['rock_c', { ...s, size: 0.09 + random() * 0.1 }]);
  }
  for (const [s, pick] of cove.greens) extra.push([pick < 0.8 ? 'grass' : 'thrift', s]);
  for (const n of ['rock_a', 'rock_b', 'rock_c'] as const) extra.push(...rocks[n].map((s): [Name, Spot] => [n, s]));
  buildLandscape(ground, tools, extra);

  // --- Keys, gulls ---
  const keys = LEVEL.keys.map((k) => {
  const key = new THREE.Group();
  key.add(kit.golden_key.clone());
  const keyBox = new THREE.Box3().setFromObject(key);
  const keySize = 0.95 / Math.max(...keyBox.getSize(new THREE.Vector3()).toArray());
  key.children[0].scale.multiplyScalar(keySize);
  key.children[0].position.copy(keyBox.getCenter(new THREE.Vector3()).multiplyScalar(-keySize));
  key.position.set(at(k.at).x, ground.keyHeight(k.at) + 0.95, at(k.at).z);
  key.traverse((m) => (m.castShadow = true));
  group.add(key);
  return key;
  });

  const wing = (side: number) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.16, 0, 0, 0.16, side * 0.5, 0.06, -0.02, side * 0.5, 0.06, -0.02, 0, 0, 0.16, side * 0.5, 0.06, 0.12, side * 0.5, 0.06, -0.02, side * 0.5, 0.06, 0.12, side * 0.95, 0, 0.14], 3));
    g.computeVertexNormals();
    return g;
  };
  const feather = new THREE.MeshStandardMaterial({ color: '#f7f6f2', roughness: 1, side: THREE.DoubleSide });
  const gulls = [0, 1, 2].map((i) => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8).scale(0.8, 0.75, 2.1), feather);
    const wings = [-1, 1].map((s) => new THREE.Mesh(wing(s), feather));
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.14, 6).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#f0a63a' }));
    beak.position.z = -0.33;
    g.add(body, beak, ...wings);
    g.traverse((m) => (m.castShadow = true));
    g.scale.setScalar(0.8);
    group.add(g);
    return { g, wings, i };
  });

  for (const [n, o] of placed) seeThrough.object(n, o);
  return {
    group, seeThrough, solid: cove.solid, lever, keys, exitGate, penDoor, lighthouse, cover, moving: [...keys, ...exitGate, penDoor, lever, boat, ...gulls.map((x) => x.g)],
    update(time) {
      clock.value = time;
      updateIce(time);
      cove.update(time);
      glow.scale.setScalar(2.1 + Math.sin(time * 2.2) * 0.35);
      boat.position.y = WATER_Y + 0.1 + Math.sin(time * 1.1) * 0.035;
      boat.rotation.set(Math.sin(time * 0.9) * 0.03, 1.85, Math.sin(time * 1.3) * 0.05);
      floats.forEach((b, i) => {
        b.position.y = WATER_Y + Math.sin(time * 1.4 + i * 2) * 0.05;
        b.rotation.set(Math.sin(time * 1.1 + i) * 0.13, i, Math.cos(time * 1.3 + i * 3) * 0.13);
      });
      for (const { g, wings, i } of gulls) {
        const a = time * 0.22 + i * 0.55;
        g.position.set(Math.cos(a) * (9 + i * 1.6), 5.4 + i * 0.5 + Math.sin(time * 0.7 + i) * 0.3, -5.5 + Math.sin(a) * (5 + i));
        g.rotation.set(0, Math.PI - a, -0.25);
        g.rotation.y = -Math.atan2((5 + i) * Math.cos(a), -(9 + i * 1.6) * Math.sin(a)) - Math.PI / 2;
        const flap = Math.sin(time * 1.1 + i * 2) > 0.1 ? Math.sin(time * 9 + i) * 0.5 : 0.12;
        wings[0].rotation.z = -flap;
        wings[1].rotation.z = flap;
      }
    },
  };
}

function glowTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,.75)');
  g.addColorStop(0.35, 'rgba(255,255,255,.25)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
