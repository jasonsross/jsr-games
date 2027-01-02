import * as THREE from 'three';
import type { ModelLoader } from '../ModelLoader';
import type { Ground } from './Ground';
import type { Spot, Tools } from './kit';
import { at, LEVEL } from './layout';
import { sway } from './materials';
import { SeeThrough } from './seeThrough';

/** The same places every time, so the level never changes between visits. */
export function dice(seed: number): () => number {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

/** The ground and water pictures that every level uses. */
export interface Pictures {
  grass: THREE.Texture;
  sand: THREE.Texture;
  waves: THREE.Texture;
  light: THREE.Texture;
}
export async function loadPictures(): Promise<Pictures> {
  const texture = async (name: string, colors = true) => {
    const t = await new THREE.TextureLoader().loadAsync(`./textures/${name}.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (colors) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  const [grass, sand, waves, light] = await Promise.all([texture('grass'), texture('sand_paddock'), texture('water_waves', false), texture('water_light', false)]);
  return { grass, sand, waves, light };
}

/** Fetches models, each given as [folder, name]. `each` is called with the share that's in, up to 1. */
export async function loadKit<N extends string>(loader: ModelLoader, models: (readonly [string, N])[], each: (share: number) => void): Promise<Record<N, THREE.Group>> {
  let done = 0;
  const loaded = models.map(async ([dir, n]) => {
    const { scene } = await loader.loadAsync(`./models/${dir}/${n}.glb`);
    each(++done / models.length);
    return [n, scene] as const;
  });
  return Object.fromEntries(await Promise.all(loaded)) as Record<N, THREE.Group>;
}

/** A golden key over each of the layout's key places. */
export function hangKeys(ground: Ground, model: THREE.Object3D, group: THREE.Group): THREE.Group[] {
  return LEVEL.keys.map((k) => {
    const key = new THREE.Group();
    key.add(model.clone());
    const box = new THREE.Box3().setFromObject(key);
    const size = 0.95 / Math.max(...box.getSize(new THREE.Vector3()).toArray());
    key.children[0].scale.multiplyScalar(size);
    key.children[0].position.copy(box.getCenter(new THREE.Vector3()).multiplyScalar(-size));
    key.position.set(at(k.at).x, ground.keyHeight(k.at) + 0.95, at(k.at).z);
    key.traverse((m) => (m.castShadow = true));
    group.add(key);
    return key;
  });
}

/**
 * Ways to put a kit's models into a level. `thin`: gates that move and things too thin to hide anyone, which are never seen through.
 * Call `settle` when everything placed with `put` stands where it will stay.
 */
export function makeTools<N extends string>(ground: Ground, kit: Record<N, THREE.Group>, group: THREE.Group, random: () => number, thin: NoInfer<N>[]): { tools: Tools<N>; seeThrough: SeeThrough; settle: () => void } {
  /** Anything tall enough to hide an animal is seen through. Not gates that move, or what's too thin to hide anyone. */
  const seeThrough = new SeeThrough();
  const tall = Object.fromEntries(Object.entries<THREE.Group>(kit).map(([n, o]) => [n, !thin.includes(n as N) && new THREE.Box3().setFromObject(o).max.y])) as Record<N, number | false>;
  const placed: [N, THREE.Object3D][] = [];

  const put = (n: N, x: number, y: number, z: number, turn = 0, size = 1, parent: THREE.Object3D = group) => {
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
  const many = (n: N, spots: Spot[], wind = 0, shadow = true) => {
    if (!spots.length) return;
    const areas = new Map<string, Spot[]>();
    for (const s of spots) {
      const key = spots.length > 12 ? `${Math.floor(s.x / AREA)},${Math.floor(s.z / AREA)}` : '';
      (areas.get(key) ?? areas.set(key, []).get(key)!).push(s);
    }
    for (const some of areas.values()) batch(n, some, wind, shadow);
  };
  const windy = new Map<THREE.Material, THREE.Material>();
  const batch = (n: N, spots: Spot[], wind: number, shadow: boolean) => {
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

  return { tools: { group, kit, put, many, random }, seeThrough, settle: () => placed.forEach(([n, o]) => seeThrough.object(n, o)) };
}
