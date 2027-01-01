import * as THREE from 'three';
import { createBadgeSprite, createVisionWedgeMesh, KEEPER_HEIGHT_M, lerpAngle, type AnimatedRig } from '../entities/CharacterController';
import { matchStride, STRIDE } from '../entities/gait';
import { isSightClear, KEEPER, updateChase, type ChaseMemory } from '../game/KeeperAwareness';
import { fallClip, NET, netFor, netLandsOn, swingDistance } from '../game/KeeperNet';
import type { AnimalId, KeeperState } from '../types';
import type { Ground } from './Ground';
import { curve, LEVEL, type P } from './layout';
import type { Nav } from './Nav';

const SIGHT = 5.4;
const HALF_ANGLE = (33 * Math.PI) / 180;
const RADIUS = 0.45;
/** Seconds between working out the way round things. */
const REPLAN = 0.3;

/** What a keeper needs to know about the animal he's after. */
export interface Quarry {
  id: AnimalId;
  pos: THREE.Vector3;
  /** Free to be noticed: not just escaped, not already in a net. */
  noticeable: boolean;
  /** Close to the ground and not mid-slide. */
  nettable: boolean;
}

export interface KeeperEvents {
  onState: (k: Keeper, state: KeeperState, before: KeeperState) => void;
  onCaught: (k: Keeper) => void;
  onNetMissed: (x: number, y: number, z: number) => void;
}

export class Keeper {
  readonly pos = new THREE.Vector3();
  state: KeeperState = 'patrol';
  pinning = false;
  private readonly lastPos = new THREE.Vector3();
  private yaw = 0;
  private y = 0;
  private leg = 0;
  private timer = 0;
  private fallen = 0;
  private swingTime = 0;
  private afterStagger: 'patrol' | 'chase' = 'patrol';
  private memory: ChaseMemory = { x: 0, z: 0, unseenFor: 0 };
  private plan: { to: P; distances: Float32Array; age: number } | null = null;
  private readonly route: P[];
  private readonly pauses: Set<number>;
  private readonly hoop: THREE.Object3D;
  private readonly hoopSize: THREE.Vector3;
  private hoopFit = 1;
  private readonly view: ReturnType<typeof createVisionWedgeMesh>;
  private readonly badges: Partial<Record<KeeperState, THREE.Sprite>>;

  /** How quick this one is: 1, or less for someone easy to slip past. */
  private readonly ease: number;

  constructor(
    readonly rig: AnimatedRig,
    private readonly config: (typeof LEVEL.keepers.routes)[number],
    private readonly ground: Ground,
    private readonly nav: Nav,
    private readonly events: KeeperEvents,
    group: THREE.Group,
  ) {
    this.ease = config.slow ?? 1;
    this.route = curve(config.pts, true, 1.2);
    const nearest = (i: number) => {
      const p = curve([config.pts[i]])[0];
      return this.route.reduce((b, q, j) => (Math.hypot(q.x - p.x, q.z - p.z) < Math.hypot(this.route[b].x - p.x, this.route[b].z - p.z) ? j : b), 0);
    };
    this.pauses = new Set(config.pauses.map(nearest));
    this.leg = nearest(config.start);
    const hoop = rig.scene.getObjectByName('NetHead');
    if (!hoop) throw new Error('this keeper has no net');
    this.hoop = hoop;
    this.hoopSize = hoop.scale.clone();
    this.view = createVisionWedgeMesh(SIGHT, HALF_ANGLE);
    const question = createBadgeSprite('?', '#f6b93b', '#3a2208');
    const alarm = createBadgeSprite('!', '#e55039', '#ffffff');
    const star = createBadgeSprite('★', '#78e08f', '#1c4226');
    this.badges = { curious: question, search: question, chase: alarm, swing: alarm, dizzy: star };
    group.add(rig.root, this.view.mesh, question, alarm, star);
    this.reset();
  }

  /** Back on his round: where he was heading, or the point furthest from `away`. */
  reset(away?: P): void {
    if (away) {
      const far = this.route.map((r) => Math.hypot(r.x - away.x, r.z - away.z));
      this.leg = far.indexOf(Math.max(...far));
    }
    const p = this.route[this.leg];
    this.pos.set(p.x, 0, p.z);
    this.lastPos.copy(this.pos);
    const q = this.route[(this.leg + 1) % this.route.length];
    this.yaw = Math.atan2(q.x - p.x, q.z - p.z);
    this.y = this.ground.height(p.x, p.z);
    this.pinning = false;
    this.set('patrol');
  }

  private set(next: KeeperState): void {
    const before = this.state;
    this.state = next;
    this.plan = null;
    for (const b of Object.values(this.badges)) b.visible = false;
    const badge = this.badges[next];
    if (badge) badge.visible = true;
    this.view.mesh.visible = next !== 'dizzy' && next !== 'stagger';
    const [color, opacity] = next === 'chase' || next === 'swing' ? [0xff5e57, 0.82] : next === 'curious' || next === 'search' ? [0xffb142, 0.78] : [0xffe07d, 0.6];
    this.view.mat.color.setHex(color);
    this.view.mat.opacity = opacity;
    const clip = { patrol: 'Walk', idle: 'Idle', curious: 'Curious', search: 'Walk', chase: 'Run', swing: 'NetSwing', stagger: 'Stagger', dizzy: 'Slip' }[next];
    this.rig.playClip(clip, 0.14, next === 'swing' || next === 'stagger' || next === 'dizzy');
    this.events.onState(this, next, before);
  }

  slip(seconds: number): void {
    this.timer = seconds;
    this.fallen = 0;
    this.set('dizzy');
  }

  /** The animal got out of his net. */
  release(): void {
    this.pinning = false;
    this.timer = NET.breakFreeRecovery;
    this.afterStagger = 'patrol';
    this.set('stagger');
  }

  private inTheOpen(q: Quarry): boolean {
    return isSightClear(
      this.pos.x, this.pos.z, q.pos.x, q.pos.z,
      this.ground.rounds.map((c) => ({ ...c, blocksSight: c.tall })),
      this.ground.boxes.map((b) => ({ ...b, blocksSight: b.tall })),
    );
  }

  private sees(q: Quarry): boolean {
    if (!q.noticeable) return false;
    const dx = q.pos.x - this.pos.x;
    const dz = q.pos.z - this.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > SIGHT || (dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw)) / Math.max(d, 1e-4) < Math.cos(HALF_ANGLE)) return false;
    return this.inTheOpen(q);
  }

  /** Walks towards a place, going round whatever is in the way. Returns how far it is in a straight line. */
  private go(to: P, speed: number, dt: number): number {
    const d = Math.hypot(to.x - this.pos.x, to.z - this.pos.z);
    if (d < 0.15) return d;
    if (!this.plan || ((this.plan.age += dt) > REPLAN && Math.hypot(to.x - this.plan.to.x, to.z - this.plan.to.z) > 0.3)) {
      this.plan = { to: { x: to.x, z: to.z }, distances: this.nav.distances(to), age: 0 };
    }
    const aim = this.nav.next(this.pos, to, this.plan.distances);
    const dx = aim.x - this.pos.x;
    const dz = aim.z - this.pos.z;
    const len = Math.hypot(dx, dz);
    if (len > 0.02) {
      const step = Math.min(len, speed * dt);
      this.ground.move(this.pos, (dx / len) * step, (dz / len) * step, RADIUS, false);
      this.yaw = lerpAngle(this.yaw, Math.atan2(dx, dz), dt * 7);
    }
    return d;
  }

  private face(p: P, dt: number, rate: number): void {
    this.yaw = lerpAngle(this.yaw, Math.atan2(p.x - this.pos.x, p.z - this.pos.z), dt * rate);
  }

  private notice(q: Quarry): void {
    this.memory = { x: q.pos.x, z: q.pos.z, unseenFor: 0 };
    this.timer = LEVEL.keepers.noticeTime / this.ease;
    this.set('curious');
  }

  private chase(q: Quarry): void {
    this.memory = { x: q.pos.x, z: q.pos.z, unseenFor: 0 };
    this.set('chase');
  }

  private resume(): void {
    // Joins his round at the nearest point.
    let best = Infinity;
    this.route.forEach((p, i) => {
      const d = Math.hypot(p.x - this.pos.x, p.z - this.pos.z);
      if (d < best) [best, this.leg] = [d, i];
    });
    this.set('patrol');
  }

  think(q: Quarry, dt: number): void {
    if (this.pinning) {
      const dx = q.pos.x - this.pos.x;
      const dz = q.pos.z - this.pos.z;
      const d = Math.hypot(dx, dz) || 1;
      const gap = THREE.MathUtils.clamp(d - netFor(q.id, this.rig.scene.scale.y).reach, -2.4 * dt, 2.4 * dt);
      this.face(q.pos, dt, 10);
      this.pos.x += (dx / d) * gap;
      this.pos.z += (dz / d) * gap;
      this.swingTime += dt;
      if (this.swingTime >= NET.swingEnds) this.rig.playClip('HoldNet', 0.1);
      return;
    }
    switch (this.state) {
      case 'dizzy': {
        this.timer -= dt;
        this.fallen += dt;
        const clip = fallClip(this.fallen, this.timer);
        if (clip !== 'Slip') this.rig.playClip(clip, 0.08, clip === 'GetUp' && this.rig.currentClip !== 'GetUp');
        if (this.timer <= 0) this.resume();
        return;
      }
      case 'stagger':
        this.timer -= dt;
        if (this.timer <= 0) this.afterStagger === 'chase' && q.noticeable ? this.chase(q) : this.resume();
        return;
      case 'swing':
        this.swing(q, dt);
        return;
      case 'idle':
        this.timer -= dt;
        if (this.sees(q)) this.notice(q);
        else if (this.timer <= 0) this.set('patrol');
        return;
      case 'patrol':
        if (this.go(this.route[this.leg], LEVEL.keepers.patrolSpeed * this.ease, dt) < 0.5) {
          const arrived = this.leg;
          this.leg = (this.leg + 1) % this.route.length;
          if (this.pauses.has(arrived)) {
            this.timer = 1.6;
            this.set('idle');
          }
        }
        if (this.sees(q)) this.notice(q);
        return;
      case 'curious': {
        const seen = this.sees(q);
        if (seen) Object.assign(this.memory, { x: q.pos.x, z: q.pos.z });
        this.face(this.memory, dt, 6);
        this.timer -= dt;
        if (this.timer <= 0) seen ? this.chase(q) : this.resume();
        return;
      }
      case 'search':
        if (this.sees(q)) this.chase(q);
        else if (this.fallen > 0) {
          // Walk to where he last saw you...
          this.fallen -= dt;
          if (this.go(this.memory, LEVEL.keepers.patrolSpeed * this.ease, dt) < KEEPER.arrive) this.fallen = 0;
          if (this.fallen <= 0) this.rig.playClip('Curious', 0.16);
        } else {
          // ...look left and right, then give up.
          this.timer -= dt;
          this.yaw += Math.cos((1 - this.timer / KEEPER.searchLook) * Math.PI * 2) * 3 * dt;
          if (this.timer <= 0) this.resume();
        }
        return;
      case 'chase': {
        const d = Math.hypot(q.pos.x - this.pos.x, q.pos.z - this.pos.z);
        const open = this.inTheOpen(q);
        const noticed = this.sees(q) || (q.noticeable && open && d < KEEPER.closeSense);
        if (!q.noticeable || updateChase(this.memory, noticed, this.pos, q.pos, dt)) {
          this.fallen = KEEPER.searchWalk;
          this.timer = KEEPER.searchLook;
          this.set('search');
          return;
        }
        this.go(this.memory, LEVEL.keepers.chaseSpeed * this.ease, dt);
        // He can't net an animal in the water or up on the rock, only watch it.
        if (open && d < swingDistance(q.id) && q.nettable) {
          this.swingTime = 0;
          this.set('swing');
        }
      }
    }
  }

  private swing(q: Quarry, dt: number): void {
    const before = this.swingTime;
    this.swingTime += dt;
    const net = netFor(q.id, this.rig.scene.scale.y);
    if (before < NET.commits) this.face(q.pos, dt, 14);
    if (before < NET.lands) {
      const sin = Math.sin(this.yaw);
      const cos = Math.cos(this.yaw);
      const short = (q.pos.x - this.pos.x) * sin + (q.pos.z - this.pos.z) * cos - net.reach;
      const step = THREE.MathUtils.clamp(short, 0, LEVEL.keepers.chaseSpeed * this.ease * dt);
      this.ground.move(this.pos, sin * step, cos * step, RADIUS, false);
      if (this.swingTime >= NET.lands) {
        if (q.nettable && this.inTheOpen(q) && netLandsOn(this.pos, this.yaw, q.pos, net)) {
          this.pinning = true;
          this.events.onCaught(this);
          return;
        }
        const x = this.pos.x + sin * net.reach;
        const z = this.pos.z + cos * net.reach;
        this.events.onNetMissed(x, this.ground.height(x, z) + 0.1, z);
      }
    }
    if (this.swingTime >= NET.swingEnds) {
      this.timer = NET.missRecovery;
      this.afterStagger = 'chase';
      this.set('stagger');
    }
  }

  /** Moves his body to match what he's doing. */
  animate(q: Quarry, dt: number): void {
    const fit = this.pinning || this.state === 'swing' ? netFor(q.id, this.rig.scene.scale.y).fit : 1;
    this.hoopFit += (fit - this.hoopFit) * Math.min(1, dt * 14);
    // The mixer skips values that haven't changed, so give it back its own size first.
    this.hoop.scale.copy(this.hoopSize);
    matchStride(this.rig.actions, Math.hypot(this.pos.x - this.lastPos.x, this.pos.z - this.lastPos.z) / Math.max(dt, 1e-4), KEEPER_HEIGHT_M, STRIDE.keeper);
    this.lastPos.copy(this.pos);
    this.rig.mixer.update(dt);
    this.hoopSize.copy(this.hoop.scale);
    this.hoop.scale.multiplyScalar(this.hoopFit);

    this.y += (this.ground.height(this.pos.x, this.pos.z) - this.y) * Math.min(1, dt * 14);
    this.rig.root.position.set(this.pos.x, this.y, this.pos.z);
    this.rig.root.rotation.y = this.yaw;
    this.view.mesh.position.set(this.pos.x, this.y + 0.03, this.pos.z);
    this.view.mesh.rotation.y = this.yaw;
    for (const b of Object.values(this.badges)) b.position.set(this.pos.x, this.y + 2.75, this.pos.z);
  }

  hide(): void {
    this.view.mesh.visible = false;
    for (const b of Object.values(this.badges)) b.visible = false;
    this.rig.playClip('Idle', 0.2);
  }
}
