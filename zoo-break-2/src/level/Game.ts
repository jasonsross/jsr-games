import * as THREE from 'three';
import { lerpAngle, PENGUIN_SLIDE_SPEED, type AnimatedRig } from '../entities/CharacterController';
import { matchStride, pickGait, STRIDE } from '../entities/gait';
import type { SoundFX } from '../audio/SoundFX';
import { ANIMAL_ROSTER, type AnimalId, type KeeperState } from '../types';
import { Ground, WATER_Y } from './Ground';
import { Keeper, type Quarry } from './Keeper';
import { at, LEVEL, type P } from './layout';
import type { LevelHud, Picture } from './LevelHud';
import { Nav } from './Nav';
import type { Scenery } from './Scenery';
import { Watchers } from './watchers';

type Hero = 'monkey' | 'penguin';
const TAPS = 5;
/** How low each animal floats. */
const FLOAT = WATER_Y - 0.28;
const CLIMB_TIME = 1.5;

export interface GameOptions {
  /** Nothing to do but look around, with every animal. */
  stroll?: boolean;
}

interface Bit {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  age: number;
  life: number;
}

const near = (p: P, q: P, d: number) => Math.hypot(p.x - q.x, p.z - q.z) < d;
const BIT = new THREE.IcosahedronGeometry(0.11, 0);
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
  hasKey = false;
  freed = false;
  won = false;
  paused = false;
  /** Keepers ignore the player while the free camera is on. */
  hidden = false;
  /** Which climbing rock we're on top of, or -1. */
  private rockOn = -1;
  private bridgeOpen = 0;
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
  private scene: { t: number; joined: boolean; of: 'pen' | 'bridge' } | null = null;
  private safeSpot = -1;
  private bubble: { p: Picture; left: number } | null = null;
  private peels: { mesh: THREE.Object3D; pos: P; age: number }[] = [];
  private bits: Bit[] = [];
  private readonly bitMats = new Map<string, THREE.MeshStandardMaterial>();
  private readonly ring: THREE.Mesh;
  private readonly lever = at(LEVEL.lighthouse.lever);
  private readonly bridgeLever = at(LEVEL.bridge.lever);
  private readonly key = at(LEVEL.key);
  private readonly exit = at(LEVEL.gates.exit);

  constructor(
    readonly ground: Ground,
    private readonly scenery: Scenery,
    private readonly rigs: Record<Hero, AnimatedRig>,
    otter: AnimatedRig,
    keeperRigs: AnimatedRig[],
    private readonly peel: THREE.Object3D,
    private readonly hud: LevelHud,
    private readonly sfx: SoundFX,
    private readonly options: GameOptions = {},
  ) {
    this.watchers = new Watchers(ground, rigs.penguin, otter);
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.5, 0.66, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xfff0a0, transparent: true, opacity: 0.75, depthWrite: false }),
    );
    this.group.add(scenery.group, this.watchers.group, rigs.monkey.root, rigs.penguin.root, this.ring);
    // Nobody can be on the far side until the bridge is down, so keepers can plan as if it always is.
    ground.bridgeDown = true;
    const nav = new Nav(ground, 0.45);
    this.keepers = keeperRigs.map(
      (rig, i) =>
        new Keeper(rig, LEVEL.keepers.routes[i], ground, nav, {
          onState: (s) => this.keeperSound(s),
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
    this.safeSpot = -1;
    this.hasKey = this.won = this.netUsed = false;
    this.rockOn = -1;
    this.freed = this.ground.bridgeDown = !!this.options.stroll;
    this.bridgeOpen = Number(this.freed);
    this.team = this.freed ? ['monkey', 'penguin'] : ['monkey'];
    this.animal = 'monkey';
    this.trap = this.climb = this.scene = this.bubble = null;
    this.vx = this.vz = this.slide = 0;
    this.safe = 2;
    for (const p2 of this.peels) this.group.remove(p2.mesh);
    this.peels = [];
    for (const k of this.keepers) k.reset();
    const s = this.scenery;
    s.key.visible = true;
    s.lever.rotation.z = this.freed ? -0.6 : 0.6;
    s.bridgeLever.rotation.z = this.freed ? -0.6 : 0.6;
    s.bridge.rotation.x = this.freed ? 0 : -1.35;
    s.penDoor.rotation.y = 0;
    s.exitGate.forEach((g) => (g.rotation.y = 0));
    for (const f of s.flags) f.getObjectByName('cloth')!.position.y = 0.5;
    this.watchers.captive.visible = !this.freed;
    this.focus.copy(this.pos);
    this.bodyY = this.ground.height(p.x, p.z);
    this.hud.setCaught(0);
    this.hud.setKey(false);
    this.hud.setNet(null);
    this.hud.setWon(false);
    this.hud.setAnimal(this.animal, this.team);
    this.showHero();
  }

  private showHero(): void {
    for (const id of ['monkey', 'penguin'] as const) this.rigs[id].root.visible = id === this.animal;
  }

  private keeperSound(s: KeeperState): void {
    if (s === 'curious') this.sfx.playCurious();
    else if (s === 'chase') this.sfx.playChase();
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
    this.sfx.playSwitch();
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
      this.sfx.playSlide();
      return;
    }
    const spot = { x: this.pos.x - Math.sin(this.yaw) * 0.7, z: this.pos.z - Math.cos(this.yaw) * 0.7 };
    const mesh = this.peel.clone();
    mesh.scale.setScalar(1.5);
    mesh.position.set(spot.x, this.ground.height(spot.x, spot.z) + 0.02, spot.z);
    this.group.add(mesh);
    this.peels.push({ mesh, pos: spot, age: 0 });
    this.sfx.playPeelDrop();
  }

  wriggle(): void {
    if (!this.trap) return;
    this.trap.taps++;
    this.sfx.playSwitch();
    this.burst(this.pos.x, this.bodyY + 0.6, this.pos.z, ['#fff3a1'], 5);
    this.hud.setNet(this.trap.taps / TAPS);
    if (this.trap.taps < TAPS) return;
    const { by } = this.trap;
    this.trap = null;
    this.hud.setNet(null);
    this.sfx.playNetEscape();
    by.release();
    this.safe = 3;
    if (this.caught < 3) {
      // Free, and a step ahead of him.
      const d = Math.hypot(this.pos.x - by.pos.x, this.pos.z - by.pos.z) || 1;
      for (let i = 0; i < 12; i++) this.ground.move(this.pos, ((this.pos.x - by.pos.x) / d) * 0.15, ((this.pos.z - by.pos.z) / d) * 0.15, 0.46, this.animal === 'penguin');
      return;
    }
    this.hud.sweep(() => {
      const p = at(this.safeSpot < 0 ? LEVEL.start : LEVEL.safeSpots[this.safeSpot]);
      this.pos.set(p.x, 0, p.z + 0.7);
      this.focus.copy(this.pos);
      this.caught = 0;
      this.hud.setCaught(0);
      for (const k of this.keepers) k.reset();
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
    this.sfx.playSlipDizzy();
  }

  // --- Each frame ---

  /** `mx`, `mz`: which way the player is pushing. */
  update(dt: number, time: number, mx: number, mz: number): void {
    for (const id of ['monkey', 'penguin'] as const) this.cooldown[id] = Math.max(0, this.cooldown[id] - dt);
    this.hud.setCooldown(this.cooldown[this.animal] / ANIMAL_ROSTER[this.animal].abilityCooldown);
    this.safe = Math.max(0, this.safe - dt);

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
    this.scenery.key.rotation.y = time * 1.6;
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
    const went = Math.hypot(this.pos.x - from.x, this.pos.z - from.z) / Math.max(dt, 1e-4);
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
    const { rock } = this.ground.climbs[this.rockOn];
    // Only the lighthouse has a tower to walk round.
    const t = this.rockOn === 0 ? at(LEVEL.lighthouse.tower) : { x: 1e3, z: 1e3 };
    const p = { x: this.pos.x + dx, z: this.pos.z + dz };
    const d = Math.hypot(p.x - t.x, p.z - t.z);
    const min = LEVEL.lighthouse.tower[2] + 0.4;
    if (d < min) {
      p.x = t.x + ((p.x - t.x) / d) * min;
      p.z = t.z + ((p.z - t.z) / d) * min;
    }
    for (const q of [p, { x: p.x, z: this.pos.z }, { x: this.pos.x, z: p.z }]) {
      if (rock.depth(q.x, q.z) > 0.4 && Math.hypot(q.x - t.x, q.z - t.z) > min - 0.02) {
        this.pos.x = q.x;
        this.pos.z = q.z;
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
    if (!atNet) this.netUsed = false;
    const d = Math.hypot(other.x - end.x, other.z - end.z);
    const towards = (mx * (other.x - end.x) + mz * (other.z - end.z)) / d;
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
      this.scene = { t: 0, joined: false, of: 'pen' };
      this.sfx.playGateOpen();
      this.rigs.monkey.playClip('Action', 0.1, true);
      for (const k of this.keepers) k.reset();
      return;
    }
    if (this.freed && !this.ground.bridgeDown && near(this.pos, this.bridgeLever, 1)) {
      this.ground.bridgeDown = true;
      this.scene = { t: 0, joined: false, of: 'bridge' };
      this.sfx.playGateOpen();
      this.rigs[this.animal].playClip('Action', 0.1, true);
      for (const k of this.keepers) k.reset();
      return;
    }
    if (!this.hasKey && this.rockOn === 1 && near(this.pos, this.key, 1.1)) {
      this.hasKey = true;
      this.scenery.key.visible = false;
      this.hud.setKey(true);
      this.sfx.playKeyPickup();
      this.burst(this.key.x, this.bodyY + 1, this.key.z, ['#ffd54f', '#fff3a1'], 18);
      this.watchers.cheer(3);
    }
    if (near(this.pos, this.exit, 2)) {
      if (!this.hasKey) this.bubble = { p: 'key', left: 1.2 };
      else this.win();
    }
    LEVEL.safeSpots.forEach((m, i) => {
      if (i === this.safeSpot || !near(this.pos, at(m), 1.6)) return;
      this.safeSpot = i;
      this.sfx.playSwitch();
      const p = at(m);
      this.burst(p.x, 1.6, p.z, ['#4fd07a', '#ffffff'], 12);
    });
  }

  private win(): void {
    this.won = true;
    this.sfx.playGateOpen();
    for (const k of this.keepers) k.hide();
    this.watchers.cheer(99);
    for (const id of ['monkey', 'penguin'] as const) this.rigs[id].root.visible = true;
    setTimeout(() => this.won && this.hud.setWon(true), 3200);
  }

  /** The lever's little scene: look over at the penguins, the door opens, the penguin joins. */
  private playScene(dt: number): void {
    const s = this.scene!;
    s.t += dt;
    if (s.of === 'bridge') return this.playBridge();
    const pen = this.watchers.captive.position;
    const k = THREE.MathUtils.smoothstep(s.t, 0.5, 1.4) - THREE.MathUtils.smoothstep(s.t, 3.9, 4.8);
    this.focus.set(this.pos.x + (pen.x - this.pos.x) * k, 0, this.pos.z + (pen.z - this.pos.z) * k);
    this.scenery.penDoor.rotation.y = THREE.MathUtils.smoothstep(s.t, 1.5, 2.2) * 1.7;
    if (s.t > 1.9) this.watchers.cheer(2.5);
    if (s.t > 3.2 && !s.joined) {
      s.joined = true;
      this.burst(pen.x, pen.y + 0.7, pen.z, LEAVES, 26);
      this.watchers.captive.visible = false;
      this.sfx.playKeyPickup();
      this.team = ['monkey', 'penguin'];
      this.hud.setAnimal(this.animal, this.team);
    }
    if (s.t > 4.8) {
      this.scene = null;
      this.safe = 2;
    }
  }

  /** The bridge's: look over at it, and it swings down. */
  private playBridge(): void {
    const s = this.scene!;
    const b = this.ground.bridge;
    const k = THREE.MathUtils.smoothstep(s.t, 0.4, 1.2) - THREE.MathUtils.smoothstep(s.t, 3.4, 4.2);
    this.focus.set(this.pos.x + ((b.minX + b.maxX) / 2 - this.pos.x) * k, 0, this.pos.z + ((b.minZ + b.maxZ) / 2 - this.pos.z) * k);
    const fall = THREE.MathUtils.clamp((s.t - 1.2) / 1.3, 0, 1);
    this.bridgeOpen = fall * fall;
    if (fall === 1 && !s.joined) {
      s.joined = true;
      this.sfx.playKeyPickup();
      this.burst((b.minX + b.maxX) / 2, 0.3, b.maxZ, ['#d8f4fb', '#ffffff', '#d8c49a'], 22);
      this.watchers.cheer(2.5);
    }
    if (s.t < 4.2) return;
    this.scene = null;
    this.safe = 2;
  }

  private updatePeels(dt: number): void {
    this.peels = this.peels.filter((p) => {
      p.age += dt;
      const k = this.keepers.find((x) => !x.pinning && x.state !== 'dizzy' && near(x.pos, p.pos, 0.9));
      if (k) {
        k.slip(4);
        this.burst(k.pos.x, 2, k.pos.z, ['#ffe066'], 14);
        this.sfx.playSlipDizzy();
        this.watchers.cheer(2);
      }
      if (!k && p.age < 20) return true;
      this.group.remove(p.mesh);
      return false;
    });
  }

  private splash(): void {
    this.burst(this.pos.x, WATER_Y + 0.1, this.pos.z, ['#d8f4fb', '#ffffff'], 16);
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
    const hop = this.won ? Math.abs(Math.sin(time * 6)) * 0.35 : 0;
    rig.root.position.set(this.pos.x, this.bodyY + hop, this.pos.z);
    rig.root.rotation.set(tilt, this.yaw + shake, 0);
    rig.mixer.update(dt);
    if (this.won) {
      const other = this.rigs[this.animal === 'monkey' ? 'penguin' : 'monkey'];
      const g = this.scenery.exitGate;
      g.forEach((leaf, i) => (leaf.rotation.y += ((i ? 1 : -1) * 1.5 - leaf.rotation.y) * Math.min(1, dt * 3)));
      this.yaw = lerpAngle(this.yaw, 0, dt * 6);
      other.playClip('Action', 0.1);
      other.mixer.update(dt);
      other.root.position.set(this.pos.x + (this.pos.x > this.exit.x ? -1.3 : 1.3), this.bodyY + Math.abs(Math.cos(time * 6)) * 0.35, this.pos.z);
      other.root.rotation.set(0, this.yaw, 0);
      if (Math.random() < dt * 5) this.burst(this.pos.x + (Math.random() - 0.5) * 4, 2.5, this.pos.z, ['#ffd54f', '#ef6a5a', '#62c3e0', '#7bd07a'], 6);
    }
    this.ring.visible = !wet && !this.climb && !this.won;
    this.ring.position.set(this.pos.x, this.bodyY + 0.05, this.pos.z);
    this.scenery.flags.forEach((f, i) => {
      const cloth = f.getObjectByName('cloth')!;
      cloth.position.y += ((i === this.safeSpot ? 1.7 : 0.5) - cloth.position.y) * Math.min(1, dt * 5);
    });
    this.scenery.bridge.rotation.x = -1.35 * (1 - this.bridgeOpen);
    if (this.ground.bridgeDown && !this.options.stroll) this.scenery.bridgeLever.rotation.z += (-0.6 - this.scenery.bridgeLever.rotation.z) * Math.min(1, dt * 7);
    if (this.freed && !this.options.stroll) this.scenery.lever.rotation.z += (-0.6 - this.scenery.lever.rotation.z) * Math.min(1, dt * 7);
    if (this.bubble && (this.bubble.left -= dt) <= 0) this.bubble = null;
  }

  /** What to do next, and where. */
  goal(): { p: Picture; at: P; y: number } | null {
    if (this.won || this.scene || this.options.stroll) return null;
    if (!this.freed) return this.onRock ? { p: 'lever', at: this.lever, y: 2.9 } : { p: 'lighthouse', at: this.ground.climbs[0].foot, y: 2 };
    if (!this.ground.bridgeDown) return { p: 'lever', at: this.bridgeLever, y: 1.6 };
    const b = this.ground.bridge;
    // Still on the near side: point at the bridge, not across the water.
    if (this.pos.z > b.maxZ) return { p: 'bridge', at: { x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2 }, y: 0.6 };
    if (!this.hasKey) return this.onRock ? { p: 'key', at: this.key, y: LEVEL.cliff.height + 1.6 } : { p: 'key', at: this.ground.climbs[1].foot, y: 2.4 };
    return { p: 'gate', at: this.exit, y: 2.2 };
  }

  get speech(): { p: Picture; at: THREE.Vector3 } | null {
    return this.bubble && { p: this.bubble.p, at: new THREE.Vector3(this.pos.x, this.bodyY + 1.5, this.pos.z) };
  }
}
