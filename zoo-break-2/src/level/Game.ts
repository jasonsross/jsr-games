import * as THREE from 'three';
import { lerpAngle, PENGUIN_SLIDE_SPEED, type AnimatedRig } from '../entities/CharacterController';
import { matchStride, pickGait, STRIDE } from '../entities/gait';
import { ANIMAL_ROSTER, type AnimalId, type KeeperState } from '../types';
import { Ground, WATER_Y } from './Ground';
import { Keeper, type Quarry } from './Keeper';
import { at, LEVEL, type P } from './layout';
import type { LevelHud, Picture } from './LevelHud';
import { Marks } from './marks';
import { Nav } from './Nav';
import type { Scenery } from './Scenery';
import { type From, type Sounds } from './Sounds';
import { armsUp } from './cheer';
import { Guide, type Goal } from './Guide';
import { groundKind } from './surface';
import { Watchers, type Cast } from './watchers';

type Hero = 'monkey' | 'penguin';
const TAPS = 5;
/** How low each animal floats. */
const FLOAT = WATER_Y - 0.28;
const CLIMB_TIME = 1.5;

export interface GameOptions {
  /** Nothing to do but look around, with every animal. */
  stroll?: boolean;
  /** Models of the cove's animals. */
  cast?: Cast;
}

interface Bit {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  age: number;
  life: number;
}

const near = (p: P, q: P, d: number) => Math.hypot(p.x - q.x, p.z - q.z) < d;
const BIT = new THREE.IcosahedronGeometry(0.11, 0);
/** How far each animal goes between one footstep and the next, in metres. */
const PACE: Record<Hero, number> = { monkey: 0.55, penguin: 0.42 };
const LEAVES = ['#6fae4e', '#4f8f3a', '#a4c75a'];

/** The rules of a level. */
export class Game {
  readonly group = new THREE.Group();
  readonly pos = new THREE.Vector3();
  /** Where the camera should look. */
  readonly focus = new THREE.Vector3();
  animal: Hero = 'monkey';
  team: AnimalId[] = ['monkey'];
  caught = 0;
  /** Which of the layout's keys we have. */
  got = LEVEL.keys.map(() => false);
  /** The key being pointed at, kept until it's picked up so the pointer never dithers. */
  readonly guide: Guide;
  private aim: Goal | null = null;
  /** The gate you started behind has swung open. */
  private out = false;
  freed = false;
  won = false;
  /** From 0 to 1 while the camera comes in close for the celebration. */
  party = 0;
  paused = false;
  /** Keepers ignore the player while the free camera is on. */
  hidden = false;
  /** Which climbing rock we're on top of, or -1. */
  private rockOn = -1;
  readonly keepers: Keeper[];
  private readonly watchers: Watchers;
  private yaw = 0;
  private bodyY = 0;
  private vx = 0;
  private vz = 0;
  private pace = 0;
  private safe = 0;
  private trap: { by: Keeper; taps: number } | null = null;
  private cooldown: Record<Hero, number> = { monkey: 0, penguin: 0 };
  private slide = 0;
  private climb: { t: number; up: boolean; on: number } | null = null;
  /** Just finished climbing: step away before doing it again. */
  private netPush = 0;
  private netUsed = false;
  private scene: { t: number; joined: boolean } | null = null;
  /** Where the last big thing happened: a key, or the lever. The third catch brings you back here. */
  private milestone: P = at(LEVEL.start);
  private bubble: { p: Picture; left: number } | null = null;
  private peels: { mesh: THREE.Object3D; pos: P; age: number }[] = [];
  private bits: Bit[] = [];
  readonly marks = new Marks();
  /** Whether a place is on the screen. The camera knows. */
  inView: (p: THREE.Vector3) => boolean = () => true;
  private walked = 0;
  private foot = 1;
  private stepped = 0;
  private strokes = 0;
  private clockNow = 0;
  private readonly lastSpotted = new Map<Keeper, number>();
  private readonly keeperSteps = new Map<Keeper, { x: number; z: number; side: number }>();
  private readonly bitMats = new Map<string, THREE.MeshStandardMaterial>();
  private readonly ring: THREE.Mesh;
  private readonly lever = LEVEL.lighthouse ? at(LEVEL.lighthouse.lever) : null;
  private readonly keys = LEVEL.keys.map((k) => at(k.at));
  private readonly exit = at(LEVEL.gates.exit);

  /** The model of whichever animal is being played. */
  get body(): THREE.Object3D {
    return this.rigs[this.animal].root;
  }

  constructor(
    readonly ground: Ground,
    private readonly scenery: Scenery,
    private readonly rigs: Record<Hero, AnimatedRig>,
    keeperRigs: AnimatedRig[],
    private readonly peel: THREE.Object3D,
    private readonly hud: LevelHud,
    private readonly sfx: Sounds,
    private readonly options: GameOptions,
  ) {
    this.watchers = new Watchers(ground, scenery.solid, options.cast);
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.5, 0.66, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xfff0a0, transparent: true, opacity: 0.75, depthWrite: false }),
    );
    this.group.add(scenery.group, this.watchers.group, rigs.monkey.root, rigs.penguin.root, this.ring, this.marks.group);
    // One bit of confetti too small to see, so its shape is ready before the first burst.
    const ready = new THREE.Mesh(BIT, new THREE.MeshStandardMaterial());
    ready.scale.setScalar(0);
    this.group.add(ready);
    this.watchers.onDive = (p) => {
      if (!this.inView(p)) return;
      this.marks.splash(p.x, p.z, 0.6);
      this.sfx.splash({ ...this.from(p), vol: this.from(p).vol * 0.35 });
    };
    const nav = new Nav(ground, 0.45);
    this.guide = new Guide(ground, this.keys, this.exit, LEVEL.keysInOrder);
    this.keepers = keeperRigs.map(
      (rig, i) =>
        new Keeper(rig, LEVEL.keepers.routes[i], ground, nav, {
          onState: (k, s, before) => this.keeperSound(k, s, before),
          onCaught: (k) => this.catch(k),
          onNetMissed: (x, y, z) => this.burst(x, y, z, ['#d8c49a'], 7),
        }, this.group),
    );
    this.restart();
  }

  restart(start: readonly number[] = LEVEL.start): void {
    const p = at(start);
    this.pos.set(p.x, 0, p.z);
    this.yaw = Math.PI;
    this.caught = 0;
    this.milestone = { x: p.x, z: p.z };
    this.got = this.keys.map(() => false);
    this.guide.forget();
    this.aim = null;
    this.won = this.netUsed = false;
    this.party = 0;
    this.rockOn = -1;
    // Where nobody is to be rescued, there's no lever to find and you stay the monkey.
    const rescue = !!this.ground.penGate;
    this.freed = !!this.options.stroll || !rescue;
    this.team = this.freed && rescue ? ['monkey', 'penguin'] : ['monkey'];
    this.animal = 'monkey';
    this.trap = this.climb = this.scene = this.bubble = null;
    this.vx = this.vz = this.slide = 0;
    this.safe = 2;
    for (const p2 of this.peels) this.group.remove(p2.mesh);
    this.peels = [];
    for (const k of this.keepers) k.reset();
    const s = this.scenery;
    for (const k of s.keys) k.visible = true;
    if (s.lever) s.lever.rotation.z = this.freed ? -0.6 : 0.6;
    if (s.penDoor) s.penDoor.rotation.y = 0;
    this.out = false;
    s.exitGate.forEach((g) => (g.rotation.y = 0));
    this.marks.clear();
    if (this.watchers.captive) {
      this.watchers.captive.visible = !this.freed;
      this.watchers.lead(0);
    }
    this.focus.copy(this.pos);
    this.bodyY = this.ground.height(p.x, p.z);
    this.hud.setCaught(0);
    this.hud.setKeys(0, this.keys.length);
    this.hud.setNet(null);
    this.hud.setWon(false);
    this.hud.setAnimal(this.animal, this.team);
    this.showHero();
  }

  private showHero(): void {
    for (const id of ['monkey', 'penguin'] as const) this.rigs[id].root.visible = id === this.animal;
  }

  /** How something over there sounds from where the camera looks: quieter further off, and to its own side. */
  private from(p: P): Required<Pick<From, 'vol' | 'pan'>> {
    const [dx, dz] = [p.x - this.focus.x, p.z - this.focus.z];
    return { vol: THREE.MathUtils.clamp(1.15 - Math.hypot(dx, dz) / 16, 0, 1), pan: THREE.MathUtils.clamp(dx / 12, -0.7, 0.7) };
  }

  private keeperSound(k: Keeper, s: KeeperState, before: KeeperState): void {
    const from = this.from(k.pos);
    if (s === 'swing') this.sfx.net(from);
    else if (s === 'chase' && before !== 'stagger' && this.clockNow - (this.lastSpotted.get(k) ?? -9) > 4) {
      this.lastSpotted.set(k, this.clockNow);
      this.sfx.spotted(from);
    }
  }

  /** The animals in view cheer. */
  private cheer(seconds: number): void {
    this.watchers.cheer(seconds, this.inView);
  }

  private snowy(x: number, z: number): boolean {
    const kind = this.ground.built(x, z);
    return !this.onRock && (kind === 'ice' || (!kind && groundKind(this.scenery.cover, x, z) === 'snow'));
  }

  /** Prints, strokes and rings, by how far the animal went. */
  private leaveMarks(went: number, dt: number): void {
    this.stepped += dt;
    this.walked += went;
    const { x, z } = this.pos;
    if (this.swimming) {
      if (this.walked < 0.75) return;
      this.walked = 0;
      this.marks.ring(x, z, 1.7, 1.5, 0.5);
      this.marks.flick(x - Math.sin(this.yaw) * 0.3, z - Math.cos(this.yaw) * 0.3);
      if (this.strokes++ % 2 === 0) this.sfx.paddle({ vol: 0.8 });
      return;
    }
    // Short legs at full speed would rattle like a drum: no more than six steps a second.
    if (this.slide > 0 || this.walked < PACE[this.animal] || this.stepped < 0.16) return;
    this.walked = this.stepped = 0;
    this.foot = -this.foot;
    if (this.snowy(x, z)) this.marks.print(this.animal, x, this.ground.height(x, z), z, this.yaw, this.foot);
  }

  private keeperPrints(): void {
    for (const k of this.keepers) {
      const was = this.keeperSteps.get(k) ?? { x: k.pos.x, z: k.pos.z, side: 1 };
      this.keeperSteps.set(k, was);
      const [dx, dz] = [k.pos.x - was.x, k.pos.z - was.z];
      if (Math.hypot(dx, dz) < 0.62) continue;
      Object.assign(was, { x: k.pos.x, z: k.pos.z, side: -was.side });
      if (this.ground.built(was.x, was.z) === 'ice' || (!this.ground.built(was.x, was.z) && groundKind(this.scenery.cover, was.x, was.z) === 'snow')) this.marks.print('keeper', was.x, this.ground.height(was.x, was.z), was.z, Math.atan2(dx, dz), was.side);
    }
  }

  /** Everything that moves about and throws a shadow. */
  get moving(): THREE.Object3D[] {
    return [this.rigs.monkey.root, this.rigs.penguin.root, ...this.keepers.map((k) => k.rig.root), this.watchers.group, ...this.scenery.moving];
  }

  /** Animals and keepers all over the park, most of them out of sight. */
  get around(): THREE.Object3D[] {
    return [...this.keepers.map((k) => k.rig.root), ...this.watchers.group.children];
  }

  get hasAll(): boolean {
    return this.got.every(Boolean);
  }

  /** For the speed test: puts the player here, on top of whatever there is to climb. */
  standAt(x: number, z: number): void {
    this.pos.x = x;
    this.pos.z = z;
    this.focus.copy(this.pos);
    this.rockOn = this.ground.climbs.findIndex((c) => c.rock.contains(x, z));
  }

  get onRock(): boolean {
    return this.rockOn >= 0;
  }

  get swimming(): boolean {
    return !this.onRock && this.ground.isWater(this.pos.x, this.pos.z);
  }

  private quarry(): Quarry {
    const busy = !!this.trap || !!this.climb || !!this.scene || this.won || this.hidden || this.safe > 0;
    return { id: this.animal, pos: this.pos, noticeable: !busy, nettable: !busy && !this.onRock && !this.swimming && this.slide <= 0 };
  }

  // --- Things the player does ---

  /** In the middle of something that shouldn't be interrupted. */
  get busy(): boolean {
    return !!this.trap || !!this.climb || !!this.scene || this.won;
  }

  canPlay(id: AnimalId): boolean {
    return id === 'penguin' ? !this.onRock : !this.swimming;
  }

  switchTo(id: AnimalId): boolean {
    if (id === this.animal || !this.team.includes(id) || this.trap || this.climb || this.scene || this.won || !this.canPlay(id)) return false;
    this.animal = id as Hero;
    this.slide = 0;
    this.bubble = null;
    this.showHero();
    this.burst(this.pos.x, this.bodyY + 0.6, this.pos.z, LEAVES, 18);
    this.hud.setAnimal(this.animal, this.team);
    return true;
  }

  act(): void {
    if (this.trap) return this.wriggle();
    if (this.won || this.climb || this.scene || this.cooldown[this.animal] > 0) return;
    this.cooldown[this.animal] = ANIMAL_ROSTER[this.animal].abilityCooldown;
    const rig = this.rigs[this.animal];
    rig.playClip('Action', 0.08, true);
    if (this.animal === 'penguin') {
      this.slide = 0.72;
      if (this.swimming) this.splash(0.6);
      return;
    }
    const spot = { x: this.pos.x - Math.sin(this.yaw) * 0.7, z: this.pos.z - Math.cos(this.yaw) * 0.7 };
    const mesh = this.peel.clone();
    mesh.scale.setScalar(1.5);
    mesh.position.set(spot.x, this.footing(spot.x, spot.z) + 0.02, spot.z);
    this.group.add(mesh);
    this.peels.push({ mesh, pos: spot, age: 0 });
  }

  wriggle(): void {
    if (!this.trap) return;
    this.trap.taps++;
    this.sfx.wriggle(this.trap.taps / TAPS);
    this.burst(this.pos.x, this.bodyY + 0.6, this.pos.z, ['#fff3a1'], 5);
    this.hud.setNet(this.trap.taps / TAPS);
    if (this.trap.taps < TAPS) return;
    const { by } = this.trap;
    this.trap = null;
    this.hud.setNet(null);
    this.sfx.escape();
    by.release();
    this.safe = 3;
    if (this.caught < 3) {
      // Free, and a step ahead of him.
      const d = Math.hypot(this.pos.x - by.pos.x, this.pos.z - by.pos.z) || 1;
      for (let i = 0; i < 12; i++) this.ground.move(this.pos, ((this.pos.x - by.pos.x) / d) * 0.15, ((this.pos.z - by.pos.z) / d) * 0.15, 0.46, this.animal === 'penguin');
      return;
    }
    this.hud.sweep(() => {
      const p = this.milestone;
      this.pos.set(p.x, 0, p.z);
      this.bodyY = this.ground.height(p.x, p.z);
      this.yaw = 0;
      this.netUsed = true;
      this.rockOn = -1;
      this.burst(p.x, this.bodyY + 1, p.z, ['#ffd54f', '#fff3a1'], 18);
      this.focus.copy(this.pos);
      this.caught = 0;
      this.hud.setCaught(0);
      for (const k of this.keepers) k.reset(p);
      this.safe = 3;
    });
  }

  private catch(k: Keeper): void {
    this.trap = { by: k, taps: 0 };
    this.caught++;
    this.vx = this.vz = this.slide = 0;
    this.bubble = null;
    this.hud.setCaught(this.caught);
    this.hud.setNet(0);
    this.sfx.caught();
  }

  // --- Each frame ---

  /** `mx`, `mz`: which way the player is pushing. */
  update(dt: number, time: number, mx: number, mz: number): void {
    for (const id of ['monkey', 'penguin'] as const) this.cooldown[id] = Math.max(0, this.cooldown[id] - dt);
    this.hud.setCooldown(this.cooldown[this.animal] / ANIMAL_ROSTER[this.animal].abilityCooldown);
    this.safe = Math.max(0, this.safe - dt);
    this.clockNow = time;
    this.keeperPrints();
    this.marks.update(time, dt);

    if (this.scene) this.playScene(dt);
    else if (this.climb) this.updateClimb(dt);
    else if (!this.trap && !this.won) {
      this.walk(dt, mx, mz);
      if (!this.options.stroll) this.checkPlaces();
    } else this.rigs[this.animal].playClip('Idle', 0.15);

    if (!this.scene) {
      const q = this.quarry();
      for (const k of this.keepers) {
        if (!this.won) k.think(q, dt);
        k.animate(q, dt);
      }
    }
    this.updatePeels(dt);
    this.updateBits(dt);
    this.watchers.update(time, dt);
    for (const k of this.scenery.keys) k.rotation.y = time * 1.6;
    this.scenery.update(time, dt);
    this.place(dt, time);
    if (!this.scene) this.focus.copy(this.pos);
    this.think();
  }

  private walk(dt: number, mx: number, mz: number): void {
    const stats = ANIMAL_ROSTER[this.animal];
    const swims = this.animal === 'penguin';
    const push = Math.hypot(mx, mz);
    const wasWet = this.swimming;
    const from = { x: this.pos.x, z: this.pos.z };
    if (this.slide > 0) {
      this.slide -= dt;
      const v = PENGUIN_SLIDE_SPEED * (wasWet ? 1.2 : 0.95);
      this.vx = Math.sin(this.yaw) * v;
      this.vz = Math.cos(this.yaw) * v;
    } else {
      const v = push > 0.08 ? stats.speed * Math.min(1, push) * (wasWet ? 1.15 : 1) : 0;
      const k = Math.min(1, dt * 15);
      this.vx += ((v ? (mx / push) * v : 0) - this.vx) * k;
      this.vz += ((v ? (mz / push) * v : 0) - this.vz) * k;
      if (v) this.yaw = lerpAngle(this.yaw, Math.atan2(mx, mz), dt * 12);
    }
    const wet = this.onRock
      ? (this.moveOnRock(this.vx * dt, this.vz * dt), false)
      : this.ground.move(this.pos, this.vx * dt, this.vz * dt, stats.radius, swims);
    const swimmer = this.team.includes('penguin') ? 'penguin' : !this.freed ? 'lighthouse' : null;
    if (wet && push > 0.3 && swimmer) this.bubble = { p: swimmer, left: 1.6 };
    if (!wasWet && this.swimming) this.splash();
    const gone = Math.hypot(this.pos.x - from.x, this.pos.z - from.z);
    this.leaveMarks(gone, dt);
    const went = gone / Math.max(dt, 1e-4);
    this.pace += (went - this.pace) * Math.min(1, dt * 12);
    this.step(push > 0.08);
    this.checkNet(dt, mx, mz);
  }

  private step(moving: boolean): void {
    const rig = this.rigs[this.animal];
    if (this.slide > 0 || (rig.currentClip === 'Action' && rig.actions.Action.isRunning())) return;
    if (this.swimming && rig.actions.Swim) {
      rig.actions.Swim.timeScale = THREE.MathUtils.clamp(this.pace / 3.5, 0.45, 1.6);
      rig.playClip('Swim', 0.2);
      return;
    }
    if (!moving) return rig.playClip('Idle', 0.18);
    const h = ANIMAL_ROSTER[this.animal].targetHeight;
    matchStride(rig.actions, this.pace, h, STRIDE[this.animal]);
    rig.playClip(pickGait(this.pace, h, STRIDE[this.animal], rig.currentClip), 0.16);
  }

  /** On top of the rock you can't fall off: the edge stops you. */
  private moveOnRock(dx: number, dz: number): void {
    const { posts } = this.ground.climbs[this.rockOn];
    for (const [mx, mz] of [[dx, dz], [dx, 0], [0, dz]]) {
      const p = { x: this.pos.x + mx, z: this.pos.z + mz };
      for (const t of posts) {
        const d = Math.hypot(p.x - t.x, p.z - t.z);
        const min = t.r + 0.4;
        if (d >= min || d < 1e-5) continue;
        p.x = t.x + ((p.x - t.x) / d) * min;
        p.z = t.z + ((p.z - t.z) / d) * min;
      }
      if (this.ground.high(this.rockOn, p.x, p.z) === null) continue;
      this.pos.x = p.x;
      this.pos.z = p.z;
      // Over a bridge to the next one
      const on = this.ground.together(this.rockOn).find((i) => this.ground.climbs[i].rock.depth(p.x, p.z) > 0.4);
      if (on !== undefined) this.rockOn = on;
      return;
    }
  }

  /** How high the animal stands here. */
  private footing(x: number, z: number): number {
    return (this.onRock ? this.ground.high(this.rockOn, x, z) : null) ?? (this.onRock ? this.bodyY : this.ground.height(x, z));
  }

  /** Walking into the rope net climbs it. */
  private checkNet(dt: number, mx: number, mz: number): void {
    const on = this.onRock ? this.rockOn : this.ground.climbs.findIndex((c) => near(this.pos, c.foot, 0.85));
    if (on < 0) {
      this.netUsed = false;
      this.netPush = 0;
      return;
    }
    const { foot, top } = this.ground.climbs[on];
    const end = this.onRock ? top : foot;
    const other = this.onRock ? foot : top;
    const atNet = near(this.pos, end, 0.85);
    const d = Math.hypot(other.x - end.x, other.z - end.z);
    const towards = (mx * (other.x - end.x) + mz * (other.z - end.z)) / d;
    // Ready again once you've stepped away or stopped pushing at it.
    if (!atNet || towards <= 0) this.netUsed = false;
    // Pushing straight at it for a moment, so walking past doesn't start a climb.
    this.netPush = atNet && towards > 0.8 * Math.hypot(mx, mz) && towards > 0.3 ? this.netPush + dt : 0;
    if (this.netPush < 0.18) return;
    if (this.animal !== 'monkey') this.bubble = { p: 'monkey', left: 1.6 };
    else if (!this.netUsed) this.climb = { t: 0, up: !this.onRock, on };
  }

  private updateClimb(dt: number): void {
    const c = this.climb!;
    const { foot, top, height } = this.ground.climbs[c.on];
    c.t = Math.min(1, c.t + dt / (CLIMB_TIME * (height / 1.7)));
    const k = c.up ? c.t : 1 - c.t;
    const along = THREE.MathUtils.smoothstep(k, 0.7, 1) * 0.72 + THREE.MathUtils.smoothstep(k, 0, 0.12) * 0.28;
    this.pos.x = foot.x + (top.x - foot.x) * along;
    this.pos.z = foot.z + (top.z - foot.z) * along;
    this.yaw = Math.atan2(top.x - foot.x, top.z - foot.z);
    const rig = this.rigs.monkey;
    rig.playClip('Walk', 0.1);
    rig.actions.Walk.timeScale = c.up ? 1.5 : -1.5;
    if (c.t < 1) return;
    this.rockOn = c.up ? c.on : -1;
    this.climb = null;
    this.netUsed = true;
    this.vx = this.vz = 0;
  }

  private checkPlaces(): void {
    if (this.rockOn === 0 && !this.freed && this.lever && near(this.pos, this.lever, 1)) {
      this.freed = true;
      this.scene = { t: 0, joined: false };
      this.sfx.lever();
      this.rigs.monkey.playClip('Action', 0.1, true);
      const out = this.ground.penGate!.path.pts;
      for (const k of this.keepers) {
        k.reset(out[out.length - 1]);
        k.animate(this.quarry(), 0);
      }
      return;
    }
    this.keys.forEach((k, i) => {
      if (this.got[i] || !near(this.pos, k, 1.1) || Math.abs(this.ground.keyHeight(LEVEL.keys[i].at) - this.bodyY) > 0.8) return;
      this.got[i] = true;
      // Up on the cliff: come back to the foot of the net.
      this.milestone = this.onRock ? this.ground.climbs[this.rockOn].foot : k;
      this.scenery.keys[i].visible = false;
      this.hud.setKeys(this.got.filter(Boolean).length, this.keys.length);
      this.sfx.key(this.got.filter(Boolean).length);
      this.burst(k.x, this.bodyY + 1, k.z, ['#ffd54f', '#fff3a1'], 18);
      this.cheer(3);
    });
    if (near(this.pos, this.exit, 2)) {
      if (!this.hasAll) this.bubble = { p: 'key', left: 1.2 };
      else this.win();
    }
  }

  /** Called once, when the gate is reached with every key. */
  onWin = () => {};

  private win(): void {
    this.won = true;
    this.onWin();
    this.sfx.creak();
    setTimeout(() => this.sfx.win(), 500);
    for (const k of this.keepers) k.hide();
    this.cheer(99);
    for (const id of this.team as Hero[]) this.rigs[id].root.visible = true;
    this.hud.setWon(true);
  }

  /**
   * The lever's little scene: look over at the penguins, their gate swings open, and one walks out. From there on you are
   * that penguin: nobody has to guess where it went. The monkey is one tap away.
   */
  private playScene(dt: number): void {
    const s = this.scene!;
    const was = s.t;
    s.t += dt;
    const passed = (t: number) => was < t && s.t >= t;
    const pen = this.watchers.lead(THREE.MathUtils.clamp((s.t - 2) / 1.8, 0, 1));
    const k = THREE.MathUtils.smoothstep(s.t, 0.5, 1.4);
    if (!s.joined) this.focus.set(this.pos.x + (pen.x - this.pos.x) * k, 0, this.pos.z + (pen.z - this.pos.z) * k);
    this.scenery.penDoor!.rotation.y = THREE.MathUtils.smoothstep(s.t, 1.3, 2) * 1.75 * (1 - THREE.MathUtils.smoothstep(s.t, 4.3, 5));
    if (passed(1.3)) this.sfx.creak();
    if (passed(1.9)) this.cheer(3);
    if (s.t > 3.9 && !s.joined) {
      s.joined = true;
      this.watchers.captive!.visible = false;
      this.team = ['monkey', 'penguin'];
      this.animal = 'penguin';
      this.rockOn = -1;
      this.pos.set(pen.x, 0, pen.z);
      this.focus.copy(this.pos);
      this.bodyY = pen.y;
      this.yaw = this.watchers.captive!.rotation.y;
      this.vx = this.vz = this.slide = 0;
      this.milestone = { x: pen.x, z: pen.z };
      this.showHero();
      this.rigs.penguin.playClip('Idle', 0);
      this.burst(pen.x, pen.y + 0.7, pen.z, ['#ffd54f', '#fff3a1'], 22);
      this.sfx.escape();
      this.hud.setAnimal(this.animal, this.team);
      this.hud.showSwap();
    }
    if (s.t > 5) {
      this.scene = null;
      this.safe = 3;
    }
  }

  private updatePeels(dt: number): void {
    this.peels = this.peels.filter((p) => {
      p.age += dt;
      const k = this.keepers.find((x) => !x.pinning && x.state !== 'dizzy' && near(x.pos, p.pos, 0.9));
      if (k) {
        k.slip(4);
        this.burst(k.pos.x, 2, k.pos.z, ['#ffe066'], 14);
        this.sfx.whoops(this.from(k.pos));
        this.cheer(2);
      }
      if (!k && p.age < 20) return true;
      this.group.remove(p.mesh);
      return false;
    });
  }

  private splash(size = 1): void {
    this.marks.splash(this.pos.x, this.pos.z, size);
    this.sfx.splash({ vol: size });
  }

  private burst(x: number, y: number, z: number, colors: string[], n: number): void {
    for (let i = 0; i < n; i++) {
      const c = colors[i % colors.length];
      if (!this.bitMats.has(c)) this.bitMats.set(c, new THREE.MeshStandardMaterial({ color: c, roughness: 1, emissive: c, emissiveIntensity: 0.25 }));
      const mesh = new THREE.Mesh(BIT, this.bitMats.get(c)!);
      mesh.position.set(x, y, z);
      const a = (i / n) * 6.28 + Math.random() * 0.5;
      const v = 1.4 + Math.random() * 2.2;
      this.group.add(mesh);
      this.bits.push({ mesh, vel: new THREE.Vector3(Math.cos(a) * v, 2 + Math.random() * 2.4, Math.sin(a) * v), age: 0, life: 0.5 + Math.random() * 0.4 });
    }
  }

  private updateBits(dt: number): void {
    this.bits = this.bits.filter((b) => {
      b.age += dt;
      b.vel.y -= 7.5 * dt;
      b.mesh.position.addScaledVector(b.vel, dt);
      b.mesh.scale.setScalar(Math.max(0.01, 1 - b.age / b.life));
      if (b.age < b.life) return true;
      this.group.remove(b.mesh);
      return false;
    });
  }

  /** Puts the animal's body where the rules say it is. */
  private place(dt: number, time: number): void {
    const rig = this.rigs[this.animal];
    const wet = this.swimming;
    let y = wet ? FLOAT + Math.sin(time * 2.4) * 0.04 : this.footing(this.pos.x, this.pos.z);
    let tilt = 0;
    if (this.climb) {
      const k = this.climb.up ? this.climb.t : 1 - this.climb.t;
      y = this.ground.climbs[this.climb.on].height * THREE.MathUtils.smoothstep(k, 0.05, 0.85);
      tilt = -1.25 * THREE.MathUtils.smoothstep(k, 0, 0.15) * (1 - THREE.MathUtils.smoothstep(k, 0.72, 0.95));
      this.bodyY = y;
    } else this.bodyY += (y - this.bodyY) * Math.min(1, dt * 13);
    const shake = this.trap ? Math.sin(time * 32) * 0.16 : 0;
    const hop = this.won ? Math.abs(Math.sin(time * 6)) * 0.55 : this.scene?.joined ? Math.abs(Math.sin(time * 6)) * 0.35 : 0;
    rig.root.position.set(this.pos.x, this.bodyY + hop, this.pos.z);
    rig.root.rotation.set(tilt, this.yaw + shake, 0);
    rig.mixer.update(dt);
    if (this.won) {
      const both = this.team.length > 1;
      const aside = both ? 0.65 : 0;
      const other = this.rigs[this.animal === 'monkey' ? 'penguin' : 'monkey'];
      const g = this.scenery.exitGate;
      g.forEach((leaf, i) => (leaf.rotation.y += ((i ? -1 : 1) * 1.6 - leaf.rotation.y) * Math.min(1, dt * 3)));
      // Out through the gate together, then turn round and wave
      const out = this.exit.z - 2.1;
      const going = this.pos.z > out && Math.abs(g[0].rotation.y) > 0.9;
      if (going) {
        this.pos.z = Math.max(out, this.pos.z - dt * 2.4);
        this.pos.x += (this.exit.x + aside - this.pos.x) * Math.min(1, dt * 3);
      }
      this.focus.copy(this.pos).setX(this.pos.x - aside);
      this.party = Math.min(1, this.party + dt / 1.6);
      this.yaw = lerpAngle(this.yaw, going ? Math.PI : 0, dt * 6);
      other.playClip('Idle', 0.1);
      other.mixer.update(dt);
      other.root.position.set(this.pos.x - 1.3, this.bodyY + Math.abs(Math.cos(time * 6)) * 0.55, this.pos.z);
      // Now and then a twirl, one after the other
      const twirl = (t: number) => THREE.MathUtils.smoothstep(t % 4.2, 0, 0.7) * Math.PI * 2;
      const [mine, theirs] = this.party < 1 || going ? [this.yaw, this.yaw] : [this.yaw + twirl(time), this.yaw - twirl(time + 2.1)];
      rig.root.rotation.y = mine;
      other.root.rotation.set(0, theirs, 0);
      armsUp(rig.root, mine, time);
      armsUp(other.root, theirs, time + 0.13);
      // Confetti from both sides, so it falls round them and never hides their faces
      if (Math.random() < dt * 7) this.burst(this.focus.x + (Math.random() < 0.5 ? -1 : 1) * (1.8 + Math.random() * 1.4), this.bodyY + 1.6, this.pos.z - 0.3, ['#ffd54f', '#ef6a5a', '#62c3e0', '#7bd07a', '#c58be8'], 7);
    }
    this.ring.visible = !wet && !this.climb && !this.won;
    this.ring.position.set(this.pos.x, this.bodyY + 0.05, this.pos.z);
    const door = this.scenery.startDoor;
    if (door) {
      const gate = this.ground.startGate!;
      if (!this.out && near(this.pos, gate, 2)) {
        this.out = true;
        this.sfx.creak();
      }
      // Left unlatched, it knocks about a little until you push it.
      const to = this.out ? 1.9 : 0.16 + Math.sin(time * 2.1) * 0.09;
      door.rotation.y += (to - door.rotation.y) * Math.min(1, dt * 5);
    }
    if (!this.scene && this.freed && this.scenery.penDoor) this.scenery.penDoor.rotation.y *= Math.max(0, 1 - dt * 7);
    if (this.freed && !this.options.stroll && this.scenery.lever) this.scenery.lever.rotation.z += (-0.6 - this.scenery.lever.rotation.z) * Math.min(1, dt * 7);
    if (this.bubble && (this.bubble.left -= dt) <= 0) this.bubble = null;
  }

  /** What to do next, and where. */
  goal(): Goal | null {
    return this.aim;
  }

  /** Works out what to do next, and shows who to switch to for as long as you stand where this animal can't go on. */
  private think(): void {
    if (this.won || this.scene || this.options.stroll) {
      this.aim = null;
      return;
    }
    // Halfway up the ropes, nothing changes.
    if (this.climb && this.aim) return;
    const { x, z } = this.pos;
    const swims = this.animal === 'penguin';
    this.aim = this.guide.next({ pos: this.pos, swims, rock: this.rockOn, got: this.got, lever: this.freed ? null : this.lever, swimmer: this.team.includes('penguin') });
    if (this.trap) return;
    const { way, climb, swim } = this.aim;
    const d = Math.hypot(way.x - x, way.z - z) || 1;
    const help = climb >= 0 && swims && near(this.pos, this.ground.climbs[climb].foot, 1.7) ? 'monkey'
      : swim && !swims && this.ground.isWater(x + ((way.x - x) / d) * 1.1, z + ((way.z - z) / d) * 1.1) ? 'penguin' : null;
    if (help) this.bubble = { p: help, left: 0.3 };
  }

  get speech(): { p: Picture; at: THREE.Vector3 } | null {
    return this.bubble && { p: this.bubble.p, at: new THREE.Vector3(this.pos.x, this.bodyY + 1.5, this.pos.z) };
  }
}
