import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ANIMAL_ROSTER, type AnimalId, type KeeperState } from '../types';
import type { CourtyardWorld } from '../world/CourtyardBuilder';

export interface AnimatedRig {
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Record<string, THREE.AnimationAction>;
  currentClip: string;
  playClip: (name: string, fadeSec?: number, loopOnce?: boolean) => void;
}

export interface DroppedPeel {
  mesh: THREE.Object3D;
  x: number;
  z: number;
  age: number;
  used: boolean;
}

export interface SparkleParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  age: number;
  life: number;
}

function createBadgeSprite(label: string, bg: string, fg: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);

  // Soft storybook speech bubble badge
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.arc(64, 58, 44, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  ctx.fillStyle = fg;
  ctx.font = '900 58px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 64, 60);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.88, 0.88, 1);
  return sprite;
}

function createVisionWedgeMesh(radius: number, halfAngleRad: number): {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
} {
  const segments = 24;
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  for (let i = 0; i <= segments; i++) {
    const a = -halfAngleRad + (i / segments) * (halfAngleRad * 2);
    // In XZ plane after rotateX(-PI/2): local (x, y) -> world (x, 0, -y), so use +y = -Z or rotate cleanly:
    // Build directly in BufferGeometry in XZ plane facing +Z so zero axis confusion!
    shape.lineTo(Math.sin(a) * radius, Math.cos(a) * radius);
  }
  shape.closePath();

  const positions: number[] = [];
  const uvs: number[] = [];
  for (let i = 0; i < segments; i++) {
    const a0 = -halfAngleRad + (i / segments) * (halfAngleRad * 2);
    const a1 = -halfAngleRad + ((i + 1) / segments) * (halfAngleRad * 2);
    positions.push(0, 0.04, 0);
    uvs.push(0.5, 0);
    positions.push(Math.sin(a0) * radius, 0.04, Math.cos(a0) * radius);
    uvs.push(i / segments, 1);
    positions.push(Math.sin(a1) * radius, 0.04, Math.cos(a1) * radius);
    uvs.push((i + 1) / segments, 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();

  // Radial soft gradient texture so the vision cone feels crisp at base and soft at far rim
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0.0, 'rgba(255,255,255,0.62)');
  grad.addColorStop(0.75, 'rgba(255,255,255,0.34)');
  grad.addColorStop(0.95, 'rgba(255,255,255,0.52)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 128);
  const tex = new THREE.CanvasTexture(c);

  const mat = new THREE.MeshBasicMaterial({
    color: 0xffe07d,
    map: tex,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 2;
  return { mesh, mat };
}

async function loadRig(loader: GLTFLoader, path: string, scale: number): Promise<AnimatedRig> {
  const gltf = await loader.loadAsync(path);
  const root = new THREE.Group();
  gltf.scene.scale.setScalar(scale);
  gltf.scene.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      // Avoid frustum culling artifacts on skinned meshes
      mesh.frustumCulled = false;
    }
  });
  root.add(gltf.scene);

  const mixer = new THREE.AnimationMixer(gltf.scene);
  const actions: Record<string, THREE.AnimationAction> = {};
  for (const clip of gltf.animations) {
    actions[clip.name] = mixer.clipAction(clip);
  }

  let currentClip = '';
  const playClip = (name: string, fadeSec = 0.16, loopOnce = false) => {
    const next = actions[name] || actions['Idle'];
    if (!next) return;
    if (currentClip === name && !loopOnce) return;

    const prev = actions[currentClip];
    next.reset();
    next.setLoop(loopOnce ? THREE.LoopOnce : THREE.LoopRepeat, loopOnce ? 1 : Infinity);
    next.clampWhenFinished = loopOnce;
    next.enabled = true;
    next.play();
    if (prev && prev !== next) {
      prev.crossFadeTo(next, fadeSec, false);
    }
    currentClip = name;
  };

  playClip('Idle', 0);
  return { root, mixer, actions, currentClip, playClip };
}

function segmentHitsCircle(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  r: number
): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return false;
  const t = Math.max(0, Math.min(1, ((cx - ax) * dx + (cz - az) * dz) / lenSq));
  const px = ax + dx * t;
  const pz = az + dz * t;
  return (px - cx) ** 2 + (pz - cz) ** 2 < r * r;
}

export interface GameplayCallbacks {
  onKeyCollected: () => void;
  onAnimalSwitched: (id: AnimalId) => void;
  onKeeperStateChange: (state: KeeperState) => void;
  onNetEscapesChanged: (remaining: number) => void;
  onAbilityTriggered: (id: AnimalId) => void;
  onKeeperSlipped: () => void;
  onWin: () => void;
}

export class Phase0Entities {
  readonly group = new THREE.Group();
  readonly monkeyRig: AnimatedRig;
  readonly penguinRig: AnimatedRig;
  readonly keeperRig: AnimatedRig;

  activeAnimal: AnimalId = 'monkey';
  playerPos = new THREE.Vector3(-5.8, 0, 6.2);
  playerYaw = 0.72;
  hasKey = false;
  netEscapes = 3;

  // Cooldowns & timers
  abilityCooldowns: Record<AnimalId, number> = { monkey: 0, penguin: 0 };
  slideTimer = 0;
  slideDir = new THREE.Vector2(0, 1);
  invulnTimer = 0;
  switchHopTimer = 0;

  // Keeper state
  keeperPos = new THREE.Vector3(2.8, 0, -5.8);
  keeperYaw = Math.PI * 0.85;
  keeperState: KeeperState = 'patrol';
  private curiousTimer = 0;
  private chaseLoseTimer = 0;
  private dizzyTimer = 0;
  private recoverTimer = 0;
  private waypointIdx = 0;

  private readonly patrolWaypoints: THREE.Vector2[] = [
    new THREE.Vector2(3.2, -6.4),
    new THREE.Vector2(4.4, -2.4),
    new THREE.Vector2(4.2, 2.2),
    new THREE.Vector2(0.0, 4.4),
    new THREE.Vector2(-4.1, 1.8),
    new THREE.Vector2(-3.8, -3.4),
    new THREE.Vector2(0.0, -5.6),
  ];

  private readonly visionRadius = 5.4;
  private readonly visionHalfAngle = (34 * Math.PI) / 180;
  private readonly visionMesh: THREE.Mesh;
  private readonly visionMat: THREE.MeshBasicMaterial;
  private readonly badgeCurious: THREE.Sprite;
  private readonly badgeChase: THREE.Sprite;
  private readonly badgeDizzy: THREE.Sprite;
  private readonly activeRing: THREE.Mesh;

  private readonly peels: DroppedPeel[] = [];
  private readonly particles: SparkleParticle[] = [];
  private readonly particleGeo = new THREE.SphereGeometry(0.09, 6, 5);
  private readonly world: CourtyardWorld;
  private readonly cb: GameplayCallbacks;
  private won = false;

  private constructor(
    monkeyRig: AnimatedRig,
    penguinRig: AnimatedRig,
    keeperRig: AnimatedRig,
    world: CourtyardWorld,
    cb: GameplayCallbacks
  ) {
    this.monkeyRig = monkeyRig;
    this.penguinRig = penguinRig;
    this.keeperRig = keeperRig;
    this.world = world;
    this.cb = cb;

    this.group.add(monkeyRig.root, penguinRig.root, keeperRig.root);

    // Subtle soft glowing hero ring under active animal so 4-year-olds never lose track of their hero
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfff0a0,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.activeRing = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.56, 28), ringMat);
    this.activeRing.rotation.x = -Math.PI / 2;
    this.group.add(this.activeRing);

    // Zookeeper ground vision wedge
    const wedge = createVisionWedgeMesh(this.visionRadius, this.visionHalfAngle);
    this.visionMesh = wedge.mesh;
    this.visionMat = wedge.mat;
    this.group.add(this.visionMesh);

    // Floating status badges above Zookeeper's pith helmet
    this.badgeCurious = createBadgeSprite('?', '#f6b93b', '#3a2208');
    this.badgeChase = createBadgeSprite('!', '#e55039', '#ffffff');
    this.badgeDizzy = createBadgeSprite('★', '#78e08f', '#1c4226');
    this.badgeCurious.visible = false;
    this.badgeChase.visible = false;
    this.badgeDizzy.visible = false;
    this.group.add(this.badgeCurious, this.badgeChase, this.badgeDizzy);

    this.reset();
  }

  static async create(
    loader: GLTFLoader,
    world: CourtyardWorld,
    cb: GameplayCallbacks
  ): Promise<Phase0Entities> {
    const [monkeyRig, penguinRig, keeperRig] = await Promise.all([
      loadRig(loader, './models/characters/monkey.glb', ANIMAL_ROSTER.monkey.scale),
      loadRig(loader, './models/characters/penguin.glb', ANIMAL_ROSTER.penguin.scale),
      loadRig(loader, './models/characters/zookeeper.glb', 1.14),
    ]);
    return new Phase0Entities(monkeyRig, penguinRig, keeperRig, world, cb);
  }

  private getActiveRig(): AnimatedRig {
    return this.activeAnimal === 'monkey' ? this.monkeyRig : this.penguinRig;
  }

  reset(): void {
    this.won = false;
    this.activeAnimal = 'monkey';
    this.playerPos.set(-4.6, 0, 4.9);
    this.playerYaw = 0.72;
    this.hasKey = false;
    this.netEscapes = 3;
    this.abilityCooldowns.monkey = 0;
    this.abilityCooldowns.penguin = 0;
    this.slideTimer = 0;
    this.invulnTimer = 0;
    this.switchHopTimer = 0;

    this.keeperPos.set(3.2, 0, -6.2);
    this.keeperYaw = 0.2;
    this.waypointIdx = 1;
    this.curiousTimer = 0;
    this.chaseLoseTimer = 0;
    this.dizzyTimer = 0;
    this.recoverTimer = 0;
    this.setKeeperState('patrol');

    // Clear old banana peels
    for (const p of this.peels) {
      this.group.remove(p.mesh);
    }
    this.peels.length = 0;

    this.world.keyMesh.visible = true;
    this.world.setGateOpen(false);
    this.syncVisibility();
    this.syncTransforms(0);
    this.cb.onAnimalSwitched(this.activeAnimal);
    this.cb.onNetEscapesChanged(this.netEscapes);
  }

  private syncVisibility(): void {
    this.monkeyRig.root.visible = this.activeAnimal === 'monkey';
    this.penguinRig.root.visible = this.activeAnimal === 'penguin';
  }

  switchAnimal(target?: AnimalId): void {
    if (this.won) return;
    const next: AnimalId = target ?? (this.activeAnimal === 'monkey' ? 'penguin' : 'monkey');
    if (next === this.activeAnimal) return;
    this.activeAnimal = next;
    this.slideTimer = 0;
    this.switchHopTimer = 0.28;
    this.syncVisibility();
    this.getActiveRig().playClip('Idle', 0.08);
    this.spawnBurst(this.playerPos.x, this.playerPos.y + 0.55, this.playerPos.z, next === 'monkey' ? 0xf7b731 : 0x74d8f7, 12);
    this.cb.onAnimalSwitched(this.activeAnimal);
  }

  triggerAbility(): boolean {
    if (this.won) return false;
    const id = this.activeAnimal;
    if (this.abilityCooldowns[id] > 0) return false;

    const stats = ANIMAL_ROSTER[id];
    this.abilityCooldowns[id] = stats.abilityCooldown;

    if (id === 'monkey') {
      // Drop banana peel slightly behind Monkey!
      const backX = this.playerPos.x - Math.sin(this.playerYaw) * 0.62;
      const backZ = this.playerPos.z - Math.cos(this.playerYaw) * 0.62;
      const mesh = this.world.bananaPeelTemplate
        ? this.world.bananaPeelTemplate.clone()
        : new THREE.Mesh(
            new THREE.ConeGeometry(0.28, 0.16, 6),
            new THREE.MeshStandardMaterial({ color: 0xffd32a })
          );
      mesh.scale.setScalar(1.25);
      mesh.position.set(backX, this.world.getGroundHeight(backX, backZ) + 0.02, backZ);
      mesh.rotation.y = Math.random() * Math.PI * 2;
      this.group.add(mesh);
      this.peels.push({ mesh, x: backX, z: backZ, age: 0, used: false });
      this.monkeyRig.playClip('Action', 0.08, true);
      this.spawnBurst(backX, mesh.position.y + 0.2, backZ, 0xffe066, 8);
    } else {
      // Penguin Belly Slide dash!
      this.slideTimer = 0.72;
      this.slideDir.set(Math.sin(this.playerYaw), Math.cos(this.playerYaw)).normalize();
      this.penguinRig.playClip('Action', 0.08, true);
      this.spawnBurst(this.playerPos.x, this.playerPos.y + 0.25, this.playerPos.z, 0xb8f2ff, 12);
    }

    this.cb.onAbilityTriggered(id);
    return true;
  }

  private setKeeperState(next: KeeperState): void {
    if (this.keeperState === next) return;
    this.keeperState = next;
    this.badgeCurious.visible = next === 'curious';
    this.badgeChase.visible = next === 'chase';
    this.badgeDizzy.visible = next === 'dizzy';
    this.visionMesh.visible = next !== 'dizzy';

    if (next === 'patrol') {
      this.visionMat.color.setHex(0xffe07d);
      this.visionMat.opacity = 0.62;
    } else if (next === 'curious') {
      this.visionMat.color.setHex(0xffb142);
      this.visionMat.opacity = 0.78;
      this.keeperRig.playClip('Curious', 0.12);
    } else if (next === 'chase') {
      this.visionMat.color.setHex(0xff5e57);
      this.visionMat.opacity = 0.82;
      this.keeperRig.playClip('Run', 0.12);
    } else if (next === 'dizzy') {
      this.keeperRig.playClip('Action', 0.10);
    }
    this.cb.onKeeperStateChange(next);
  }

  private spawnBurst(x: number, y: number, z: number, colorHex: number, count: number): void {
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.particleGeo, mat);
      m.position.set(x, y, z);
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      const spd = 1.6 + Math.random() * 2.2;
      this.group.add(m);
      this.particles.push({
        mesh: m,
        vel: new THREE.Vector3(Math.cos(ang) * spd, 2.2 + Math.random() * 1.8, Math.sin(ang) * spd),
        age: 0,
        life: 0.45 + Math.random() * 0.25,
      });
    }
  }

  private resolveCollisions(pos: THREE.Vector3, radius: number, allowPond: boolean, allowExitThroughGate: boolean): void {
    // Keep inside courtyard perimeter
    const minZ = allowExitThroughGate && Math.abs(pos.x - this.world.exitGatePos.x) < 1.5 ? -13.5 : -9.05;
    pos.x = Math.max(-9.35, Math.min(11.2, pos.x));
    pos.z = Math.max(minZ, Math.min(9.6, pos.z));

    // Gently keep non-penguin animals out of deep pond water (guiding them over the bridge!)
    if (!allowPond && this.world.isInPond(pos.x, pos.z)) {
      const dx = pos.x - 6.6;
      const dz = pos.z - 5.7;
      const ang = Math.atan2(dz, dx);
      pos.x = 6.6 + Math.cos(ang) * 4.18;
      pos.z = 5.7 + Math.sin(ang) * 3.12;
    }

    // Circle obstacles
    for (const c of this.world.obstaclesCircle) {
      const dx = pos.x - c.x;
      const dz = pos.z - c.z;
      const dist = Math.hypot(dx, dz);
      const minD = c.r + radius;
      if (dist < minD && dist > 1e-4) {
        const push = (minD - dist) / dist;
        pos.x += dx * push;
        pos.z += dz * push;
      }
    }

    // Box obstacles
    for (const b of this.world.obstaclesBox) {
      const cx = Math.max(b.minX, Math.min(b.maxX, pos.x));
      const cz = Math.max(b.minZ, Math.min(b.maxZ, pos.z));
      const dx = pos.x - cx;
      const dz = pos.z - cz;
      const distSq = dx * dx + dz * dz;
      if (distSq < radius * radius) {
        const dist = Math.sqrt(distSq);
        if (dist > 1e-4) {
          const push = (radius - dist) / dist;
          pos.x += dx * push;
          pos.z += dz * push;
        } else {
          pos.x = b.maxX + radius;
        }
      }
    }
  }

  private canKeeperSeePlayer(): boolean {
    if (this.invulnTimer > 0 || this.won) return false;
    const dx = this.playerPos.x - this.keeperPos.x;
    const dz = this.playerPos.z - this.keeperPos.z;
    const dist = Math.hypot(dx, dz);
    if (dist > this.visionRadius) return false;

    const fwdX = Math.sin(this.keeperYaw);
    const fwdZ = Math.cos(this.keeperYaw);
    const dot = (dx * fwdX + dz * fwdZ) / Math.max(1e-4, dist);
    if (dot < Math.cos(this.visionHalfAngle)) return false;

    // Check sightline blockers (central fountain & perimeter trees)
    for (const c of this.world.obstaclesCircle) {
      if (!c.blocksSight) continue;
      if (segmentHitsCircle(this.keeperPos.x, this.keeperPos.z, this.playerPos.x, this.playerPos.z, c.x, c.z, c.r * 0.92)) {
        return false;
      }
    }
    return true;
  }

  private syncTransforms(elapsed: number): void {
    const hopOffset = this.switchHopTimer > 0 ? Math.sin((this.switchHopTimer / 0.28) * Math.PI) * 0.45 : 0;
    const groundY = this.world.getGroundHeight(this.playerPos.x, this.playerPos.z);
    this.playerPos.y = groundY;

    const rig = this.getActiveRig();
    rig.root.position.set(this.playerPos.x, groundY + hopOffset, this.playerPos.z);
    rig.root.rotation.y = this.playerYaw;

    // Gentle blink during forgiving post-catch invulnerability
    if (this.invulnTimer > 0) {
      rig.root.visible = Math.floor(this.invulnTimer * 12) % 2 === 0;
    } else {
      this.syncVisibility();
    }

    this.activeRing.position.set(this.playerPos.x, groundY + 0.03, this.playerPos.z);
    this.activeRing.scale.setScalar(1.0 + Math.sin(elapsed * 4.5) * 0.06);

    const ky = this.world.getGroundHeight(this.keeperPos.x, this.keeperPos.z);
    this.keeperPos.y = ky;
    this.keeperRig.root.position.set(this.keeperPos.x, ky, this.keeperPos.z);
    this.keeperRig.root.rotation.y = this.keeperYaw;

    this.visionMesh.position.set(this.keeperPos.x, ky + 0.02, this.keeperPos.z);
    this.visionMesh.rotation.y = this.keeperYaw;

    const badgeBob = Math.sin(elapsed * 7.0) * 0.10;
    const bx = this.keeperPos.x;
    const by = ky + 2.15 + badgeBob;
    const bz = this.keeperPos.z;
    this.badgeCurious.position.set(bx, by, bz);
    this.badgeChase.position.set(bx, by, bz);
    this.badgeDizzy.position.set(bx + Math.cos(elapsed * 6) * 0.28, by, bz + Math.sin(elapsed * 6) * 0.28);
  }

  update(dt: number, elapsed: number, moveWorldX: number, moveWorldZ: number): void {
    const safeDt = Math.min(dt, 0.05);

    // Tick cooldowns & timers
    this.abilityCooldowns.monkey = Math.max(0, this.abilityCooldowns.monkey - safeDt);
    this.abilityCooldowns.penguin = Math.max(0, this.abilityCooldowns.penguin - safeDt);
    this.invulnTimer = Math.max(0, this.invulnTimer - safeDt);
    this.switchHopTimer = Math.max(0, this.switchHopTimer - safeDt);

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += safeDt;
      if (p.age >= p.life) {
        this.group.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= 7.5 * safeDt;
      p.mesh.position.addScaledVector(p.vel, safeDt);
      p.mesh.scale.setScalar(1.0 - p.age / p.life);
    }

    // --- 1. Player Movement ---
    const stats = ANIMAL_ROSTER[this.activeAnimal];
    const rig = this.getActiveRig();
    let vx = 0;
    let vz = 0;

    if (!this.won) {
      if (this.slideTimer > 0 && this.activeAnimal === 'penguin') {
        this.slideTimer = Math.max(0, this.slideTimer - safeDt);
        const pondBonus = this.world.isInPond(this.playerPos.x, this.playerPos.z) ? 1.38 : 1.0;
        const slideSpeed = stats.speed * 1.95 * pondBonus;
        vx = this.slideDir.x * slideSpeed;
        vz = this.slideDir.y * slideSpeed;
        if (Math.random() < 0.45) {
          this.spawnBurst(this.playerPos.x, this.playerPos.y + 0.14, this.playerPos.z, 0xc7f5ff, 1);
        }
      } else {
        const mag = Math.hypot(moveWorldX, moveWorldZ);
        if (mag > 0.05) {
          const clamped = Math.min(1, mag);
          const nx = moveWorldX / mag;
          const nz = moveWorldZ / mag;
          const pondMult =
            this.activeAnimal === 'penguin' && this.world.isInPond(this.playerPos.x, this.playerPos.z) ? 1.32 : 1.0;
          vx = nx * stats.speed * clamped * pondMult;
          vz = nz * stats.speed * clamped * pondMult;

          const targetYaw = Math.atan2(nx, nz);
          let diff = targetYaw - this.playerYaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          this.playerYaw += diff * Math.min(1, safeDt * 12);

          if (!rig.currentClip || rig.currentClip === 'Idle' || rig.currentClip === 'Walk' || rig.currentClip === 'Run') {
            rig.playClip(clamped > 0.72 ? 'Run' : 'Walk', 0.14);
          } else {
            const act = rig.actions[rig.currentClip];
            if (!act || !act.isRunning()) {
              rig.playClip(clamped > 0.72 ? 'Run' : 'Walk', 0.14);
            }
          }
        } else {
          const act = rig.actions[rig.currentClip];
          if (rig.currentClip !== 'Action' || !act || !act.isRunning()) {
            rig.playClip('Idle', 0.18);
          }
        }
      }

      this.playerPos.x += vx * safeDt;
      this.playerPos.z += vz * safeDt;
      this.resolveCollisions(this.playerPos, stats.radius, this.activeAnimal === 'penguin', this.hasKey);
    }

    // --- 2. Collectible Golden Key & Exit Gate Win Check ---
    if (!this.hasKey && this.playerPos.distanceTo(this.world.keyPos) < 1.25) {
      this.hasKey = true;
      this.world.keyMesh.visible = false;
      this.spawnBurst(this.world.keyPos.x, 0.8, this.world.keyPos.z, 0xffd54f, 18);
      this.cb.onKeyCollected();
    }

    if (this.hasKey && !this.won) {
      const distGate = Math.hypot(
        this.playerPos.x - this.world.exitGatePos.x,
        this.playerPos.z - (this.world.exitGatePos.z + 0.65)
      );
      if (distGate < 2.25) {
        this.won = true;
        this.world.setGateOpen(true);
        this.spawnBurst(this.world.exitGatePos.x, 1.4, this.world.exitGatePos.z, 0xffd54f, 26);
        this.spawnBurst(this.world.exitGatePos.x, 1.2, this.world.exitGatePos.z, 0x7bed9f, 18);
        this.cb.onWin();
      }
    }

    // --- 3. Banana Peel Slip Checks ---
    for (let i = this.peels.length - 1; i >= 0; i--) {
      const peel = this.peels[i];
      peel.age += safeDt;
      if (peel.used || peel.age > 18) {
        this.group.remove(peel.mesh);
        this.peels.splice(i, 1);
        continue;
      }
      if (this.keeperState !== 'dizzy' && Math.hypot(this.keeperPos.x - peel.x, this.keeperPos.z - peel.z) < 0.88) {
        peel.used = true;
        this.dizzyTimer = 3.2;
        this.setKeeperState('dizzy');
        this.spawnBurst(this.keeperPos.x, this.keeperPos.y + 1.4, this.keeperPos.z, 0xffe066, 14);
        this.cb.onKeeperSlipped();
      }
    }

    // --- 4. Kid-Friendly 3-State Zookeeper Loop (Patrol -> 0.85s Curious '?' -> Chase '!') ---
    this.updateKeeperAI(safeDt);

    // Tick animation mixers & sync transforms
    this.monkeyRig.mixer.update(safeDt);
    this.penguinRig.mixer.update(safeDt);
    this.keeperRig.mixer.update(safeDt);
    this.syncTransforms(elapsed);
  }

  private updateKeeperAI(dt: number): void {
    if (this.won) {
      this.keeperRig.playClip('Idle', 0.2);
      this.visionMesh.visible = false;
      this.badgeCurious.visible = false;
      this.badgeChase.visible = false;
      return;
    }

    if (this.recoverTimer > 0) {
      this.recoverTimer = Math.max(0, this.recoverTimer - dt);
      this.keeperRig.playClip('Idle', 0.16);
      return;
    }

    if (this.keeperState === 'dizzy') {
      this.dizzyTimer -= dt;
      this.keeperYaw += dt * 4.8;
      if (this.dizzyTimer <= 0) {
        this.setKeeperState('patrol');
      }
      return;
    }

    const seesPlayer = this.canKeeperSeePlayer();

    if (this.keeperState === 'patrol') {
      const wp = this.patrolWaypoints[this.waypointIdx];
      const dx = wp.x - this.keeperPos.x;
      const dz = wp.y - this.keeperPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.45) {
        this.waypointIdx = (this.waypointIdx + 1) % this.patrolWaypoints.length;
      } else {
        const spd = 2.65;
        this.keeperPos.x += (dx / dist) * spd * dt;
        this.keeperPos.z += (dz / dist) * spd * dt;
        this.turnKeeperToward(Math.atan2(dx, dz), dt * 6.5);
        this.keeperRig.playClip('Walk', 0.16);
      }

      if (seesPlayer) {
        this.curiousTimer = 0.85; // 0.85s kid-friendly '?' telegraph!
        this.setKeeperState('curious');
      }
    } else if (this.keeperState === 'curious') {
      const dx = this.playerPos.x - this.keeperPos.x;
      const dz = this.playerPos.z - this.keeperPos.z;
      this.turnKeeperToward(Math.atan2(dx, dz), dt * 7.0);
      this.curiousTimer -= dt;
      if (this.curiousTimer <= 0) {
        if (seesPlayer || Math.hypot(dx, dz) < 3.4) {
          this.chaseLoseTimer = 2.6;
          this.setKeeperState('chase');
        } else {
          this.setKeeperState('patrol');
        }
      }
    } else if (this.keeperState === 'chase') {
      const dx = this.playerPos.x - this.keeperPos.x;
      const dz = this.playerPos.z - this.keeperPos.z;
      const dist = Math.hypot(dx, dz);

      if (seesPlayer || dist < 3.8) {
        this.chaseLoseTimer = 2.2;
      } else {
        this.chaseLoseTimer -= dt;
      }

      if (this.chaseLoseTimer <= 0 || dist > 9.5) {
        this.setKeeperState('patrol');
        return;
      }

      // Fair kid-friendly chase speed (slower than both Monkey & Penguin so kids can always escape!)
      const chaseSpeed = 4.25;
      if (dist > 0.25) {
        this.keeperPos.x += (dx / dist) * chaseSpeed * dt;
        this.keeperPos.z += (dz / dist) * chaseSpeed * dt;
        this.turnKeeperToward(Math.atan2(dx, dz), dt * 9.0);
      }

      // Forgiving net catch check (Penguin belly slide dodges net swipes!)
      if (dist < 0.95 && this.invulnTimer <= 0 && this.slideTimer <= 0) {
        this.netEscapes = Math.max(0, this.netEscapes - 1);
        this.cb.onNetEscapesChanged(this.netEscapes);
        this.invulnTimer = 2.4;
        this.recoverTimer = 1.35;
        this.setKeeperState('patrol');

        if (this.netEscapes === 0) {
          // Gentle reset: place hero safely back in SW nook while KEEPING collected key!
          this.netEscapes = 3;
          this.playerPos.set(-5.6, 0, 5.8);
          this.cb.onNetEscapesChanged(this.netEscapes);
        } else {
          // Playful bounce-away escape pop!
          const pushX = dist > 0.05 ? dx / dist : -1;
          const pushZ = dist > 0.05 ? dz / dist : 1;
          this.playerPos.x += pushX * 2.2;
          this.playerPos.z += pushZ * 2.2;
          this.resolveCollisions(this.playerPos, ANIMAL_ROSTER[this.activeAnimal].radius, this.activeAnimal === 'penguin', this.hasKey);
        }
        this.spawnBurst(this.playerPos.x, this.playerPos.y + 0.7, this.playerPos.z, 0xff9f43, 14);
      }
    }

    this.resolveCollisions(this.keeperPos, 0.50, false, false);
  }

  private turnKeeperToward(targetYaw: number, lerpFactor: number): void {
    let diff = targetYaw - this.keeperYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.keeperYaw += diff * Math.min(1, lerpFactor);
  }

  /** Show Monkey, Penguin, and Zookeeper together in-world for ?inspect=1 free-orbit review. */
  enableInspectShowcase(): void {
    this.monkeyRig.root.visible = true;
    this.penguinRig.root.visible = true;
    this.keeperRig.root.visible = true;
    this.activeRing.visible = false;
    this.visionMesh.visible = true;
    this.badgeCurious.visible = false;
    this.badgeChase.visible = false;
    this.badgeDizzy.visible = false;

    this.monkeyRig.root.position.set(-3.8, this.world.getGroundHeight(-3.8, 3.6), 3.6);
    this.monkeyRig.root.rotation.set(0, 0.75, 0);
    this.monkeyRig.playClip('Idle', 0);

    this.penguinRig.root.position.set(-2.3, this.world.getGroundHeight(-2.3, 4.4), 4.4);
    this.penguinRig.root.rotation.set(0, 0.55, 0);
    this.penguinRig.playClip('Idle', 0);

    this.keeperPos.set(2.4, 0, -4.6);
    this.keeperYaw = -0.35;
    this.keeperRig.root.position.set(this.keeperPos.x, this.world.getGroundHeight(this.keeperPos.x, this.keeperPos.z), this.keeperPos.z);
    this.keeperRig.root.rotation.set(0, this.keeperYaw, 0);
    this.keeperRig.playClip('Idle', 0);

    this.visionMesh.position.set(this.keeperPos.x, 0.06, this.keeperPos.z);
    this.visionMesh.rotation.y = this.keeperYaw;
  }

  updateInspect(dt: number): void {
    this.monkeyRig.mixer.update(dt);
    this.penguinRig.mixer.update(dt);
    this.keeperRig.mixer.update(dt);
  }
}
