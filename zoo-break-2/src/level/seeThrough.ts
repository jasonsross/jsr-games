import * as THREE from 'three';

const CELL = 0.2;
/** How solid something still looks while you're behind it. */
const FAINT = 0.38;
/** Parts of a body to look for, as [to the right, up], in metres. */
const BODY = [[0, 0.15], [-0.22, 0.4], [0.22, 0.4], [0, 0.45], [0, 0.75]] as const;

/** Cliffs stay solid, or whatever stands on them would float. Anyone behind shows through the rock instead. */
const LAND = new Set(['crag', 'puffin_cliff', 'ice_ledges', 'waterfall_rocks', 'penguin_den', 'pagoda_rock', 'tree_stump']);

type Cells = Set<number>;
const key = (x: number, y: number, z: number) => (x + 512) * 1048576 + (y + 512) * 1024 + z + 512;

/** Which small cubes of space a model fills, so "is this in the way?" is quick to answer. */
function fill(parts: THREE.Mesh[], root: THREE.Matrix4): Cells {
  const cells: Cells = new Set();
  const back = root.clone().invert();
  const [a, b, c, p] = [0, 1, 2, 3].map(() => new THREE.Vector3());
  for (const mesh of parts) {
    const m = new THREE.Matrix4().multiplyMatrices(back, mesh.matrixWorld);
    const pos = mesh.geometry.attributes.position;
    const index = mesh.geometry.index;
    for (let i = 0; i < (index?.count ?? pos.count); i += 3) {
      [a, b, c].forEach((v, k) => v.fromBufferAttribute(pos, index ? index.getX(i + k) : i + k).applyMatrix4(m));
      const n = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), a.distanceTo(c), b.distanceTo(c)) / (CELL * 0.8)));
      for (let u = 0; u <= n; u++) {
        for (let v = 0; v <= n - u; v++) {
          p.copy(a).multiplyScalar(n - u - v).addScaledVector(b, u).addScaledVector(c, v).divideScalar(n * CELL);
          cells.add(key(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)));
        }
      }
    }
  }
  return cells;
}

interface Thing {
  name: string;
  cells: () => Cells;
  /** From the world to the model. */
  into: () => THREE.Matrix4;
  x: number;
  z: number;
  /** Top, and how far it reaches from its middle. */
  top: number;
  reach: number;
  /** Swaps the solid object for a faint one, or back. */
  ghost: (on: boolean) => THREE.Material[];
  faint: THREE.Material[];
  fade: number;
  hides: boolean;
  /** Seconds since it last hid someone. */
  since: number;
}

const unseen = new Map<THREE.Material, THREE.Material>();
/** The faint look is drawn in two goes: first only how far away each part is, then the nearest parts. So leaves don't pile up. */
function pair(mat: THREE.Material): [THREE.Material, THREE.Material] {
  const like = (m: THREE.Material) => {
    m.transparent = true;
    m.onBeforeCompile = mat.onBeforeCompile;
    m.customProgramCacheKey = mat.customProgramCacheKey;
    return m;
  };
  if (!unseen.has(mat)) unseen.set(mat, Object.assign(like(mat.clone()), { colorWrite: false }));
  return [unseen.get(mat)!, Object.assign(like(mat.clone()), { depthWrite: false })];
}

/**
 * Draws somebody again, faintly, on top of whatever stands in front of them. Where nothing does, it's the same picture
 * in the same place, so it can't be seen: being partly hidden looks right too.
 */
function throughRock(root: THREE.Object3D): THREE.Mesh[] {
  const bodies: THREE.SkinnedMesh[] = [];
  root.traverse((o) => (o as THREE.SkinnedMesh).isSkinnedMesh && bodies.push(o as THREE.SkinnedMesh));
  const near = (mat: THREE.Material) => {
    mat.transparent = true;
    // Nearer than everything else, yet with its own front still in front of its back
    mat.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\ngl_Position.z = gl_Position.z * .1 - .89 * gl_Position.w;');
    };
    mat.customProgramCacheKey = () => 'through-rock';
    return mat;
  };
  return bodies.flatMap((b) => {
    const own = b.material as THREE.Material;
    return [Object.assign(near(own.clone()), { colorWrite: false }), Object.assign(near(own.clone()), { depthWrite: false, opacity: 0.6 })].map((mat, step) => {
      const copy = new THREE.SkinnedMesh(b.geometry, mat);
      copy.position.copy(b.position);
      copy.quaternion.copy(b.quaternion);
      copy.scale.copy(b.scale);
      copy.bind(b.skeleton, b.bindMatrix);
      copy.frustumCulled = false;
      copy.receiveShadow = b.receiveShadow;
      copy.renderOrder = 30 + step;
      b.parent!.add(copy);
      return copy;
    });
  });
}

/** Someone who should stay in view. */
export interface Seen {
  /** Where they stand. For anyone with a body, use the body's own place: that knows how high up they are. */
  pos: THREE.Vector3;
  body?: THREE.Object3D;
}

/** Tall things that turn faint while somebody who matters is behind them. */
export class SeeThrough {
  readonly things: Thing[] = [];
  private readonly shapes = new Map<string, Cells>();
  private readonly behindRock = new Map<THREE.Object3D, { parts: THREE.Mesh[]; on: boolean }>();
  private wait = 0;

  private add(name: string, parts: () => THREE.Mesh[], root: () => THREE.Matrix4, size: THREE.Sphere, top: number, place: () => THREE.Matrix4, ghost: Thing['ghost']): void {
    let into: THREE.Matrix4 | null = null;
    this.things.push({
      name, top, ghost, x: size.center.x, z: size.center.z, reach: size.radius, faint: [], fade: 1, hides: false, since: 9,
      into: () => (into ??= place().clone().invert()),
      cells: () => this.shapes.get(name) ?? this.shapes.set(name, fill(parts(), root())).get(name)!,
    });
  }

  /** One object that stays where it is. Call once it's in place. */
  object(name: string, o: THREE.Object3D): void {
    o.updateWorldMatrix(true, true);
    const parts: THREE.Mesh[] = [];
    o.traverse((m) => (m as THREE.Mesh).isMesh && parts.push(m as THREE.Mesh));
    const box = new THREE.Box3().setFromObject(o);
    const solid = parts.map((m) => m.material as THREE.Material);
    const extra: THREE.Mesh[] = [];
    this.add(name, () => parts, () => o.matrixWorld, box.getBoundingSphere(new THREE.Sphere()), box.max.y, () => o.matrixWorld, (on) => {
      extra.splice(0).forEach((m) => (m.removeFromParent(), (m.material as THREE.Material).dispose()));
      parts.forEach((m, i) => ((m.material = solid[i]), (m.renderOrder = 0)));
      if (!on) return [];
      return parts.map((m, i) => {
        const [near, faint] = pair(solid[i]);
        m.material = near;
        m.renderOrder = 20;
        const copy = new THREE.Mesh(m.geometry, faint);
        copy.receiveShadow = m.receiveShadow;
        copy.renderOrder = 21;
        m.add(copy);
        extra.push(copy);
        return faint;
      });
    });
  }

  /** Shapes for single plants, used again and again: a new one each time would give the graphics chip more to get ready. */
  private readonly spare = new Map<THREE.BufferGeometry, THREE.BufferGeometry[]>();
  private borrow(of: THREE.BufferGeometry): THREE.BufferGeometry {
    if (!this.spare.has(of)) this.spare.set(of, []);
    const ready = this.spare.get(of)!.pop();
    if (ready) return ready;
    const geo = new THREE.BufferGeometry();
    geo.setIndex(of.index);
    for (const [n, a] of Object.entries(of.attributes)) geo.setAttribute(n, a);
    geo.setAttribute('aRoot', new THREE.InstancedBufferAttribute(new Float32Array(1), 1));
    return geo;
  }

  /** One of many copies drawn together. `parts` are the model's meshes, each with all its copies. */
  copies(name: string, model: THREE.Object3D, parts: { from: THREE.Mesh; all: THREE.InstancedMesh }[], i: number, place: THREE.Matrix4): void {
    const box = new THREE.Box3().setFromObject(model).applyMatrix4(place);
    const extra: THREE.InstancedMesh[] = [];
    const lent: [THREE.BufferGeometry, THREE.BufferGeometry][] = [];
    const put = (all: THREE.InstancedMesh, m: THREE.Matrix4) => {
      all.setMatrixAt(i, m);
      all.instanceMatrix.needsUpdate = true;
    };
    const home = parts.map(({ all }) => {
      const m = new THREE.Matrix4();
      all.getMatrixAt(i, m);
      return m;
    });
    this.add(name, () => parts.map((p) => p.from), () => new THREE.Matrix4(), box.getBoundingSphere(new THREE.Sphere()), box.max.y, () => place, (on) => {
      extra.splice(0).forEach((m) => (m.removeFromParent(), m.dispose()));
      lent.splice(0).forEach(([of, geo]) => this.spare.get(of)!.push(geo));
      if (!on) return parts.forEach(({ all }, k) => put(all, home[k])), [];
      return parts.map(({ all }, k) => {
        put(all, new THREE.Matrix4().makeScale(0, 0, 0));
        const [near, faint] = pair(all.material as THREE.Material);
        let geo = all.geometry;
        const root = geo.attributes.aRoot;
        if (root) {
          geo = this.borrow(all.geometry);
          lent.push([all.geometry, geo]);
          geo.attributes.aRoot.setX(0, root.getX(i)).needsUpdate = true;
        }
        [near, faint].forEach((mat, step) => {
          const one = new THREE.InstancedMesh(geo, mat, 1);
          one.setMatrixAt(0, home[k]);
          one.castShadow = !step && all.castShadow;
          one.receiveShadow = true;
          one.renderOrder = 20 + step;
          all.parent!.add(one);
          extra.push(one);
        });
        return faint;
      });
    });
  }

  private readonly step = new THREE.Vector3();
  private readonly at = new THREE.Vector3();
  /** How many of five parts of a body standing at `p` this covers. */
  private covers(t: Thing, p: THREE.Vector3, eye: THREE.Vector3): number {
    const [cells, into] = [t.cells(), t.into()];
    const turn = Math.hypot(eye.x - p.x, eye.z - p.z);
    const [rx, rz] = [(eye.z - p.z) / turn, -(eye.x - p.x) / turn];
    let n = 0;
    for (const [side, up] of BODY) {
      this.step.set(eye.x - p.x, eye.y - p.y, eye.z - p.z).normalize().multiplyScalar(CELL * 0.9);
      this.at.set(p.x + rx * side, p.y + up, p.z + rz * side);
      const steps = Math.min(90, (t.top - this.at.y) / this.step.y);
      this.step.transformDirection(into).multiplyScalar(CELL * 0.9 * into.getMaxScaleOnAxis());
      this.at.applyMatrix4(into).addScaledVector(this.step, 2);
      for (let i = 2; i < steps; i++) {
        if (cells.has(key(Math.floor(this.at.x / CELL), Math.floor(this.at.y / CELL), Math.floor(this.at.z / CELL)))) {
          n++;
          break;
        }
        this.at.add(this.step);
      }
    }
    return n;
  }

  /** What covers a body standing at `p`, and how much of it. */
  hiding(p: THREE.Vector3, eye: THREE.Vector3): { thing: Thing; parts: number }[] {
    const out: { thing: Thing; parts: number }[] = [];
    for (const thing of this.things) {
      // Only what stands between: the camera is to the south, above.
      const dz = thing.z - p.z;
      if (Math.abs(thing.x - p.x) > thing.reach + 1.5 || dz < -thing.reach || dz > thing.reach + (thing.top - p.y) * 1.5) continue;
      const parts = this.covers(thing, p, eye);
      if (parts) out.push({ thing, parts });
    }
    return out;
  }

  /** Before the game starts: work out every shape, and show one of each kind faint, to be drawn once. Returns how to put it all back. */
  rehearse(bodies: THREE.Object3D[]): () => void {
    const kinds = new Map(this.things.map((t) => [t.name, t]));
    for (const t of kinds.values()) {
      t.cells();
      if (!LAND.has(t.name)) t.ghost(true);
    }
    for (const b of bodies) if (!this.behindRock.has(b)) this.behindRock.set(b, { parts: throughRock(b), on: false });
    return () => {
      for (const t of kinds.values()) if (!LAND.has(t.name)) t.ghost(false);
      for (const s of this.behindRock.values()) for (const m of s.parts) m.visible = false;
    };
  }

  /** `who`: everyone who should stay in view. Nobody: everything turns solid again. */
  update(dt: number, who: Seen[], eye: THREE.Vector3): void {
    this.wait -= dt;
    if (this.wait <= 0) {
      this.wait = 0.07;
      const covered = new Map<Thing, number>();
      for (const s of this.behindRock.values()) s.on = false;
      for (const { pos, body } of who) {
        for (const { thing, parts } of this.hiding(pos, eye)) {
          if (!LAND.has(thing.name)) covered.set(thing, Math.max(parts, covered.get(thing) ?? 0));
          else if (body && parts > 2) {
            if (!this.behindRock.has(body)) this.behindRock.set(body, { parts: throughRock(body), on: true });
            this.behindRock.get(body)!.on = true;
          }
        }
      }
      for (const s of this.behindRock.values()) for (const m of s.parts) m.visible = s.on;
      // It takes three parts to start and one to carry on, so nothing flickers at the edge.
      for (const t of this.things) t.hides = (covered.get(t) ?? 0) >= (t.faint.length ? 1 : 3);
    }
    for (const t of this.things) {
      t.since = t.hides ? 0 : t.since + dt;
      const want = t.since < 0.25 ? FAINT : 1;
      if (t.fade === want) continue;
      if (!t.faint.length) t.faint = t.ghost(true);
      t.fade = want < t.fade ? Math.max(want, t.fade - dt * 3.5) : Math.min(want, t.fade + dt * 2.2);
      for (const m of t.faint) m.opacity = t.fade;
      if (t.fade === 1) t.faint = t.ghost(false);
    }
  }
}
