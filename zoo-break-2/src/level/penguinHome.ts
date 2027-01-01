import * as THREE from 'three';
import { WATER_Y, type Ground } from './Ground';
import { at, curve, LEVEL, type P } from './layout';
import { clock } from './materials';

export const ICE_KIT = ['ice_ledges', 'ice_rock_a', 'ice_rock_b', 'snow_rock', 'ice_slab_a', 'ice_slab_b', 'ice_slab_c', 'snow_drift', 'snow_cap', 'penguin_den', 'fish_bucket', 'penguin_sign'] as const;
export type IceName = (typeof ICE_KIT)[number];

export interface Spot {
  x: number;
  y: number;
  z: number;
  turn: number;
  size: number | [number, number, number];
  tilt?: number;
}

export interface Tools {
  group: THREE.Group;
  kit: Record<IceName, THREE.Group>;
  put: (n: IceName, x: number, y: number, z: number, turn?: number, size?: number) => THREE.Object3D;
  many: (n: IceName, spots: Spot[]) => void;
  random: () => number;
}

const HOME = LEVEL.enclosures.find((e) => e.id === 'penguins')! as (typeof LEVEL.enclosures)[number] & { glass: number[][]; den: number[]; pool: number[][] };

/** Whether this stretch of wall is glass: everything between the two ends given in the layout, the short way round. */
export function glassWall(pts: P[]): boolean[] {
  const nearest = (m: number[]) => {
    const q = at(m);
    return pts.reduce((b, p, i) => (Math.hypot(p.x - q.x, p.z - q.z) < Math.hypot(pts[b].x - q.x, pts[b].z - q.z) ? i : b), 0);
  };
  const [a, b] = HOME.glass.map(nearest).sort((x, y) => x - y);
  const inner = b - a < pts.length / 2;
  return pts.map((_, i) => (i >= a && i < b) === inner);
}

/** A cold place to live: ice steps to stand on and dive from, a deep pool with a broken icy edge, a den, and glass to look through. */
export function buildPenguinHome(ground: Ground, { group, kit, put, many, random }: Tools): (time: number) => void {
  const pen = ground.enclosures.find((e) => e.id === 'penguins')!;

  // Light passes through ice: let it glow a little from inside, and shine.
  for (const n of ICE_KIT) {
    if (!/^ice_/.test(n)) continue;
    kit[n].traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (!m) return;
      m.emissive = new THREE.Color('#8fd0f2');
      m.emissiveMap = m.map;
      m.emissiveIntensity = 0.1;
    });
  }

  const corner = at(HOME.pool[0]);
  put('ice_ledges', corner.x, 0, corner.z);
  pen.rocks.forEach((r, i) => put(i % 2 ? 'ice_rock_b' : 'ice_rock_a', r.x, ground.landHeight(r.x, r.z) + r.r * 0.12, r.z, [0.5, 2.2, -0.6][i % 3], r.r));
  for (const [x, y, size, turn] of [[19.2, 24.2, 0.62, 1], [18.2, 20.9, 0.42, 3.4], [8.1, 20.3, 0.55, 2], [11, 14.2, 0.5, 0.3]]) {
    const p = at([x, y]);
    put('snow_rock', p.x, ground.landHeight(p.x, p.z), p.z, turn, size);
  }
  const den = at(HOME.den);
  put('penguin_den', den.x, ground.landHeight(den.x, den.z) - 0.04, den.z, 0.75);

  // The pool's edge: broken plates of ice, overlapping, some hanging over the water
  const slabs: Record<'a' | 'b' | 'c', Spot[]> = { a: [], b: [], c: [] };
  const pick = () => slabs[(['a', 'b', 'c'] as const)[Math.floor(random() * 3)]];
  const rim = curve(HOME.pool, true, 0.1);
  let run = 0;
  rim.forEach((p, i) => {
    const q = rim[(i + 1) % rim.length];
    run += Math.hypot(q.x - p.x, q.z - p.z);
    if (run < 0.58) return;
    run = random() * 0.16;
    const along = Math.atan2(q.z - p.z, q.x - p.x);
    // Uneven: big plates, small ones, and gaps where the snow runs down to the water.
    const roll = random();
    if (roll < 0.2) return;
    const big = roll < 0.4 ? 1.5 + random() * 0.6 : 0.6 + random() * 0.6;
    const out = (random() - 0.35) * 0.4;
    pick().push({ x: p.x + Math.sin(along) * out, y: -0.2 + random() * 0.05, z: p.z - Math.cos(along) * out, turn: -along + (random() - 0.5) * 0.5, size: [big, 1, big * (0.75 + random() * 0.4)], tilt: (random() - 0.5) * 0.09 });
  });
  for (const k of ['a', 'b', 'c'] as const) many(`ice_slab_${k}`, slabs[k]);
  // and a few loose ones afloat
  const floes = [[13.4, 21.3, 1.5], [11.3, 19.7, 1.05], [15.6, 20.3, 0.8]].map(([x, y, size], i) => ({ o: put(`ice_slab_${'abc'[i]}` as IceName, at([x, y]).x, WATER_Y, at([x, y]).z, i * 2, size), x: at([x, y]).x, z: at([x, y]).z, i }));

  // Snow drifted against the walls and lying on top of them
  const glass = glassWall(pen.wall.pts);
  const pts = pen.wall.pts;
  const caps: Spot[] = [];
  const drifts: Spot[] = [];
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length];
    const along = Math.atan2(q.z - p.z, q.x - p.x);
    if (!glass[i]) caps.push({ x: p.x, y: 0.56 + random() * 0.05, z: p.z, turn: -along + (random() - 0.5) * 0.4, size: [1 + random() * 0.5, 0.8 + random() * 0.6, 1 + random() * 0.3] });
    if (i % 3 === 0) {
      // Inside is whichever side the enclosure says it is.
      const nx = Math.sin(along);
      const nz = -Math.cos(along);
      const side = pen.wall.contains(p.x + nx * 0.5, p.z + nz * 0.5) ? 1 : -1;
      const x = p.x + nx * side * 0.4;
      const z = p.z + nz * side * 0.4;
      const size = 0.6 + random() * 0.5;
      drifts.push({ x, y: ground.landHeight(x, z) - 0.05, z, turn: -along + (random() - 0.5) * 0.5, size: [size * 1.7, size * (glass[i] ? 0.3 : 0.5 + random() * 0.35), size * 0.9] });
    }
  });
  many('snow_cap', caps);
  many('snow_drift', drifts);

  // The glass: panes between posts, standing on one row of stones
  const pane = new THREE.MeshStandardMaterial({ color: '#cfeefa', roughness: 0.06, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide });
  const shine = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide });
  const frame = new THREE.MeshStandardMaterial({ color: '#3f6878', roughness: 0.55 });
  const first = glass.findIndex((g, i) => g && !glass[(i + pts.length - 1) % pts.length]);
  const count = glass.filter(Boolean).length;
  const posts: P[] = [];
  for (let k = 0; k <= 5; k++) posts.push(pts[(first + Math.round((count * k) / 5)) % pts.length]);
  const beam = (a: P, b: P, y: number, h: number, d: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(Math.hypot(b.x - a.x, b.z - a.z), h, d), mat);
    m.position.set((a.x + b.x) / 2, y, (a.z + b.z) / 2);
    m.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
    group.add(m);
    return m;
  };
  posts.forEach((p, k) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 1.35, 12).translate(0, 0.62, 0), frame);
    post.position.set(p.x, 0, p.z);
    post.castShadow = true;
    group.add(post);
    if (!k) return;
    const a = posts[k - 1];
    beam(a, p, 0.74, 0.92, 0.03, pane);
    for (const y of [0.29, 1.2]) beam(a, p, y, 0.08, 0.1, frame).castShadow = true;
    // A slanting streak of light on each pane
    const s = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.95), shine);
    const f = 0.3 + (k % 3) * 0.14;
    s.position.set(a.x + (p.x - a.x) * f, 0.74, a.z + (p.z - a.z) * f);
    s.rotation.set(0, -Math.atan2(p.z - a.z, p.x - a.x), -0.42, 'YXZ');
    s.translateZ(0.03);
    group.add(s);
  });
  many('snow_cap', posts.map((p) => ({ x: p.x, y: 1.3, z: p.z, turn: random() * 3, size: [0.42, 0.8, 0.62] })));

  // Left by the keepers
  const bucket = at([17.9, 19.6]);
  put('fish_bucket', bucket.x, ground.landHeight(bucket.x, bucket.z), bucket.z, 0.6, 1.25);
  const sign = at([10.2, 11.85]);
  put('penguin_sign', sign.x, 0, sign.z, 0.12, 1.05);

  // Glitter on the snow: specks that catch the sun in turn
  const specks = new Float32Array(260 * 3);
  const phase = new Float32Array(260);
  for (let i = 0, tries = 0; i < 260 && tries < 5000; tries++) {
    const x = (random() - 0.5) * 16 + at([13.8, 0]).x;
    const z = (random() - 0.5) * 18 + at([0, 20.5]).z;
    if (!pen.wall.contains(x, z) || ground.landHeight(x, z) < WATER_Y + 0.1) continue;
    specks.set([x, ground.landHeight(x, z) + 0.05, z], i * 3);
    phase[i++] = random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(specks, 3));
  geo.setAttribute('phase', new THREE.BufferAttribute(phase, 1));
  group.add(
    new THREE.Points(
      geo,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { uTime: clock },
        vertexShader: `attribute float phase; uniform float uTime; varying float vOn;
          void main() { vOn = pow(max(0., sin(uTime * (1. + phase) + phase * 40.)), 14.); vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = 190. * (.5 + phase * .5) / -p.z; }`,
        fragmentShader: `varying float vOn; void main() { vec2 c = abs(gl_PointCoord - .5) * 2.; float star = max(0., 1. - (c.x + c.y) - 3. * c.x * c.y); gl_FragColor = vec4(1., 1., 1., star * vOn); }`,
      }),
    ),
  );

  return (time) => {
    for (const f of floes) {
      f.o.position.set(f.x + Math.sin(time * 0.17 + f.i * 2) * 0.3, WATER_Y + 0.04 + Math.sin(time * 1.2 + f.i) * 0.02, f.z + Math.cos(time * 0.13 + f.i) * 0.25);
      f.o.rotation.set(Math.sin(time * 0.9 + f.i) * 0.03, f.i * 2 + Math.sin(time * 0.1) * 0.4, Math.cos(time * 0.8 + f.i) * 0.03);
    }
  };
}
