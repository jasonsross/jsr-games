import * as THREE from 'three';
import type { AnimatedRig } from '../entities/CharacterController';
import type { Cast } from './watchers';

/** Stand-ins for animals that have no model yet: a few round shapes in the right size and colours. Each is [colour, x, y, z, w, h, d]. */
type Blob = [string, number, number, number, number, number, number];
function standIn(parts: Blob[]): THREE.Group {
  const g = new THREE.Group();
  for (const [color, x, y, z, w, h, d] of parts) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), new THREE.MeshStandardMaterial({ color, roughness: 1 }));
    m.position.set(x, y, z);
    m.scale.set(w, h, d);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  }
  return g;
}
const both = (color: string, x: number, ...rest: [number, number, number, number, number]): Blob[] => [[color, x, ...rest], [color, -x, ...rest]];
const redPanda = () => standIn([
  ['#b9502a', 0, 0.42, 0, 0.5, 0.5, 0.85], ['#c8622f', 0, 0.68, 0.5, 0.52, 0.46, 0.44], ['#fff3e2', 0, 0.6, 0.69, 0.26, 0.2, 0.18], ['#2b1a14', 0, 0.64, 0.79, 0.07, 0.06, 0.06],
  ...both('#fff3e2', 0.2, 0.93, 0.46, 0.17, 0.2, 0.09), ...both('#2b1a14', 0.17, 0.15, 0.25, 0.15, 0.32, 0.16), ...both('#2b1a14', 0.17, 0.15, -0.25, 0.15, 0.32, 0.16),
  ['#b9502a', 0, 0.45, -0.6, 0.26, 0.28, 0.5], ['#e0a46c', 0, 0.52, -0.9, 0.27, 0.28, 0.3], ['#8a3a1e', 0, 0.58, -1.12, 0.24, 0.25, 0.3],
]);
const peacock = (open: boolean) => standIn([
  ['#1f5fb8', 0, 0.62, 0, 0.42, 0.42, 0.66], ['#2470d0', 0, 0.95, 0.26, 0.18, 0.6, 0.2], ['#2470d0', 0, 1.25, 0.32, 0.22, 0.22, 0.25], ['#e0b04a', 0, 1.23, 0.47, 0.07, 0.07, 0.16], ...both('#8a7350', 0.1, 0.2, 0, 0.05, 0.42, 0.05),
  ...(open
    ? [...Array.from({ length: 9 }, (_, i): Blob => { const a = -1.25 + i * 0.3125; return ['#2f9a6a', Math.sin(a) * 0.8, 0.6 + Math.cos(a) * 0.8, -0.25, 0.42, 0.42, 0.06]; }),
      ...Array.from({ length: 9 }, (_, i): Blob => { const a = -1.25 + i * 0.3125; return ['#2b55b0', Math.sin(a) * 0.84, 0.6 + Math.cos(a) * 0.84, -0.21, 0.17, 0.17, 0.05]; })]
    : [['#2f9a6a', 0, 0.5, -0.9, 0.34, 0.16, 1.5] as Blob]),
]);
const rhino = () => standIn([
  ['#8b8983', 0, 0.95, 0, 1.15, 1.15, 2], ['#96938c', 0, 0.95, 0.55, 1.1, 1.1, 0.8], ['#8b8983', 0, 0.85, 1.25, 0.66, 0.66, 0.95], ['#8b8983', 0, 0.72, 1.62, 0.48, 0.48, 0.5], ['#e5dcc4', 0, 1.12, 1.72, 0.14, 0.5, 0.16],
  ...both('#a5a199', 0.25, 1.24, 1.02, 0.17, 0.3, 0.12), ...both('#26221e', 0.29, 0.98, 1.4, 0.07, 0.09, 0.07), ...both('#7c7a74', 0.34, 0.3, 0.6, 0.38, 0.75, 0.4), ...both('#7c7a74', 0.34, 0.3, -0.6, 0.38, 0.75, 0.4),
]);

/** Bamboo Jungle's animals, each in its place. Only the pandas are finished models. */
export function bambooAnimals(panda: AnimatedRig): Cast {
  return ({ place, copy }) => {
    const big = (o: THREE.Object3D, s: number) => (o.scale.setScalar(s), o);
    place(copy(panda), [12.4, 27], 0.5, undefined, panda, true);
    place(copy(panda), [14.6, 24], 0.2, undefined, panda, true);
    place(big(copy(panda), 0.55), [15.4, 24.6], -0.5, undefined, panda, true);
    place(copy(panda), [23.4, 29], -0.4, undefined, panda, true);
    place(copy(panda), [11.2, 23], 0.9, undefined, panda, true);
    place(redPanda(), [2.3, 32.2], 1.1);
    place(redPanda(), [3.9, 36.2], 0.9);
    place(big(redPanda(), 0.6), [6.4, 39.4], 0.6);
    place(peacock(true), [25.6, 15.4], 0.3);
    place(peacock(false), [27.3, 15.2], -0.6);
    place(big(peacock(false), 0.75), [24.6, 16.9], 1.2);
    place(rhino(), [27, 4.1], 0.9, -0.55);
    place(rhino(), [31, 5], -0.5);
    place(big(rhino(), 0.5), [29.9, 6], 0.3);
    return null;
  };
}
