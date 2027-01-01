import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Hideout } from '../game/Hiding';
import type { ObstacleBox, ObstacleCircle } from '../types';
import {
  createCourtyardTerrainMaterial,
  createFountainWaterMaterial,
  createStylizedWaterMaterial,
  createWaterStreamMaterial,
} from './Shaders';

export interface CourtyardWorld {
  group: THREE.Group;
  obstaclesCircle: ObstacleCircle[];
  obstaclesBox: ObstacleBox[];
  /** Bushes; the ones with doors can be hidden in. */
  hideouts: Hideout[];
  /** Shakes a bush: 1 is a good shake. */
  rustle: (bush: Hideout, amount: number) => void;
  keyMesh: THREE.Group;
  keyPos: THREE.Vector3;
  rescuePadPos: THREE.Vector3;
  rescueTriggerPos: THREE.Vector3;
  rescueRingMesh: THREE.Mesh;
  exitGatePos: THREE.Vector3;
  bananaPeelTemplate: THREE.Object3D | null;
  getGroundHeight: (x: number, z: number) => number;
  getGroundSlope: (x: number, z: number, dirX: number, dirZ: number) => number;
  isOnBridge: (x: number, z: number) => boolean;
  isInPond: (x: number, z: number) => boolean;
  constrainToWalkable: (pos: THREE.Vector3, radius: number, allowPond: boolean, allowExitGate: boolean) => void;
  setGateOpen: (open: boolean) => void;
  setRescueGateOpen: (open: boolean) => void;
  setReducedMotion: (reduced: boolean) => void;
  update: (dt: number, elapsed: number) => void;
}

// Unified Bridge + Pond geometry (single source of truth so footings sit solidly on BOTH dry banks!)
const BRIDGE_CENTER = new THREE.Vector3(6.8, 0.0, 5.4);
const BRIDGE_YAW = -0.35; // radians around Y (Three.js right-handed rotation)
const BRIDGE_SCALE_X = 1.42; // 4.95m * 1.42 = 7.03m full bank-to-bank span!
const BRIDGE_SCALE_Y = 0.92;
const BRIDGE_SCALE_Z = 0.98;
const BRIDGE_HALF_LEN = 2.48 * BRIDGE_SCALE_X; // 3.52m half-span
const BRIDGE_HALF_WID = 1.02 * BRIDGE_SCALE_Z; // 1.00m walkable inner deck half-width

const POND_CENTER = new THREE.Vector2(6.8, 5.4);
const POND_RX = 3.15; // 6.30m wide — bridge's 7.03m span cleanly clears both banks!
const POND_RZ = 2.45;

// Matches boardwalk_exhibit.glb exact Blender->Three.js footprint!
const BOARDWALK = {
  minX: -9.6,
  maxX: -5.8,
  minZ: -7.6,
  maxZ: 3.4,
  y: 0.42,
  stairMinZ: -1.8,
  stairMaxZ: 0.6,
  stairEndX: -4.75,
};

function loadRepeatTexture(loader: THREE.TextureLoader, path: string, isColor = true): THREE.Texture {
  const tex = loader.load(path);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Paint a crisp RGBA splat mask covering [-22, 22] in X and Z:
 * - R: cobblestone plaza + winding avenues (matches exact walkable paths & stone curbs!)
 * - G: warm sandy exhibit paddock (northwest behind stone-and-glass viewing wall)
 * - B: dark earth edge around recessed pond basin (southeast)
 */
function buildTerrainSplatTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgb(0, 0, 0)';
  ctx.fillRect(0, 0, size, size);

  const worldSize = 44; // -22..+22
  const toPx = (w: number) => ((w + worldSize * 0.5) / worldSize) * size;
  const scalePx = (len: number) => (len / worldSize) * size;

  ctx.save();
  ctx.filter = 'blur(4px)';

  // Green channel: NW sandy exhibit paddock behind glass viewing wall
  ctx.fillStyle = 'rgb(0, 255, 0)';
  ctx.beginPath();
  ctx.roundRect(toPx(-16.2), toPx(-7.6), scalePx(6.6), scalePx(11.0), scalePx(0.8));
  ctx.fill();

  // Red channel: circular fountain plaza + winding cobblestone avenues
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = 'rgb(255, 0, 0)';
  ctx.strokeStyle = 'rgb(255, 0, 0)';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Central circular fountain plaza (r = 5.45m)
  ctx.beginPath();
  ctx.arc(toPx(0), toPx(0), scalePx(5.45), 0, Math.PI * 2);
  ctx.fill();

  // NE Exit Gate cobblestone path: (1.5, -4.2) -> (3.2, -9.6) -> beyond gate
  ctx.lineWidth = scalePx(3.4);
  ctx.beginPath();
  ctx.moveTo(toPx(1.5), toPx(-4.2));
  ctx.lineTo(toPx(3.2), toPx(-14.5));
  ctx.stroke();

  // SW Entry cobblestone path: (-2.8, 3.2) -> (-7.8, 8.2)
  ctx.lineWidth = scalePx(3.1);
  ctx.beginPath();
  ctx.moveTo(toPx(-2.8), toPx(3.2));
  ctx.lineTo(toPx(-8.6), toPx(9.0));
  ctx.stroke();

  // SE Arched Bridge cobblestone approach: (3.2, 2.6) -> (4.6, 4.9) & east landing (8.6, 6.4) -> (11.2, 7.6)
  ctx.lineWidth = scalePx(2.5);
  ctx.beginPath();
  ctx.moveTo(toPx(3.0), toPx(2.4));
  ctx.lineTo(toPx(4.8), toPx(5.0));
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(toPx(8.5), toPx(6.4));
  ctx.lineTo(toPx(11.4), toPx(7.7));
  ctx.stroke();

  // Blue channel: recessed pond shoreline under pond_basin.glb
  ctx.fillStyle = 'rgb(0, 0, 255)';
  ctx.beginPath();
  ctx.ellipse(toPx(POND_CENTER.x), toPx(POND_CENTER.y), scalePx(POND_RX * 1.05), scalePx(POND_RZ * 1.05), 0.0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Create a concentric circular cobblestone ring around the central fountain using polar UVs,
 * matching the curved radial stonework in option-c-zoo-ref.jpg!
 */
function createConcentricPlazaMesh(cobbleTex: THREE.Texture, cobbleNorm: THREE.Texture): THREE.Mesh {
  const innerR = 2.05;
  const outerR = 5.56;
  const radialSegs = 6;
  const thetaSegs = 64;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let ri = 0; ri <= radialSegs; ri++) {
    const t = ri / radialSegs;
    const r = innerR + (outerR - innerR) * t;
    for (let ti = 0; ti <= thetaSegs; ti++) {
      const a = (ti / thetaSegs) * Math.PI * 2;
      positions.push(Math.cos(a) * r, 0.014, Math.sin(a) * r);
      normals.push(0, 1, 0);
      // Concentric cobblestone rings: circumference ~ 23m -> ~10 repeats around, ~2.2 radial
      uvs.push((ti / thetaSegs) * 10.0, t * 2.2);
    }
  }

  const stride = thetaSegs + 1;
  for (let ri = 0; ri < radialSegs; ri++) {
    for (let ti = 0; ti < thetaSegs; ti++) {
      const a = ri * stride + ti;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, d, b, d, c, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);

  const mat = new THREE.MeshStandardMaterial({
    map: cobbleTex,
    normalMap: cobbleNorm,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.86,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Place continuous segmented beveled stone curbing along a straight walkway segment on BOTH sides.
 */
function addPathCurbSide(
  group: THREE.Group,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  halfWidth: number,
  side: -1 | 1,
  curbGeo: THREE.BufferGeometry,
  curbMat: THREE.Material
): void {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const len = Math.hypot(dx, dz);
  if (len < 0.3) return;
  const ux = dx / len;
  const uz = dz / len;
  const nx = -uz * side;
  const nz = ux * side;
  const yaw = Math.atan2(dx, dz);

  const segLen = 0.88;
  const count = Math.max(2, Math.floor(len / segLen));
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const px = x0 + dx * t + nx * halfWidth;
    const pz = z0 + dz * t + nz * halfWidth;
    // Skip curb blocks that fall inside the circular central plaza!
    if (Math.hypot(px, pz) < 5.38) continue;
    const stone = new THREE.Mesh(curbGeo, curbMat);
    stone.position.set(px, 0.065, pz);
    stone.rotation.y = yaw;
    stone.castShadow = true;
    stone.receiveShadow = true;
    group.add(stone);
  }
}

function enableShadows(obj: THREE.Object3D, cast = true, receive = true): void {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      mesh.castShadow = cast;
      mesh.receiveShadow = receive;
    }
  });
}

// --- Walkable Region Primitives (keeps players cleanly ON the cobblestone pathways, boardwalk & bridge!) ---
interface WalkCapsule {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  r: number;
}
interface WalkRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function closestPointOnCapsule(px: number, pz: number, cap: WalkCapsule): { x: number; z: number; inside: boolean; distSq: number } {
  const dx = cap.bx - cap.ax;
  const dz = cap.bz - cap.az;
  const lenSq = dx * dx + dz * dz;
  const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((px - cap.ax) * dx + (pz - cap.az) * dz) / lenSq)) : 0;
  const sx = cap.ax + dx * t;
  const sz = cap.az + dz * t;
  const vx = px - sx;
  const vz = pz - sz;
  const d = Math.hypot(vx, vz);
  if (d <= cap.r) {
    return { x: px, z: pz, inside: true, distSq: 0 };
  }
  const cx = sx + (vx / d) * cap.r;
  const cz = sz + (vz / d) * cap.r;
  const od = d - cap.r;
  return { x: cx, z: cz, inside: false, distSq: od * od };
}

function closestPointOnRect(px: number, pz: number, rect: WalkRect): { x: number; z: number; inside: boolean; distSq: number } {
  const cx = Math.max(rect.minX, Math.min(rect.maxX, px));
  const cz = Math.max(rect.minZ, Math.min(rect.maxZ, pz));
  const dx = px - cx;
  const dz = pz - cz;
  const d2 = dx * dx + dz * dz;
  return { x: cx, z: cz, inside: d2 <= 1e-8, distSq: d2 };
}

export async function buildCourtyardWorld(
  gltfLoader: GLTFLoader,
  texLoader: THREE.TextureLoader
): Promise<CourtyardWorld> {
  const group = new THREE.Group();
  const obstaclesCircle: ObstacleCircle[] = [];
  const obstaclesBox: ObstacleBox[] = [];
  const waterUniformsList: { uTime: { value: number }; uMotionScale: { value: number } }[] = [];

  // 1. Load our 3D-relief Option C painterly Albedo + Tangent Normal maps
  const grassTex = loadRepeatTexture(texLoader, './textures/grass.png', true);
  const cobbleTex = loadRepeatTexture(texLoader, './textures/cobblestone.png', true);
  const cobbleNorm = loadRepeatTexture(texLoader, './textures/cobblestone_normal.png', false);
  const sandTex = loadRepeatTexture(texLoader, './textures/sand_paddock.png', true);
  const brickTex = loadRepeatTexture(texLoader, './textures/brick_wall.png', true);
  const brickNorm = loadRepeatTexture(texLoader, './textures/brick_wall_normal.png', false);
  const stoneNorm = loadRepeatTexture(texLoader, './textures/stone_blocks_normal.png', false);

  // 2. Splat-blended Option C terrain ground plane (44m x 44m) with deep recess under sunken pond_basin.glb
  const splatTex = buildTerrainSplatTexture();
  const terrainMat = createCourtyardTerrainMaterial(grassTex, cobbleTex, sandTex, splatTex);
  const terrainGeo = new THREE.PlaneGeometry(44, 44, 64, 64);
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    const dx = (vx - POND_CENTER.x) / (POND_RX * 1.04);
    const dz = (vz - POND_CENTER.y) / (POND_RZ * 1.04);
    const d2 = dx * dx + dz * dz;
    if (d2 < 1.05) {
      const dip = Math.max(0, 1.0 - d2 / 1.05);
      posAttr.setY(i, -0.82 * dip);
    }
  }
  terrainGeo.computeVertexNormals();
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // 3. Concentric Circular Fountain Cobblestones (matching option-c-zoo-ref.jpg!)
  group.add(createConcentricPlazaMesh(cobbleTex, cobbleNorm));

  // 4. Continuous Raised Beveled Cream-Stone Curbing around plaza AND along BOTH sides of all 3 walkways!
  const curbMat = new THREE.MeshStandardMaterial({
    color: 0xddd2bc,
    normalMap: stoneNorm,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughness: 0.82,
  });
  const plazaCurbGeo = new THREE.BoxGeometry(0.38, 0.16, 0.86);
  const pathCurbGeo = new THREE.BoxGeometry(0.32, 0.15, 0.84);

  const curbCount = 40;
  const curbRadius = 5.56;
  for (let i = 0; i < curbCount; i++) {
    const ang = (i / curbCount) * Math.PI * 2;
    const cx = Math.cos(ang) * curbRadius;
    const cz = Math.sin(ang) * curbRadius;
    // Leave clean walkable openings at the 4 connections: NE gate path, SW entry path, SE bridge path, NW boardwalk stairs
    const nearExitPath = cx > 0.1 && cx < 3.6 && cz < -4.0;
    const nearSwPath = cx < -1.9 && cz > 2.4;
    const nearBridgePath = cx > 2.3 && cz > 1.3 && cz < 4.7;
    const nearBoardwalkStairs = cx < -4.6 && cz > -2.0 && cz < 0.8;
    if (nearExitPath || nearSwPath || nearBridgePath || nearBoardwalkStairs) continue;

    const stone = new THREE.Mesh(plazaCurbGeo, curbMat);
    stone.position.set(cx, 0.065, cz);
    stone.rotation.y = -ang;
    stone.castShadow = true;
    stone.receiveShadow = true;
    group.add(stone);
  }

  // Straight walkway curbs framing NE gate avenue, SW entry walkway, and SE bridge approach
  addPathCurbSide(group, 1.5, -4.2, 3.2, -9.4, 1.82, -1, pathCurbGeo, curbMat);
  addPathCurbSide(group, 1.5, -4.2, 3.2, -9.4, 1.82, 1, pathCurbGeo, curbMat);
  addPathCurbSide(group, -2.8, 3.2, -8.2, 8.6, 1.68, -1, pathCurbGeo, curbMat);
  addPathCurbSide(group, -2.8, 3.2, -8.2, 8.6, 1.68, 1, pathCurbGeo, curbMat);
  addPathCurbSide(group, 3.0, 2.4, 4.7, 4.8, 1.32, -1, pathCurbGeo, curbMat);
  addPathCurbSide(group, 3.0, 2.4, 4.7, 4.8, 1.32, 1, pathCurbGeo, curbMat);

  // 5. Load all 16 sculpted Blender Option C courtyard & foliage GLBs in parallel!
  const ASSET_VER = 'v2';
  const loadModel = async (file: string): Promise<THREE.Object3D> => {
    const gltf = await gltfLoader.loadAsync(`./models/courtyard/${file}?v=${ASSET_VER}`);
    enableShadows(gltf.scene, true, true);
    return gltf.scene;
  };

  const [
    fountainModel,
    bridgeModel,
    pillarModel,
    gateLeafModel,
    benchModel,
    lampModel,
    barrelModel,
    hayFeederModel,
    goldenKeyModel,
    bananaPeelModel,
    treeOakModel,
    bushRoundModel,
    bushFloweringModel,
    flowerBedModel,
    boardwalkExhibitModel,
    pondBasinModel,
    pondRocksModel,
  ] = await Promise.all([
    loadModel('fountain.glb'),
    loadModel('bridge.glb'),
    loadModel('gate_pillar.glb'),
    loadModel('gate_leaf.glb'),
    loadModel('bench.glb'),
    loadModel('lamp.glb'),
    loadModel('flower_barrel.glb'),
    loadModel('hay_feeder.glb'),
    loadModel('golden_key.glb'),
    loadModel('banana_peel.glb'),
    loadModel('tree_oak.glb'),
    loadModel('bush_round.glb'),
    loadModel('bush_flowering.glb'),
    loadModel('flower_bed.glb'),
    loadModel('boardwalk_exhibit.glb'),
    loadModel('pond_basin.glb'),
    loadModel('pond_rocks.glb'),
  ]);

  // --- Central Carved Dry Stone Fountain + Precision-Fitted Three.js Animated Water ---
  fountainModel.position.set(0, 0, 0);
  group.add(fountainModel);
  obstaclesCircle.push({ x: 0, z: 0, r: 2.30, blocksSight: true });

  // Lower basin water (Blender-measured inner stone wall r≈1.75m, rim y=0.78m, floor y=0.28m)
  const lowerBasinWater = createFountainWaterMaterial({ splashRadiusNorm: 0.74, opacity: 0.84 });
  waterUniformsList.push(lowerBasinWater.uniforms);
  const lowerWaterMesh = new THREE.Mesh(new THREE.CircleGeometry(1.78, 48), lowerBasinWater.material);
  lowerWaterMesh.rotation.x = -Math.PI / 2;
  lowerWaterMesh.position.set(0, 0.60, 0);
  lowerWaterMesh.renderOrder = 3;
  group.add(lowerWaterMesh);

  // Upper stone dish water (Blender-measured inner dish wall r≈0.86m, rim y=2.56m, floor y=2.05m)
  const upperBasinWater = createFountainWaterMaterial({ splashRadiusNorm: 0.62, opacity: 0.86 });
  waterUniformsList.push(upperBasinWater.uniforms);
  const upperWaterMesh = new THREE.Mesh(new THREE.CircleGeometry(0.87, 36), upperBasinWater.material);
  upperWaterMesh.rotation.x = -Math.PI / 2;
  upperWaterMesh.position.set(0, 2.41, 0);
  upperWaterMesh.renderOrder = 3;
  group.add(upperWaterMesh);

  // Flowing parabolic water streams (scrolling aqua + foam shader)
  const streamShader = createWaterStreamMaterial();
  waterUniformsList.push(streamShader.uniforms);

  // 4 gentle arcs from top lotus finial (y≈3.08) into upper stone dish (r=0.54, y=2.39)
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(ca * 0.14, 3.06, sa * 0.14),
      new THREE.Vector3(ca * 0.36, 3.24, sa * 0.36),
      new THREE.Vector3(ca * 0.54, 2.38, sa * 0.54)
    );
    const arcMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 0.026, 8, false), streamShader.material);
    arcMesh.renderOrder = 4;
    group.add(arcMesh);
  }

  // 6 gentle spillover arcs from upper rim (r=0.96, y=2.48) into lower basin splash ring (r=1.32, y=0.58)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(ca * 0.94, 2.47, sa * 0.94),
      new THREE.Vector3(ca * 1.24, 2.12, sa * 1.24),
      new THREE.Vector3(ca * 1.32, 0.58, sa * 1.32)
    );
    const arcMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 22, 0.032, 8, false), streamShader.material);
    arcMesh.renderOrder = 4;
    group.add(arcMesh);
  }

  // --- Sunken Rocky Pond Basin + Shimmering Water + Full-Span Arched Bridge + Sculpted Pond Rocks ---
  pondBasinModel.position.set(POND_CENTER.x, 0.0, POND_CENTER.y);
  pondBasinModel.scale.set(0.75, 1.0, 0.78);
  group.add(pondBasinModel);

  const pondWater = createStylizedWaterMaterial({
    shallowHex: '#67c8c8',
    deepHex: '#236e82',
    opacity: 0.86,
    rippleStrength: 0.022,
  });
  waterUniformsList.push(pondWater.uniforms);

  const pondGeo = new THREE.CircleGeometry(1, 44);
  pondGeo.scale(POND_RX * 0.96, POND_RZ * 0.96, 1);
  const pondMesh = new THREE.Mesh(pondGeo, pondWater.material);
  pondMesh.rotation.x = -Math.PI / 2;
  pondMesh.position.set(POND_CENTER.x, -0.10, POND_CENTER.y);
  group.add(pondMesh);

  // Full bank-to-bank arched wooden bridge (7.03m span cleanly anchors BOTH stone footings on dry ground!)
  bridgeModel.position.copy(BRIDGE_CENTER);
  bridgeModel.rotation.y = BRIDGE_YAW;
  bridgeModel.scale.set(BRIDGE_SCALE_X, BRIDGE_SCALE_Y, BRIDGE_SCALE_Z);
  group.add(bridgeModel);

  const lilyMat = new THREE.MeshStandardMaterial({ color: 0x6ba644, roughness: 0.72 });
  const lilyPositions: [number, number, number][] = [
    [5.1, 4.1, 0.38],
    [4.6, 5.7, 0.32],
    [8.2, 4.0, 0.42],
    [8.7, 4.9, 0.34],
    [6.0, 7.0, 0.38],
    [7.4, 7.1, 0.34],
  ];
  const lilyMeshes: THREE.Mesh[] = [];
  lilyPositions.forEach(([lx, lz, lr], idx) => {
    const padGeo = new THREE.CylinderGeometry(lr, lr * 0.96, 0.04, 16, 1, false, 0, Math.PI * 1.85);
    const pad = new THREE.Mesh(padGeo, lilyMat);
    pad.position.set(lx, -0.075, lz);
    pad.rotation.y = idx * 1.4;
    pad.receiveShadow = true;
    group.add(pad);
    lilyMeshes.push(pad);
  });

  // Sculpted Meshy T3 Pond Rocks & Cattails clusters nestled along the banks
  const rockSpots: [number, number, number, number][] = [
    [4.2, 6.7, 0.95, 0.6],
    [8.8, 3.2, 1.05, 2.4],
    [9.4, 7.2, 0.92, 4.1],
    [5.8, 7.9, 0.88, 1.3],
  ];
  rockSpots.forEach(([rx, rz, sc, rotY]) => {
    const r = pondRocksModel.clone();
    r.position.set(rx, -0.04, rz);
    r.rotation.y = rotY;
    r.scale.setScalar(sc);
    group.add(r);
  });

  // --- Sculpted NW Elevated Wooden Boardwalk + Slatted Railings + Stairs + Beveled Stone Exhibit Walls ---
  boardwalkExhibitModel.position.set(0, 0, 0);
  group.add(boardwalkExhibitModel);

  // Crystal-clear framed glass panels inside the 4 stone-pillared viewing bays (X = -9.82, Z = -7.6..+3.4)
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xdff5ff,
    roughness: 0.10,
    metalness: 0.0,
    transmission: 0.55,
    transparent: true,
    opacity: 0.46,
  });
  const bayLen = (BOARDWALK.maxZ - BOARDWALK.minZ) / 4;
  for (let i = 0; i < 4; i++) {
    const gz = BOARDWALK.minZ + (i + 0.5) * bayLen;
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.62, bayLen - 0.54), glassMat);
    glass.position.set(-9.82, 1.25, gz);
    group.add(glass);
  }

  // Exhibit paddock wooden hay feeder
  hayFeederModel.position.set(-12.6, 0, -2.2);
  hayFeederModel.rotation.y = 0.25;
  group.add(hayFeederModel);

  // --- Northeast Wrought-Iron Exit Gate & 3D-Relief Terracotta Brick-and-Iron Perimeter Wall ---
  const exitGatePos = new THREE.Vector3(3.2, 0, -9.6);
  const brickWallMat = new THREE.MeshStandardMaterial({
    map: brickTex.clone(),
    normalMap: brickNorm.clone(),
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughness: 0.84,
  });
  brickWallMat.map!.repeat.set(4, 1);
  brickWallMat.normalMap!.repeat.set(4, 1);
  brickWallMat.map!.needsUpdate = true;
  brickWallMat.normalMap!.needsUpdate = true;

  const copingMat = new THREE.MeshStandardMaterial({ color: 0xe4d9c4, roughness: 0.78 });
  const ironFenceMat = new THREE.MeshStandardMaterial({ color: 0x32373e, roughness: 0.42, metalness: 0.68 });

  const leftPillar = pillarModel.clone();
  leftPillar.position.set(1.25, 0, -9.6);
  group.add(leftPillar);
  const rightPillar = pillarModel.clone();
  rightPillar.position.set(5.15, 0, -9.6);
  group.add(rightPillar);

  const leftGatePivot = new THREE.Group();
  leftGatePivot.position.set(1.48, 0, -9.6);
  leftGatePivot.add(gateLeafModel.clone());
  group.add(leftGatePivot);

  const rightGatePivot = new THREE.Group();
  rightGatePivot.position.set(4.92, 0, -9.6);
  const rightLeaf = gateLeafModel.clone();
  rightLeaf.scale.x = -1;
  rightGatePivot.add(rightLeaf);
  group.add(rightGatePivot);

  const addBrickFenceSegment = (x0: number, x1: number, z: number) => {
    const len = Math.abs(x1 - x0);
    const midX = (x0 + x1) * 0.5;
    const brickBase = new THREE.Mesh(new THREE.BoxGeometry(len, 0.94, 0.60), brickWallMat);
    brickBase.position.set(midX, 0.47, z);
    brickBase.castShadow = true;
    brickBase.receiveShadow = true;
    group.add(brickBase);

    const coping = new THREE.Mesh(new THREE.BoxGeometry(len + 0.12, 0.15, 0.74), copingMat);
    coping.position.set(midX, 0.98, z);
    coping.castShadow = true;
    group.add(coping);

    const topBar = new THREE.Mesh(new THREE.BoxGeometry(len, 0.065, 0.065), ironFenceMat);
    topBar.position.set(midX, 1.92, z);
    group.add(topBar);
    const midBar = new THREE.Mesh(new THREE.BoxGeometry(len, 0.045, 0.045), ironFenceMat);
    midBar.position.set(midX, 1.24, z);
    group.add(midBar);
    const picketN = Math.max(4, Math.floor(len / 0.34));
    for (let i = 0; i < picketN; i++) {
      const px = x0 + ((i + 0.5) / picketN) * (x1 - x0);
      const pk = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.02, 6), ironFenceMat);
      pk.position.set(px, 1.50, z);
      group.add(pk);
      const spear = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.11, 4), ironFenceMat);
      spear.position.set(px, 2.02, z);
      group.add(spear);
    }
    obstaclesBox.push({ minX: Math.min(x0, x1) - 0.3, maxX: Math.max(x0, x1) + 0.3, minZ: z - 0.45, maxZ: z + 0.45, blocksSight: true });
  };

  addBrickFenceSegment(-10.2, 1.0, -9.6);
  addBrickFenceSegment(5.4, 13.5, -9.6);

  for (const px of [-4.6, -10.0, 10.6]) {
    const p = pillarModel.clone();
    p.position.set(px, 0, -9.6);
    p.scale.set(0.88, 0.88, 0.88);
    group.add(p);
  }

  // --- Park Benches, Victorian Lamps, Flower Barrels & Stone-Edged Flowerbeds ---
  const placeProp = (template: THREE.Object3D, x: number, z: number, rotY: number, scale = 1.0, obsR = 0): THREE.Object3D => {
    const inst = template.clone();
    inst.position.set(x, 0, z);
    inst.rotation.y = rotY;
    inst.scale.setScalar(scale);
    group.add(inst);
    if (obsR > 0) {
      obstaclesCircle.push({ x, z, r: obsR, blocksSight: false });
    }
    return inst;
  };

  // Benches tucked cleanly beside the curbs (never blocking walkable paths!)
  placeProp(benchModel, -1.6, -7.8, 0.08, 1.02, 0.65);
  placeProp(benchModel, 7.6, -7.8, -0.08, 1.02, 0.65);
  placeProp(benchModel, -6.4, 5.1, 0.78, 1.02, 0.65);

  // Raised stone-edged flowerbeds tucked along the brick wall (straight out of option-c-zoo-ref.jpg!)
  placeProp(flowerBedModel, -6.8, -8.5, 0.0, 1.0, 0);
  placeProp(flowerBedModel, 8.8, -8.5, 0.0, 0.92, 0);

  // Glowing Victorian streetlamps
  const lampPositions: [number, number][] = [
    [-4.6, -4.4],
    [-4.6, 3.4],
    [6.4, -7.8],
    [1.8, 6.2],
  ];
  lampPositions.forEach(([lx, lz]) => {
    placeProp(lampModel, lx, lz, 0, 0.98, 0.32);
    const glowHalo = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xffe296, transparent: true, opacity: 0.28 })
    );
    glowHalo.position.set(lx, 2.72, lz);
    group.add(glowHalo);
  });

  // Flower barrels flanking the exit gate & benches
  placeProp(barrelModel, 0.45, -8.4, 0.3, 1.05, 0.38);
  placeProp(barrelModel, 5.95, -8.4, 1.2, 1.05, 0.38);
  placeProp(barrelModel, -6.1, 4.2, 0.8, 1.02, 0.38);
  placeProp(barrelModel, 5.1, -2.8, 2.1, 1.02, 0.38);

  // --- Sculpted Leafy Storybook Oak Trees (Blender Cycles AO baked, ZERO bare spheres!) ---
  const treeSpots: [number, number, number, number][] = [
    [-12.8, -9.2, 1.18, 0.4],
    [-14.6, -1.6, 1.14, 1.7],
    [-14.4, 4.8, 1.12, 2.9],
    [-8.4, -12.4, 1.16, 4.1],
    [14.8, 10.2, 1.20, 0.8],
    [14.2, 2.2, 1.14, 2.2],
    [12.0, -6.2, 1.18, 3.5],
    [8.2, -12.6, 1.15, 5.1],
    [-2.4, -12.6, 1.12, 1.2],
  ];
  treeSpots.forEach(([tx, tz, ts, rotY]) => {
    const t = treeOakModel.clone();
    t.position.set(tx, 0, tz);
    t.rotation.y = rotY;
    t.scale.setScalar(ts);
    group.add(t);
    if (Math.abs(tx) < 12.2 && Math.abs(tz) < 11.0) {
      obstaclesCircle.push({ x: tx, z: tz, r: 0.58 * ts, blocksSight: true });
    }
  });

  // --- Sculpted Multi-Rosette Leafy Bushes & Flowering Shrubs framing curbs & pond banks ---
  // The first six touch a path, so animals can hide in them. The rest are scenery.
  const shrubSpots: [number, number, number, boolean, number][] = [
    [-3.78, 7.02, 1.02, true, 0.5],
    [-7.3, 5.1, 0.98, true, 4.9],
    [0.72, 5.8, 1.06, true, 3.1],
    [5.8, -0.6, 1.04, true, 0.9],
    [4.3, -3.9, 0.95, false, 0.4],
    [-2.85, -5.05, 0.96, true, 1.2],
    [-1.4, 6.9, 0.96, false, 1.8],
    [2.7, 6.5, 0.94, false, 4.4],
    [9.4, -1.0, 1.12, false, 2.3],
    [9.2, -4.2, 1.00, true, 3.8],
    [-8.6, -8.3, 1.04, false, 2.6],
    [10.4, 3.4, 1.08, true, 2.1],
  ];
  const hideouts: Hideout[] = [];
  const shrubs: { mesh: THREE.Object3D; size: number; shake: number }[] = [];
  shrubSpots.forEach(([sx, sz, sc, fl, rotY]) => {
    const s = (fl ? bushFloweringModel : bushRoundModel).clone();
    s.position.set(sx, 0, sz);
    s.rotation.y = rotY;
    s.scale.setScalar(sc);
    group.add(s);
    const bush = { x: sx, z: sz, r: sc * 0.58, blocksSight: false, doors: [] };
    obstaclesCircle.push(bush);
    hideouts.push(bush);
    shrubs.push({ mesh: s, size: sc, shake: 0 });
  });

  // --- Collectible Hero Golden Key on the East Plaza ---
  const keyPos = new THREE.Vector3(4.15, 0.0, 1.15);
  const keyMesh = new THREE.Group();
  keyMesh.position.set(keyPos.x, 0.56, keyPos.z);

  const keyModelHolder = new THREE.Group();
  goldenKeyModel.scale.setScalar(0.95);
  goldenKeyModel.rotation.x = 0.35;
  keyModelHolder.add(goldenKeyModel);
  keyMesh.add(keyModelHolder);

  const keyRingMat = new THREE.MeshBasicMaterial({
    color: 0xffd54f,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
  });
  const keyGroundRing = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.72, 28), keyRingMat);
  keyGroundRing.rotation.x = -Math.PI / 2;
  keyGroundRing.position.y = -0.52;
  keyMesh.add(keyGroundRing);
  group.add(keyMesh);

  // --- East Garden Rescue Pen across the Arched Wooden Bridge (rescue Elephant!) ---
  const cosB = Math.cos(BRIDGE_YAW);
  const sinB = Math.sin(BRIDGE_YAW);
  const bridgeWestX = BRIDGE_CENTER.x - BRIDGE_HALF_LEN * cosB;
  const bridgeWestZ = BRIDGE_CENTER.z + BRIDGE_HALF_LEN * sinB;
  const bridgeEastX = BRIDGE_CENTER.x + BRIDGE_HALF_LEN * cosB;
  const bridgeEastZ = BRIDGE_CENTER.z - BRIDGE_HALF_LEN * sinB;

  // Elephant waits inside a cute visible wooden-post & iron-bar pen; release latch sits right on the bridge landing
  const rescueTriggerPos = new THREE.Vector3(bridgeEastX + 0.92 * cosB, 0.0, bridgeEastZ - 0.92 * sinB);
  const rescuePadPos = new THREE.Vector3(bridgeEastX + 2.55 * cosB, 0.0, bridgeEastZ - 2.55 * sinB);

  const penGroup = new THREE.Group();
  penGroup.position.copy(rescuePadPos);
  penGroup.rotation.y = BRIDGE_YAW;

  const woodPostMat = new THREE.MeshStandardMaterial({ color: 0x8b5a34, roughness: 0.85 });
  const penRailMat = new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.45, metalness: 0.62 });
  const penFloorMat = new THREE.MeshStandardMaterial({ color: 0xd9c298, roughness: 0.92 });
  const penFloor = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.08, 2.5), penFloorMat);
  penFloor.position.y = 0.04;
  penFloor.receiveShadow = true;
  penGroup.add(penFloor);

  // 4 corner timber posts
  const penHalf = 1.22;
  const postGeo = new THREE.BoxGeometry(0.18, 1.48, 0.18);
  for (const sx of [-penHalf, penHalf]) {
    for (const sz of [-penHalf, penHalf]) {
      const post = new THREE.Mesh(postGeo, woodPostMat);
      post.position.set(sx, 0.74, sz);
      post.castShadow = true;
      post.receiveShadow = true;
      penGroup.add(post);
    }
  }

  // 3 closed fence sides (back +X, north -Z, south +Z)
  const addPenWall = (x: number, z: number, len: number, rotY: number) => {
    const wGroup = new THREE.Group();
    wGroup.position.set(x, 0, z);
    wGroup.rotation.y = rotY;
    for (const ry of [0.38, 1.18]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.08, 0.08), woodPostMat);
      rail.position.y = ry;
      rail.castShadow = true;
      wGroup.add(rail);
    }
    const barCount = 5;
    for (let i = 0; i < barCount; i++) {
      const bx = -len * 0.42 + (i / (barCount - 1)) * len * 0.84;
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.82, 6), penRailMat);
      bar.position.set(bx, 0.78, 0);
      bar.castShadow = true;
      wGroup.add(bar);
    }
    penGroup.add(wGroup);
  };
  addPenWall(penHalf, 0, penHalf * 2, Math.PI / 2); // back wall (+X)
  addPenWall(0, -penHalf, penHalf * 2, 0); // side wall (-Z)
  addPenWall(0, penHalf, penHalf * 2, 0); // side wall (+Z)

  // Front swinging gate (-X side, facing the bridge!) pivoted at (-penHalf, 0, -penHalf)
  const rescueGatePivot = new THREE.Group();
  rescueGatePivot.position.set(-penHalf, 0, -penHalf);
  const gateWidth = penHalf * 2 - 0.12;
  for (const ry of [0.42, 1.16]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, gateWidth), woodPostMat);
    rail.position.set(0, ry, gateWidth * 0.5 + 0.06);
    rail.castShadow = true;
    rescueGatePivot.add(rail);
  }
  for (let i = 0; i < 4; i++) {
    const bz = 0.28 + (i / 3) * (gateWidth - 0.44);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.78, 6), penRailMat);
    bar.position.set(0, 0.78, bz);
    bar.castShadow = true;
    rescueGatePivot.add(bar);
  }

  // Bright golden padlock on the gate center so kids immediately know to unlock Elephant!
  const rescuePadlock = new THREE.Group();
  rescuePadlock.position.set(-0.08, 0.88, penHalf);
  const lockBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.28, 0.26),
    new THREE.MeshStandardMaterial({ color: 0xffd32a, roughness: 0.28, metalness: 0.65, emissive: 0x553b00 })
  );
  const lockShackle = new THREE.Mesh(
    new THREE.TorusGeometry(0.09, 0.028, 8, 16, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0xdce4ec, roughness: 0.25, metalness: 0.82 })
  );
  lockShackle.position.y = 0.14;
  lockShackle.rotation.y = Math.PI / 2;
  rescuePadlock.add(lockBody, lockShackle);
  rescueGatePivot.add(rescuePadlock);
  penGroup.add(rescueGatePivot);
  group.add(penGroup);

  const rescueRingMat = new THREE.MeshBasicMaterial({
    color: 0x55efc4,
    transparent: true,
    opacity: 0.82,
    side: THREE.DoubleSide,
  });
  const rescueRingMesh = new THREE.Mesh(new THREE.RingGeometry(0.65, 0.96, 32), rescueRingMat);
  rescueRingMesh.rotation.x = -Math.PI / 2;
  rescueRingMesh.position.set(rescueTriggerPos.x, 0.04, rescueTriggerPos.z);
  group.add(rescueRingMesh);

  // --- Spatial Height, Bridge, Pond & Strict Walkable Pathway Constraints ---
  // Inverse of Three.js Y-rotation by BRIDGE_YAW:
  //   wx = lx * cos(yaw) + lz * sin(yaw), wz = -lx * sin(yaw) + lz * cos(yaw)
  // => lx = dx * cos(yaw) - dz * sin(yaw), lz = dx * sin(yaw) + dz * cos(yaw)
  const toBridgeLocal = (x: number, z: number) => {
    const dx = x - BRIDGE_CENTER.x;
    const dz = z - BRIDGE_CENTER.z;
    return {
      lx: dx * cosB - dz * sinB,
      lz: dx * sinB + dz * cosB,
    };
  };

  const isOnBridge = (x: number, z: number): boolean => {
    const { lx, lz } = toBridgeLocal(x, z);
    return Math.abs(lx) <= BRIDGE_HALF_LEN + 0.15 && Math.abs(lz) <= BRIDGE_HALF_WID;
  };

  const isInPond = (x: number, z: number): boolean => {
    if (isOnBridge(x, z)) return false;
    const dx = (x - POND_CENTER.x) / (POND_RX * 0.92);
    const dz = (z - POND_CENTER.y) / (POND_RZ * 0.92);
    return dx * dx + dz * dz < 1.0;
  };

  const getGroundHeight = (x: number, z: number): number => {
    // 1. Arched wooden footbridge deck — matches bridge.glb's exact measured plank curve!
    const { lx, lz } = toBridgeLocal(x, z);
    const rampHalf = BRIDGE_HALF_LEN + 0.35;
    if (Math.abs(lx) <= rampHalf && Math.abs(lz) <= BRIDGE_HALF_WID + 0.18) {
      const absL = Math.abs(lx);
      if (absL <= BRIDGE_HALF_LEN) {
        const u = Math.min(1, absL / BRIDGE_HALF_LEN);
        return (0.14 + 0.80 * Math.sqrt(Math.max(0, 1 - u * u))) * BRIDGE_SCALE_Y;
      }
      // Smooth entry/exit stone-footing ramp down to y = 0
      const t = 1 - (absL - BRIDGE_HALF_LEN) / 0.35;
      return 0.14 * BRIDGE_SCALE_Y * Math.max(0, Math.min(1, t));
    }

    // 2. Elevated NW wooden boardwalk + wooden stairs into plaza!
    if (z >= BOARDWALK.minZ && z <= BOARDWALK.maxZ) {
      if (x >= BOARDWALK.minX && x <= BOARDWALK.maxX) {
        return BOARDWALK.y;
      }
      if (
        z >= BOARDWALK.stairMinZ - 0.15 &&
        z <= BOARDWALK.stairMaxZ + 0.15 &&
        x > BOARDWALK.maxX &&
        x <= BOARDWALK.stairEndX
      ) {
        const t = 1 - (x - BOARDWALK.maxX) / (BOARDWALK.stairEndX - BOARDWALK.maxX);
        return BOARDWALK.y * Math.max(0, Math.min(1, t));
      }
    }

    // 3. Recessed pond wading depth (Penguin shortcut)
    if (isInPond(x, z)) {
      return -0.14;
    }
    return 0;
  };

  const getGroundSlope = (x: number, z: number, dirX: number, dirZ: number): number => {
    const eps = 0.28;
    const h0 = getGroundHeight(x - dirX * eps, z - dirZ * eps);
    const h1 = getGroundHeight(x + dirX * eps, z + dirZ * eps);
    return Math.atan2(h1 - h0, eps * 2);
  };

  // Walkable path shapes derived directly from the plaza, boardwalk & exact bridge endpoints!
  const baseCapsules: WalkCapsule[] = [
    // Central circular cobblestone fountain plaza
    { ax: 0, az: 0, bx: 0, bz: 0, r: 5.10 },
    // SW Entry cobblestone walkway
    { ax: -2.8, az: 3.2, bx: -6.9, bz: 7.3, r: 1.30 },
    // NE Exit Gate cobblestone walkway (up to closed wrought-iron gate)
    { ax: 1.5, az: -4.2, bx: 3.1, bz: -8.9, r: 1.40 },
    // SE Bridge approach walkway connecting plaza cleanly to west stone footing
    { ax: 2.8, az: 2.4, bx: bridgeWestX, bz: bridgeWestZ, r: 1.15 },
    // Arched wooden bridge deck spanning the pond bank-to-bank
    { ax: bridgeWestX, az: bridgeWestZ, bx: bridgeEastX, bz: bridgeEastZ, r: 0.92 },
    // East Garden Rescue landing past the east stone footing
    { ax: bridgeEastX, az: bridgeEastZ, bx: rescuePadPos.x + 0.5, bz: rescuePadPos.z + 0.2, r: 1.45 },
  ];

  const openGateCapsule: WalkCapsule = { ax: 3.1, az: -8.9, bx: 3.2, bz: -13.2, r: 1.35 };

  const walkRects: WalkRect[] = [
    // Elevated NW wooden boardwalk deck (bounded inside railings & glass viewing wall)
    { minX: BOARDWALK.minX + 0.35, maxX: BOARDWALK.maxX - 0.35, minZ: BOARDWALK.minZ + 0.35, maxZ: BOARDWALK.maxZ - 0.35 },
    // Wooden stairs connecting plaza cleanly onto the boardwalk!
    { minX: BOARDWALK.maxX - 0.5, maxX: -4.2, minZ: BOARDWALK.stairMinZ + 0.2, maxZ: BOARDWALK.stairMaxZ - 0.2 },
  ];

  const constrainToWalkable = (
    pos: THREE.Vector3,
    radius: number,
    allowPond: boolean,
    allowExitGate: boolean
  ): void => {
    const px = pos.x;
    const pz = pos.z;

    // 1. Check if inside Penguin pond shortcut
    if (allowPond) {
      const dx = (px - POND_CENTER.x) / (POND_RX * 0.88);
      const dz = (pz - POND_CENTER.y) / (POND_RZ * 0.88);
      if (dx * dx + dz * dz <= 1.0) return;
    }

    let bestX = px;
    let bestZ = pz;
    let bestDistSq = Infinity;

    const testCaps = allowExitGate ? [...baseCapsules, openGateCapsule] : baseCapsules;
    for (const cap of testCaps) {
      const effCap = { ...cap, r: Math.max(0.35, cap.r - radius * 0.35) };
      const res = closestPointOnCapsule(px, pz, effCap);
      if (res.inside) return;
      if (res.distSq < bestDistSq) {
        bestDistSq = res.distSq;
        bestX = res.x;
        bestZ = res.z;
      }
    }

    for (const rect of walkRects) {
      const res = closestPointOnRect(px, pz, rect);
      if (res.inside) return;
      if (res.distSq < bestDistSq) {
        bestDistSq = res.distSq;
        bestX = res.x;
        bestZ = res.z;
      }
    }

    pos.x = bestX;
    pos.z = bestZ;
  };

  // --- Gate open animation state ---
  let gateTargetOpen = false;
  let gateAngle = 0;
  let rescueGateTargetOpen = false;
  let rescueGateAngle = 0;
  let motionScale = 1.0;

  return {
    group,
    obstaclesCircle,
    obstaclesBox,
    hideouts,
    rustle: (bush, amount) => {
      const s = shrubs[hideouts.indexOf(bush)];
      s.shake = Math.max(s.shake, amount);
    },
    keyMesh,
    keyPos,
    rescuePadPos,
    rescueTriggerPos,
    rescueRingMesh,
    exitGatePos,
    bananaPeelTemplate: bananaPeelModel,
    getGroundHeight,
    getGroundSlope,
    isOnBridge,
    isInPond,
    constrainToWalkable,
    setGateOpen: (open: boolean) => {
      gateTargetOpen = open;
    },
    setRescueGateOpen: (open: boolean) => {
      rescueGateTargetOpen = open;
      rescuePadlock.visible = !open;
    },
    setReducedMotion: (reduced: boolean) => {
      motionScale = reduced ? 0.15 : 1.0;
      waterUniformsList.forEach((u) => (u.uMotionScale.value = motionScale));
    },
    update: (dt: number, elapsed: number) => {
      waterUniformsList.forEach((u) => (u.uTime.value = elapsed));

      for (const s of shrubs) {
        if (!s.shake) continue;
        s.shake = s.shake < 0.02 ? 0 : s.shake * Math.exp(-4 * dt);
        const sway = Math.sin(elapsed * 26) * s.shake * motionScale;
        s.mesh.rotation.z = sway * 0.07;
        s.mesh.scale.set(s.size * (1 + sway * 0.05), s.size * (1 - sway * 0.07), s.size * (1 + sway * 0.05));
      }

      lilyMeshes.forEach((pad, i) => {
        pad.position.y = -0.075 + Math.sin(elapsed * 1.8 * motionScale + i) * 0.012 * motionScale;
      });

      if (keyMesh.visible) {
        keyModelHolder.rotation.y = elapsed * 2.1 * Math.max(0.3, motionScale);
        keyModelHolder.position.y = Math.sin(elapsed * 3.0 * motionScale) * 0.14;
        const ringPulse = 0.92 + Math.sin(elapsed * 3.6 * motionScale) * 0.14;
        keyGroundRing.scale.setScalar(ringPulse);
      }

      if (rescueRingMesh.visible) {
        const rp = 0.92 + Math.sin(elapsed * 3.2 * motionScale) * 0.10;
        rescueRingMesh.scale.setScalar(rp);
        rescuePadlock.position.y = 0.88 + Math.sin(elapsed * 3.8 * motionScale) * 0.05;
      }

      const targetAngle = gateTargetOpen ? 1.82 : 0.0;
      gateAngle += (targetAngle - gateAngle) * Math.min(1, dt * 4.5);
      leftGatePivot.rotation.y = gateAngle;
      rightGatePivot.rotation.y = -gateAngle;

      const rTarget = rescueGateTargetOpen ? -1.95 : 0.0;
      rescueGateAngle += (rTarget - rescueGateAngle) * Math.min(1, dt * 5.2);
      rescueGatePivot.rotation.y = rescueGateAngle;
    },
  };
}
