import * as THREE from 'three';
import { WATER_Y, type Ground } from './Ground';
import type { Spot, Tools } from './kit';
import { at, LEVEL } from './layout';
import { clock } from './materials';

const HOME = LEVEL.enclosures.find((e) => e.id === 'otters')! as (typeof LEVEL.enclosures)[number] & { stream: { w: number; pts: number[][] }; logs: number[][]; den: number[] };

/** Where the water lands at the head of the stream. */
export const SPLASH = (() => {
  const [a, b] = HOME.stream.pts.map(at);
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  const d = { x: (b.x - a.x) / len, z: (b.z - a.z) / len };
  return { top: { x: a.x + d.x * 0.35, z: a.z + d.z * 0.35 }, foot: { x: a.x + d.x * 1.45, z: a.z + d.z * 1.45 }, turn: Math.atan2(-d.z, d.x) };
})();

/** A river for otters: a little waterfall, a pebbly stream with reeds, mossy logs to climb, and a holt dug in under a tree stump. */
export function buildOtterHome(ground: Ground, { group, put, many, random, light }: Tools): void {
  const pen = ground.enclosures.find((e) => e.id === 'otters')!;
  const stream = pen.stream!;
  const half = stream.w / 2;

  put('waterfall_rocks', SPLASH.top.x, -0.22, SPLASH.top.z, SPLASH.turn, 0.95);
  const fall = waterfall();
  fall.position.set(SPLASH.top.x, -0.22, SPLASH.top.z);
  fall.rotation.y = SPLASH.turn;
  fall.scale.setScalar(0.95);
  group.add(fall);

  const den = at(HOME.den);
  put('otter_holt', den.x, ground.landHeight(den.x, den.z) - 0.05, den.z, 0.15, 0.8);
  const logs = HOME.logs.map(([x, y, length, turn]) => ({ ...at([x, y]), length, turn: (turn * Math.PI) / 180 }));
  for (const l of logs) put('mossy_log', l.x, 0.06, l.z, l.turn, l.length / 2);
  pen.rocks.forEach((r, i) => put(i % 2 ? 'moss_rock_b' : 'moss_rock_a', r.x, Math.max(ground.landHeight(r.x, r.z), WATER_Y - r.r * 0.25), r.z, i * 1.9, r.r));

  const spots: Record<'reeds' | 'fern' | 'grass' | 'rock_c' | 'arctic_poppy', Spot[]> = { reeds: [], fern: [], grass: [], rock_c: [], arctic_poppy: [] };
  const box = new THREE.Box2();
  for (const p of pen.wall.pts) box.expandByPoint(new THREE.Vector2(p.x, p.z));
  const size = box.getSize(new THREE.Vector2());
  const walk = ground.crossings[0];
  for (let i = 0; i < size.x * size.y * (light ? 7 : 14); i++) {
    const x = box.min.x + random() * size.x;
    const z = box.min.y + random() * size.y;
    const wall = pen.wall.depth(x, z, 2);
    if (wall < 0.35) continue;
    const bank = stream.line.distance(x, z, 4) - half;
    const over = Math.min(...walk.line.map((p) => Math.hypot(p.x - x, p.z - z))) - walk.w / 2;
    const pick = random();
    const clump = Math.sin(x * 1.3 + Math.sin(z) * 1.2) * Math.sin(z * 1.5 - x * 0.4);
    const spot = { x, y: ground.landHeight(x, z) - 0.02, z, turn: random() * 6.28, size: 0.8 + random() * 0.5 };
    const clear = Math.hypot(x - SPLASH.top.x, z - SPLASH.top.z) > 1.2 && Math.hypot(x - den.x, z - den.z + 0.1) > 1.05 && logs.every((l) => Math.hypot(x - l.x, z - l.z) > 0.5);
    if (!clear || over < 0.1) continue;
    // Pebbles in the shallows and along the bank, reeds in clumps at the water's edge
    if (bank > -0.45 && bank < 0.4 && pick < 0.4) spots.rock_c.push({ ...spot, size: 0.05 + random() ** 2 * 0.17 });
    else if (bank > -0.25 && bank < 0.5 && clump > 0.25 && pick < 0.8) spots.reeds.push({ ...spot, size: 0.75 + random() * 0.45 });
    else if (bank > 0.35) {
      const shade = wall < 1 || logs.some((l) => Math.hypot(x - l.x, z - l.z) < 1.3) || Math.hypot(x - den.x, z - den.z) < 1.9;
      if (pick < (shade ? 0.09 : 0.015)) spots.fern.push({ ...spot, size: 0.7 + random() * 0.5 });
      else if (pick < 0.13 && clump < -0.35) spots.arctic_poppy.push(spot);
      else if (pick < 0.62) spots.grass.push(spot);
    }
  }
  many('rock_c', spots.rock_c);
  many('reeds', spots.reeds, 0.09);
  many('fern', spots.fern, 0.06);
  many('grass', spots.grass, 0.14, false);
  many('arctic_poppy', spots.arctic_poppy, 0.1, false);
}

/** Water sliding over the lip, hitting a ledge and dropping into the stream, along +x. */
function waterfall(): THREE.Mesh {
  const line = new THREE.CatmullRomCurve3([[-0.7, 0.86], [-0.2, 0.86], [0.32, 0.78], [0.58, 0.45], [0.72, 0.34], [1, 0.27], [1.16, -0.02], [1.2, -0.3]].map(([x, y]) => new THREE.Vector3(x, y, 0)));
  const [rows, cols] = [40, 8];
  const geo = new THREE.PlaneGeometry(1, 1, cols, rows);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let j = 0; j <= rows; j++) {
    const p = line.getPointAt(j / rows);
    for (let i = 0; i <= cols; i++) {
      const s = (i / cols - 0.5) * 2;
      const k = j * (cols + 1) + i;
      pos.setXYZ(k, p.x + 0.05 * (1 - s * s), p.y + 0.03 * (1 - s * s), s * (0.26 + 0.2 * (j / rows)));
      uv.setXY(k, s, (j / rows) * line.getLength());
    }
  }
  geo.computeVertexNormals();
  return new THREE.Mesh(
    geo,
    new THREE.ShaderMaterial({
      transparent: true,
      side: THREE.DoubleSide,
      uniforms: { uTime: clock },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: /* glsl */ `
        uniform float uTime; varying vec2 vUv;
        float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
        void main() {
          float run = vUv.y - uTime * 1.5;
          float streak = noise(vec2(vUv.x * 7., run * 1.6)) * .6 + noise(vec2(vUv.x * 15. + 4., run * 3.2)) * .4;
          float white = smoothstep(.42, .72, streak + .16 * smoothstep(.9, 2.2, vUv.y));
          float edge = 1. - smoothstep(.72, 1., abs(vUv.x) + .22 * (noise(vec2(vUv.x * 3. + 8., run * 2.)) - .5));
          gl_FragColor = vec4(mix(vec3(.10, .36, .46), vec3(.86, .96, 1.), white), edge * .93);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
}
