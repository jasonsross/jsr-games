import * as THREE from 'three';

/** How far beyond the edge of the screen copies are kept, in metres, and how far the camera may move before looking again. */
const SPARE = 1.6;
const STEP = 0.8;

const m4 = new THREE.Matrix4();

/**
 * Many copies of one model, drawn together. Only the copies on the screen are handed to the graphics chip: with whole
 * patches, two out of three triangles were drawn where nobody could see them.
 */
export class Copies extends THREE.InstancedMesh {
  /** Every copy's place, on the screen or not. */
  places: Float32Array = new Float32Array(0);
  private roots?: Float32Array;
  /** Middle and reach of each copy. */
  private balls = new Float32Array(0);
  private shown = new Uint16Array(0);
  private changed = false;

  /** Call once, when every copy has been placed. */
  ready(): this {
    this.places = this.instanceMatrix.array.slice() as Float32Array;
    this.roots = this.geometry.attributes.aRoot?.array.slice() as Float32Array | undefined;
    this.shown = Uint16Array.from({ length: this.count }, (_, i) => i);
    this.balls = new Float32Array(this.count * 4);
    this.geometry.computeBoundingSphere();
    const ball = new THREE.Sphere();
    for (let i = 0; i < this.count; i++) {
      ball.copy(this.geometry.boundingSphere!).applyMatrix4(m4.fromArray(this.places, i * 16));
      this.balls.set([...ball.center.toArray(), ball.radius + SPARE], i * 4);
    }
    this.computeBoundingSphere();
    this.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    return this;
  }

  root(i: number): number {
    return this.roots![i];
  }

  /** Moves one copy. Seen from the next picture on. */
  place(i: number, m: THREE.Matrix4): void {
    m.toArray(this.places, i * 16);
    this.changed = true;
  }

  /** Keeps the copies inside these planes; all of them if there are none. */
  show(planes: THREE.Plane[]): void {
    const { balls, shown, places, roots } = this;
    const of = places.length / 16;
    let n = 0;
    let same = !this.changed;
    each: for (let i = 0; i < of; i++) {
      const k = i * 4;
      for (const { normal: a, constant } of planes) if (a.x * balls[k] + a.y * balls[k + 1] + a.z * balls[k + 2] + constant < -balls[k + 3]) continue each;
      if (shown[n] !== i) {
        shown[n] = i;
        same = false;
      }
      n++;
    }
    if (same && n === this.count) return;
    this.changed = false;
    this.count = n;
    if (!n) return;
    const to = this.instanceMatrix;
    for (let j = 0; j < n; j++) for (let e = 0; e < 16; e++) to.array[j * 16 + e] = places[shown[j] * 16 + e];
    to.clearUpdateRanges();
    to.addUpdateRange(0, n * 16);
    to.needsUpdate = true;
    if (!roots) return;
    const root = this.geometry.attributes.aRoot as THREE.InstancedBufferAttribute;
    for (let j = 0; j < n; j++) root.array[j] = roots[shown[j]];
    root.clearUpdateRanges();
    root.addUpdateRange(0, n);
    root.needsUpdate = true;
  }

  get moved(): boolean {
    return this.changed;
  }
}

/** Keeps every patch of copies to what the camera sees. */
export class OnScreen {
  private readonly all: Copies[] = [];
  private readonly planes = new THREE.Frustum();
  private readonly was = { at: new THREE.Vector3(1e9, 0, 0), turn: new THREE.Quaternion(), lens: new THREE.Matrix4() };

  constructor(scene: THREE.Object3D) {
    scene.traverse((o) => o instanceof Copies && this.all.push(o));
  }

  /** Every copy again, seen or not. */
  everything(): void {
    for (const c of this.all) c.show([]);
    this.was.at.set(1e9, 0, 0);
  }

  /** Before each picture. Looks again only once the camera has moved a little, turned or zoomed. */
  update(camera: THREE.PerspectiveCamera): void {
    const { at, turn, lens } = this.was;
    const still = at.distanceTo(camera.position) < STEP && Math.abs(turn.dot(camera.quaternion)) > 0.999999 && lens.equals(camera.projectionMatrix);
    if (!still) {
      at.copy(camera.position);
      turn.copy(camera.quaternion);
      lens.copy(camera.projectionMatrix);
      camera.updateMatrixWorld();
      this.planes.setFromProjectionMatrix(m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    }
    for (const c of this.all) if (!still || c.moved) c.show(this.planes.planes);
  }
}
