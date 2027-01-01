import * as THREE from 'three';
import { WATER_Y } from './Ground';

const PRINTS = 160;
const RINGS = 48;
const DROPS = 160;
/** How long a footprint lasts, in seconds. */
const LAST = 22;
const NOWHERE = new THREE.Matrix4().makeScale(0, 0, 0);

export type Foot = 'monkey' | 'penguin' | 'keeper';

/** A set of copies drawn together, used over and over: the oldest makes room for the newest. */
function pool(geo: THREE.BufferGeometry, mat: THREE.Material, n: number, extra: number): { mesh: THREE.InstancedMesh; extra: THREE.InstancedBufferAttribute } {
  const attr = new THREE.InstancedBufferAttribute(new Float32Array(n * extra), extra);
  geo.setAttribute('aOwn', attr);
  const mesh = new THREE.InstancedMesh(geo, mat, n);
  for (let i = 0; i < n; i++) mesh.setMatrixAt(i, NOWHERE);
  mesh.frustumCulled = false;
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 60);
  return { mesh, extra: attr };
}

const VERTEX = (own: string) => /* glsl */ `
  attribute ${own} aOwn;
  varying ${own} vOwn;
  varying vec2 vUv;
  void main() {
    vUv = uv * 2. - 1.;
    vOwn = aOwn;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
  }`;
const FINISH = '#include <tonemapping_fragment>\n#include <colorspace_fragment>';

/** What is left behind for a while: footprints in the snow, rings on the water, and drops in the air. */
export class Marks {
  readonly group = new THREE.Group();
  private readonly now = { value: 0 };
  private readonly prints;
  private readonly rings;
  private readonly drops;
  private readonly flying: { at: THREE.Vector3; vel: THREE.Vector3; size: number; on: boolean }[] = [];
  private readonly next = { print: 0, ring: 0, drop: 0 };
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();

  constructor() {
    const flat = () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    // aOwn: when it was made, and whose foot: 0 a monkey's, 1 a penguin's, 2 a boot
    this.prints = pool(flat(), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, uniforms: { uNow: this.now },
      vertexShader: VERTEX('vec2'),
      fragmentShader: /* glsl */ `
        uniform float uNow;
        varying vec2 vOwn, vUv;
        float spot(vec2 at, vec2 size) { return length((vUv - at) / size); }
        void main() {
          float d;
          if (vOwn.y < .5) {
            d = spot(vec2(0., .22), vec2(.42, .5));
            for (float i = -1.5; i < 2.; i++) d = min(d, spot(vec2(i * .29, -.5 - .16 * (1. - abs(i) * .6)), vec2(.15, .27)));
          } else if (vOwn.y < 1.5) {
            d = spot(vec2(0., .5), vec2(.3, .32));
            for (float i = -1.; i < 2.; i++) { vec2 p = vUv - vec2(0., .4); float k = clamp(-p.y / .95, 0., 1.); d = min(d, length(vec2(p.x - i * .55 * k, p.y + k * .95)) / mix(.16, .2, k)); }
          } else d = min(spot(vec2(0., -.25), vec2(.46, .62)), spot(vec2(0., .66), vec2(.36, .28)));
          float age = (uNow - vOwn.x) / ${LAST}.;
          float a = smoothstep(1.08, .8, d) * (1. - smoothstep(.55, 1., age)) * .8;
          if (a < .01) discard;
          // Pressed in: blue shade, darkest along the edge nearest the sun
          gl_FragColor = vec4(mix(vec3(.16, .30, .52), vec3(.34, .50, .74), smoothstep(-.5, .5, vUv.y * .7 + vUv.x * .5)), a);
          ${FINISH}
        }`,
    }), PRINTS, 2);
    // aOwn: when it was made, how long it lasts, how strong
    this.rings = pool(flat(), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uNow: this.now },
      vertexShader: VERTEX('vec3'),
      fragmentShader: /* glsl */ `
        uniform float uNow;
        varying vec3 vOwn;
        varying vec2 vUv;
        void main() {
          float age = (uNow - vOwn.x) / vOwn.y;
          if (age < 0. || age > 1.) discard;
          float d = length(vUv), at = .15 + .8 * sqrt(age);
          float turn = atan(vUv.y, vUv.x);
          float rough = .012 * (sin(turn * 9. + vOwn.x * 7.) + sin(turn * 17. - vOwn.x * 3.));
          float wide = mix(.11, .035, age);
          float a = smoothstep(wide, 0., abs(d + rough - at)) + .55 * smoothstep(wide, 0., abs(d + rough - at * .6));
          gl_FragColor = vec4(vec3(.93, .98, 1.), min(1., a) * vOwn.z * (1. - age) * (1. - age));
          ${FINISH}
        }`,
    }), RINGS, 3);
    this.rings.mesh.renderOrder = 3;
    const drop = new THREE.MeshStandardMaterial({ color: '#dff4fb', roughness: 0.15, emissive: '#8fcde4', emissiveIntensity: 0.35 });
    this.drops = pool(new THREE.IcosahedronGeometry(1, 1), drop, DROPS, 1);
    for (let i = 0; i < DROPS; i++) this.flying.push({ at: new THREE.Vector3(), vel: new THREE.Vector3(), size: 0, on: false });
    this.group.add(this.prints.mesh, this.rings.mesh, this.drops.mesh);
  }

  clear(): void {
    for (const { mesh } of [this.prints, this.rings, this.drops]) {
      for (let i = 0; i < mesh.count; i++) mesh.setMatrixAt(i, NOWHERE);
      mesh.instanceMatrix.needsUpdate = true;
    }
    for (const f of this.flying) f.on = false;
  }

  private static readonly SIZE: Record<Foot, [number, number, number]> = { monkey: [0, 0.27, 0.33], penguin: [1, 0.32, 0.34], keeper: [2, 0.21, 0.44] };

  /** One foot in the snow. `side`: -1 left, 1 right. */
  print(foot: Foot, x: number, y: number, z: number, yaw: number, side: number): void {
    const i = this.next.print++ % PRINTS;
    const [kind, w, l] = Marks.SIZE[foot];
    const out = foot === 'keeper' ? 0.14 : 0.13;
    this.q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw - side * 0.18);
    this.m.compose(this.v.set(x + Math.cos(yaw) * out * side, y + 0.06, z - Math.sin(yaw) * out * side), this.q, new THREE.Vector3(w, 1, l));
    this.prints.mesh.setMatrixAt(i, this.m);
    this.prints.mesh.instanceMatrix.needsUpdate = true;
    this.prints.extra.setXY(i, this.now.value, kind).needsUpdate = true;
  }

  /** A ring spreading on the water, up to `size` metres across. */
  ring(x: number, z: number, size: number, seconds: number, strength: number, delay = 0): void {
    const i = this.next.ring++ % RINGS;
    this.m.compose(this.v.set(x, WATER_Y + 0.03, z), this.q.identity(), new THREE.Vector3(size, 1, size));
    this.rings.mesh.setMatrixAt(i, this.m);
    this.rings.mesh.instanceMatrix.needsUpdate = true;
    this.rings.extra.setXYZ(i, this.now.value + delay, seconds, strength).needsUpdate = true;
  }

  /** Something lands in the water. `size`: 1 for one of our animals. */
  splash(x: number, z: number, size: number): void {
    this.ring(x, z, 3.2 * size, 1.3, 0.9);
    this.ring(x, z, 2.4 * size, 1.4, 0.6, 0.22);
    const n = Math.round(26 * size);
    for (let i = 0; i < n; i++) this.drop(x, z, (i / n) * 6.283 + Math.random() * 0.4, 0.28 * size, (0.7 + Math.random() * 1.5) * size, (2.4 + Math.random() * 2.3) * Math.sqrt(size), 0.035 + Math.random() * 0.05);
  }
  /** A few drops flicked up by swimming. */
  flick(x: number, z: number): void {
    for (let i = 0; i < 3; i++) this.drop(x, z, Math.random() * 6.283, 0.2, 0.5 + Math.random() * 0.5, 1 + Math.random() * 0.9, 0.022 + Math.random() * 0.025);
  }
  private drop(x: number, z: number, turn: number, from: number, out: number, up: number, size: number): void {
    const f = this.flying[this.next.drop++ % DROPS];
    f.at.set(x + Math.cos(turn) * from, WATER_Y, z + Math.sin(turn) * from);
    f.vel.set(Math.cos(turn) * out, up, Math.sin(turn) * out);
    Object.assign(f, { size, on: true });
  }

  update(time: number, dt: number): void {
    this.now.value = time;
    let any = false;
    const size = new THREE.Vector3();
    this.flying.forEach((f, i) => {
      if (!f.on) return;
      any = true;
      f.vel.y -= 9.5 * dt;
      f.at.addScaledVector(f.vel, dt);
      if (f.at.y < WATER_Y - 0.05) {
        f.on = false;
        this.drops.mesh.setMatrixAt(i, NOWHERE);
        return;
      }
      // Stretched along the way it flies
      this.q.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, this.v.copy(f.vel).normalize());
      this.drops.mesh.setMatrixAt(i, this.m.compose(f.at, this.q, size.set(f.size, f.size * (1 + f.vel.length() * 0.18), f.size)));
    });
    if (any) this.drops.mesh.instanceMatrix.needsUpdate = true;
  }
}
