import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  FOLLOWER_SCALE,
  SquadAndCatchState,
  computeFollowerTargetScale,
  computeNetHeadScale,
  computePinningPoleGeometry,
} from '../game/SquadAndCatchLogic';
import { isSightClear, KEEPER, updateChase, type ChaseMemory } from '../game/KeeperAwareness';
import { ANIMAL_ROSTER, type AnimalId, type KeeperState } from '../types';
import type { CourtyardWorld } from '../world/CourtyardBuilder';

const ASSET_VER = 'v4';
/** Bursts of speed (m/s) come from abilities, not from ordinary movement. */
const PENGUIN_SLIDE_SPEED = 11.3;
const ELEPHANT_CHARGE_SPEED = 10;
const KEEPER_HEIGHT_M = 2.10;

export interface AnimatedRig {
  root: THREE.Group;
  scene: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Record<string, THREE.AnimationAction>;
  currentClip: string;
  height: number;
  radius: number;
  rightArmBone: THREE.Object3D | null;
  rightForeArmBone: THREE.Object3D | null;
  rightHandBone: THREE.Object3D | null;
  leftArmBone: THREE.Object3D | null;
  leftForeArmBone: THREE.Object3D | null;
  leftHandBone: THREE.Object3D | null;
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
}

interface TrailPoint {
  x: number;
  z: number;
  yaw: number;
}

interface KeeperNetRig {
  /** Root anchored to the keeper's right-hand grip! */
  root: THREE.Group;
  pole: THREE.Mesh;
  ferrule: THREE.Mesh;
  /** Carry-mode net head attached to ferrule tip during patrol/chase. */
  netHead: THREE.Group;
  /** Pin-mode horizontal net hoop + dome centered cleanly on the caught animal! */
  pinnedHead: THREE.Group;
  headScale: number;
}

interface KeeperAgent {
  id: string;
  rig: AnimatedRig;
  net: KeeperNetRig;
  pos: THREE.Vector3;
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
  dizzyTimer: number;
  recoverTimer: number;
  swipeTimer: number;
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

let cachedNetTex: THREE.CanvasTexture | null = null;
function getWovenNetTexture(): THREE.CanvasTexture {
  if (cachedNetTex) return cachedNetTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);
  ctx.fillStyle = 'rgba(252, 248, 236, 0.24)';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(244, 238, 220, 0.92)';
  ctx.lineWidth = 3;
  const step = 16;
  for (let i = -128; i < 256; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 128, 128);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i + 128, 0);
    ctx.lineTo(i, 128);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedNetTex = tex;
  return tex;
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

/**
 * Zoo Break 1-inspired handheld wooden capture net on a pole:
 * - Pole extends along +Y from the keeper's gripped hand (with a short tail handle below y=0).
 * - `netHead` sits at the ferrule tip and smoothly scales up when pinning an animal!
 */
function createKeeperNetRig(): KeeperNetRig {
  const root = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x82532a, roughness: 0.78 });
  const ferruleMat = new THREE.MeshStandardMaterial({ color: 0xd4aa4a, roughness: 0.35, metalness: 0.65 });
  const hoopMat = new THREE.MeshStandardMaterial({ color: 0x9a6434, roughness: 0.55 });

  // Pole: handle butt extends -0.28m behind hand, shaft extends +1.18m ahead of hand
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 1.46, 8), poleMat);
  pole.position.set(0, 0.45, 0);
  pole.castShadow = true;

  const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.032, 0.10, 8), ferruleMat);
  ferrule.position.set(0, 1.18, 0);
  ferrule.castShadow = true;

  // Net hoop + woven mesh scoop pivoted cleanly at ferrule tip (y = 1.20)
  const netHead = new THREE.Group();
  netHead.position.set(0, 1.20, 0);

  const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.028, 8, 22), hoopMat);
  hoop.position.set(0, 0.28, 0);
  hoop.castShadow = true;

  const scoopGeo = new THREE.SphereGeometry(0.275, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58);
  const scoopMat = new THREE.MeshStandardMaterial({
    map: getWovenNetTexture(),
    transparent: true,
    opacity: 0.94,
    side: THREE.DoubleSide,
    roughness: 0.88,
    depthWrite: false,
  });
  const scoop = new THREE.Mesh(scoopGeo, scoopMat);
  scoop.rotation.x = Math.PI / 2;
  scoop.scale.set(1.0, 1.55, 1.0);
  scoop.position.set(0, 0.28, 0.0);

  netHead.add(hoop, scoop);
  root.add(pole, ferrule, netHead);

  // Horizontal pin-mode net hoop + dome centered at (0,0,0) so it ALWAYS centers cleanly over any caught animal!
  const pinnedHead = new THREE.Group();
  const pinHoop = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.028, 8, 24), hoopMat);
  pinHoop.rotation.x = Math.PI / 2;
  pinHoop.castShadow = true;
  const pinScoop = new THREE.Mesh(scoopGeo, scoopMat);
  pinScoop.scale.set(1.0, 1.55, 1.0);
  pinnedHead.add(pinHoop, pinScoop);
  pinnedHead.visible = false;

  return { root, pole, ferrule, netHead, pinnedHead, headScale: 1.0 };
}

/**
 * Load a rigged GLB, normalize it to exact human-relative targetHeight (meters),
 * auto-ground its rest-pose Box3 min.y cleanly onto y = 0, and cache hand/arm bones.
 */
async function loadRig(loader: GLTFLoader, path: string, targetHeight: number): Promise<AnimatedRig> {
  const gltf = await loader.loadAsync(`${path}?v=${ASSET_VER}`);
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';

  let rightArmBone: THREE.Object3D | null = null;
  let rightForeArmBone: THREE.Object3D | null = null;
  let rightHandBone: THREE.Object3D | null = null;
  let leftArmBone: THREE.Object3D | null = null;
  let leftForeArmBone: THREE.Object3D | null = null;
  let leftHandBone: THREE.Object3D | null = null;

  gltf.scene.traverse((obj) => {
    const n = obj.name.toLowerCase();
    if (!rightArmBone && (n.endsWith('rightarm') || n === 'right_arm')) rightArmBone = obj;
    if (!rightForeArmBone && (n.endsWith('rightforearm') || n === 'right_forearm')) rightForeArmBone = obj;
    if (!rightHandBone && (n.endsWith('righthand') || n === 'right_hand')) rightHandBone = obj;
    if (!leftArmBone && (n.endsWith('leftarm') || n === 'left_arm')) leftArmBone = obj;
    if (!leftForeArmBone && (n.endsWith('leftforearm') || n === 'left_forearm')) leftForeArmBone = obj;
    if (!leftHandBone && (n.endsWith('lefthand') || n === 'left_hand')) leftHandBone = obj;
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
    }
  });

  gltf.scene.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(gltf.scene);
  const rawH = Math.max(0.05, rawBox.max.y - rawBox.min.y);
  const uniformScale = targetHeight / rawH;
  gltf.scene.scale.setScalar(uniformScale);

  gltf.scene.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(gltf.scene);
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
    currentClip,
    height: size.y,
    radius: horizRadius,
    rightArmBone,
    rightForeArmBone,
    rightHandBone,
    leftArmBone,
    leftForeArmBone,
    leftHandBone,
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
  onWin: () => void;
}

const TMP_HAND_WORLD = new THREE.Vector3();
const TMP_HAND_LOCAL = new THREE.Vector3();
const TMP_TARGET_WORLD = new THREE.Vector3();
const TMP_DIR = new THREE.Vector3();
const TMP_X = new THREE.Vector3();
const TMP_Z = new THREE.Vector3();
const TMP_MAT = new THREE.Matrix4();
const UP_AXIS = new THREE.Vector3(0, 1, 0);
const TMP_QUAT = new THREE.Quaternion();

function setPoleBasisQuaternion(poleDir: THREE.Vector3, outQuat: THREE.Quaternion): void {
  // Y = poleDir (hand -> net tip), X = normalize(Y x worldUp), Z = X x Y (points upward so dome caps over animal!)
  TMP_X.crossVectors(poleDir, UP_AXIS);
  if (TMP_X.lengthSq() < 1e-5) {
    TMP_X.set(1, 0, 0);
  } else {
    TMP_X.normalize();
  }
  TMP_Z.crossVectors(TMP_X, poleDir).normalize();
  TMP_MAT.makeBasis(TMP_X, poleDir, TMP_Z);
  outQuat.setFromRotationMatrix(TMP_MAT);
}

const IK_S = new THREE.Vector3();
const IK_E = new THREE.Vector3();
const IK_H = new THREE.Vector3();
const IK_DIR = new THREE.Vector3();
const IK_BEND = new THREE.Vector3();
const IK_E_TARGET = new THREE.Vector3();
const IK_CUR = new THREE.Vector3();
const IK_DES = new THREE.Vector3();
const IK_DELTA_W = new THREE.Quaternion();
const IK_PARENT_Q = new THREE.Quaternion();
const IK_PARENT_INV = new THREE.Quaternion();

/**
 * Analytical 2-bone arm IK in world space: rotates upper arm & forearm so `handBone`
 * lands directly on `targetWorld` (the wooden net pole) with natural outward elbow bend!
 */
function solveTwoBoneArmIK(
  armBone: THREE.Object3D | null,
  foreArmBone: THREE.Object3D | null,
  handBone: THREE.Object3D | null,
  targetWorld: THREE.Vector3,
  elbowHintWorld: THREE.Vector3
): void {
  if (!armBone || !foreArmBone || !handBone || !armBone.parent || !foreArmBone.parent) return;

  armBone.getWorldPosition(IK_S);
  foreArmBone.getWorldPosition(IK_E);
  handBone.getWorldPosition(IK_H);

  const l1 = IK_S.distanceTo(IK_E);
  const l2 = IK_E.distanceTo(IK_H);
  if (l1 < 1e-4 || l2 < 1e-4) return;

  IK_DIR.subVectors(targetWorld, IK_S);
  const rawD = IK_DIR.length();
  if (rawD < 1e-4) return;
  IK_DIR.divideScalar(rawD);

  const d = THREE.MathUtils.clamp(rawD, Math.abs(l1 - l2) + 0.01, (l1 + l2) * 0.992);
  const cosA = THREE.MathUtils.clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));

  // Project elbow hint perpendicular to shoulder->target axis
  IK_BEND.subVectors(elbowHintWorld, IK_S);
  IK_BEND.addScaledVector(IK_DIR, -IK_BEND.dot(IK_DIR));
  if (IK_BEND.lengthSq() < 1e-5) {
    IK_BEND.set(0, -1, 0);
  } else {
    IK_BEND.normalize();
  }

  IK_E_TARGET.copy(IK_S)
    .addScaledVector(IK_DIR, l1 * cosA)
    .addScaledVector(IK_BEND, l1 * sinA);

  // 1. Rotate upper arm so elbow moves to IK_E_TARGET
  IK_CUR.subVectors(IK_E, IK_S).normalize();
  IK_DES.subVectors(IK_E_TARGET, IK_S).normalize();
  IK_DELTA_W.setFromUnitVectors(IK_CUR, IK_DES);
  armBone.parent.getWorldQuaternion(IK_PARENT_Q);
  IK_PARENT_INV.copy(IK_PARENT_Q).invert();
  armBone.quaternion.premultiply(IK_PARENT_Q).premultiply(IK_DELTA_W).premultiply(IK_PARENT_INV).normalize();
  armBone.updateMatrixWorld(true);

  // 2. Rotate forearm so hand lands squarely on targetWorld
  foreArmBone.getWorldPosition(IK_E);
  handBone.getWorldPosition(IK_H);
  IK_CUR.subVectors(IK_H, IK_E).normalize();
  IK_DES.subVectors(targetWorld, IK_E).normalize();
  IK_DELTA_W.setFromUnitVectors(IK_CUR, IK_DES);
  foreArmBone.parent.getWorldQuaternion(IK_PARENT_Q);
  IK_PARENT_INV.copy(IK_PARENT_Q).invert();
  foreArmBone.quaternion.premultiply(IK_PARENT_Q).premultiply(IK_DELTA_W).premultiply(IK_PARENT_INV).normalize();
  foreArmBone.updateMatrixWorld(true);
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
      monkey: { id: 'monkey', rig: monkeyRig, pos: new THREE.Vector3(), yaw: 0.72, pitch: 0, currentScale: 1, hopTimer: 0 },
      penguin: { id: 'penguin', rig: penguinRig, pos: new THREE.Vector3(), yaw: 0.72, pitch: 0, currentScale: FOLLOWER_SCALE, hopTimer: 0 },
      elephant: { id: 'elephant', rig: elephantRig, pos: new THREE.Vector3(), yaw: -2.2, pitch: 0, currentScale: 0.86, hopTimer: 0 },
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
      const net = createKeeperNetRig();
      this.group.add(net.root, net.pinnedHead);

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
        net,
        pos: kCfg.startPos.clone(),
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
        dizzyTimer: 0,
        recoverTimer: 0,
        swipeTimer: 0,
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

    for (const k of this.keepers) {
      k.pos.copy(k.startPos);
      k.yaw = k.startYaw;
      k.pitch = 0;
      k.swipeTimer = 0;
      k.net.headScale = 1.0;
      k.waypointIdx = k.startWaypointIdx;
      k.idleTimer = 0;
      k.curiousTimer = 0;
      k.memory = { x: 0, z: 0, unseenFor: 0 };
      k.searchWalkTimer = 0;
      k.searchLookTimer = 0;
      k.dizzyTimer = 0;
      k.recoverTimer = 0;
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
        catcher.recoverTimer = 1.9;
        catcher.dizzyTimer = 1.6;
        this.setKeeperState(catcher, 'dizzy');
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
    k.badgeCurious.visible = next === 'curious' || next === 'search';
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
    return isSightClear(
      k.pos.x,
      k.pos.z,
      this.playerPos.x,
      this.playerPos.z,
      this.world.obstaclesCircle,
      this.world.obstaclesBox
    );
  }

  /**
   * Anchors every keeper's wooden net pole directly to their hands:
   * - During patrol/chase: carried naturally forward in their right hand (bobbing with stride).
   * - During capture & pinning: BOTH hands grip the wooden pole via 2-bone analytical IK
   *   (`RightHand` back grip + `LeftHand` front grip), aiming the pole straight into the near
   *   edge of the horizontal `pinnedHead` hoop centered 100% cleanly around the caught animal!
   */
  private updateKeeperNetTransform(k: KeeperAgent, elapsed: number, dt: number): void {
    const isPinning = this.logic.isTrapped && this.trappedByKeeper === k;
    k.rig.root.updateMatrixWorld(true);

    let targetHeadScale = 1.0;

    if (isPinning) {
      const rattleX = Math.sin(elapsed * 48) * this.trapWiggle * 0.07;
      const rattleZ = Math.cos(elapsed * 43) * this.trapWiggle * 0.07;
      const animalCenter = {
        x: this.playerPos.x + rattleX,
        y: this.playerPos.y,
        z: this.playerPos.z + rattleZ,
      };
      const geom = computePinningPoleGeometry(k.pos, k.yaw, animalCenter, this.activeAnimal);
      targetHeadScale = computeNetHeadScale(this.activeAnimal);

      // 1. Two-handed analytical IK: BOTH RightHand & LeftHand physically grip the wooden pole!
      const fwdX = Math.sin(k.yaw);
      const fwdZ = Math.cos(k.yaw);
      const rightX = -Math.cos(k.yaw);
      const rightZ = Math.sin(k.yaw);

      const rightGripV = new THREE.Vector3(geom.rightHandGrip.x, geom.rightHandGrip.y, geom.rightHandGrip.z);
      const leftGripV = new THREE.Vector3(geom.leftHandGrip.x, geom.leftHandGrip.y, geom.leftHandGrip.z);
      const rightElbowHint = new THREE.Vector3(
        k.pos.x + rightX * 0.75 - fwdX * 0.15,
        k.pos.y + 1.15,
        k.pos.z + rightZ * 0.75 - fwdZ * 0.15
      );
      const leftElbowHint = new THREE.Vector3(
        k.pos.x - rightX * 0.75 - fwdX * 0.15,
        k.pos.y + 1.15,
        k.pos.z - rightZ * 0.75 - fwdZ * 0.15
      );

      solveTwoBoneArmIK(
        k.rig.rightArmBone,
        k.rig.rightForeArmBone,
        k.rig.rightHandBone,
        rightGripV,
        rightElbowHint
      );
      solveTwoBoneArmIK(
        k.rig.leftArmBone,
        k.rig.leftForeArmBone,
        k.rig.leftHandBone,
        leftGripV,
        leftElbowHint
      );

      // 2. Run the wooden pole + brass ferrule straight from rightHandGrip -> leftHandGrip -> hoop rim!
      this.group.worldToLocal(TMP_HAND_LOCAL.copy(rightGripV));
      k.net.root.position.copy(TMP_HAND_LOCAL);

      TMP_TARGET_WORLD.set(geom.rimAttachPoint.x, geom.rimAttachPoint.y, geom.rimAttachPoint.z);
      TMP_DIR.subVectors(TMP_TARGET_WORLD, rightGripV);
      const poleDist = Math.max(0.45, TMP_DIR.length());
      TMP_DIR.divideScalar(poleDist);
      setPoleBasisQuaternion(TMP_DIR, TMP_QUAT);
      k.net.root.quaternion.copy(TMP_QUAT);

      k.net.ferrule.position.y = poleDist;
      k.net.pole.scale.y = Math.max(0.55, (poleDist + 0.28) / 1.46);
      k.net.pole.position.y = poleDist * 0.5 - 0.14;

      // 3. Center the horizontal woven hoop + dome 100% cleanly around the caught animal!
      k.net.netHead.visible = false;
      k.net.pinnedHead.visible = true;
      k.net.headScale += (targetHeadScale - k.net.headScale) * Math.min(1, dt * 16);
      k.net.pinnedHead.position.set(geom.hoopCenter.x, geom.hoopCenter.y, geom.hoopCenter.z);
      k.net.pinnedHead.scale.set(k.net.headScale, k.net.headScale * 0.92, k.net.headScale);
      k.net.pinnedHead.rotation.set(
        Math.sin(elapsed * 42) * this.trapWiggle * 0.08,
        0,
        Math.cos(elapsed * 37) * this.trapWiggle * 0.08
      );
    } else {
      // Carry mode: pole gripped in RightHand, angled naturally forward (never floating!)
      if (k.rig.rightHandBone) {
        k.rig.rightHandBone.getWorldPosition(TMP_HAND_WORLD);
      } else {
        TMP_HAND_WORLD.set(
          k.pos.x + Math.cos(k.yaw) * 0.36,
          k.pos.y + 1.12,
          k.pos.z - Math.sin(k.yaw) * 0.36
        );
      }
      this.group.worldToLocal(TMP_HAND_LOCAL.copy(TMP_HAND_WORLD));
      k.net.root.position.copy(TMP_HAND_LOCAL);

      const fwdX = Math.sin(k.yaw);
      const fwdZ = Math.cos(k.yaw);
      const carryPitchY = k.state === 'chase' ? 0.42 : k.state === 'dizzy' ? 0.95 : 0.58;
      const carryBob = k.state === 'chase' ? Math.sin(elapsed * 12) * 0.12 : Math.sin(elapsed * 4) * 0.04;
      TMP_DIR.set(fwdX * 0.85, carryPitchY + carryBob, fwdZ * 0.85).normalize();
      setPoleBasisQuaternion(TMP_DIR, TMP_QUAT);
      k.net.root.quaternion.slerp(TMP_QUAT, Math.min(1, dt * 12));

      k.net.ferrule.position.y += (1.18 - k.net.ferrule.position.y) * Math.min(1, dt * 12);
      k.net.netHead.position.y = k.net.ferrule.position.y + 0.02;
      k.net.pole.scale.y += (1.0 - k.net.pole.scale.y) * Math.min(1, dt * 12);
      k.net.pole.position.y += (0.45 - k.net.pole.position.y) * Math.min(1, dt * 12);

      k.net.pinnedHead.visible = false;
      k.net.netHead.visible = true;
      k.net.headScale += (1.0 - k.net.headScale) * Math.min(1, dt * 14);
      k.net.netHead.scale.set(k.net.headScale, k.net.headScale * 0.94, k.net.headScale);
    }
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
      m.rig.root.scale.setScalar(m.currentScale);

      if (id === this.activeAnimal && this.invulnTimer > 0) {
        m.rig.root.visible = Math.floor(this.invulnTimer * 12) % 2 === 0;
      } else {
        m.rig.root.visible = true;
      }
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
      this.updateKeeperNetTransform(k, elapsed, dt);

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

    if (!this.won && !this.logic.isTrapped) {
      let targetVx = 0;
      let targetVz = 0;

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
            k.dizzyTimer = 3.5;
            this.setKeeperState(k, 'dizzy');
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

          const cur = leader.rig.currentClip;
          if (!cur || cur === 'Idle' || cur === 'Walk' || cur === 'Run') {
            leader.rig.playClip(clamped > 0.72 ? 'Run' : 'Walk', 0.14);
          } else {
            const act = leader.rig.actions[cur];
            if (!act || !act.isRunning()) {
              leader.rig.playClip(clamped > 0.72 ? 'Run' : 'Walk', 0.14);
            }
          }
        } else {
          const act = leader.rig.actions[leader.rig.currentClip];
          if (leader.rig.currentClip !== 'Action' || !act || !act.isRunning()) {
            leader.rig.playClip('Idle', 0.18);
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

      leader.pos.copy(this.playerPos);
      leader.yaw = this.playerYaw;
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

      const target = this.sampleTrailAtDistance(accumSlotDist);
      const dx = target.x - fm.pos.x;
      const dz = target.z - fm.pos.z;
      const dist = Math.hypot(dx, dz);

      if (dist > 0.10) {
        const followSpd = THREE.MathUtils.clamp(dist * 5.0, 1.4, stats.speed * 1.12);
        const step = Math.min(dist, followSpd * safeDt);
        fm.pos.x += (dx / dist) * step;
        fm.pos.z += (dz / dist) * step;
        fm.yaw = lerpAngle(fm.yaw, Math.atan2(dx, dz), safeDt * 10);
        fm.rig.playClip(dist > 1.15 ? 'Run' : 'Walk', 0.16);
      } else {
        fm.rig.playClip('Idle', 0.18);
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
        if (k.state !== 'dizzy' && Math.hypot(k.pos.x - peel.x, k.pos.z - peel.z) < 0.96) {
          peel.used = true;
          k.dizzyTimer = 3.2;
          this.setKeeperState(k, 'dizzy');
          this.spawnBurst(k.pos.x, k.pos.y + 1.8, k.pos.z, 0xffe066, 14);
          this.triggerExhibitCheer(2.6);
          this.cb.onKeeperSlipped();
          break;
        }
      }
    }

    // --- 6. Update Both Zookeepers ---
    for (const k of this.keepers) {
      k.swipeTimer = Math.max(0, k.swipeTimer - safeDt);
      this.updateKeeperAI(k, safeDt);
    }

    // Tick animation mixers FIRST, then sync transforms + bone-tracked net poles!
    this.members.monkey.rig.mixer.update(safeDt);
    this.members.penguin.rig.mixer.update(safeDt);
    this.members.elephant.rig.mixer.update(safeDt);
    for (const k of this.keepers) k.rig.mixer.update(safeDt);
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
      // Stand cleanly outside the dynamically resized hoop rim so both hands hold the pole at a natural angle
      const hoopR = 0.28 * computeNetHeadScale(this.activeAnimal);
      const idealDist = hoopR + 1.05;
      if (dist > 0.05 && Math.abs(dist - idealDist) > 0.08) {
        const moveAmt = THREE.MathUtils.clamp(dist - idealDist, -2.4 * dt, 2.4 * dt);
        k.pos.x += (dx / dist) * moveAmt;
        k.pos.z += (dz / dist) * moveAmt;
      }
      k.rig.playClip('Idle', 0.16);
      return;
    }

    if (k.recoverTimer > 0) {
      k.recoverTimer = Math.max(0, k.recoverTimer - dt);
      if (k.state === 'dizzy') {
        k.yaw += dt * 4.5;
        if (k.recoverTimer <= 0) {
          this.setKeeperState(k, 'patrol');
        }
      } else if (k.recoverTimer < 0.85) {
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

      // Natural net-pole reach catch!
      const catchDist = 1.45 + ANIMAL_ROSTER[this.activeAnimal].radius * 0.45;
      if (inTheOpen && dist < catchDist && this.invulnTimer <= 0 && this.slideTimer <= 0 && this.chargeTimer <= 0) {
        this.logic.startTrap();
        this.trappedByKeeper = k;
        this.trapWiggle = 1.0;
        this.velX = 0;
        this.velZ = 0;
        k.swipeTimer = 0.24;
        k.rig.playClip('Action', 0.08, true);
        this.spawnBurst(this.playerPos.x, this.playerPos.y + 0.8, this.playerPos.z, 0xffffff, 12);
        this.cb.onTrappedChange(true, 0, this.logic.trapTarget);
      }
    }

    this.resolveCollisions(k.pos, 0.55, false, false);
    const kSlope = this.world.getGroundSlope(k.pos.x, k.pos.z, Math.sin(k.yaw), Math.cos(k.yaw));
    const kTargetPitch = THREE.MathUtils.clamp(Math.atan(kSlope), -0.32, 0.32);
    k.pitch += (kTargetPitch - k.pitch) * Math.min(1, dt * 10);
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
      this.updateKeeperNetTransform(k, 0, 1);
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
      k.rig.mixer.update(dt);
      this.updateKeeperNetTransform(k, 0, dt);
    }
    for (const ex of this.exhibits) ex.rig.mixer.update(dt);
  }
}
