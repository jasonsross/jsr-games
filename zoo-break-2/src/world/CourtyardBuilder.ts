import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { ObstacleBox, ObstacleCircle } from '../types';
import {
  createCourtyardTerrainMaterial,
  createStorybookFoliageMaterial,
  createStylizedWaterMaterial,
  type FoliageUniforms,
  type WaterUniforms,
} from './Shaders';

export interface CourtyardWorld {
  group: THREE.Group;
  obstaclesCircle: ObstacleCircle[];
  obstaclesBox: ObstacleBox[];
  keyMesh: THREE.Group;
  keyPos: THREE.Vector3;
  exitGatePos: THREE.Vector3;
  bananaPeelTemplate: THREE.Object3D | null;
  getGroundHeight: (x: number, z: number) => number;
  isOnBridge: (x: number, z: number) => boolean;
  isInPond: (x: number, z: number) => boolean;
  setGateOpen: (open: boolean) => void;
  setReducedMotion: (reduced: boolean) => void;
  update: (dt: number, elapsed: number) => void;
}

const BRIDGE_CENTER = new THREE.Vector3(6.6, 0.0, 5.7);
const BRIDGE_YAW = -0.35; // radians around Y
const BRIDGE_HALF_LEN = 2.35;
const BRIDGE_HALF_WID = 1.05;
const BRIDGE_ARCH_H = 0.58;

const POND_CENTER = new THREE.Vector2(6.6, 5.7);
const POND_RX = 4.35;
const POND_RZ = 3.25;

const BOARDWALK = { minX: -9.8, maxX: -5.6, minZ: -7.8, maxZ: 2.2, y: 0.24 };

function loadRepeatTexture(loader: THREE.TextureLoader, path: string): THREE.Texture {
  const tex = loader.load(path);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Paint a smooth high-res RGBA splat mask covering [-22, 22] in X and Z:
 * - R: cobblestone plaza + winding avenues
 * - G: warm sandy exhibit paddock (northwest)
 * - B: recessed pond basin bed (southeast)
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
  ctx.filter = 'blur(7px)';

  // Green channel: NW sandy exhibit paddock behind glass viewing wall
  ctx.fillStyle = 'rgb(0, 255, 0)';
  ctx.beginPath();
  ctx.roundRect(toPx(-18.5), toPx(-14.5), scalePx(9.2), scalePx(17.5), scalePx(1.8));
  ctx.fill();

  // Red channel: curved central cobblestone plaza + winding paths (SW entry, NE exit gate, SE bridge!)
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = 'rgb(255, 0, 0)';
  ctx.strokeStyle = 'rgb(255, 0, 0)';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Central circular fountain plaza (r = 5.45m)
  ctx.beginPath();
  ctx.arc(toPx(0), toPx(0), scalePx(5.45), 0, Math.PI * 2);
  ctx.fill();

  // Path to NE wrought-iron exit gate (0,0) -> (3.2, -9.6) -> beyond gate
  ctx.lineWidth = scalePx(3.6);
  ctx.beginPath();
  ctx.moveTo(toPx(0.4), toPx(-1.5));
  ctx.quadraticCurveTo(toPx(2.8), toPx(-4.8), toPx(3.2), toPx(-14.5));
  ctx.stroke();

  // Path from SW starting nook (-6.8, 7.6) -> central plaza
  ctx.lineWidth = scalePx(3.1);
  ctx.beginPath();
  ctx.moveTo(toPx(-9.2), toPx(9.2));
  ctx.quadraticCurveTo(toPx(-4.6), toPx(5.6), toPx(-2.0), toPx(2.2));
  ctx.stroke();

  // Path from plaza east side toward SE arched footbridge
  ctx.lineWidth = scalePx(2.5);
  ctx.beginPath();
  ctx.moveTo(toPx(3.4), toPx(2.2));
  ctx.quadraticCurveTo(toPx(5.1), toPx(3.5), toPx(5.2), toPx(4.8));
  ctx.stroke();

  // Path continuing past bridge into SE garden
  ctx.beginPath();
  ctx.moveTo(toPx(8.0), toPx(6.6));
  ctx.quadraticCurveTo(toPx(9.8), toPx(7.4), toPx(11.6), toPx(7.6));
  ctx.stroke();

  // Blue channel: recessed pond basin at (6.6, 5.7)
  ctx.fillStyle = 'rgb(0, 0, 255)';
  ctx.beginPath();
  ctx.ellipse(toPx(POND_CENTER.x), toPx(POND_CENTER.y), scalePx(POND_RX), scalePx(POND_RZ), 0.14, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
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

function createStorybookTree(
  foliageMat: THREE.MeshStandardMaterial,
  trunkMat: THREE.MeshStandardMaterial,
  scale = 1.0,
  seed = 1
): THREE.Group {
  const g = new THREE.Group();

  // Tapered storybook trunk with flared root base
  const trunkGeo = new THREE.CylinderGeometry(0.22 * scale, 0.42 * scale, 2.2 * scale, 10);
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.y = 1.05 * scale;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  g.add(trunk);

  // Sculpted multi-puff canopy (spherical-normal foliage shader blends puffs seamlessly!)
  const canopyGroup = new THREE.Group();
  canopyGroup.position.y = 2.65 * scale;
  const puffSpecs: [number, number, number, number][] = [
    [0, 0.35, 0, 1.38],
    [-0.85, -0.05, 0.45, 0.96],
    [0.88, -0.02, 0.38, 0.94],
    [0.12, -0.08, -0.88, 0.98],
    [-0.45, 0.55, -0.45, 0.88],
    [0.52, 0.52, 0.35, 0.86],
  ];
  puffSpecs.forEach(([px, py, pz, pr], idx) => {
    const jitter = Math.sin(seed * 13.7 + idx * 4.3) * 0.12;
    const sphere = new THREE.Mesh(new THREE.IcosahedronGeometry(pr * scale, 2), foliageMat);
    sphere.position.set((px + jitter) * scale, py * scale, (pz - jitter) * scale);
    sphere.scale.set(1.06, 0.88, 1.04);
    sphere.castShadow = true;
    sphere.receiveShadow = true;
    canopyGroup.add(sphere);
  });
  g.add(canopyGroup);
  return g;
}

function createManicuredShrub(
  foliageMat: THREE.MeshStandardMaterial,
  radius = 0.65,
  withFlowers = false
): THREE.Group {
  const g = new THREE.Group();
  const main = new THREE.Mesh(new THREE.IcosahedronGeometry(radius * 0.92, 2), foliageMat);
  main.scale.set(1.08, 0.86, 1.05);
  main.position.y = radius * 0.62;
  main.castShadow = true;
  main.receiveShadow = true;
  g.add(main);

  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.35;
    const sub = new THREE.Mesh(new THREE.IcosahedronGeometry(radius * 0.62, 1), foliageMat);
    sub.position.set(Math.cos(a) * radius * 0.62, radius * 0.44, Math.sin(a) * radius * 0.62);
    sub.scale.set(1.08, 0.82, 1.04);
    sub.castShadow = true;
    sub.receiveShadow = true;
    g.add(sub);
  }

  if (withFlowers) {
    const colors = [0xffe066, 0xf896ad, 0xfff8e8, 0xffb36b];
    for (let i = 0; i < 7; i++) {
      const a = i * 0.92;
      const dot = new THREE.Mesh(
        new THREE.SphereGeometry(0.105, 8, 6),
        new THREE.MeshStandardMaterial({ color: colors[i % colors.length], roughness: 0.55 })
      );
      dot.position.set(Math.cos(a) * radius * 0.72, radius * (0.86 + (i % 2) * 0.22), Math.sin(a) * radius * 0.72);
      g.add(dot);
    }
  }
  return g;
}

export async function buildCourtyardWorld(
  gltfLoader: GLTFLoader,
  texLoader: THREE.TextureLoader
): Promise<CourtyardWorld> {
  const group = new THREE.Group();
  const obstaclesCircle: ObstacleCircle[] = [];
  const obstaclesBox: ObstacleBox[] = [];
  const waterUniformsList: WaterUniforms[] = [];
  const foliageUniformsList: FoliageUniforms[] = [];

  // Load our 6 seamless Option C painted textures
  const grassTex = loadRepeatTexture(texLoader, './textures/grass.png');
  const cobbleTex = loadRepeatTexture(texLoader, './textures/cobblestone.png');
  const sandTex = loadRepeatTexture(texLoader, './textures/sand_paddock.png');
  const woodTex = loadRepeatTexture(texLoader, './textures/wood_planks.png');
  const brickTex = loadRepeatTexture(texLoader, './textures/brick_wall.png');
  const stoneTex = loadRepeatTexture(texLoader, './textures/stone_blocks.png');

  // 1. Splat-blended soft Option C terrain ground plane (44m x 44m)
  const splatTex = buildTerrainSplatTexture();
  const terrainMat = createCourtyardTerrainMaterial(grassTex, cobbleTex, sandTex, splatTex);
  const terrainGeo = new THREE.PlaneGeometry(44, 44, 64, 64);
  terrainGeo.rotateX(-Math.PI / 2);
  // Gently recess the pond basin floor below water level
  const posAttr = terrainGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    const dx = (vx - POND_CENTER.x) / POND_RX;
    const dz = (vz - POND_CENTER.y) / POND_RZ;
    const d2 = dx * dx + dz * dz;
    if (d2 < 1.15) {
      const dip = Math.max(0, 1.0 - d2 / 1.15);
      posAttr.setY(i, -0.42 * dip * dip);
    }
  }
  terrainGeo.computeVertexNormals();
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // 2. Curved rounded stone curbing ringing the central cobblestone plaza (matching option-c-zoo-ref.jpg!)
  const curbMat = new THREE.MeshStandardMaterial({
    color: 0xd9ceb8,
    roughness: 0.84,
  });
  const curbCount = 34;
  const curbRadius = 5.58;
  for (let i = 0; i < curbCount; i++) {
    const ang = (i / curbCount) * Math.PI * 2;
    const cx = Math.cos(ang) * curbRadius;
    const cz = Math.sin(ang) * curbRadius;
    // Leave smooth walkable curb openings where the 3 paths enter the plaza!
    const nearExitPath = cx > -0.2 && cx < 4.2 && cz < -3.6;
    const nearSwPath = cx < -1.6 && cz > 2.2;
    const nearBridgePath = cx > 2.4 && cz > 1.0 && cz < 4.8;
    if (nearExitPath || nearSwPath || nearBridgePath) continue;

    const stone = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.17, 0.94), curbMat);
    stone.position.set(cx, 0.06, cz);
    stone.rotation.y = -ang;
    stone.castShadow = true;
    stone.receiveShadow = true;
    group.add(stone);
  }

  // 3. Load all 10 Blender modular Option C courtyard GLBs in parallel
  const loadModel = async (file: string): Promise<THREE.Object3D> => {
    const gltf = await gltfLoader.loadAsync(`./models/courtyard/${file}`);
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
  ]);

  // --- Central 3-Tier Carved Fountain + Shimmering Water & Animated Water Streams ---
  fountainModel.position.set(0, 0, 0);
  group.add(fountainModel);
  obstaclesCircle.push({ x: 0, z: 0, r: 2.32, blocksSight: true });

  const fountainWater = createStylizedWaterMaterial({
    shallowHex: '#7ad8dc',
    deepHex: '#358da3',
    opacity: 0.92,
    rippleStrength: 0.014,
  });
  waterUniformsList.push(fountainWater.uniforms);

  const fMainWater = new THREE.Mesh(new THREE.CircleGeometry(1.94, 32), fountainWater.material);
  fMainWater.rotation.x = -Math.PI / 2;
  fMainWater.position.y = 0.56;
  group.add(fMainWater);

  const fMidWater = new THREE.Mesh(new THREE.CircleGeometry(0.95, 24), fountainWater.material);
  fMidWater.rotation.x = -Math.PI / 2;
  fMidWater.position.y = 1.46;
  group.add(fMidWater);

  const fTopWater = new THREE.Mesh(new THREE.CircleGeometry(0.46, 20), fountainWater.material);
  fTopWater.rotation.x = -Math.PI / 2;
  fTopWater.position.y = 2.07;
  group.add(fTopWater);

  // Translucent shimmering fountain waterfall arcs & animated splash plume
  const streamMat = new THREE.MeshStandardMaterial({
    color: 0xdff8fa,
    emissive: 0x8cdbe2,
    emissiveIntensity: 0.25,
    transparent: true,
    opacity: 0.62,
    roughness: 0.15,
  });
  const fountainPlume = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), streamMat);
  fountainPlume.position.set(0, 2.42, 0);
  group.add(fountainPlume);

  const waterArcs: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(Math.cos(a) * 0.96, 1.48, Math.sin(a) * 0.96),
      new THREE.Vector3(Math.cos(a) * 1.38, 1.32, Math.sin(a) * 1.38),
      new THREE.Vector3(Math.cos(a) * 1.44, 0.56, Math.sin(a) * 1.44)
    );
    const arcMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.045, 6, false), streamMat);
    group.add(arcMesh);
    waterArcs.push(arcMesh);
  }

  // --- Reflective Stylized Pond + Arched Wooden Footbridge + Lily Pads + Cattails + Mossy Rocks ---
  const pondWater = createStylizedWaterMaterial({
    shallowHex: '#63bfc2',
    deepHex: '#257084',
    opacity: 0.92,
    rippleStrength: 0.022,
  });
  waterUniformsList.push(pondWater.uniforms);

  const pondGeo = new THREE.CircleGeometry(1, 44);
  pondGeo.scale(POND_RX * 0.98, POND_RZ * 0.98, 1);
  const pondMesh = new THREE.Mesh(pondGeo, pondWater.material);
  pondMesh.rotation.x = -Math.PI / 2;
  pondMesh.rotation.z = -0.14;
  pondMesh.position.set(POND_CENTER.x, -0.02, POND_CENTER.y);
  group.add(pondMesh);

  // Arched wooden footbridge spanning the pond
  bridgeModel.position.copy(BRIDGE_CENTER);
  bridgeModel.rotation.y = BRIDGE_YAW;
  group.add(bridgeModel);

  // Floating lily pads & pink lotus blossoms on the pond
  const lilyMat = new THREE.MeshStandardMaterial({ color: 0x6ba644, roughness: 0.72 });
  const lilyPositions: [number, number, number][] = [
    [4.6, 4.9, 0.42],
    [4.2, 5.6, 0.32],
    [8.4, 4.6, 0.46],
    [8.9, 5.3, 0.34],
    [5.6, 7.6, 0.40],
    [6.4, 8.0, 0.30],
    [7.8, 7.5, 0.36],
  ];
  const lilyMeshes: THREE.Mesh[] = [];
  lilyPositions.forEach(([lx, lz, lr], idx) => {
    const padGeo = new THREE.CylinderGeometry(lr, lr * 0.96, 0.04, 16, 1, false, 0, Math.PI * 1.85);
    const pad = new THREE.Mesh(padGeo, lilyMat);
    pad.position.set(lx, 0.01, lz);
    pad.rotation.y = idx * 1.4;
    pad.receiveShadow = true;
    group.add(pad);
    lilyMeshes.push(pad);
  });

  // Cattails / reeds & smooth mossy boulders around pond rim
  const reedMat = new THREE.MeshStandardMaterial({ color: 0x5c8c38, roughness: 0.8 });
  const cattailTopMat = new THREE.MeshStandardMaterial({ color: 0x6b3f24, roughness: 0.85 });
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x8e8c82, roughness: 0.86 });
  const reedClusters: [number, number][] = [
    [3.3, 6.2],
    [8.9, 3.6],
    [9.8, 6.8],
    [4.8, 8.3],
  ];
  reedClusters.forEach(([rx, rz]) => {
    for (let k = 0; k < 4; k++) {
      const ox = (k - 1.5) * 0.16;
      const oz = ((k % 2) - 0.5) * 0.16;
      const h = 0.85 + (k % 3) * 0.22;
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, h, 6), reedMat);
      stalk.position.set(rx + ox, h * 0.48, rz + oz);
      stalk.rotation.z = (k - 1.5) * 0.08;
      group.add(stalk);
      if (k % 2 === 0) {
        const head = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.20, 4, 8), cattailTopMat);
        head.position.set(rx + ox, h * 0.86, rz + oz);
        group.add(head);
      }
    }
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.46, 1), rockMat);
    rock.position.set(rx + 0.35, 0.16, rz - 0.25);
    rock.scale.set(1.2, 0.65, 1.0);
    rock.castShadow = true;
    rock.receiveShadow = true;
    group.add(rock);
  });

  // --- Northwest Elevated Wooden Boardwalk + Brick-and-Glass Exhibit Viewing Wall + Paddock ---
  const bwWoodMat = new THREE.MeshStandardMaterial({
    map: woodTex.clone(),
    roughness: 0.82,
  });
  bwWoodMat.map!.repeat.set(2.2, 5.2);
  bwWoodMat.map!.needsUpdate = true;

  const bwW = BOARDWALK.maxX - BOARDWALK.minX;
  const bwD = BOARDWALK.maxZ - BOARDWALK.minZ;
  const bwDeck = new THREE.Mesh(new THREE.BoxGeometry(bwW, BOARDWALK.y, bwD), bwWoodMat);
  bwDeck.position.set((BOARDWALK.minX + BOARDWALK.maxX) * 0.5, BOARDWALK.y * 0.5, (BOARDWALK.minZ + BOARDWALK.maxZ) * 0.5);
  bwDeck.castShadow = true;
  bwDeck.receiveShadow = true;
  group.add(bwDeck);

  // Gentle wooden ramp along eastern edge of boardwalk so characters stroll up smoothly!
  const rampMat = new THREE.MeshStandardMaterial({ color: 0xa96f3f, roughness: 0.82 });
  const eastRamp = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.12, bwD - 0.4), rampMat);
  eastRamp.position.set(BOARDWALK.maxX + 0.38, 0.08, (BOARDWALK.minZ + BOARDWALK.maxZ) * 0.5);
  eastRamp.rotation.z = -0.26;
  eastRamp.receiveShadow = true;
  group.add(eastRamp);

  // Stone/masonry base wall + wooden glass-panel viewing fence along western boardwalk edge (x = -9.85)
  const stoneWallMat = new THREE.MeshStandardMaterial({ map: stoneTex.clone(), roughness: 0.85 });
  stoneWallMat.map!.repeat.set(5, 1);
  stoneWallMat.map!.needsUpdate = true;

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xdff5ff,
    roughness: 0.12,
    metalness: 0.0,
    transmission: 0.55,
    transparent: true,
    opacity: 0.48,
  });
  const woodPostMat = new THREE.MeshStandardMaterial({ color: 0x8f5930, roughness: 0.78 });

  // Low carved sandstone wall along west edge of boardwalk
  const lowWallWest = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.72, bwD + 0.6), stoneWallMat);
  lowWallWest.position.set(BOARDWALK.minX - 0.15, 0.36, (BOARDWALK.minZ + BOARDWALK.maxZ) * 0.5);
  lowWallWest.castShadow = true;
  lowWallWest.receiveShadow = true;
  group.add(lowWallWest);

  // 4 framed glass viewing bays along the boardwalk overlooking the paddock!
  const bayCount = 4;
  const bayLen = bwD / bayCount;
  for (let i = 0; i <= bayCount; i++) {
    const pz = BOARDWALK.minZ + i * bayLen;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.55, 0.24), woodPostMat);
    post.position.set(BOARDWALK.minX - 0.15, 0.82, pz);
    post.castShadow = true;
    group.add(post);
    if (i < bayCount) {
      const glass = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.82, bayLen - 0.24), glassMat);
      glass.position.set(BOARDWALK.minX - 0.15, 1.08, pz + bayLen * 0.5);
      group.add(glass);
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.10, bayLen), woodPostMat);
      topRail.position.set(BOARDWALK.minX - 0.15, 1.54, pz + bayLen * 0.5);
      topRail.castShadow = true;
      group.add(topRail);
    }
  }
  obstaclesBox.push({ minX: -12.5, maxX: BOARDWALK.minX + 0.18, minZ: BOARDWALK.minZ - 0.5, maxZ: BOARDWALK.maxZ + 0.5, blocksSight: false });

  // Exhibit paddock hay feeder & decorative low stone rear wall behind paddock
  hayFeederModel.position.set(-12.6, 0, -4.0);
  hayFeederModel.rotation.y = 0.25;
  group.add(hayFeederModel);

  const paddockRearWall = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.35, 13.5), stoneWallMat);
  paddockRearWall.position.set(-16.8, 0.65, -3.5);
  paddockRearWall.castShadow = true;
  paddockRearWall.receiveShadow = true;
  group.add(paddockRearWall);

  // --- Northeast Wrought-Iron Exit Gate & Terracotta Brick-and-Iron Perimeter Wall ---
  const exitGatePos = new THREE.Vector3(3.2, 0, -9.6);
  const brickWallMat = new THREE.MeshStandardMaterial({ map: brickTex.clone(), roughness: 0.85 });
  brickWallMat.map!.repeat.set(4, 1);
  brickWallMat.map!.needsUpdate = true;
  const copingMat = new THREE.MeshStandardMaterial({ color: 0xe3d8c4, roughness: 0.78 });
  const ironFenceMat = new THREE.MeshStandardMaterial({ color: 0x363b42, roughness: 0.45, metalness: 0.65 });

  // Brick gate pillars flanking the exit opening (x = 1.25 and x = 5.15)
  const leftPillar = pillarModel.clone();
  leftPillar.position.set(1.25, 0, -9.6);
  group.add(leftPillar);
  const rightPillar = pillarModel.clone();
  rightPillar.position.set(5.15, 0, -9.6);
  group.add(rightPillar);

  // Swinging wrought-iron double gate leaves!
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

  // Helper to build warm brick-and-wrought-iron perimeter wall segments
  const addBrickFenceSegment = (x0: number, x1: number, z: number) => {
    const len = Math.abs(x1 - x0);
    const midX = (x0 + x1) * 0.5;
    const brickBase = new THREE.Mesh(new THREE.BoxGeometry(len, 0.92, 0.58), brickWallMat);
    brickBase.position.set(midX, 0.46, z);
    brickBase.castShadow = true;
    brickBase.receiveShadow = true;
    group.add(brickBase);

    const coping = new THREE.Mesh(new THREE.BoxGeometry(len + 0.1, 0.14, 0.72), copingMat);
    coping.position.set(midX, 0.96, z);
    coping.castShadow = true;
    group.add(coping);

    // Iron top rail & pickets above brick wall
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(len, 0.06, 0.06), ironFenceMat);
    topBar.position.set(midX, 1.88, z);
    group.add(topBar);
    const picketN = Math.max(4, Math.floor(len / 0.34));
    for (let i = 0; i < picketN; i++) {
      const px = x0 + ((i + 0.5) / picketN) * (x1 - x0);
      const pk = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.98, 6), ironFenceMat);
      pk.position.set(px, 1.48, z);
      group.add(pk);
    }
    obstaclesBox.push({ minX: Math.min(x0, x1) - 0.3, maxX: Math.max(x0, x1) + 0.3, minZ: z - 0.45, maxZ: z + 0.45, blocksSight: true });
  };

  addBrickFenceSegment(-10.2, 1.0, -9.6);
  addBrickFenceSegment(5.4, 13.5, -9.6);

  // Additional brick piers along perimeter fence for rhythm
  for (const px of [-4.6, -10.0, 10.6]) {
    const p = pillarModel.clone();
    p.position.set(px, 0, -9.6);
    p.scale.set(0.86, 0.86, 0.86);
    group.add(p);
  }

  // --- Park Benches, Victorian Lamps & Flower Barrels ---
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

  // Benches facing the courtyard paths
  placeProp(benchModel, -1.9, -7.8, 0.12, 1.0, 0.72);
  placeProp(benchModel, 8.2, -7.8, -0.15, 1.0, 0.72);
  placeProp(benchModel, -5.8, 5.2, 0.78, 1.0, 0.72);

  // Glowing Victorian streetlamps with soft warm point glow
  const lampPositions: [number, number][] = [
    [-4.3, -4.5],
    [-4.4, 3.8],
    [6.6, -7.6],
    [1.8, 6.2],
  ];
  lampPositions.forEach(([lx, lz]) => {
    placeProp(lampModel, lx, lz, 0, 0.96, 0.34);
    const glowHalo = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xffe296, transparent: true, opacity: 0.28 })
    );
    glowHalo.position.set(lx, 2.68, lz);
    group.add(glowHalo);
  });

  // Flower barrels flanking exit gate & seating nooks
  placeProp(barrelModel, 0.35, -8.5, 0.3, 1.05, 0.44);
  placeProp(barrelModel, 6.05, -8.5, 1.2, 1.05, 0.44);
  placeProp(barrelModel, -4.6, 5.8, 0.8, 1.0, 0.42);
  placeProp(barrelModel, 4.9, -2.8, 2.1, 1.0, 0.42);

  // --- Painterly Spherical-Normal Wind-Swaying Storybook Trees & Manicured Hedges ---
  const treeFoliage1 = createStorybookFoliageMaterial('#589438', '#98cb52', '#2c5822', 0.08);
  const treeFoliage2 = createStorybookFoliageMaterial('#4d8936', '#88be4c', '#254e20', 0.07);
  const hedgeFoliage = createStorybookFoliageMaterial('#629d3e', '#a2d15b', '#336126', 0.035);
  foliageUniformsList.push(treeFoliage1.uniforms, treeFoliage2.uniforms, hedgeFoliage.uniforms);

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7a4e2c, roughness: 0.88 });

  const treeSpots: [number, number, number, number][] = [
    [-12.8, -9.2, 1.35, 1],
    [-14.2, -1.5, 1.28, 2],
    [-14.8, 4.8, 1.25, 3],
    [-8.4, -12.6, 1.32, 4],
    [11.8, 9.6, 1.38, 6],
    [13.4, 2.4, 1.32, 7],
    [12.2, -6.2, 1.35, 8],
    [8.4, -12.6, 1.30, 9],
    [-2.4, -12.8, 1.26, 10],
  ];
  treeSpots.forEach(([tx, tz, ts, seed], idx) => {
    const t = createStorybookTree(idx % 2 === 0 ? treeFoliage1.material : treeFoliage2.material, trunkMat, ts, seed);
    t.position.set(tx, 0, tz);
    group.add(t);
    if (Math.abs(tx) < 12.2 && Math.abs(tz) < 11.0) {
      obstaclesCircle.push({ x: tx, z: tz, r: 0.62 * ts, blocksSight: true });
    }
  });

  // Manicured round shrubs & flowering hedge accents (also act as cute stealth cover visually!)
  const shrubSpots: [number, number, number, boolean][] = [
    [-4.2, 6.8, 0.72, true],
    [-2.4, 7.6, 0.66, false],
    [0.4, 7.4, 0.74, true],
    [2.6, 6.8, 0.68, false],
    [7.8, 1.6, 0.72, true],
    [9.6, -1.2, 0.78, false],
    [9.4, -4.4, 0.70, true],
    [-3.6, -8.3, 0.68, true],
    [-6.6, -8.3, 0.72, true],
    [-7.8, 3.6, 0.66, false],
  ];
  shrubSpots.forEach(([sx, sz, sr, fl]) => {
    const s = createManicuredShrub(hedgeFoliage.material, sr, fl);
    s.position.set(sx, 0, sz);
    group.add(s);
    obstaclesCircle.push({ x: sx, z: sz, r: sr * 0.86, blocksSight: false });
  });

  // --- Collectible Hero Golden Key on the East Plaza (matching option-c-zoo-ref.jpg!) ---
  const keyPos = new THREE.Vector3(4.35, 0.0, 1.15);
  const keyMesh = new THREE.Group();
  keyMesh.position.set(keyPos.x, 0.56, keyPos.z);

  const keyModelHolder = new THREE.Group();
  goldenKeyModel.scale.setScalar(0.95);
  goldenKeyModel.rotation.x = 0.35;
  keyModelHolder.add(goldenKeyModel);
  keyMesh.add(keyModelHolder);

  // Warm golden beacon ring under the key so a 4-year-old immediately spots the objective!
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

  // --- Spatial Height & Zone Helpers ---
  const cosB = Math.cos(-BRIDGE_YAW);
  const sinB = Math.sin(-BRIDGE_YAW);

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
    const dx = (x - POND_CENTER.x) / (POND_RX * 0.94);
    const dz = (z - POND_CENTER.y) / (POND_RZ * 0.94);
    return dx * dx + dz * dz < 1.0;
  };

  const getGroundHeight = (x: number, z: number): number => {
    // 1. Arched wooden footbridge deck
    const { lx, lz } = toBridgeLocal(x, z);
    if (Math.abs(lx) <= BRIDGE_HALF_LEN + 0.25 && Math.abs(lz) <= BRIDGE_HALF_WID + 0.15) {
      const u = Math.max(-1, Math.min(1, lx / BRIDGE_HALF_LEN));
      return BRIDGE_ARCH_H * Math.max(0, 1 - u * u) + 0.08;
    }

    // 2. Elevated NW wooden boardwalk + gentle eastern ramp
    if (z >= BOARDWALK.minZ && z <= BOARDWALK.maxZ) {
      if (x >= BOARDWALK.minX && x <= BOARDWALK.maxX) {
        return BOARDWALK.y;
      }
      if (x > BOARDWALK.maxX && x <= BOARDWALK.maxX + 0.85) {
        const t = 1 - (x - BOARDWALK.maxX) / 0.85;
        return BOARDWALK.y * Math.max(0, Math.min(1, t));
      }
    }

    // 3. Shallow pond wading depth
    if (isInPond(x, z)) {
      return -0.06;
    }
    return 0;
  };

  // --- Gate open animation state ---
  let gateTargetOpen = false;
  let gateAngle = 0;
  let motionScale = 1.0;

  return {
    group,
    obstaclesCircle,
    obstaclesBox,
    keyMesh,
    keyPos,
    exitGatePos,
    bananaPeelTemplate: bananaPeelModel,
    getGroundHeight,
    isOnBridge,
    isInPond,
    setGateOpen: (open: boolean) => {
      gateTargetOpen = open;
    },
    setReducedMotion: (reduced: boolean) => {
      motionScale = reduced ? 0.15 : 1.0;
      waterUniformsList.forEach((u) => (u.uMotionScale.value = motionScale));
      foliageUniformsList.forEach((u) => (u.uMotionScale.value = motionScale));
    },
    update: (dt: number, elapsed: number) => {
      waterUniformsList.forEach((u) => (u.uTime.value = elapsed));
      foliageUniformsList.forEach((u) => (u.uTime.value = elapsed));

      // Fountain splash plume & water arcs gentle animation
      fountainPlume.scale.setScalar(0.88 + Math.sin(elapsed * 7.0 * motionScale) * 0.16);
      waterArcs.forEach((arc, i) => {
        const pulse = 0.92 + Math.sin(elapsed * 6.5 * motionScale + i * 1.1) * 0.12;
        arc.scale.set(pulse, 1, pulse);
      });

      // Gentle lily pad bob
      lilyMeshes.forEach((pad, i) => {
        pad.position.y = 0.01 + Math.sin(elapsed * 1.8 * motionScale + i) * 0.012 * motionScale;
      });

      // Spinning floating golden key
      if (keyMesh.visible) {
        keyModelHolder.rotation.y = elapsed * 2.1 * Math.max(0.3, motionScale);
        keyModelHolder.position.y = Math.sin(elapsed * 3.0 * motionScale) * 0.14;
        const ringPulse = 0.92 + Math.sin(elapsed * 3.6 * motionScale) * 0.14;
        keyGroundRing.scale.setScalar(ringPulse);
      }

      // Smooth wrought-iron double exit gate swing!
      const targetAngle = gateTargetOpen ? 1.82 : 0.0;
      gateAngle += (targetAngle - gateAngle) * Math.min(1, dt * 4.5);
      leftGatePivot.rotation.y = gateAngle;
      rightGatePivot.rotation.y = -gateAngle;
    },
  };
}
