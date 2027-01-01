import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  FOLLOWER_SCALE,
  SquadAndCatchState,
  computeFollowerTargetScale,
} from '../game/SquadAndCatchLogic';
import { isSightClear, KEEPER, updateChase, type ChaseMemory } from '../game/KeeperAwareness';
import {
  doorTowards,
  farthestDoor,
  findDoors,
  HIDE,
  isPushingInto,
  nearestDoor,
  type Hideout,
} from '../game/Hiding';
import { fallClip, NET, netFor, netLandsOn, swingDistance } from '../game/KeeperNet';
import { matchStride, pickGait, STRIDE } from './gait';
import { ANIMAL_ROSTER, type AnimalId, type KeeperState } from '../types';
import type { CourtyardWorld } from '../world/CourtyardBuilder';

const ASSET_VER = 'v8';
/** Bursts of speed (m/s) come from abilities, not from ordinary movement. */
const PENGUIN_SLIDE_SPEED = 11.3;
const ELEPHANT_CHARGE_SPEED = 10;
const KEEPER_HEIGHT_M = 2.10;

export interface AnimatedRig {
  root: THREE.Group;
  scene: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Record<string, THREE.AnimationAction>;
  readonly currentClip: string;
  height: number;
  radius: number;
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

interface SquadMember {
  id: AnimalId;
  rig: AnimatedRig;
  pos: THREE.Vector3;
  yaw: number;
  pitch: number;
  currentScale: number;
  hopTimer: number;
  /** How fast it is really moving, in m/s, evened out over a few frames. */
  pace: number;
  /** How far into a bush it has slipped: 0 in view, 1 out of sight. */
  tuck: number;
}

interface TrailPoint {
  x: number;
  z: number;
  yaw: number;
}

interface KeeperAgent {
  id: string;
  rig: AnimatedRig;
  /** The hoop's bone, and the size his current motion gives it. */
  hoop: THREE.Object3D;
  hoopSize: THREE.Vector3;
  /** How far the hoop has opened up for the animal it's catching (1 = carried). */
  hoopFit: number;
  pos: THREE.Vector3;
  /** Where he was last frame, to tell how fast he's really moving. */
  lastPos: THREE.Vector3;
  startPos: THREE.Vector3;
  yaw: number;
  startYaw: number;
  pitch: number;
  state: KeeperState;
  idleTimer: number;
  curiousTimer: number;
  /** Where he last knew the player was. */
  memory: ChaseMemory;
  searchWalkTimer: number;
  searchLookTimer: number;
  /** The bush he saw the player go into, if he's on his way to look in it. */
  check: Hideout | null;
  /** Time left on the ground, and time since he fell. */
  dizzyTimer: number;
  fallen: number;
  /** Speed he's thrown back at. */
  knockX: number;
  knockZ: number;
  swingTime: number;
  /** Time left off balance, and what he does next. */
  staggerTimer: number;
  afterStagger: 'patrol' | 'chase';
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
  sprite.scale.set(0.95, 0.95, 1);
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

/** A keeper's net is part of his model, but mustn't count towards his height. */
function boundsWithoutNet(scene: THREE.Object3D): THREE.Box3 {
  const box = new THREE.Box3();
  scene.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh && obj.name !== 'net') box.expandByObject(obj);
  });
  return box;
}

/**
 * Load a rigged GLB, normalize it to exact human-relative targetHeight (meters),
 * auto-ground its rest-pose Box3 min.y cleanly onto y = 0, and cache hand/arm bones.
 */
async function loadRig(loader: GLTFLoader, path: string, targetHeight: number): Promise<AnimatedRig> {
  const gltf = await loader.loadAsync(`${path}?v=${ASSET_VER}`);
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';

  gltf.scene.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
    }
  });

  gltf.scene.updateMatrixWorld(true);
  const rawBox = boundsWithoutNet(gltf.scene);
  const rawH = Math.max(0.05, rawBox.max.y - rawBox.min.y);
  const uniformScale = targetHeight / rawH;
  gltf.scene.scale.setScalar(uniformScale);

  gltf.scene.updateMatrixWorld(true);
  const scaledBox = boundsWithoutNet(gltf.scene);
  if (Number.isFinite(scaledBox.min.y)) {
    gltf.scene.position.y -= scaledBox.min.y;
  }
  const size = new THREE.Vector3();
  scaledBox.getSize(size);
  const horizRadius = Math.max(size.x, size.z) * 0.5;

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
  return {
    root,
    scene: gltf.scene,
    mixer,
    actions,
    get currentClip() {
      return currentClip;
    },
    height: size.y,
    radius: horizRadius,
    playClip,
  };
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
  onTrappedChange: (trapped: boolean, taps: number, target: number) => void;
  onEscapeTap: (taps: number, target: number) => void;
  onAbilityTriggered: (id: AnimalId) => void;
  onKeeperSlipped: () => void;
  /** The active animal is beside a bush; `fits` if it can hide in there. */
  onNearBush: (fits: boolean) => void;
  onHidingChange: (hidden: boolean, seen: boolean) => void;
  onWin: () => void;
}

export class Phase0Entities {
  readonly group = new THREE.Group();
  readonly members: Record<AnimalId, SquadMember>;
  readonly keepers: KeeperAgent[] = [];
  readonly exhibits: ExhibitAnimal[] = [];
  readonly logic = new SquadAndCatchState();

  playerPos = new THREE.Vector3(-4.6, 0, 4.9);
  playerYaw = 0.72;
  private velX = 0;
  private velZ = 0;
  private trail: TrailPoint[] = [];

  hasKey = false;

  // Net-pinning runtime references
  private trappedByKeeper: KeeperAgent | null = null;
  private trapWiggle = 0;

  // Hiding in a bush
  hiddenIn: Hideout | null = null;
  private hiddenFor = 0;
  private pushTime = 0;
  private hideLock = 0;
  private readonly eyes = new THREE.Group();

  // Cooldowns & timers
  abilityCooldowns: Record<AnimalId, number> = { monkey: 0, penguin: 0, elephant: 0 };
  slideTimer = 0;
  slideDir = new THREE.Vector2(0, 1);
  chargeTimer = 0;
  chargeDir = new THREE.Vector2(0, 1);
  invulnTimer = 0;
  private exhibitCheerTimer = 0;

  private readonly visionRadius = 5.4;
  private readonly visionHalfAngle = (33 * Math.PI) / 180;
  private readonly activeRing: THREE.Mesh;

  private readonly peels: DroppedPeel[] = [];
  private readonly particles: SparkleParticle[] = [];
  private readonly particleGeo = new THREE.SphereGeometry(0.10, 6, 5);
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
    this.members = {
      monkey: { id: 'monkey', rig: monkeyRig, pos: new THREE.Vector3(), yaw: 0.72, pitch: 0, currentScale: 1, hopTimer: 0, pace: 0, tuck: 0 },
      penguin: { id: 'penguin', rig: penguinRig, pos: new THREE.Vector3(), yaw: 0.72, pitch: 0, currentScale: FOLLOWER_SCALE, hopTimer: 0, pace: 0, tuck: 0 },
      elephant: { id: 'elephant', rig: elephantRig, pos: new THREE.Vector3(), yaw: -2.2, pitch: 0, currentScale: 0.86, hopTimer: 0, pace: 0, tuck: 0 },
    };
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

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfff0a0,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.activeRing = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.62, 28), ringMat);
    this.activeRing.rotation.x = -Math.PI / 2;
    this.group.add(this.activeRing);

    for (const kCfg of keeperRigs) {
      const hoop = kCfg.rig.scene.getObjectByName('NetHead');
      if (!hoop) throw new Error(`${kCfg.id} has no net`);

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
        hoop,
        hoopSize: hoop.scale.clone(),
        hoopFit: 1,
        pos: kCfg.startPos.clone(),
        lastPos: kCfg.startPos.clone(),
        startPos: kCfg.startPos.clone(),
        yaw: kCfg.startYaw,
        startYaw: kCfg.startYaw,
        pitch: 0,
        state: 'patrol',
        idleTimer: 0,
        curiousTimer: 0,
        memory: { x: 0, z: 0, unseenFor: 0 },
        searchWalkTimer: 0,
        searchLookTimer: 0,
        check: null,
        dizzyTimer: 0,
        fallen: 0,
        knockX: 0,
        knockZ: 0,
        swingTime: 0,
        staggerTimer: 0,
        afterStagger: 'patrol',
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

    for (const bush of world.hideouts) {
      bush.doors = findDoors(bush, ANIMAL_ROSTER.monkey.radius, (x, z) => {
        const at = new THREE.Vector3(x, 0, z);
        this.resolveCollisions(at, ANIMAL_ROSTER.monkey.radius, false, false);
        return Math.hypot(at.x - x, at.z - z) < 0.02;
      });
    }
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const black = new THREE.MeshBasicMaterial({ color: 0x1d1a16 });
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 10), white);
      eye.position.x = side * 0.11;
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 8), black);
      pupil.position.set(-side * 0.012, 0, 0.047);
      eye.add(pupil);
      this.eyes.add(eye);
    }
    this.eyes.visible = false;
    this.group.add(this.eyes);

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
      loadRig(loader, './models/characters/monkey.glb', ANIMAL_ROSTER.monkey.targetHeight),
      loadRig(loader, './models/characters/penguin.glb', ANIMAL_ROSTER.penguin.targetHeight),
      loadRig(loader, './models/characters/elephant.glb', ANIMAL_ROSTER.elephant.targetHeight),
      loadRig(loader, './models/characters/zookeeper.glb', KEEPER_HEIGHT_M),
      loadRig(loader, './models/characters/zookeeper_female_2.glb', KEEPER_HEIGHT_M * 0.96),
      loadRig(loader, './models/characters/giraffe.glb', 3.20),
      loadRig(loader, './models/characters/lion.glb', 1.65),
      loadRig(loader, './models/characters/panda.glb', 1.25),
      loadRig(loader, './models/characters/otter.glb', 0.80),
      loadRig(loader, './models/characters/flamingo.glb', 1.30),
    ]);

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

  get activeAnimal(): AnimalId {
    return this.logic.activeAnimal;
  }

  get unlockedAnimals(): AnimalId[] {
    return this.logic.squadOrder;
  }

  get elephantRescued(): boolean {
    return this.logic.elephantRescued;
  }

  get isTrapped(): boolean {
    return this.logic.isTrapped;
  }

  get keeperState(): KeeperState {
    if (this.keepers.some((k) => k.state === 'chase')) return 'chase';
    if (this.keepers.some((k) => k.state === 'curious')) return 'curious';
    if (this.keepers.some((k) => k.state === 'search')) return 'search';
    if (this.keepers.some((k) => k.state === 'dizzy')) return 'dizzy';
    if (this.keepers.some((k) => k.state === 'patrol')) return 'patrol';
    return 'idle';
  }

  private getLeader(): SquadMember {
    return this.members[this.logic.activeAnimal];
  }

  private seedTrailBehind(x: number, z: number, yaw: number): void {
    this.trail = [];
    const bx = Math.sin(yaw);
    const bz = Math.cos(yaw);
    for (let i = 0; i < 40; i++) {
      this.trail.push({ x: x - bx * i * 0.14, z: z - bz * i * 0.14, yaw });
    }
  }

  private sampleTrailAtDistance(distMeters: number): TrailPoint {
    if (this.trail.length === 0) {
      return { x: this.playerPos.x, z: this.playerPos.z, yaw: this.playerYaw };
    }
    let accum = 0;
    for (let i = 0; i < this.trail.length - 1; i++) {
      const a = this.trail[i];
      const b = this.trail[i + 1];
      const seg = Math.hypot(b.x - a.x, b.z - a.z);
      if (accum + seg >= distMeters && seg > 1e-4) {
        const t = (distMeters - accum) / seg;
        return {
          x: a.x + (b.x - a.x) * t,
          z: a.z + (b.z - a.z) * t,
          yaw: a.yaw,
        };
      }
      accum += seg;
    }
    return this.trail[this.trail.length - 1];
  }

  reset(): void {
    this.won = false;
    this.logic.reset();
    this.trappedByKeeper = null;
    this.trapWiggle = 0;
    this.cb.onTrappedChange(false, 0, this.logic.trapTarget);

    this.playerPos.set(-4.6, 0, 4.9);
    this.playerYaw = 0.72;
    this.velX = 0;
    this.velZ = 0;
    this.seedTrailBehind(this.playerPos.x, this.playerPos.z, this.playerYaw);

    this.members.monkey.pos.copy(this.playerPos);
    this.members.monkey.yaw = this.playerYaw;
    this.members.monkey.pitch = 0;
    this.members.monkey.currentScale = 1.0;
    this.members.monkey.hopTimer = 0;
    this.members.monkey.rig.root.visible = true;

    const pengSlot = this.sampleTrailAtDistance(1.35);
    this.members.penguin.pos.set(pengSlot.x, 0, pengSlot.z);
    this.members.penguin.yaw = this.playerYaw;
    this.members.penguin.pitch = 0;
    this.members.penguin.currentScale = computeFollowerTargetScale('penguin', 'monkey', false);
    this.members.penguin.hopTimer = 0;
    this.members.penguin.rig.root.visible = true;

    this.members.elephant.pos.copy(this.world.rescuePadPos);
    this.members.elephant.yaw = -2.15;
    this.members.elephant.pitch = 0;
    this.members.elephant.currentScale = 0.86;
    this.members.elephant.hopTimer = 0;
    this.members.elephant.rig.root.visible = true;
    this.members.elephant.rig.playClip('Idle', 0.1);

    this.hasKey = false;
    this.abilityCooldowns.monkey = 0;
    this.abilityCooldowns.penguin = 0;
    this.abilityCooldowns.elephant = 0;
    this.slideTimer = 0;
    this.chargeTimer = 0;
    this.invulnTimer = 0;
    this.exhibitCheerTimer = 0;
    this.hiddenIn = null;
    this.pushTime = 0;
    this.hideLock = 0;
    for (const m of Object.values(this.members)) m.tuck = 0;

    for (const k of this.keepers) {
      k.pos.copy(k.startPos);
      k.yaw = k.startYaw;
      k.pitch = 0;
      k.hoopFit = 1;
      k.waypointIdx = k.startWaypointIdx;
      k.idleTimer = 0;
      k.curiousTimer = 0;
      k.memory = { x: 0, z: 0, unseenFor: 0 };
      k.searchWalkTimer = 0;
      k.searchLookTimer = 0;
      k.check = null;
      k.dizzyTimer = 0;
      k.staggerTimer = 0;
      k.state = 'idle';
      this.setKeeperState(k, 'patrol');
    }

    for (const ex of this.exhibits) {
      ex.rig.playClip('Idle', 0.12);
    }

    for (const p of this.peels) {
      this.group.remove(p.mesh);
    }
    this.peels.length = 0;

    this.world.keyMesh.visible = true;
    this.world.rescueRingMesh.visible = true;
    this.world.setGateOpen(false);
    this.world.setRescueGateOpen(false);
    this.syncTransforms(0, 0.016);
    this.cb.onAnimalSwitched(this.activeAnimal);
    this.cb.onNetEscapesChanged(this.logic.netEscapes, this.logic.maxNetEscapes);
  }

  /** Reorders the snake squad using TDD-verified SquadAndCatchState. */
  switchAnimal(target?: AnimalId): boolean {
    if (this.won) return false;
    if (!this.logic.switchAnimal(target)) return false;

    const next = this.logic.activeAnimal;
    const newLeader = this.members[next];
    this.playerPos.copy(newLeader.pos);
    this.playerYaw = newLeader.yaw;
    this.velX = 0;
    this.velZ = 0;
    this.slideTimer = 0;
    this.chargeTimer = 0;
    newLeader.hopTimer = 0.28;
    if (this.hiddenIn) {
      // Another small animal takes over inside the bush; the elephant is standing outside it.
      if (ANIMAL_ROSTER[next].canHide) this.playerPos.set(this.hiddenIn.x, 0, this.hiddenIn.z);
      else this.leaveBush(null);
    }

    this.trail.unshift({ x: this.playerPos.x, z: this.playerPos.z, yaw: this.playerYaw });
    if (this.trail.length > 140) this.trail.length = 140;

    const burstColor = next === 'monkey' ? 0xf7b731 : next === 'penguin' ? 0x74d8f7 : 0xa5b1c2;
    this.spawnBurst(newLeader.pos.x, newLeader.pos.y + 0.65, newLeader.pos.z, burstColor, 12);
    this.cb.onAnimalSwitched(next);
    return true;
  }

  /** Called when player taps TAP TO ESCAPE! or presses Space while pinned under a keeper's net. */
  tapEscape(): boolean {
    if (!this.logic.isTrapped || this.won) return false;
    const res = this.logic.tapEscape();
    this.trapWiggle = 1.0;

    const leader = this.getLeader();
    this.spawnBurst(leader.pos.x, leader.pos.y + leader.rig.height * 0.55, leader.pos.z, 0xfff3a1, 6);
    this.cb.onEscapeTap(res.taps, res.target);

    if (res.escaped) {
      this.invulnTimer = 2.6;
      this.cb.onNetEscapesChanged(this.logic.netEscapes, this.logic.maxNetEscapes);
      this.cb.onTrappedChange(false, res.target, res.target);

      const catcher = this.trappedByKeeper;
      this.trappedByKeeper = null;

      if (catcher) {
        this.staggerKeeper(catcher, NET.breakFreeRecovery, 'patrol');
      }

      if (res.needsSoftReset) {
        this.playerPos.set(-4.6, 0, 4.9);
        this.velX = 0;
        this.velZ = 0;
        leader.pos.copy(this.playerPos);
        this.seedTrailBehind(this.playerPos.x, this.playerPos.z, this.playerYaw);
        for (let i = 1; i < this.logic.squadOrder.length; i++) {
          const fm = this.members[this.logic.squadOrder[i]];
          const pt = this.sampleTrailAtDistance(i * 1.45);
          fm.pos.set(pt.x, 0, pt.z);
        }
      } else if (catcher) {
        const dx = this.playerPos.x - catcher.pos.x;
        const dz = this.playerPos.z - catcher.pos.z;
        const d = Math.hypot(dx, dz) || 1;
        this.playerPos.x += (dx / d) * 2.1;
        this.playerPos.z += (dz / d) * 2.1;
        this.resolveCollisions(
          this.playerPos,
          ANIMAL_ROSTER[this.activeAnimal].radius,
          this.activeAnimal === 'penguin',
          this.hasKey
        );
        leader.pos.copy(this.playerPos);
      }

      this.spawnBurst(this.playerPos.x, this.playerPos.y + 0.9, this.playerPos.z, 0x7bed9f, 18);
    }
    return true;
  }

  triggerAbility(): boolean {
    if (this.won) return false;
    if (this.logic.isTrapped) {
      return this.tapEscape();
    }

    const id = this.activeAnimal;
    if (this.abilityCooldowns[id] > 0) return false;

    if (this.hiddenIn) this.leaveBush(this.hiddenIn.doors[this.hiddenIn.doors.length >> 1]);
    const stats = ANIMAL_ROSTER[id];
    const leader = this.getLeader();
    this.abilityCooldowns[id] = stats.abilityCooldown;

    if (id === 'monkey') {
      const backX = this.playerPos.x - Math.sin(this.playerYaw) * 0.72;
      const backZ = this.playerPos.z - Math.cos(this.playerYaw) * 0.72;
      const mesh = this.world.bananaPeelTemplate
        ? this.world.bananaPeelTemplate.clone()
        : new THREE.Mesh(
            new THREE.ConeGeometry(0.28, 0.16, 6),
            new THREE.MeshStandardMaterial({ color: 0xffd32a })
          );
      mesh.scale.setScalar(1.35);
      mesh.position.set(backX, this.world.getGroundHeight(backX, backZ) + 0.02, backZ);
      mesh.rotation.y = Math.random() * Math.PI * 2;
      this.group.add(mesh);
      this.peels.push({ mesh, x: backX, z: backZ, age: 0, used: false });
      leader.rig.playClip('Action', 0.08, true);
      this.spawnBurst(backX, mesh.position.y + 0.25, backZ, 0xffe066, 8);
    } else if (id === 'penguin') {
      this.slideTimer = 0.72;
      this.slideDir.set(Math.sin(this.playerYaw), Math.cos(this.playerYaw)).normalize();
      leader.rig.playClip('Action', 0.08, true);
      this.spawnBurst(this.playerPos.x, this.playerPos.y + 0.25, this.playerPos.z, 0xb8f2ff, 12);
    } else {
      this.chargeTimer = 0.85;
      this.chargeDir.set(Math.sin(this.playerYaw), Math.cos(this.playerYaw)).normalize();
      leader.rig.playClip('Action', 0.08, true);
      this.spawnBurst(this.playerPos.x, this.playerPos.y + 0.45, this.playerPos.z, 0xf6d365, 16);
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
    if (next === 'patrol' || next === 'chase' || next === 'dizzy') k.check = null;
    k.badgeCurious.visible = next === 'curious' || next === 'search';
    k.badgeChase.visible = next === 'chase' || next === 'swing';
    k.badgeDizzy.visible = next === 'dizzy';
    k.visionMesh.visible = next !== 'dizzy' && next !== 'stagger';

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
    } else if (next === 'search') {
      k.visionMat.color.setHex(0xffb142);
      k.visionMat.opacity = 0.78;
      k.searchWalkTimer = KEEPER.searchWalk;
      k.searchLookTimer = KEEPER.searchLook;
      k.rig.playClip('Walk', 0.16);
    } else if (next === 'chase') {
      k.visionMat.color.setHex(0xff5e57);
      k.visionMat.opacity = 0.82;
      k.rig.playClip('Run', 0.12);
    } else if (next === 'dizzy') {
      k.rig.playClip('Slip', 0.08, true);
    } else if (next === 'swing') {
      k.rig.playClip('NetSwing', 0.08, true);
    } else if (next === 'stagger') {
      k.rig.playClip('Stagger', 0.08, true);
    }
    this.cb.onKeeperStateChange(next);
  }

  /** Slips on a peel, or is thrown back by a charge (`knockX`, `knockZ` in m/s). */
  private knockDown(k: KeeperAgent, seconds: number, knockX = 0, knockZ = 0): void {
    k.dizzyTimer = seconds;
    k.fallen = 0;
    k.knockX = knockX;
    k.knockZ = knockZ;
    // Falls away from whatever hit him.
    if (knockX || knockZ) k.yaw = Math.atan2(-knockX, -knockZ);
    this.setKeeperState(k, 'dizzy');
  }

  private staggerKeeper(k: KeeperAgent, seconds: number, next: 'patrol' | 'chase'): void {
    k.staggerTimer = seconds;
    k.afterStagger = next;
    this.setKeeperState(k, 'stagger');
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
    if (this.invulnTimer > 0 || this.won || this.logic.isTrapped) return false;
    const dx = this.playerPos.x - k.pos.x;
    const dz = this.playerPos.z - k.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist > this.visionRadius) return false;

    const fwdX = Math.sin(k.yaw);
    const fwdZ = Math.cos(k.yaw);
    const dot = (dx * fwdX + dz * fwdZ) / Math.max(1e-4, dist);
    if (dot < Math.cos(this.visionHalfAngle)) return false;

    return this.isPlayerInTheOpen(k);
  }

  /** No tree, wall or fountain between this keeper and the player. */
  private isPlayerInTheOpen(k: KeeperAgent): boolean {
    if (this.hiddenIn) return false;
    return isSightClear(
      k.pos.x,
      k.pos.z,
      this.playerPos.x,
      this.playerPos.z,
      this.world.obstaclesCircle,
      this.world.obstaclesBox
    );
  }

  /** Hops into a bush that the animal has been pushing against for a moment. */
  private tryHide(dirX: number, dirZ: number, dt: number): void {
    this.hideLock = Math.max(0, this.hideLock - dt);
    const { radius, canHide } = ANIMAL_ROSTER[this.activeAnimal];
    const { x, z } = this.playerPos;
    const bush = this.world.hideouts.find((b) => b.doors.length && Math.hypot(b.x - x, b.z - z) < b.r + radius + 0.6);
    const pushing = !!bush && isPushingInto(bush, x, z, dirX, dirZ, radius);
    if (bush && canHide) {
      this.world.rustle(bush, 0.25);
      this.cb.onNearBush(true);
    } else if (pushing) {
      this.cb.onNearBush(false);
    }
    this.pushTime = pushing && canHide && this.hideLock === 0 ? this.pushTime + dt : 0;
    if (bush && this.pushTime >= HIDE.push) this.enterBush(bush);
  }

  private enterBush(bush: Hideout): void {
    const watchers = this.keepers.filter((k) => this.isWatching(k));
    this.hiddenIn = bush;
    this.hiddenFor = 0;
    this.pushTime = 0;
    this.slideTimer = 0;
    this.velX = 0;
    this.velZ = 0;
    this.playerPos.set(bush.x, 0, bush.z);
    this.getLeader().hopTimer = 0.28;
    this.world.rustle(bush, 1);
    for (const k of watchers) {
      k.check = bush;
      // One who is mid-swing finishes that first.
      if (k.state !== 'swing' && k.state !== 'stagger') this.goCheckBush(k, bush);
    }
    this.cb.onHidingChange(true, watchers.length > 0);
  }

  /** Comes out at a door, or wherever the new leader already stands. */
  private leaveBush(door: { x: number; z: number } | null): void {
    const bush = this.hiddenIn;
    if (!bush) return;
    this.hiddenIn = null;
    this.hideLock = HIDE.settle;
    if (door) {
      this.playerPos.set(door.x, 0, door.z);
      this.playerYaw = Math.atan2(door.x - bush.x, door.z - bush.z);
      this.getLeader().hopTimer = 0.28;
    }
    this.world.rustle(bush, 1);
    this.cb.onHidingChange(false, false);
  }

  /** Would this keeper notice the player slipping into a bush right now? */
  private isWatching(k: KeeperAgent): boolean {
    if (k.state === 'dizzy') return false;
    if (k.state === 'swing') return true;
    if (k.state === 'stagger') return k.afterStagger === 'chase';
    return this.canKeeperSeePlayer(k) || (k.state === 'chase' && k.memory.unseenFor <= KEEPER.followThrough);
  }

  private goCheckBush(k: KeeperAgent, bush: Hideout): void {
    this.setKeeperState(k, 'search');
    k.check = bush;
    k.memory = { ...nearestDoor(bush, k.pos), unseenFor: 0 };
    k.searchWalkTimer = HIDE.checkWalk;
    k.searchLookTimer = HIDE.checkLook;
    k.rig.playClip('Run', 0.14);
  }

  /** Runs to the bush, peers in, and turns out whoever is still there. */
  private updateBushCheck(k: KeeperAgent, bush: Hideout, dt: number): void {
    if (k.searchWalkTimer > 0) {
      k.searchWalkTimer -= dt;
      if (this.stepKeeperTowards(k, k.memory, KEEPER.chaseSpeed, dt) < 0.45) {
        k.searchWalkTimer = 0;
        k.rig.playClip('Curious', 0.14);
      } else if (k.searchWalkTimer <= 0) {
        // Something was in the way.
        this.lookAround(k);
      }
      return;
    }
    k.yaw = lerpAngle(k.yaw, Math.atan2(bush.x - k.pos.x, bush.z - k.pos.z), dt * 10);
    this.world.rustle(bush, 0.5);
    k.searchLookTimer -= dt;
    if (k.searchLookTimer > 0) return;
    if (this.hiddenIn !== bush) {
      this.lookAround(k);
      return;
    }
    this.leaveBush(farthestDoor(bush, k.pos));
    this.hideLock = HIDE.lockAfterFound;
    k.check = null;
    k.curiousTimer = HIDE.surprise;
    k.memory = { x: this.playerPos.x, z: this.playerPos.z, unseenFor: 0 };
    this.setKeeperState(k, 'curious');
  }

  /** Nobody here: looks left and right, then gives up. */
  private lookAround(k: KeeperAgent): void {
    k.check = null;
    k.searchWalkTimer = 0;
    k.searchLookTimer = KEEPER.searchLook;
    k.rig.playClip('Curious', 0.16);
  }

  /** Walks, runs, swims or stands, with the legs keeping up with the distance covered this frame. */
  private animateTravel(m: SquadMember, moving: boolean, distance: number, dt: number): void {
    m.pace += (distance / Math.max(dt, 1e-4) - m.pace) * Math.min(1, dt * 12);
    const { actions, currentClip } = m.rig;
    if (actions.Swim && this.world.isInPond(m.pos.x, m.pos.z)) {
      // Paddles gently to stay afloat.
      actions.Swim.timeScale = THREE.MathUtils.clamp(m.pace / 3.5, 0.45, 1.6);
      m.rig.playClip('Swim', 0.22);
      return;
    }
    if (!moving) {
      m.rig.playClip('Idle', 0.18);
      return;
    }
    const height = ANIMAL_ROSTER[m.id].targetHeight * m.currentScale;
    matchStride(actions, m.pace, height, STRIDE[m.id]);
    m.rig.playClip(pickGait(m.pace, height, STRIDE[m.id], currentClip), 0.16);
  }

  /** Moves the keeper's animation on, and opens the net to fit the animal he's swinging at. */
  private animateKeeper(k: KeeperAgent, dt: number): void {
    const pinning = this.trappedByKeeper === k;
    const fit = pinning || k.state === 'swing' ? netFor(this.activeAnimal, k.rig.scene.scale.y).fit : 1;
    k.hoopFit += (fit - k.hoopFit) * Math.min(1, dt * 14);
    // The mixer skips values that haven't changed, so give it back its own size first.
    k.hoop.scale.copy(k.hoopSize);
    const pace = Math.hypot(k.pos.x - k.lastPos.x, k.pos.z - k.lastPos.z) / Math.max(dt, 1e-4);
    k.lastPos.copy(k.pos);
    matchStride(k.rig.actions, pace, KEEPER_HEIGHT_M, STRIDE.keeper);
    k.rig.mixer.update(dt);
    k.hoopSize.copy(k.hoop.scale);
    k.hoop.scale.multiplyScalar(k.hoopFit);
  }

  private syncTransforms(elapsed: number, dt: number): void {
    const leader = this.getLeader();
    const leaderGroundY = this.world.getGroundHeight(this.playerPos.x, this.playerPos.z);
    this.playerPos.y = leaderGroundY;

    for (const id of ['monkey', 'penguin', 'elephant'] as AnimalId[]) {
      const m = this.members[id];
      const gy = this.world.getGroundHeight(m.pos.x, m.pos.z);
      m.pos.y = gy;
      const hopOffset = m.hopTimer > 0 ? Math.sin((m.hopTimer / 0.28) * Math.PI) * 0.45 : 0;
      // Subtle struggle wiggle when trapped under the keeper's net!
      const struggleYaw =
        id === this.activeAnimal && this.logic.isTrapped
          ? Math.sin(elapsed * 32) * (0.14 + this.trapWiggle * 0.28)
          : 0;
      m.rig.root.position.set(m.pos.x, gy + hopOffset, m.pos.z);
      m.rig.root.rotation.set(-m.pitch, m.yaw + struggleYaw, 0);
      const bush = this.hiddenIn;
      const inside = bush && ANIMAL_ROSTER[id].canHide && Math.hypot(m.pos.x - bush.x, m.pos.z - bush.z) < bush.r + 0.5;
      m.tuck += ((inside ? 1 : 0) - m.tuck) * Math.min(1, dt * 12);
      m.rig.root.scale.setScalar(m.currentScale * Math.max(0.01, 1 - m.tuck));

      if (id === this.activeAnimal && this.invulnTimer > 0) {
        m.rig.root.visible = Math.floor(this.invulnTimer * 12) % 2 === 0;
      } else {
        m.rig.root.visible = m.tuck < 0.96;
      }
    }

    // While hidden, a pair of eyes blinks out of the leaves on the camera's side.
    this.eyes.visible = !!this.hiddenIn && leader.tuck > 0.8;
    if (this.hiddenIn) {
      const size = this.hiddenIn.r / 0.58;
      this.eyes.position.set(this.hiddenIn.x - 0.46 * size, 0.72 * size, this.hiddenIn.z + 0.46 * size);
      this.eyes.rotation.set(0, -Math.PI / 4, 0);
      this.eyes.scale.set(1, elapsed % 2.6 < 0.13 ? 0.12 : 1, 1);
    }

    this.activeRing.position.set(this.playerPos.x, leaderGroundY + 0.03, this.playerPos.z);
    const ringScale = (leader.rig.radius / 0.45) * (1.0 + Math.sin(elapsed * 4.5) * 0.06);
    this.activeRing.scale.setScalar(THREE.MathUtils.clamp(ringScale, 0.85, 2.2));

    for (const k of this.keepers) {
      const ky = this.world.getGroundHeight(k.pos.x, k.pos.z);
      k.pos.y = ky;
      k.rig.root.position.set(k.pos.x, ky, k.pos.z);
      k.rig.root.rotation.set(-k.pitch, k.yaw, 0);

      // Update bone-tracked net pole + dynamic resizing net head!

      k.visionMesh.position.set(k.pos.x, ky + 0.03, k.pos.z);
      k.visionMesh.rotation.y = k.yaw;

      const badgeBob = Math.sin(elapsed * 7.0) * 0.10;
      const by = ky + KEEPER_HEIGHT_M + 0.45 + badgeBob;
      k.badgeCurious.position.set(k.pos.x, by, k.pos.z);
      k.badgeChase.position.set(k.pos.x, by, k.pos.z);
      k.badgeDizzy.position.set(
        k.pos.x + Math.cos(elapsed * 6) * 0.34,
        by,
        k.pos.z + Math.sin(elapsed * 6) * 0.34
      );
    }
  }

  update(dt: number, elapsed: number, moveWorldX: number, moveWorldZ: number): void {
    const safeDt = Math.min(dt, 0.05);

    this.abilityCooldowns.monkey = Math.max(0, this.abilityCooldowns.monkey - safeDt);
    this.abilityCooldowns.penguin = Math.max(0, this.abilityCooldowns.penguin - safeDt);
    this.abilityCooldowns.elephant = Math.max(0, this.abilityCooldowns.elephant - safeDt);
    this.invulnTimer = Math.max(0, this.invulnTimer - safeDt);
    this.trapWiggle = Math.max(0, this.trapWiggle - safeDt * 3.8);

    // Smoothly scale leader to 1.0x and EVERY follower strictly smaller than the active leader!
    for (const id of ['monkey', 'penguin', 'elephant'] as AnimalId[]) {
      const m = this.members[id];
      m.hopTimer = Math.max(0, m.hopTimer - safeDt);
      const targetScale = computeFollowerTargetScale(id, this.activeAnimal, this.logic.elephantRescued);
      m.currentScale += (targetScale - m.currentScale) * Math.min(1, safeDt * 9);
    }

    if (!this.won && this.exhibitCheerTimer > 0) {
      this.exhibitCheerTimer = Math.max(0, this.exhibitCheerTimer - safeDt);
      if (this.exhibitCheerTimer === 0) {
        for (const ex of this.exhibits) {
          ex.rig.playClip('Idle', 0.22);
        }
      }
    }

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

    // --- 1. Leader Movement ---
    const leader = this.getLeader();
    const stats = ANIMAL_ROSTER[this.activeAnimal];

    if (this.hiddenIn) {
      this.hiddenFor += safeDt;
      leader.rig.playClip('Idle', 0.18);
      if (this.hiddenFor > HIDE.settle && Math.hypot(moveWorldX, moveWorldZ) > 0.3) {
        const door = doorTowards(this.hiddenIn, moveWorldX, moveWorldZ);
        if (door) this.leaveBush(door);
      }
      leader.pos.lerp(this.playerPos, Math.min(1, safeDt * 14));
    } else if (!this.won && !this.logic.isTrapped) {
      let targetVx = 0;
      let targetVz = 0;
      let moving = true;
      const fromX = this.playerPos.x;
      const fromZ = this.playerPos.z;

      if (this.slideTimer > 0 && this.activeAnimal === 'penguin') {
        this.slideTimer = Math.max(0, this.slideTimer - safeDt);
        const pondBonus = this.world.isInPond(this.playerPos.x, this.playerPos.z) ? 1.38 : 1.0;
        const slideSpeed = PENGUIN_SLIDE_SPEED * pondBonus;
        this.velX = this.slideDir.x * slideSpeed;
        this.velZ = this.slideDir.y * slideSpeed;
        if (Math.random() < 0.45) {
          this.spawnBurst(this.playerPos.x, this.playerPos.y + 0.14, this.playerPos.z, 0xc7f5ff, 1);
        }
      } else if (this.chargeTimer > 0 && this.activeAnimal === 'elephant') {
        this.chargeTimer = Math.max(0, this.chargeTimer - safeDt);
        const chargeSpeed = ELEPHANT_CHARGE_SPEED;
        this.velX = this.chargeDir.x * chargeSpeed;
        this.velZ = this.chargeDir.y * chargeSpeed;
        if (Math.random() < 0.5) {
          this.spawnBurst(this.playerPos.x, this.playerPos.y + 0.25, this.playerPos.z, 0xf6d365, 1);
        }
        for (const k of this.keepers) {
          if (k.state !== 'dizzy' && Math.hypot(k.pos.x - this.playerPos.x, k.pos.z - this.playerPos.z) < 1.65) {
            this.knockDown(k, 3.5, this.chargeDir.x * 6, this.chargeDir.y * 6);
            this.spawnBurst(k.pos.x, k.pos.y + 1.8, k.pos.z, 0xffe066, 16);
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

        }
        moving = mag > 0.05;

        const response = Math.hypot(targetVx, targetVz) > 0.1 ? 16 : 14;
        const alpha = Math.min(1, safeDt * response);
        this.velX += (targetVx - this.velX) * alpha;
        this.velZ += (targetVz - this.velZ) * alpha;
      }

      this.playerPos.x += this.velX * safeDt;
      this.playerPos.z += this.velZ * safeDt;
      this.resolveCollisions(this.playerPos, stats.radius, this.activeAnimal === 'penguin', this.hasKey);

      // Mid-hop, he travels there rather than jumping.
      leader.pos.lerp(this.playerPos, leader.tuck > 0.02 ? Math.min(1, safeDt * 14) : 1);
      leader.yaw = this.playerYaw;
      if (leader.rig.currentClip !== 'Action' || !leader.rig.actions.Action.isRunning()) {
        this.animateTravel(leader, moving, Math.hypot(this.playerPos.x - fromX, this.playerPos.z - fromZ), safeDt);
      }
      const slope = this.world.getGroundSlope(
        this.playerPos.x,
        this.playerPos.z,
        Math.sin(this.playerYaw),
        Math.cos(this.playerYaw)
      );
      const targetPitch = THREE.MathUtils.clamp(Math.atan(slope), -0.36, 0.36);
      leader.pitch += (targetPitch - leader.pitch) * Math.min(1, safeDt * 11);

      const head = this.trail[0];
      if (!head || Math.hypot(this.playerPos.x - head.x, this.playerPos.z - head.z) >= 0.10) {
        this.trail.unshift({ x: this.playerPos.x, z: this.playerPos.z, yaw: this.playerYaw });
        if (this.trail.length > 160) this.trail.length = 160;
      }
      this.tryHide(this.velX, this.velZ, safeDt);
    } else if (this.logic.isTrapped) {
      leader.rig.playClip('Idle', 0.12);
    }

    // --- 2. Snake-Trail Squad Followers ---
    let accumSlotDist = 0;
    for (let i = 1; i < this.logic.squadOrder.length; i++) {
      const prevId = this.logic.squadOrder[i - 1];
      const fm = this.members[this.logic.squadOrder[i]];
      const spacing = prevId === 'elephant' && i === 1 ? 1.75 : 1.32;
      accumSlotDist += spacing;

      const target = this.hiddenIn && ANIMAL_ROSTER[fm.id].canHide ? this.hiddenIn : this.sampleTrailAtDistance(accumSlotDist);
      const dx = target.x - fm.pos.x;
      const dz = target.z - fm.pos.z;
      const dist = Math.hypot(dx, dz);

      if (dist > 0.10) {
        const followSpd = THREE.MathUtils.clamp(dist * 5.0, 1.4, stats.speed * 1.12);
        const step = Math.min(dist, followSpd * safeDt);
        fm.pos.x += (dx / dist) * step;
        fm.pos.z += (dz / dist) * step;
        fm.yaw = lerpAngle(fm.yaw, Math.atan2(dx, dz), safeDt * 10);
        this.animateTravel(fm, true, step, safeDt);
      } else {
        // Followers catch up in little bursts, so only stand still once they've really stopped.
        this.animateTravel(fm, fm.pace > 0.3, 0, safeDt);
      }

      const fSlope = this.world.getGroundSlope(fm.pos.x, fm.pos.z, Math.sin(fm.yaw), Math.cos(fm.yaw));
      const fPitch = THREE.MathUtils.clamp(Math.atan(fSlope), -0.36, 0.36);
      fm.pitch += (fPitch - fm.pitch) * Math.min(1, safeDt * 10);
    }

    if (!this.logic.elephantRescued) {
      const em = this.members.elephant;
      em.pos.copy(this.world.rescuePadPos);
      em.yaw = -2.15 + Math.sin(elapsed * 1.5) * 0.14;
      em.pitch = 0;
    }

    // --- 3. Elephant Rescue Pen Latch Check ---
    if (!this.logic.elephantRescued && !this.won && !this.logic.isTrapped) {
      const distTrigger = Math.hypot(
        this.playerPos.x - this.world.rescueTriggerPos.x,
        this.playerPos.z - this.world.rescueTriggerPos.z
      );
      if (distTrigger < 1.55) {
        this.logic.rescueElephant();
        this.world.setRescueGateOpen(true);
        this.world.rescueRingMesh.visible = false;
        this.members.elephant.hopTimer = 0.28;

        this.cb.onNetEscapesChanged(this.logic.netEscapes, this.logic.maxNetEscapes);
        this.spawnBurst(this.world.rescueTriggerPos.x, 1.0, this.world.rescueTriggerPos.z, 0xffd54f, 16);
        this.spawnBurst(this.world.rescuePadPos.x, 1.4, this.world.rescuePadPos.z, 0x55efc4, 22);
        this.triggerExhibitCheer(3.8);
        this.cb.onAnimalRescued('elephant');
      }
    }

    // --- 4. Collectible Golden Key & Exit Gate Win Check ---
    if (
      !this.hasKey &&
      !this.logic.isTrapped &&
      Math.hypot(this.playerPos.x - this.world.keyPos.x, this.playerPos.z - this.world.keyPos.z) < 1.35
    ) {
      this.hasKey = true;
      this.world.keyMesh.visible = false;
      this.spawnBurst(this.world.keyPos.x, 0.8, this.world.keyPos.z, 0xffd54f, 18);
      this.triggerExhibitCheer(3.2);
      this.cb.onKeyCollected();
    }

    if (this.hasKey && !this.won && !this.logic.isTrapped) {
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

    // --- 5. Banana Peel Slip Checks ---
    for (let i = this.peels.length - 1; i >= 0; i--) {
      const peel = this.peels[i];
      peel.age += safeDt;
      if (peel.used || peel.age > 18) {
        this.group.remove(peel.mesh);
        this.peels.splice(i, 1);
        continue;
      }
      for (const k of this.keepers) {
        if (k.state !== 'dizzy' && k !== this.trappedByKeeper && Math.hypot(k.pos.x - peel.x, k.pos.z - peel.z) < 0.96) {
          peel.used = true;
          this.knockDown(k, 3.2);
          this.spawnBurst(k.pos.x, k.pos.y + 1.8, k.pos.z, 0xffe066, 14);
          this.triggerExhibitCheer(2.6);
          this.cb.onKeeperSlipped();
          break;
        }
      }
    }

    // --- 6. Update Both Zookeepers ---
    for (const k of this.keepers) {
      this.updateKeeperAI(k, safeDt);
    }

    this.members.monkey.rig.mixer.update(safeDt);
    this.members.penguin.rig.mixer.update(safeDt);
    this.members.elephant.rig.mixer.update(safeDt);
    for (const k of this.keepers) this.animateKeeper(k, safeDt);
    for (const ex of this.exhibits) ex.rig.mixer.update(safeDt);
    this.syncTransforms(elapsed, safeDt);
  }

  private startChase(k: KeeperAgent): void {
    k.memory = { x: this.playerPos.x, z: this.playerPos.z, unseenFor: 0 };
    this.setKeeperState(k, 'chase');
  }

  /** Moves and turns a keeper towards a point. Returns how far away it was. */
  private stepKeeperTowards(k: KeeperAgent, to: { x: number; z: number }, speed: number, dt: number): number {
    const dx = to.x - k.pos.x;
    const dz = to.z - k.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.25) {
      k.pos.x += (dx / dist) * speed * dt;
      k.pos.z += (dz / dist) * speed * dt;
      k.yaw = lerpAngle(k.yaw, Math.atan2(dx, dz), dt * 9.0);
    }
    return dist;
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

    // Pinning keeper stands squarely facing the caught animal, holding the net pole down on them!
    if (this.logic.isTrapped && this.trappedByKeeper === k) {
      const dx = this.playerPos.x - k.pos.x;
      const dz = this.playerPos.z - k.pos.z;
      const dist = Math.hypot(dx, dz);
      k.yaw = lerpAngle(k.yaw, Math.atan2(dx, dz), dt * 10);
      // Keep the hoop over the animal
      const idealDist = netFor(this.activeAnimal, k.rig.scene.scale.y).reach;
      if (dist > 0.05 && Math.abs(dist - idealDist) > 0.02) {
        const moveAmt = THREE.MathUtils.clamp(dist - idealDist, -2.4 * dt, 2.4 * dt);
        k.pos.x += (dx / dist) * moveAmt;
        k.pos.z += (dz / dist) * moveAmt;
      }
      k.swingTime += dt;
      if (k.swingTime >= NET.swingEnds) k.rig.playClip('HoldNet', 0.1);
      return;
    }

    if (k.state === 'dizzy') {
      k.dizzyTimer -= dt;
      k.fallen += dt;
      const slow = Math.exp(-4 * dt);
      k.pos.x += k.knockX * dt;
      k.pos.z += k.knockZ * dt;
      k.knockX *= slow;
      k.knockZ *= slow;
      const clip = fallClip(k.fallen, k.dizzyTimer);
      if (clip !== 'Slip') k.rig.playClip(clip, 0.08, clip === 'GetUp' && k.rig.currentClip !== 'GetUp');
      if (k.dizzyTimer <= 0) this.setKeeperState(k, 'patrol');
      this.resolveCollisions(k.pos, 0.55, false, false);
      return;
    }

    if (k.state === 'stagger') {
      k.staggerTimer -= dt;
      if (k.staggerTimer <= 0) {
        if (k.check) this.goCheckBush(k, k.check);
        else if (k.afterStagger === 'chase' && !this.logic.isTrapped) this.startChase(k);
        else this.setKeeperState(k, 'patrol');
      }
      return;
    }

    if (k.state === 'swing') {
      this.updateSwing(k, dt);
      return;
    }

    const seesPlayer = this.canKeeperSeePlayer(k);

    if (k.state === 'idle') {
      k.idleTimer -= dt;
      if (seesPlayer) {
        k.curiousTimer = 0.85;
        k.memory = { x: this.playerPos.x, z: this.playerPos.z, unseenFor: 0 };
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
        if (k.waypointIdx % 2 === 0) {
          k.idleTimer = 1.15;
          this.setKeeperState(k, 'idle');
        }
      } else {
        const spd = KEEPER.patrolSpeed;
        k.pos.x += (dx / dist) * spd * dt;
        k.pos.z += (dz / dist) * spd * dt;
        k.yaw = lerpAngle(k.yaw, Math.atan2(dx, dz), dt * 6.5);
        k.rig.playClip('Walk', 0.16);
      }

      if (seesPlayer) {
        k.curiousTimer = 0.85;
        k.memory = { x: this.playerPos.x, z: this.playerPos.z, unseenFor: 0 };
        this.setKeeperState(k, 'curious');
      }
    } else if (k.state === 'curious') {
      if (seesPlayer) {
        k.memory.x = this.playerPos.x;
        k.memory.z = this.playerPos.z;
      }
      k.yaw = lerpAngle(k.yaw, Math.atan2(k.memory.x - k.pos.x, k.memory.z - k.pos.z), dt * 7.0);
      k.curiousTimer -= dt;
      if (k.curiousTimer <= 0) {
        const near = Math.hypot(this.playerPos.x - k.pos.x, this.playerPos.z - k.pos.z) < 3.4;
        if (seesPlayer || (near && this.isPlayerInTheOpen(k))) {
          this.startChase(k);
        } else {
          this.setKeeperState(k, 'patrol');
        }
      }
    } else if (k.state === 'search') {
      if (seesPlayer) {
        this.startChase(k);
      } else if (k.check) {
        this.updateBushCheck(k, k.check, dt);
      } else if (k.searchWalkTimer > 0) {
        // Walk to where he last saw you...
        k.searchWalkTimer -= dt;
        if (this.stepKeeperTowards(k, k.memory, KEEPER.patrolSpeed, dt) < KEEPER.arrive) k.searchWalkTimer = 0;
        if (k.searchWalkTimer <= 0) k.rig.playClip('Curious', 0.16);
      } else {
        // ...look left and right, then give up.
        k.searchLookTimer -= dt;
        k.yaw += Math.cos((1 - k.searchLookTimer / KEEPER.searchLook) * Math.PI * 2) * 3.0 * dt;
        if (k.searchLookTimer <= 0) this.setKeeperState(k, 'patrol');
      }
    } else if (k.state === 'chase') {
      if (this.logic.isTrapped) {
        this.setKeeperState(k, 'patrol');
        return;
      }

      const dist = Math.hypot(this.playerPos.x - k.pos.x, this.playerPos.z - k.pos.z);
      const inTheOpen = this.isPlayerInTheOpen(k);
      const noticed = seesPlayer || (inTheOpen && dist < KEEPER.closeSense);
      if (updateChase(k.memory, noticed, k.pos, this.playerPos, dt)) {
        this.setKeeperState(k, 'search');
        return;
      }
      this.stepKeeperTowards(k, k.memory, KEEPER.chaseSpeed, dt);

      if (inTheOpen && dist < swingDistance(this.activeAnimal) && this.canBeNetted()) {
        k.swingTime = 0;
        this.setKeeperState(k, 'swing');
      }
    }

    this.resolveCollisions(k.pos, 0.55, false, false);
    const kSlope = this.world.getGroundSlope(k.pos.x, k.pos.z, Math.sin(k.yaw), Math.cos(k.yaw));
    const kTargetPitch = THREE.MathUtils.clamp(Math.atan(kSlope), -0.32, 0.32);
    k.pitch += (kTargetPitch - k.pitch) * Math.min(1, dt * 10);
  }

  private canBeNetted(): boolean {
    return !this.logic.isTrapped && this.invulnTimer <= 0 && this.slideTimer <= 0 && this.chargeTimer <= 0;
  }

  /** He steers briefly, commits, and the net comes down: on the animal, or on the ground where it was. */
  private updateSwing(k: KeeperAgent, dt: number): void {
    const before = k.swingTime;
    k.swingTime += dt;
    const net = netFor(this.activeAnimal, k.rig.scene.scale.y);
    const dx = this.playerPos.x - k.pos.x;
    const dz = this.playerPos.z - k.pos.z;
    if (before < NET.commits) k.yaw = lerpAngle(k.yaw, Math.atan2(dx, dz), dt * 14);
    if (before < NET.lands) {
      // Lunges far enough to reach you, but no further.
      const short = dx * Math.sin(k.yaw) + dz * Math.cos(k.yaw) - net.reach;
      const step = THREE.MathUtils.clamp(short, 0, KEEPER.chaseSpeed * dt);
      k.pos.x += Math.sin(k.yaw) * step;
      k.pos.z += Math.cos(k.yaw) * step;
      this.resolveCollisions(k.pos, 0.55, false, false);
    }
    if (before < NET.lands && k.swingTime >= NET.lands) {
      if (this.canBeNetted() && this.isPlayerInTheOpen(k) && netLandsOn(k.pos, k.yaw, this.playerPos, net)) {
        this.logic.startTrap();
        this.trappedByKeeper = k;
        this.trapWiggle = 1.0;
        this.velX = 0;
        this.velZ = 0;
        this.spawnBurst(this.playerPos.x, this.playerPos.y + 0.8, this.playerPos.z, 0xffffff, 12);
        this.cb.onTrappedChange(true, 0, this.logic.trapTarget);
        return;
      }
      const x = k.pos.x + Math.sin(k.yaw) * net.reach;
      const z = k.pos.z + Math.cos(k.yaw) * net.reach;
      this.spawnBurst(x, this.world.getGroundHeight(x, z) + 0.1, z, 0xd8c49a, 8);
    }
    if (k.swingTime >= NET.swingEnds) this.staggerKeeper(k, NET.missRecovery, 'chase');
  }

  /** Show Monkey, Penguin, Elephant, both Zookeepers, and Exhibit Animals at true human-relative scale for ?inspect=1. */
  enableInspectShowcase(): void {
    this.activeRing.visible = false;

    this.members.monkey.rig.root.visible = true;
    this.members.monkey.rig.root.scale.setScalar(1.0);
    this.members.monkey.rig.root.position.set(-3.8, this.world.getGroundHeight(-3.8, 3.6), 3.6);
    this.members.monkey.rig.root.rotation.set(0, 0.75, 0);
    this.members.monkey.rig.playClip('Idle', 0);

    this.members.penguin.rig.root.visible = true;
    this.members.penguin.rig.root.scale.setScalar(1.0);
    this.members.penguin.rig.root.position.set(-2.3, this.world.getGroundHeight(-2.3, 4.4), 4.4);
    this.members.penguin.rig.root.rotation.set(0, 0.55, 0);
    this.members.penguin.rig.playClip('Idle', 0);

    const rp = this.world.rescuePadPos;
    this.members.elephant.rig.root.visible = true;
    this.members.elephant.rig.root.scale.setScalar(0.86);
    this.members.elephant.rig.root.position.set(rp.x, this.world.getGroundHeight(rp.x, rp.z), rp.z);
    this.members.elephant.rig.root.rotation.set(0, -2.15, 0);
    this.members.elephant.rig.playClip('Idle', 0);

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
    this.members.monkey.rig.mixer.update(dt);
    this.members.penguin.rig.mixer.update(dt);
    this.members.elephant.rig.mixer.update(dt);
    for (const k of this.keepers) {
      this.animateKeeper(k, dt);
    }
    for (const ex of this.exhibits) ex.rig.mixer.update(dt);
  }
}
