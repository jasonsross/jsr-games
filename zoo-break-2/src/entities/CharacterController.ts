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

interface KeeperAgent {
  id: string;
  rig: AnimatedRig;
  pos: THREE.Vector3;
  startPos: THREE.Vector3;
  yaw: number;
  startYaw: number;
  pitch: number;
  state: KeeperState;
  idleTimer: number;
  curiousTimer: number;
  chaseLoseTimer: number;
  dizzyTimer: number;
  recoverTimer: number;
  waypoints: THREE.Vector2[];
  waypointIdx: number;
  startWaypointIdx: number;
  visionMesh: THREE.Mesh;
  visionMat: THREE.MeshBasicMaterial;
  badgeCurious: THREE.Sprite;
  badgeChase: THREE.Sprite;
  badgeDizzy: THREE.Sprite;
}

interface ExhibitAnimal {
  id: string;
  rig: AnimatedRig;
  pos: THREE.Vector3;
  yaw: number;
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
    opacity: 0.68,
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
  root.rotation.order = 'YXZ';
  gltf.scene.scale.setScalar(scale);
  gltf.scene.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
    }
  });
  gltf.scene.updateMatrixWorld(true);
  const restBox = new THREE.Box3().setFromObject(gltf.scene);
  if (Number.isFinite(restBox.min.y) && Math.abs(restBox.min.y) > 0.005) {
    gltf.scene.position.y -= restBox.min.y;
  }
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

function lerpAngle(current: number, target: number, factor: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * Math.min(1, factor);
}

export interface GameplayCallbacks {
  onKeyCollected: () => void;
  onAnimalSwitched: (id: AnimalId) => void;
  onAnimalRescued: (id: AnimalId) => void;
  onKeeperStateChange: (state: KeeperState) => void;
  onNetEscapesChanged: (remaining: number, maxEscapes: number) => void;
  onAbilityTriggered: (id: AnimalId) => void;
  onKeeperSlipped: () => void;
  onWin: () => void;
}

export class Phase0Entities {
  readonly group = new THREE.Group();
  readonly monkeyRig: AnimatedRig;
  readonly penguinRig: AnimatedRig;
  readonly elephantRig: AnimatedRig;
  readonly keepers: KeeperAgent[] = [];
  readonly exhibits: ExhibitAnimal[] = [];

  activeAnimal: AnimalId = 'monkey';
  unlockedAnimals: AnimalId[] = ['monkey', 'penguin'];
  elephantRescued = false;

  playerPos = new THREE.Vector3(-4.6, 0, 4.9);
  playerYaw = 0.72;
  private playerPitch = 0;
  private velX = 0;
  private velZ = 0;

  hasKey = false;
  maxNetEscapes = 3;
  netEscapes = 3;

  // Cooldowns & timers
  abilityCooldowns: Record<AnimalId, number> = { monkey: 0, penguin: 0, elephant: 0 };
  slideTimer = 0;
  slideDir = new THREE.Vector2(0, 1);
  chargeTimer = 0;
  chargeDir = new THREE.Vector2(0, 1);
  invulnTimer = 0;
  switchHopTimer = 0;
  private exhibitCheerTimer = 0;

  private readonly visionRadius = 5.2;
  private readonly visionHalfAngle = (33 * Math.PI) / 180;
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
    elephantRig: AnimatedRig,
    keeperRigs: { id: string; rig: AnimatedRig; startPos: THREE.Vector3; startYaw: number; waypoints: THREE.Vector2[] }[],
    exhibits: ExhibitAnimal[],
    world: CourtyardWorld,
    cb: GameplayCallbacks
  ) {
    this.monkeyRig = monkeyRig;
    this.penguinRig = penguinRig;
    this.elephantRig = elephantRig;
    this.exhibits = exhibits;
    this.world = world;
    this.cb = cb;

    this.group.add(monkeyRig.root, penguinRig.root, elephantRig.root);

    for (const ex of exhibits) {
      ex.pos.y = this.world.getGroundHeight(ex.pos.x, ex.pos.z);
      ex.rig.root.position.copy(ex.pos);
      ex.rig.root.rotation.set(0, ex.yaw, 0);
      this.group.add(ex.rig.root);
    }

    // Subtle soft glowing hero ring under active animal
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

    // Build both diverse Zookeepers with their own vision wedges & badges
    for (const kCfg of keeperRigs) {
      const wedge = createVisionWedgeMesh(this.visionRadius, this.visionHalfAngle);
      const badgeCurious = createBadgeSprite('?', '#f6b93b', '#3a2208');
      const badgeChase = createBadgeSprite('!', '#e55039', '#ffffff');
      const badgeDizzy = createBadgeSprite('★', '#78e08f', '#1c4226');
      badgeCurious.visible = false;
      badgeChase.visible = false;
      badgeDizzy.visible = false;

      this.group.add(kCfg.rig.root, wedge.mesh, badgeCurious, badgeChase, badgeDizzy);
      this.keepers.push({
        id: kCfg.id,
        rig: kCfg.rig,
        pos: kCfg.startPos.clone(),
        startPos: kCfg.startPos.clone(),
        yaw: kCfg.startYaw,
        startYaw: kCfg.startYaw,
        pitch: 0,
        state: 'patrol',
        idleTimer: 0,
        curiousTimer: 0,
        chaseLoseTimer: 0,
        dizzyTimer: 0,
        recoverTimer: 0,
        waypoints: kCfg.waypoints,
        waypointIdx: 1,
        startWaypointIdx: 1,
        visionMesh: wedge.mesh,
        visionMat: wedge.mat,
        badgeCurious,
        badgeChase,
        badgeDizzy,
      });
    }

    this.reset();
  }

  static async create(
    loader: GLTFLoader,
    world: CourtyardWorld,
    cb: GameplayCallbacks
  ): Promise<Phase0Entities> {
    const [
      monkeyRig,
      penguinRig,
      elephantRig,
      keeperMaleRig,
      keeperFemaleRig,
      giraffeRig,
      lionRig,
      pandaRig,
      otterRig,
      flamingoRig,
    ] = await Promise.all([
      loadRig(loader, './models/characters/monkey.glb', ANIMAL_ROSTER.monkey.scale),
      loadRig(loader, './models/characters/penguin.glb', ANIMAL_ROSTER.penguin.scale),
      loadRig(loader, './models/characters/elephant.glb', ANIMAL_ROSTER.elephant.scale),
      loadRig(loader, './models/characters/zookeeper.glb', 1.14),
      loadRig(loader, './models/characters/zookeeper_female_2.glb', 1.12),
      loadRig(loader, './models/characters/giraffe.glb', 1.48),
      loadRig(loader, './models/characters/lion.glb', 1.18),
      loadRig(loader, './models/characters/panda.glb', 1.14),
      loadRig(loader, './models/characters/otter.glb', 0.96),
      loadRig(loader, './models/characters/flamingo.glb', 1.06),
    ]);

    // Stagger exhibit animal idle cycles so they breathe naturally out of phase
    const exhibitSpecs: ExhibitAnimal[] = [
      { id: 'giraffe', rig: giraffeRig, pos: new THREE.Vector3(-13.8, 0, -4.8), yaw: 1.25 },
      { id: 'lion', rig: lionRig, pos: new THREE.Vector3(-12.2, 0, -2.3), yaw: 1.10 },
      { id: 'panda', rig: pandaRig, pos: new THREE.Vector3(-13.2, 0, 0.3), yaw: 0.95 },
      { id: 'otter', rig: otterRig, pos: new THREE.Vector3(-11.4, 0, 1.9), yaw: 0.85 },
      { id: 'flamingo', rig: flamingoRig, pos: new THREE.Vector3(-11.5, 0, -5.5), yaw: 1.42 },
    ];
    exhibitSpecs.forEach((ex, idx) => ex.rig.mixer.update(idx * 0.45));

    const keeperConfigs = [
      {
        id: 'keeper-male',
        rig: keeperMaleRig,
        startPos: new THREE.Vector3(2.8, 0, -6.2),
        startYaw: 0.25,
        waypoints: [
          new THREE.Vector2(2.7, -6.8),
          new THREE.Vector2(2.2, -4.0),
          new THREE.Vector2(3.9, -1.6),
          new THREE.Vector2(3.6, 1.6),
          new THREE.Vector2(-0.4, -3.9),
          new THREE.Vector2(-3.6, -1.8),
        ],
      },
      {
        id: 'keeper-female',
        rig: keeperFemaleRig,
        startPos: new THREE.Vector3(0.4, 0, 4.1),
        startYaw: 1.4,
        waypoints: [
          new THREE.Vector2(0.4, 4.1),
          new THREE.Vector2(3.4, 4.2),
          new THREE.Vector2(3.8, 1.6),
          new THREE.Vector2(0.2, 4.1),
          new THREE.Vector2(-3.6, 2.0),
          new THREE.Vector2(-3.8, 4.2),
        ],
      },
    ];

    return new Phase0Entities(
      monkeyRig,
      penguinRig,
      elephantRig,
      keeperConfigs,
      exhibitSpecs,
      world,
      cb
    );
  }

  get keeperState(): KeeperState {
    if (this.keepers.some((k) => k.state === 'chase')) return 'chase';
    if (this.keepers.some((k) => k.state === 'curious')) return 'curious';
    if (this.keepers.some((k) => k.state === 'dizzy')) return 'dizzy';
    if (this.keepers.some((k) => k.state === 'patrol')) return 'patrol';
    return 'idle';
  }

  private getRig(id: AnimalId): AnimatedRig {
    if (id === 'monkey') return this.monkeyRig;
    if (id === 'penguin') return this.penguinRig;
    return this.elephantRig;
  }

  private getActiveRig(): AnimatedRig {
    return this.getRig(this.activeAnimal);
  }

  reset(): void {
    this.won = false;
    this.activeAnimal = 'monkey';
    this.unlockedAnimals = ['monkey', 'penguin'];
    this.elephantRescued = false;
    this.playerPos.set(-4.6, 0, 4.9);
    this.playerYaw = 0.72;
    this.playerPitch = 0;
    this.velX = 0;
    this.velZ = 0;
    this.hasKey = false;
    this.maxNetEscapes = 3;
    this.netEscapes = 3;
    this.abilityCooldowns.monkey = 0;
    this.abilityCooldowns.penguin = 0;
    this.abilityCooldowns.elephant = 0;
    this.slideTimer = 0;
    this.chargeTimer = 0;
    this.invulnTimer = 0;
    this.switchHopTimer = 0;
    this.exhibitCheerTimer = 0;

    for (const k of this.keepers) {
      k.pos.copy(k.startPos);
      k.yaw = k.startYaw;
      k.pitch = 0;
      k.waypointIdx = k.startWaypointIdx;
      k.idleTimer = 0;
      k.curiousTimer = 0;
      k.chaseLoseTimer = 0;
      k.dizzyTimer = 0;
      k.recoverTimer = 0;
      k.state = 'idle'; // force state transition below
      this.setKeeperState(k, 'patrol');
    }

    for (const ex of this.exhibits) {
      ex.rig.playClip('Idle', 0.12);
    }

    // Clear old banana peels
    for (const p of this.peels) {
      this.group.remove(p.mesh);
    }
    this.peels.length = 0;

    this.world.keyMesh.visible = true;
    this.world.rescueRingMesh.visible = true;
    this.world.setGateOpen(false);
    this.syncVisibility();
    this.syncTransforms(0);
    this.cb.onAnimalSwitched(this.activeAnimal);
    this.cb.onNetEscapesChanged(this.netEscapes, this.maxNetEscapes);
  }

  private syncVisibility(): void {
    this.monkeyRig.root.visible = this.activeAnimal === 'monkey';
    this.penguinRig.root.visible = this.activeAnimal === 'penguin';
    // Elephant stays visible on the East Garden rescue pad until rescued!
    this.elephantRig.root.visible = !this.elephantRescued || this.activeAnimal === 'elephant';
  }

  switchAnimal(target?: AnimalId): boolean {
    if (this.won) return false;
    let next: AnimalId;
    if (target) {
      if (!this.unlockedAnimals.includes(target)) return false;
      next = target;
    } else {
      const idx = this.unlockedAnimals.indexOf(this.activeAnimal);
      next = this.unlockedAnimals[(idx + 1) % this.unlockedAnimals.length];
    }
    if (next === this.activeAnimal) return false;

    this.activeAnimal = next;
    this.slideTimer = 0;
    this.chargeTimer = 0;
    this.switchHopTimer = 0.28;
    this.syncVisibility();
    this.getActiveRig().playClip('Idle', 0.08);
    const burstColor = next === 'monkey' ? 0xf7b731 : next === 'penguin' ? 0x74d8f7 : 0xa5b1c2;
    this.spawnBurst(this.playerPos.x, this.playerPos.y + 0.55, this.playerPos.z, burstColor, 12);
    this.cb.onAnimalSwitched(this.activeAnimal);
    return true;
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
    } else if (id === 'penguin') {
      // Penguin Belly Slide dash!
      this.slideTimer = 0.72;
      this.slideDir.set(Math.sin(this.playerYaw), Math.cos(this.playerYaw)).normalize();
      this.penguinRig.playClip('Action', 0.08, true);
      this.spawnBurst(this.playerPos.x, this.playerPos.y + 0.25, this.playerPos.z, 0xb8f2ff, 12);
    } else {
      // Elephant Charge Stampede! Bonks keepers into dizzy stars
      this.chargeTimer = 0.85;
      this.chargeDir.set(Math.sin(this.playerYaw), Math.cos(this.playerYaw)).normalize();
      this.elephantRig.playClip('Action', 0.08, true);
      this.spawnBurst(this.playerPos.x, this.playerPos.y + 0.35, this.playerPos.z, 0xf6d365, 14);
    }

    this.cb.onAbilityTriggered(id);
    return true;
  }

  private triggerExhibitCheer(durationSec = 3.5): void {
    this.exhibitCheerTimer = Math.max(this.exhibitCheerTimer, durationSec);
    for (const ex of this.exhibits) {
      ex.rig.playClip('Action', 0.16);
    }
  }

  private setKeeperState(k: KeeperAgent, next: KeeperState): void {
    if (k.state === next) return;
    k.state = next;
    k.badgeCurious.visible = next === 'curious';
    k.badgeChase.visible = next === 'chase';
    k.badgeDizzy.visible = next === 'dizzy';
    k.visionMesh.visible = next !== 'dizzy';

    if (next === 'patrol') {
      k.visionMat.color.setHex(0xffe07d);
      k.visionMat.opacity = 0.60;
      k.rig.playClip('Walk', 0.16);
    } else if (next === 'idle') {
      k.visionMat.color.setHex(0xffe07d);
      k.visionMat.opacity = 0.56;
      k.rig.playClip('Idle', 0.18);
    } else if (next === 'curious') {
      k.visionMat.color.setHex(0xffb142);
      k.visionMat.opacity = 0.78;
      k.rig.playClip('Curious', 0.12);
    } else if (next === 'chase') {
      k.visionMat.color.setHex(0xff5e57);
      k.visionMat.opacity = 0.82;
      k.rig.playClip('Run', 0.12);
    } else if (next === 'dizzy') {
      k.rig.playClip('Action', 0.10);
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

  private resolveCollisions(
    pos: THREE.Vector3,
    radius: number,
    allowPond: boolean,
    allowExitThroughGate: boolean
  ): void {
    this.world.constrainToWalkable(pos, radius, allowPond, allowExitThroughGate);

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

    this.world.constrainToWalkable(pos, radius, allowPond, allowExitThroughGate);
  }

  private canKeeperSeePlayer(k: KeeperAgent): boolean {
    if (this.invulnTimer > 0 || this.won) return false;
    const dx = this.playerPos.x - k.pos.x;
    const dz = this.playerPos.z - k.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist > this.visionRadius) return false;

    const fwdX = Math.sin(k.yaw);
    const fwdZ = Math.cos(k.yaw);
    const dot = (dx * fwdX + dz * fwdZ) / Math.max(1e-4, dist);
    if (dot < Math.cos(this.visionHalfAngle)) return false;

    for (const c of this.world.obstaclesCircle) {
      if (!c.blocksSight) continue;
      if (segmentHitsCircle(k.pos.x, k.pos.z, this.playerPos.x, this.playerPos.z, c.x, c.z, c.r * 0.92)) {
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
    rig.root.rotation.set(-this.playerPitch, this.playerYaw, 0);

    // Waiting Elephant on East Garden rescue pad until rescued
    if (!this.elephantRescued) {
      const rp = this.world.rescuePadPos;
      const ry = this.world.getGroundHeight(rp.x, rp.z);
      this.elephantRig.root.position.set(rp.x, ry, rp.z);
      this.elephantRig.root.rotation.set(0, -1.9 + Math.sin(elapsed * 1.4) * 0.14, 0);
    }

    // Gentle blink during forgiving post-catch invulnerability
    if (this.invulnTimer > 0) {
      rig.root.visible = Math.floor(this.invulnTimer * 12) % 2 === 0;
    } else {
      this.syncVisibility();
    }

    this.activeRing.position.set(this.playerPos.x, groundY + 0.03, this.playerPos.z);
    const ringRadiusMult = this.activeAnimal === 'elephant' ? 1.25 : 1.0;
    this.activeRing.scale.setScalar(ringRadiusMult * (1.0 + Math.sin(elapsed * 4.5) * 0.06));

    for (const k of this.keepers) {
      const ky = this.world.getGroundHeight(k.pos.x, k.pos.z);
      k.pos.y = ky;
      k.rig.root.position.set(k.pos.x, ky, k.pos.z);
      k.rig.root.rotation.set(-k.pitch, k.yaw, 0);

      k.visionMesh.position.set(k.pos.x, ky + 0.02, k.pos.z);
      k.visionMesh.rotation.y = k.yaw;

      const badgeBob = Math.sin(elapsed * 7.0) * 0.10;
      const by = ky + 2.15 + badgeBob;
      k.badgeCurious.position.set(k.pos.x, by, k.pos.z);
      k.badgeChase.position.set(k.pos.x, by, k.pos.z);
      k.badgeDizzy.position.set(
        k.pos.x + Math.cos(elapsed * 6) * 0.28,
        by,
        k.pos.z + Math.sin(elapsed * 6) * 0.28
      );
    }
  }

  update(dt: number, elapsed: number, moveWorldX: number, moveWorldZ: number): void {
    const safeDt = Math.min(dt, 0.05);

    // Tick cooldowns & timers
    this.abilityCooldowns.monkey = Math.max(0, this.abilityCooldowns.monkey - safeDt);
    this.abilityCooldowns.penguin = Math.max(0, this.abilityCooldowns.penguin - safeDt);
    this.abilityCooldowns.elephant = Math.max(0, this.abilityCooldowns.elephant - safeDt);
    this.invulnTimer = Math.max(0, this.invulnTimer - safeDt);
    this.switchHopTimer = Math.max(0, this.switchHopTimer - safeDt);

    // Exhibit animals return to Idle after cheering
    if (!this.won && this.exhibitCheerTimer > 0) {
      this.exhibitCheerTimer = Math.max(0, this.exhibitCheerTimer - safeDt);
      if (this.exhibitCheerTimer === 0) {
        for (const ex of this.exhibits) {
          ex.rig.playClip('Idle', 0.22);
        }
      }
    }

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

    // --- 1. Player Movement (Smooth acceleration + bridge/stair slope pitch) ---
    const stats = ANIMAL_ROSTER[this.activeAnimal];
    const rig = this.getActiveRig();
    let targetVx = 0;
    let targetVz = 0;

    if (!this.won) {
      if (this.slideTimer > 0 && this.activeAnimal === 'penguin') {
        this.slideTimer = Math.max(0, this.slideTimer - safeDt);
        const pondBonus = this.world.isInPond(this.playerPos.x, this.playerPos.z) ? 1.38 : 1.0;
        const slideSpeed = stats.speed * 1.95 * pondBonus;
        this.velX = this.slideDir.x * slideSpeed;
        this.velZ = this.slideDir.y * slideSpeed;
        if (Math.random() < 0.45) {
          this.spawnBurst(this.playerPos.x, this.playerPos.y + 0.14, this.playerPos.z, 0xc7f5ff, 1);
        }
      } else if (this.chargeTimer > 0 && this.activeAnimal === 'elephant') {
        this.chargeTimer = Math.max(0, this.chargeTimer - safeDt);
        const chargeSpeed = stats.speed * 1.85;
        this.velX = this.chargeDir.x * chargeSpeed;
        this.velZ = this.chargeDir.y * chargeSpeed;
        if (Math.random() < 0.5) {
          this.spawnBurst(this.playerPos.x, this.playerPos.y + 0.2, this.playerPos.z, 0xf6d365, 1);
        }
        // Elephant Charge bonks keepers into dizzy stars!
        for (const k of this.keepers) {
          if (k.state !== 'dizzy' && Math.hypot(k.pos.x - this.playerPos.x, k.pos.z - this.playerPos.z) < 1.45) {
            k.dizzyTimer = 3.5;
            this.setKeeperState(k, 'dizzy');
            this.spawnBurst(k.pos.x, k.pos.y + 1.4, k.pos.z, 0xffe066, 16);
            this.triggerExhibitCheer(3.0);
            this.cb.onKeeperSlipped();
          }
        }
      } else {
        const mag = Math.hypot(moveWorldX, moveWorldZ);
        if (mag > 0.05) {
          const clamped = Math.min(1, mag);
          const nx = moveWorldX / mag;
          const nz = moveWorldZ / mag;
          const pondMult =
            this.activeAnimal === 'penguin' && this.world.isInPond(this.playerPos.x, this.playerPos.z) ? 1.32 : 1.0;
          targetVx = nx * stats.speed * clamped * pondMult;
          targetVz = nz * stats.speed * clamped * pondMult;

          this.playerYaw = lerpAngle(this.playerYaw, Math.atan2(nx, nz), safeDt * 12);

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

        const response = Math.hypot(targetVx, targetVz) > 0.1 ? 16 : 14;
        const alpha = Math.min(1, safeDt * response);
        this.velX += (targetVx - this.velX) * alpha;
        this.velZ += (targetVz - this.velZ) * alpha;
      }

      this.playerPos.x += this.velX * safeDt;
      this.playerPos.z += this.velZ * safeDt;
      this.resolveCollisions(this.playerPos, stats.radius, this.activeAnimal === 'penguin', this.hasKey);

      // Smoothly pitch character along arched bridge & boardwalk stair slope!
      const slope = this.world.getGroundSlope(
        this.playerPos.x,
        this.playerPos.z,
        Math.sin(this.playerYaw),
        Math.cos(this.playerYaw)
      );
      const targetPitch = THREE.MathUtils.clamp(Math.atan(slope), -0.36, 0.36);
      this.playerPitch += (targetPitch - this.playerPitch) * Math.min(1, safeDt * 11);
    }

    // --- 2. Elephant Rescue Pad Check (Across the Arched Bridge!) ---
    if (!this.elephantRescued && !this.won) {
      const distRescue = Math.hypot(
        this.playerPos.x - this.world.rescuePadPos.x,
        this.playerPos.z - this.world.rescuePadPos.z
      );
      if (distRescue < 1.85) {
        this.elephantRescued = true;
        this.unlockedAnimals.push('elephant');
        this.world.rescueRingMesh.visible = false;
        this.maxNetEscapes = 4;
        this.netEscapes = Math.min(4, this.netEscapes + 1);
        this.cb.onNetEscapesChanged(this.netEscapes, this.maxNetEscapes);
        this.spawnBurst(this.world.rescuePadPos.x, 1.1, this.world.rescuePadPos.z, 0x55efc4, 20);
        this.spawnBurst(this.world.rescuePadPos.x, 1.3, this.world.rescuePadPos.z, 0xffd54f, 16);
        this.triggerExhibitCheer(3.8);
        this.cb.onAnimalRescued('elephant');
        // Immediately hop into Elephant so kids feel their new buddy right away!
        this.switchAnimal('elephant');
      }
    }

    // --- 3. Collectible Golden Key & Exit Gate Win Check ---
    if (!this.hasKey && Math.hypot(this.playerPos.x - this.world.keyPos.x, this.playerPos.z - this.world.keyPos.z) < 1.35) {
      this.hasKey = true;
      this.world.keyMesh.visible = false;
      this.spawnBurst(this.world.keyPos.x, 0.8, this.world.keyPos.z, 0xffd54f, 18);
      this.triggerExhibitCheer(3.2);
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
        this.triggerExhibitCheer(999);
        this.cb.onWin();
      }
    }

    // --- 4. Banana Peel Slip Checks (works on BOTH keepers!) ---
    for (let i = this.peels.length - 1; i >= 0; i--) {
      const peel = this.peels[i];
      peel.age += safeDt;
      if (peel.used || peel.age > 18) {
        this.group.remove(peel.mesh);
        this.peels.splice(i, 1);
        continue;
      }
      for (const k of this.keepers) {
        if (k.state !== 'dizzy' && Math.hypot(k.pos.x - peel.x, k.pos.z - peel.z) < 0.92) {
          peel.used = true;
          k.dizzyTimer = 3.2;
          this.setKeeperState(k, 'dizzy');
          this.spawnBurst(k.pos.x, k.pos.y + 1.4, k.pos.z, 0xffe066, 14);
          this.triggerExhibitCheer(2.6);
          this.cb.onKeeperSlipped();
          break;
        }
      }
    }

    // --- 5. Update Both Zookeepers (Patrol -> Idle Pause -> 0.85s Curious '?' -> Chase '!') ---
    for (const k of this.keepers) {
      this.updateKeeperAI(k, safeDt);
    }

    // Tick animation mixers & sync transforms
    this.monkeyRig.mixer.update(safeDt);
    this.penguinRig.mixer.update(safeDt);
    this.elephantRig.mixer.update(safeDt);
    for (const k of this.keepers) k.rig.mixer.update(safeDt);
    for (const ex of this.exhibits) ex.rig.mixer.update(safeDt);
    this.syncTransforms(elapsed);
  }

  private updateKeeperAI(k: KeeperAgent, dt: number): void {
    if (this.won) {
      k.rig.playClip('Idle', 0.2);
      k.visionMesh.visible = false;
      k.badgeCurious.visible = false;
      k.badgeChase.visible = false;
      k.badgeDizzy.visible = false;
      return;
    }

    if (k.recoverTimer > 0) {
      k.recoverTimer = Math.max(0, k.recoverTimer - dt);
      if (k.recoverTimer < 0.85) {
        k.rig.playClip('Idle', 0.18);
      }
      return;
    }

    if (k.state === 'dizzy') {
      k.dizzyTimer -= dt;
      k.yaw += dt * 4.8;
      if (k.dizzyTimer <= 0) {
        this.setKeeperState(k, 'patrol');
      }
      return;
    }

    const seesPlayer = this.canKeeperSeePlayer(k);

    if (k.state === 'idle') {
      k.idleTimer -= dt;
      if (seesPlayer) {
        k.curiousTimer = 0.85;
        this.setKeeperState(k, 'curious');
      } else if (k.idleTimer <= 0) {
        this.setKeeperState(k, 'patrol');
      }
    } else if (k.state === 'patrol') {
      const wp = k.waypoints[k.waypointIdx];
      const dx = wp.x - k.pos.x;
      const dz = wp.y - k.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.45) {
        k.waypointIdx = (k.waypointIdx + 1) % k.waypoints.length;
        // Brief natural hands-on-hips pause at every other patrol corner!
        if (k.waypointIdx % 2 === 0) {
          k.idleTimer = 1.15;
          this.setKeeperState(k, 'idle');
        }
      } else {
        const spd = 2.55;
        k.pos.x += (dx / dist) * spd * dt;
        k.pos.z += (dz / dist) * spd * dt;
        k.yaw = lerpAngle(k.yaw, Math.atan2(dx, dz), dt * 6.5);
        k.rig.playClip('Walk', 0.16);
      }

      if (seesPlayer) {
        k.curiousTimer = 0.85; // 0.85s kid-friendly '?' chin-think telegraph!
        this.setKeeperState(k, 'curious');
      }
    } else if (k.state === 'curious') {
      const dx = this.playerPos.x - k.pos.x;
      const dz = this.playerPos.z - k.pos.z;
      k.yaw = lerpAngle(k.yaw, Math.atan2(dx, dz), dt * 7.0);
      k.curiousTimer -= dt;
      if (k.curiousTimer <= 0) {
        if (seesPlayer || Math.hypot(dx, dz) < 3.4) {
          k.chaseLoseTimer = 2.5;
          this.setKeeperState(k, 'chase');
        } else {
          this.setKeeperState(k, 'patrol');
        }
      }
    } else if (k.state === 'chase') {
      const dx = this.playerPos.x - k.pos.x;
      const dz = this.playerPos.z - k.pos.z;
      const dist = Math.hypot(dx, dz);

      if (seesPlayer || dist < 3.6) {
        k.chaseLoseTimer = 2.1;
      } else {
        k.chaseLoseTimer -= dt;
      }

      if (k.chaseLoseTimer <= 0 || dist > 9.2) {
        this.setKeeperState(k, 'patrol');
        return;
      }

      // Fair kid-friendly chase speed (slower than all 3 animals so kids can always outmaneuver!)
      const chaseSpeed = 4.15;
      if (dist > 0.25) {
        k.pos.x += (dx / dist) * chaseSpeed * dt;
        k.pos.z += (dz / dist) * chaseSpeed * dt;
        k.yaw = lerpAngle(k.yaw, Math.atan2(dx, dz), dt * 9.0);
      }

      // Forgiving net catch check (Penguin belly slide & Elephant charge dodge net swipes!)
      if (dist < 0.95 && this.invulnTimer <= 0 && this.slideTimer <= 0 && this.chargeTimer <= 0) {
        this.netEscapes = Math.max(0, this.netEscapes - 1);
        this.cb.onNetEscapesChanged(this.netEscapes, this.maxNetEscapes);
        this.invulnTimer = 2.4;
        k.recoverTimer = 1.45;
        k.rig.playClip('Action', 0.08, true); // Net-catch lunge!
        this.setKeeperState(k, 'idle');

        if (this.netEscapes === 0) {
          // Gentle reset: place hero safely back in SW nook while KEEPING key & rescued Elephant!
          this.netEscapes = this.maxNetEscapes;
          this.playerPos.set(-4.6, 0, 4.9);
          this.velX = 0;
          this.velZ = 0;
          this.cb.onNetEscapesChanged(this.netEscapes, this.maxNetEscapes);
        } else {
          // Playful bounce-away escape pop!
          const pushX = dist > 0.05 ? dx / dist : -1;
          const pushZ = dist > 0.05 ? dz / dist : 1;
          this.playerPos.x += pushX * 2.2;
          this.playerPos.z += pushZ * 2.2;
          this.resolveCollisions(
            this.playerPos,
            ANIMAL_ROSTER[this.activeAnimal].radius,
            this.activeAnimal === 'penguin',
            this.hasKey
          );
        }
        this.spawnBurst(this.playerPos.x, this.playerPos.y + 0.7, this.playerPos.z, 0xff9f43, 14);
      }
    }

    this.resolveCollisions(k.pos, 0.50, false, false);
    const kSlope = this.world.getGroundSlope(k.pos.x, k.pos.z, Math.sin(k.yaw), Math.cos(k.yaw));
    const kTargetPitch = THREE.MathUtils.clamp(Math.atan(kSlope), -0.32, 0.32);
    k.pitch += (kTargetPitch - k.pitch) * Math.min(1, dt * 10);
  }

  /** Show Monkey, Penguin, Elephant, both Zookeepers, and Exhibit Animals together for ?inspect=1 review. */
  enableInspectShowcase(): void {
    this.monkeyRig.root.visible = true;
    this.penguinRig.root.visible = true;
    this.elephantRig.root.visible = true;
    this.activeRing.visible = false;

    this.monkeyRig.root.position.set(-3.8, this.world.getGroundHeight(-3.8, 3.6), 3.6);
    this.monkeyRig.root.rotation.set(0, 0.75, 0);
    this.monkeyRig.playClip('Idle', 0);

    this.penguinRig.root.position.set(-2.3, this.world.getGroundHeight(-2.3, 4.4), 4.4);
    this.penguinRig.root.rotation.set(0, 0.55, 0);
    this.penguinRig.playClip('Idle', 0);

    const rp = this.world.rescuePadPos;
    this.elephantRig.root.position.set(rp.x, this.world.getGroundHeight(rp.x, rp.z), rp.z);
    this.elephantRig.root.rotation.set(0, -1.9, 0);
    this.elephantRig.playClip('Idle', 0);

    for (const k of this.keepers) {
      k.rig.root.visible = true;
      k.visionMesh.visible = true;
      k.badgeCurious.visible = false;
      k.badgeChase.visible = false;
      k.badgeDizzy.visible = false;
      k.pos.copy(k.startPos);
      k.yaw = k.startYaw;
      k.rig.root.position.set(k.pos.x, this.world.getGroundHeight(k.pos.x, k.pos.z), k.pos.z);
      k.rig.root.rotation.set(0, k.yaw, 0);
      k.rig.playClip('Idle', 0);
      k.visionMesh.position.set(k.pos.x, 0.06, k.pos.z);
      k.visionMesh.rotation.y = k.yaw;
    }

    for (const ex of this.exhibits) {
      ex.rig.playClip('Idle', 0);
    }
  }

  updateInspect(dt: number): void {
    this.monkeyRig.mixer.update(dt);
    this.penguinRig.mixer.update(dt);
    this.elephantRig.mixer.update(dt);
    for (const k of this.keepers) k.rig.mixer.update(dt);
    for (const ex of this.exhibits) ex.rig.mixer.update(dt);
  }
}
