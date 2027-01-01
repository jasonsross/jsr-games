import * as THREE from 'three';
import { WATER_Y, type Ground } from './Ground';
import { at, ROCKY as LEVEL } from './layout';
import type { Spot } from './kit';

export const COVE_KIT = ['puffin_cliff', 'sea_ice', 'flat_rock_a', 'flat_rock_b'] as const;
type Piece = (typeof COVE_KIT)[number] | 'ice_slab_a' | 'ice_slab_b' | 'ice_slab_c';

/** The height of the highest of these things here, or null if none is. */
export function topOf(things: THREE.Object3D[]): (x: number, z: number) => { y: number; steep: number } | null {
  const ray = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  for (const t of things) t.updateWorldMatrix(true, true);
  return (x, z) => {
    ray.set(new THREE.Vector3(x, 12, z), down);
    const hit = ray.intersectObjects(things, true)[0];
    return hit ? { y: hit.point.y, steep: 1 - Math.abs(hit.face?.normal.y ?? 1) } : null;
  };
}

interface Tools {
  kit: Record<Piece, THREE.Group>;
  put: (n: Piece, x: number, y: number, z: number, turn?: number, size?: number) => THREE.Object3D;
  random: () => number;
}

/** One cold sea cove: the puffins' cliff, sea ice to walk across, and flat rocks for the sea lions. */
export function buildCove(ground: Ground, { kit, put, random }: Tools): { solid: THREE.Object3D[]; greens: [Spot, number][]; update: (time: number) => void } {
  const cove = ground.enclosures.find((e) => e.id === 'cove')!;
  const top = at(LEVEL.cliff.net.top);
  const cliff = put('puffin_cliff', top.x, 0, top.z);

  kit.sea_ice.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (!m) return;
    Object.assign(m, { emissive: new THREE.Color('#8fd0f2'), emissiveMap: m.map, emissiveIntensity: 0.1 });
  });
  const start = at(LEVEL.iceBridge.pts[0]);
  put('sea_ice', start.x, 0, start.z);

  const solid = [cliff];
  cove.rocks.forEach((r, i) => solid.push(put(i % 2 ? 'flat_rock_b' : 'flat_rock_a', r.x, Math.max(ground.landHeight(r.x, r.z), WATER_Y - r.r * 0.1), r.z, i * 2.1, r.r)));

  // Pieces broken off the ice, drifting beside it
  const ice = ground.crossings[1];
  const floes = Array.from({ length: 13 }, (_, i) => {
    const k = Math.floor((0.2 + 0.62 * random()) * (ice.line.length - 1));
    const side = i % 2;
    const out = 1 + (2.3 + random() * 1.3) / (ice.w / 2);
    const x = ice.line[k].x + (ice.rails[side][k].x - ice.line[k].x) * out;
    const z = ice.line[k].z + (ice.rails[side][k].z - ice.line[k].z) * out;
    return { o: put(`ice_slab_${'abc'[i % 3]}` as Piece, x, WATER_Y, z, 0, 0.6 + random() * 1.1), x, z, i };
  });

  // Tufts and sea pinks wherever there is turf
  const surface = topOf([cliff]);
  const greens: [Spot, number][] = [];
  const [low, high] = [new THREE.Box3().setFromObject(cliff).min, new THREE.Box3().setFromObject(cliff).max];
  for (let i = 0; i < 620; i++) {
    const x = low.x + random() * (high.x - low.x);
    const z = low.z + random() * (high.z - low.z);
    const pick = random();
    if (!ground.climbs[1].rock.contains(x, z) || Math.hypot(x - top.x, z - top.z) < 0.8) continue;
    const hit = surface(x, z);
    if (!hit || hit.y < 2.5 || hit.y > 4.7 || hit.steep > 0.28) continue;
    greens.push([{ x, y: hit.y - 0.02, z, turn: random() * 6.28, size: 0.5 + random() * 0.5 }, pick]);
  }

  return {
    solid,
    greens,
    update(time) {
      for (const f of floes) {
        f.o.position.set(f.x + Math.sin(time * 0.15 + f.i * 2) * 0.12, WATER_Y + 0.05 + Math.sin(time * 1.1 + f.i) * 0.02, f.z + Math.cos(time * 0.12 + f.i) * 0.12);
        f.o.rotation.set(Math.sin(time * 0.9 + f.i) * 0.03, f.i * 2.3 + Math.sin(time * 0.08 + f.i) * 0.3, Math.cos(time * 0.8 + f.i) * 0.03);
      }
    },
  };
}
