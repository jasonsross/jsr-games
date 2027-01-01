import * as THREE from 'three';

interface Point {
  x: number;
  y: number;
  z: number;
}

const eye = new THREE.Vector3();

/**
 * Where a far-off place is on the screen (from -1 to 1, or beyond), seen from someone's position. What lies behind the
 * camera has no place on a screen, and the sums would turn it back to front. So follow the line towards it only as far
 * as the camera can see: that's the same direction.
 */
export function towards(camera: THREE.Camera, from: Point, to: Point): THREE.Vector3 {
  const ahead = (p: Point) => -eye.set(p.x, p.y, p.z).applyMatrix4(camera.matrixWorldInverse).z;
  const [a, b, least] = [ahead(from), ahead(to), 2];
  const k = b < least && a > least ? (a - least) / (a - b) : 1;
  return new THREE.Vector3(from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k, from.z + (to.z - from.z) * k).project(camera);
}

/** Where the marker goes: over the place itself if that's on screen; if not, at the screen's edge on the way there. `turn` is the arrow's angle in degrees. */
export function markerAt(w: number, h: number, me: readonly [number, number], goal: readonly [number, number]): { x: number; y: number; turn: number; inView: boolean } {
  const pad = 62;
  // Clear of the buttons: pause and camera at the top right, the stick and the animal's button at the bottom.
  const top = (x: number) => (x > w - 150 ? 190 : 92);
  const bottom = (x: number) => (x < 170 || x > w - 210 ? h - 178 : h - pad);
  const fits = (x: number, y: number) => x >= pad && x <= w - pad && y >= top(x) && y <= bottom(x);
  const [gx, gy] = goal;
  if (fits(gx, gy)) return { x: gx, y: gy, turn: 90, inView: true };
  const sx = THREE.MathUtils.clamp(me[0], pad, w - pad);
  const sy = THREE.MathUtils.clamp(me[1], top(sx), bottom(sx));
  const [dx, dy] = [gx - sx, gy - sy];
  let [near, far] = [0, 1];
  for (let i = 0; i < 24; i++) {
    const k = (near + far) / 2;
    if (fits(sx + dx * k, sy + dy * k)) near = k;
    else far = k;
  }
  return { x: sx + dx * near, y: sy + dy * near, turn: (Math.atan2(dy, dx) * 180) / Math.PI, inView: false };
}
