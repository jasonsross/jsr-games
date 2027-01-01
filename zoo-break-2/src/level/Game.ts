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
import { speaks, type From, type Person, type Sounds, type Surface } from './Sounds';
import { groundKind } from './surface';
import { Watchers, type Wild } from './watchers';

type Hero = 'monkey' | 'penguin';
const TAPS = 5;
/** How low each animal floats. */
const FLOAT = WATER_Y - 0.28;
const CLIMB_TIME = 1.5;

export interface GameOptions {
  /** Nothing to do but look around, with every animal. */
  stroll?: boolean;
  /** Models of the cove's animals. */
  wild: Wild;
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
/** The six keepers' voices, each a little higher or lower. */
const VOICES: readonly (readonly [Person, number])[] = [['man', 1], ['woman', 1], ['man', 0.94], ['woman', 1.06], ['man', 1.05], ['man', 0.97]];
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
  private nextKey = -1;
  freed = false;
  won = false;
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
  /** Seconds until one of the animals in view says something. */
  private chatter = 3;
  private readonly lastHey = new Map<Keeper, number>();
  private readonly keeperSteps = new Map<Keeper, { x: number; z: number; side: number }>();
  private readonly bitMats = new Map<string, THREE.MeshStandardMaterial>();
  private readonly ring: THREE.Mesh;
  private readonly lever = at(LEVEL.lighthouse.lever);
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
    otter: AnimatedRig,
    keeperRigs: AnimatedRig[],
    private readonly peel: THREE.Object3D,
    private readonly hud: LevelHud,
    private readonly sfx: Sounds,
    private readonly options: GameOptions,
  ) {
    this.watchers = new Watchers(ground, rigs.penguin, otter, options.wild, scenery.solid);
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
    this.nextKey = -1;
    this.won = this.netUsed = false;
    this.rockOn = -1;
    this.freed = !!this.options.stroll;
    this.team = this.freed ? ['monkey', 'penguin'] : ['monkey'];
    this.animal = 'monkey';
    this.trap = this.climb = this.scene = this.bubble = null;
    this.vx = this.vz = this.slide = 0;
    this.safe = 2;
    for (const p2 of this.peels) this.group.remove(p2.mesh);
    this.peels = [];
    for (const k of this.keepers) k.reset();
    const s = this.scenery;
    for (const k of s.keys) k.visible = true;
    s.lever.rotation.z = this.freed ? -0.6 : 0.6;
    s.penDoor.rotation.y = 0;
    s.exitGate.forEach((g) => (g.rotation.y = 0));
    this.marks.clear();
    this.watchers.captive.visible = !this.freed;
    this.watchers.lead(0);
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
    const [who, pitch] = VOICES[this.keepers?.indexOf(k) ?? 0];
    const from = { ...this.from(k.pos), pitch };
    if (s === 'curious') this.sfx.hm(who, from);
    else if (s === 'swing') this.sfx.net(from);
    else if (s === 'chase' && before !== 'stagger' && this.clockNow - (this.lastHey.get(k) ?? -9) > 4) {
      this.lastHey.set(k, this.clockNow);
      this.sfx.hey(who, from);
    }
  }

  /** The animals in view cheer, a few of them out loud. */
  private cheer(seconds: number, loud = true): void {
    this.watchers.cheer(seconds, this.inView);
    if (!loud) return;
    const kinds = new Map(this.watchers.seen(this.inView).filter((w) => speaks(w.kind)).map((w) => [w.kind, w]));
    [...kinds.values()].forEach((w, i) => setTimeout(() => this.sfx.call(w.kind, this.from(w.at)), 450 + i * 400));
    this.chatter = 6;
  }

  /** Now and then one of the animals in view says something. One at a time, so it never gets noisy. */
  private chat(dt: number): void {
    if ((this.chatter -= dt) > 0 || this.won) return;
    this.chatter = 3.5 + Math.random() * 4;
    const near = this.watchers.seen(this.inView).filter((w) => speaks(w.kind) && this.from(w.at).vol > 0.25);
    const w = near[Math.floor(Math.random() * near.length)];
    if (w) this.sfx.call(w.kind, { pan: this.from(w.at).pan, vol: this.from(w.at).vol * 0.45 });
  }

  private surface(x: number, z: number): Surface {
    if (this.onRock) return this.rockOn === 0 ? 'stone' : 'grass';
    const kind = this.ground.built(x, z);
    return kind === 'ice' ? 'snow' : (kind ?? groundKind(this.scenery.cover, x, z));
  }

  /** Footsteps and prints, strokes and rings, by how far the animal went. */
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
    const on = this.surface(x, z);
    this.sfx.step(on, { vol: this.animal === 'penguin' ? 0.7 : 0.85, pan: this.foot * 0.08 });
    if (on === 'snow') this.marks.print(this.animal, x, this.ground.height(x, z), z, this.yaw, this.foot);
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
    this.sfx.swap(this.animal);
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
      this.sfx.slide();
      if (this.swimming) this.splash(0.6);
      return;
    }
    const spot = { x: this.pos.x - Math.sin(this.yaw) * 0.7, z: this.pos.z - Math.cos(this.yaw) * 0.7 };
    const mesh = this.peel.clone();
    mesh.scale.setScalar(1.5);
    mesh.position.set(spot.x, this.ground.height(spot.x, spot.z) + 0.02, spot.z);
    this.group.add(mesh);
    this.peels.push({ mesh, pos: spot, age: 0 });
    this.sfx.peel();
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
      this.sfx.swap(this.animal);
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
    this.chat(dt);
    this.keeperPrints();
    this.marks.update(time, dt);

    if (this.scene) this.playScene(dt);
    else if (this.climb) this.updateClimb(dt);
    else if (!this.trap && !this.won) {
      this.walk(dt, mx, mz);
      if (!this.options.stroll) this.checkPlaces();
    } else this.rigs[this.animal].playClip(this.won ? 'Action' : 'Idle', 0.15);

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
    if (wet && push > 0.3) this.bubble = { p: this.team.includes('penguin') ? 'penguin' : 'lighthouse', left: 1.6 };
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
    const { rock, posts } = this.ground.climbs[this.rockOn];
    for (const [mx, mz] of [[dx, dz], [dx, 0], [0, dz]]) {
      const p = { x: this.pos.x + mx, z: this.pos.z + mz };
      for (const t of posts) {
        const d = Math.hypot(p.x - t.x, p.z - t.z);
        const min = t.r + 0.4;
        if (d >= min || d < 1e-5) continue;
        p.x = t.x + ((p.x - t.x) / d) * min;
        p.z = t.z + ((p.z - t.z) / d) * min;
      }
      if (rock.depth(p.x, p.z) > 0.4 && posts.every((t) => Math.hypot(p.x - t.x, p.z - t.z) > t.r + 0.38)) {
        this.pos.x = p.x;
        this.pos.z = p.z;
        return;
      }
    }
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
    if (this.rockOn === 0 && !this.freed && near(this.pos, this.lever, 1)) {
      this.freed = true;
      this.scene = { t: 0, joined: false };
      this.sfx.lever();
      this.rigs.monkey.playClip('Action', 0.1, true);
      const out = this.ground.penGate.path.pts;
      for (const k of this.keepers) {
        k.reset(out[out.length - 1]);
        k.animate(this.quarry(), 0);
      }
      return;
    }
    this.keys.forEach((k, i) => {
      if (this.got[i] || !near(this.pos, k, 1.1) || Math.abs(this.ground.height(k.x, k.z) - this.bodyY) > 0.8) return;
      this.got[i] = true;
      // Up on the cliff: come back to the foot of the net.
      const up = this.ground.climbs.find((c) => c.rock.contains(k.x, k.z));
      this.milestone = up ? up.foot : k;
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

  private win(): void {
    this.won = true;
    this.sfx.creak();
    setTimeout(() => this.sfx.win(), 500);
    for (const k of this.keepers) k.hide();
    this.cheer(99);
    for (const id of ['monkey', 'penguin'] as const) this.rigs[id].root.visible = true;
    setTimeout(() => this.won && this.hud.setWon(true), 3200);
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
    this.scenery.penDoor.rotation.y = THREE.MathUtils.smoothstep(s.t, 1.3, 2) * 1.75 * (1 - THREE.MathUtils.smoothstep(s.t, 4.3, 5));
    if (passed(1.3)) this.sfx.creak();
    if (passed(1.9)) this.cheer(3);
    if (s.t > 3.9 && !s.joined) {
      s.joined = true;
      this.watchers.captive.visible = false;
      this.team = ['monkey', 'penguin'];
      this.animal = 'penguin';
      this.rockOn = -1;
      this.pos.set(pen.x, 0, pen.z);
      this.focus.copy(this.pos);
      this.bodyY = pen.y;
      this.yaw = this.watchers.captive.rotation.y;
      this.vx = this.vz = this.slide = 0;
      this.milestone = { x: pen.x, z: pen.z };
      this.showHero();
      this.rigs.penguin.playClip('Idle', 0);
      this.burst(pen.x, pen.y + 0.7, pen.z, ['#ffd54f', '#fff3a1'], 22);
      this.sfx.escape();
      this.sfx.call('penguin');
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
        this.sfx.whoops(VOICES[this.keepers.indexOf(k)][0], this.from(k.pos));
        this.cheer(2, false);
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
    let y = wet ? FLOAT + Math.sin(time * 2.4) * 0.04 : this.onRock ? this.ground.climbs[this.rockOn].height : this.ground.height(this.pos.x, this.pos.z);
    let tilt = 0;
    if (this.climb) {
      const k = this.climb.up ? this.climb.t : 1 - this.climb.t;
      y = this.ground.climbs[this.climb.on].height * THREE.MathUtils.smoothstep(k, 0.05, 0.85);
      tilt = -1.25 * THREE.MathUtils.smoothstep(k, 0, 0.15) * (1 - THREE.MathUtils.smoothstep(k, 0.72, 0.95));
      this.bodyY = y;
    } else this.bodyY += (y - this.bodyY) * Math.min(1, dt * 13);
    const shake = this.trap ? Math.sin(time * 32) * 0.16 : 0;
    const hop = this.won || this.scene?.joined ? Math.abs(Math.sin(time * 6)) * 0.35 : 0;
    rig.root.position.set(this.pos.x, this.bodyY + hop, this.pos.z);
    rig.root.rotation.set(tilt, this.yaw + shake, 0);
    rig.mixer.update(dt);
    if (this.won) {
      const other = this.rigs[this.animal === 'monkey' ? 'penguin' : 'monkey'];
      const g = this.scenery.exitGate;
      g.forEach((leaf, i) => (leaf.rotation.y += ((i ? -1 : 1) * 1.6 - leaf.rotation.y) * Math.min(1, dt * 3)));
      // Out through the gate together, then turn round and wave
      const out = this.exit.z - 2.1;
      const going = this.pos.z > out && Math.abs(g[0].rotation.y) > 0.9;
      if (going) {
        this.pos.z = Math.max(out, this.pos.z - dt * 2.4);
        this.pos.x += (this.exit.x + 0.65 - this.pos.x) * Math.min(1, dt * 3);
      }
      this.yaw = lerpAngle(this.yaw, going ? Math.PI : 0, dt * 6);
      other.playClip('Action', 0.1);
      other.mixer.update(dt);
      other.root.position.set(this.pos.x - 1.3, this.bodyY + Math.abs(Math.cos(time * 6)) * 0.35, this.pos.z);
      other.root.rotation.set(0, this.yaw, 0);
      if (Math.random() < dt * 5) this.burst(this.pos.x + (Math.random() - 0.5) * 4, 2.5, this.pos.z, ['#ffd54f', '#ef6a5a', '#62c3e0', '#7bd07a'], 6);
    }
    this.ring.visible = !wet && !this.climb && !this.won;
    this.ring.position.set(this.pos.x, this.bodyY + 0.05, this.pos.z);
    if (!this.scene && this.freed) this.scenery.penDoor.rotation.y *= Math.max(0, 1 - dt * 7);
    if (this.freed && !this.options.stroll) this.scenery.lever.rotation.z += (-0.6 - this.scenery.lever.rotation.z) * Math.min(1, dt * 7);
    if (this.bubble && (this.bubble.left -= dt) <= 0) this.bubble = null;
  }

  /** What to do next, and where. */
  goal(): { p: Picture; at: P; y: number } | null {
    if (this.won || this.scene || this.options.stroll) return null;
    if (!this.freed && this.onRock) return { p: 'lever', at: this.lever, y: 2.9 };
    const key = this.pickKey();
    if (key >= 0) {
      const at = this.keys[key];
      const y = this.ground.height(at.x, at.z);
      const climb = this.ground.climbs.findIndex((c) => c.rock.contains(at.x, at.z));
      // A key up on a rock: point at the net until we're up there.
      return climb >= 0 && this.rockOn !== climb ? { p: 'key', at: this.ground.climbs[climb].foot, y: 2.4 } : { p: 'key', at, y: y + 1.6 };
    }
    if (!this.freed) return { p: 'lighthouse', at: this.ground.climbs[0].foot, y: 2 };
    return { p: 'gate', at: this.exit, y: 2.2 };
  }

  /** The nearest key on this side of the water, then the other side's. None when the penguin is needed first. */
  private pickKey(): number {
    const water = at(LEVEL.island.at).z;
    const left = this.keys.map((_, i) => i).filter((i) => !this.got[i]);
    const here = left.filter((i) => this.keys[i].z > water === this.pos.z > water);
    const far = (i: number) => Math.hypot(this.keys[i].x - this.pos.x, this.keys[i].z - this.pos.z);
    const from = here.length || !this.freed ? here : left;
    const best = from.length ? from.reduce((a, b) => (far(b) < far(a) ? b : a)) : -1;
    // Keep to one key until another is clearly nearer, so the pointer doesn't swing to and fro.
    if (from.includes(this.nextKey) && far(best) > far(this.nextKey) - 4) return this.nextKey;
    return (this.nextKey = best);
  }

  get speech(): { p: Picture; at: THREE.Vector3 } | null {
    return this.bubble && { p: this.bubble.p, at: new THREE.Vector3(this.pos.x, this.bodyY + 1.5, this.pos.z) };
  }
}
