import * as THREE from 'three';
import { SoundFX } from './audio';
import { ALL_BIOMES, getBiomeById } from './biomes/AllBiomes';
import type { BaseBiome, BiomeId } from './biomes/BaseBiome';
import { PlayableAnimalDef, PlayableAnimalId, getAnimalDef } from './animals/AnimalCatalog';
import { createPlayableAnimalRig } from './animals/PlayableRigs';
import { createSpectatorAnimalRig } from './animals/SpectatorRigs';
import { ItemDef, ItemId, buildItemPickup3D, getItemDef, pickWeightedItem } from './items/ItemCatalog';
import {
  WORLD,
  Vec2,
  hasLineOfSight,
  isPointInIce,
  isPointInTallGrass,
  isWalkable,
  normalizeAngleDiff,
  quadPoint,
  setActiveLevel,
} from './layout';
import { LEVELS, LevelDef, getLevelById } from './levels/LevelCatalog';
import { makeContactShadowTexture, makeWaterCausticTexture, makeWoodPlankTexture } from './materials';
import {
  ArticulatedKeeper,
  LiveEnclosure,
  LiveFountain,
  ParkLamp,
  buildBananaPeel3D,
  buildCardboardBox3D,
  buildExitWallAndGate3D,
  buildGiraffeEnclosure3D,
  buildGoldenKey3D,
  buildKeeper3D,
  buildLamppost3D,
  buildParkBench3D,
  buildZooFountain3D,
  buildPicnicArea3D,
  buildFlowerPlanter3D,
  buildZooSignpost3D,
  buildSmoothPropCard,
  makeBrickTexture,
  makePathOverlayTexture,
  makeSeamlessMeadowTexture,
  toonMat,
} from './models';
import { CourtyardNavGrid } from './pathfinding';
import { BaseAnimalRig } from './rigs/BaseAnimalRig';
import type { DifficultyMode, GameUI, QualityMode, ZoomPreset } from './ui';

interface GrassInstance {
  x: number;
  z: number;
  scaleX: number;
  scaleY: number;
  rotY: number;
  phase: number;
  plume: boolean;
}

interface OccluderEntry {
  x: number;
  z: number;
  radius: number;
  materials: THREE.Material[];
}

interface WorldTrap {
  kind: 'banana' | 'whoopee' | 'duck';
  mesh: THREE.Group;
  x: number;
  z: number;
  vx: number;
  vz: number;
  life: number;
  quackTimer: number;
}

interface SmokeCloud {
  mesh: THREE.Group;
  x: number;
  z: number;
  r: number;
  life: number;
  maxLife: number;
}

interface Particle3D {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface KeyEntry {
  mesh: THREE.Group;
  x: number;
  z: number;
  collected: boolean;
}

interface PickupEntry {
  id: ItemId;
  mesh: THREE.Group;
  x: number;
  z: number;
  collected: boolean;
}

type KeeperMode =
  | 'patrol'
  | 'suspicious'
  | 'chase'
  | 'search'
  | 'lured'
  | 'windup'
  | 'swipe'
  | 'pinning'
  | 'recover'
  | 'slipped'
  | 'stunned'
  | 'panic';

interface KeeperAgent {
  rig: ArticulatedKeeper;
  swipeRing: THREE.Mesh;
  route: Vec2[];
  routeIdx: number;
  x: number;
  z: number;
  yaw: number;
  spinAngle: number;
  tiltBack: number;
  mode: KeeperMode;
  patrolPauseTimer: number;
  suspicion: number;
  lastKnownPos: Vec2;
  searchTimer: number;
  actionTimer: number;
  swipeTarget: Vec2;
  swipeHitChecked: boolean;
  netHeadScale: number;
  pathRecalcTimer: number;
  chaseTarget: Vec2;
  stuckTimer: number;
  lastCheckX: number;
  lastCheckZ: number;
}

const SLAB_W = WORLD.width + 2.4;
const SLAB_D = WORLD.depth + 2.4;
const CAM_OFF_X = 0;
const CAM_OFF_Z = 11.4;
const BILLBOARD_YAW = Math.atan2(CAM_OFF_X, CAM_OFF_Z);
const NET_REACH = 2.35;

const ITEM_PICKUP_SCALES: Record<ItemId, number> = {
  espresso: 2.15,
  berry: 1.95,
  box: 1.35,
  duck: 1.95,
  whoopee: 1.65,
  smoke: 1.95,
  airhorn: 2.15,
  balloons: 2.55,
};

const ZOOM_MULTS: Record<ZoomPreset, number> = {
  close: 0.85,
  med: 1.48,
  wide: 2.2,
  overview: 3.1,
};

const ENCLOSURE_CHEERS: Record<string, string[]> = {
  giraffe: ['GO!', 'RUN!', 'YOU GOT THIS!'],
  lion: ['ROAR!', 'BREAK FREE!', 'GO GO!'],
  panda: ['WHOO!', 'SNEAKY!', 'NICE!'],
  flamingo: ['FLAP!', 'FLY FREE!', 'YAY!'],
  otter: ['SPLASH!', 'WOOHOO!', 'GO!'],
};

export class ZooBreakGame {
  private container: HTMLElement;
  private ui: GameUI;
  private sfx = new SoundFX();
  private navGrid = new CourtyardNavGrid();

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private worldGroup = new THREE.Group();
  private camera: THREE.PerspectiveCamera;
  private hemi: THREE.HemisphereLight;
  private sun: THREE.DirectionalLight;

  private isEco = false;
  private difficultyMode: DifficultyMode = 'normal';
  private rafId = 0;
  private lastTs = 0;
  private elapsed = 0;
  private started = false;
  private paused = false;
  private finished = false;

  private currentLevel: LevelDef = LEVELS[0];
  private activeBiome: BaseBiome = ALL_BIOMES[0];
  private animalDef: PlayableAnimalDef = getAnimalDef('monkey');
  private playerRig: BaseAnimalRig;
  private playerShadowMesh: THREE.Mesh;
  private disguiseBoxMesh: THREE.Group;
  private balloonMesh: THREE.Group;
  private steerRing: THREE.Mesh;
  private waterCausticTex: THREE.CanvasTexture;
  private contactShadowTex: THREE.CanvasTexture;
  private envRT: THREE.WebGLRenderTarget | null = null;

  // Per-level dynamic world references
  private keepers: KeeperAgent[] = [];
  private pinningKeeper: KeeperAgent | null = null;
  private keys: KeyEntry[] = [];
  private pickups: PickupEntry[] = [];
  private traps: WorldTrap[] = [];
  private smokeClouds: SmokeCloud[] = [];
  private particles: Particle3D[] = [];
  private enclosures: { spec: { x: number; z: number; species: string }; live: LiveEnclosure; cheerCd: number }[] = [];
  private liveFountains: LiveFountain[] = [];
  private atmospherePoints: THREE.Points | null = null;
  private lamps: ParkLamp[] = [];
  private occluders: OccluderEntry[] = [];
  private rippleRings: THREE.Mesh[] = [];
  private gateHingeTop!: THREE.Group;
  private gateHingeBot!: THREE.Group;
  private grassMesh: THREE.InstancedMesh | null = null;
  private plumeMesh: THREE.InstancedMesh | null = null;
  private grassInstances: GrassInstance[] = [];
  private dummy = new THREE.Object3D();
  private projVec = new THREE.Vector3();
  private particleGeo = new THREE.SphereGeometry(0.11, 6, 6);

  // Player state
  private playerX = 0;
  private playerZ = 0;
  private playerVx = 0;
  private playerVz = 0;
  private playerYaw = Math.PI / 2;
  private playerHidden = false;
  private playerMoving = false;
  private hiddenTime = 0;
  private score = 0;
  private dashTimer = 0;
  private dashCd = 0;
  private camoTimer = 0;
  private chargeTimer = 0;
  private slideTimer = 0;
  private speedBoostTimer = 0;
  private balloonTimer = 0;
  private balloonLift = 0;
  private heldItems: ItemId[] = [];
  private boxDisguiseTimer = 0;
  private dodgeNoticeTimer = 0;
  private abilityNoticeText = '';
  private abilityNoticeTimer = 0;
  private itemRespawnTimer = 11.0;
  private dustTimer = 0;
  private cameraShake = 0;

  // Net capture state
  private netsUsed = 0;
  private netted = false;
  private breakFreeTaps = 0;
  private netShake = 0;
  private invulnTimer = 0;

  // Pointer steering
  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private pointerTarget: Vec2 | null = null;
  private pointerDownId: number | null = null;

  private keysCollected = 0;
  private gateOpen = false;
  private gateOpenProg = 0;

  private camTarget = new THREE.Vector3(0, 0.35, 0);
  private camDistScale = 1.0;
  private camHeight = 13.8;
  private zoomMult = 1.05;
  private targetZoomMult = 1.05;
  private camForward = new THREE.Vector3();
  private camRight = new THREE.Vector3();

  private minimapCtx: CanvasRenderingContext2D | null;

  constructor(container: HTMLElement, ui: GameUI) {
    this.container = container;
    this.ui = ui;
    this.minimapCtx = ui.minimapCanvas.getContext('2d');

    this.scene = new THREE.Scene();
    this.scene.add(this.worldGroup);
    this.camera = new THREE.PerspectiveCamera(28, 16 / 9, 0.5, 320);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.container.appendChild(this.renderer.domElement);

    this.hemi = new THREE.HemisphereLight(0xfff9de, 0x527236, 1.25);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xffe8ae, 1.65);
    this.sun.position.set(14, 19, 9);
    this.sun.castShadow = true;
    this.sun.shadow.camera.left = -18;
    this.sun.shadow.camera.right = 18;
    this.sun.shadow.camera.top = 15;
    this.sun.shadow.camera.bottom = -15;
    this.sun.shadow.camera.near = 2;
    this.sun.shadow.camera.far = 56;
    this.sun.shadow.bias = -0.0008;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    const rim = new THREE.DirectionalLight(0xb2e0ff, 0.35);
    rim.position.set(-10, 7, -8);
    this.scene.add(rim);

    this.waterCausticTex = makeWaterCausticTexture();
    this.contactShadowTex = makeContactShadowTexture();

    // Persistent player & helper visuals
    this.playerRig = createPlayableAnimalRig(this.animalDef.id);
    this.playerRig.root.scale.setScalar(this.animalDef.rigScale);
    this.scene.add(this.playerRig.root);

    const shGeo = new THREE.PlaneGeometry(1.75, 1.75);
    shGeo.rotateX(-Math.PI / 2);
    this.playerShadowMesh = new THREE.Mesh(
      shGeo,
      new THREE.MeshBasicMaterial({
        map: this.contactShadowTex,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      })
    );
    this.playerShadowMesh.position.y = 0.025;
    this.playerShadowMesh.renderOrder = 2;
    this.scene.add(this.playerShadowMesh);

    this.disguiseBoxMesh = buildCardboardBox3D(1.15);
    this.disguiseBoxMesh.visible = false;
    this.scene.add(this.disguiseBoxMesh);

    this.balloonMesh = buildItemPickup3D('balloons');
    this.balloonMesh.scale.setScalar(3.0);
    this.balloonMesh.visible = false;
    this.scene.add(this.balloonMesh);

    const srGeo = new THREE.RingGeometry(0.24, 0.34, 24);
    srGeo.rotateX(-Math.PI / 2);
    this.steerRing = new THREE.Mesh(
      srGeo,
      new THREE.MeshBasicMaterial({ color: 0xffe490, transparent: true, opacity: 0.78, depthWrite: false, side: THREE.DoubleSide })
    );
    this.steerRing.position.y = 0.04;
    this.steerRing.visible = false;
    this.scene.add(this.steerRing);

    this.bindPointerSteering();
    this.zoomMult = ZOOM_MULTS[this.ui.getZoomPreset()];
    this.targetZoomMult = this.zoomMult;

    this.loadLevel('savanna');
    this.setQuality('auto');
    this.difficultyMode = this.ui.getDifficultyMode();
    this.onResize();
    window.addEventListener('resize', this.onResize);

    (window as unknown as Record<string, unknown>).__ZOO_DEBUG__ = {
      getState: () => ({
        level: this.currentLevel.id,
        biome: this.activeBiome.id,
        animal: this.animalDef.id,
        zoom: this.ui.getZoomPreset(),
        score: this.score,
        keepersCount: this.keepers.length,
        player: {
          x: this.playerX,
          z: this.playerZ,
          hidden: this.playerHidden,
          netted: this.netted,
          disguised: this.boxDisguiseTimer > 0,
          camo: this.camoTimer > 0,
          floating: this.balloonTimer > 0,
          heldItem: this.heldItems[0] ?? null,
          heldItems: [...this.heldItems],
        },
        keepers: this.keepers.map((k) => ({ x: k.x, z: k.z, mode: k.mode, spinAngle: k.spinAngle })),
        smokeClouds: this.smokeClouds.length,
        paused: this.paused,
        netsUsed: this.netsUsed,
        maxNets: this.animalDef.maxNets,
        keysCollected: this.keysCollected,
        keysTotal: this.keys.length,
        gateOpen: this.gateOpen,
        finished: this.finished,
      }),
      loadLevel: (id: BiomeId) => this.loadLevel(id),
      selectAnimal: (id: PlayableAnimalId) => this.selectAnimal(id),
      setZoom: (preset: ZoomPreset) => this.setZoomPreset(preset),
      giveItem: (id: ItemId) => {
        if (this.heldItems.length < 3) this.heldItems.push(id);
      },
      reset: () => this.resetLevel(),
    };
  }

  private clearWorldGroup(): void {
    while (this.worldGroup.children.length > 0) {
      const child = this.worldGroup.children[0];
      this.worldGroup.remove(child);
    }
    this.keepers = [];
    this.pinningKeeper = null;
    this.keys = [];
    this.pickups = [];
    this.traps = [];
    this.smokeClouds = [];
    this.particles = [];
    this.enclosures = [];
    this.liveFountains = [];
    this.atmospherePoints = null;
    this.lamps = [];
    this.occluders = [];
    this.rippleRings = [];
    this.grassMesh = null;
    this.plumeMesh = null;
    this.grassInstances = [];
  }

  private buildBiomeEnvMap(): void {
    if (this.envRT) {
      this.envRT.dispose();
      this.envRT = null;
    }
    const L = this.activeBiome.lighting;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(L.hemiSky);
    const skyLight = new THREE.HemisphereLight(L.hemiSky, L.hemiGround, 1.4);
    const sunOrb = new THREE.Mesh(
      new THREE.SphereGeometry(2, 8, 8),
      new THREE.MeshBasicMaterial({ color: L.sunColor })
    );
    sunOrb.position.set(12, 18, 10);
    envScene.add(skyLight, sunOrb);
    this.envRT = pmrem.fromScene(envScene, 0.04);
    this.scene.environment = this.envRT.texture;
    pmrem.dispose();
  }

  private buildBiomeAtmosphere(): void {
    const id = this.activeBiome.id;
    const count = id === 'alpine' ? 200 : id === 'twilight' ? 110 : 95;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * (WORLD.width + 14);
      positions[i * 3 + 1] = 0.6 + Math.random() * 8.5;
      positions[i * 3 + 2] = (Math.random() - 0.5) * (WORLD.depth + 14);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const colorMap: Record<BiomeId, number> = {
      savanna: 0xffe6a8,
      rainforest: 0xc8f5c4,
      coastal: 0xe6f9ff,
      desert: 0xf4d292,
      alpine: 0xffffff,
      twilight: 0xffe870,
    };
    const mat = new THREE.PointsMaterial({
      color: colorMap[id] ?? 0xffffff,
      size: id === 'twilight' ? 0.34 : id === 'alpine' ? 0.28 : 0.22,
      transparent: true,
      opacity: id === 'twilight' ? 0.88 : id === 'alpine' ? 0.82 : 0.48,
      depthWrite: false,
      blending: id === 'twilight' ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const pts = new THREE.Points(geo, mat);
    pts.renderOrder = 22;
    this.atmospherePoints = pts;
    this.worldGroup.add(pts);
  }

  loadLevel(id: BiomeId): void {
    this.clearWorldGroup();
    this.currentLevel = getLevelById(id);
    this.activeBiome = getBiomeById(id);
    setActiveLevel(this.currentLevel);
    this.navGrid.rebuild();

    // Lighting & extended fog (crisp even in Overview 3.15× zoom on 76x56m parks!)
    const L = this.activeBiome.lighting;
    this.scene.background = new THREE.Color(L.bgColor);
    this.scene.fog = new THREE.Fog(L.fogColor, 75, 190);
    this.hemi.color.setHex(L.hemiSky);
    this.hemi.groundColor.setHex(L.hemiGround);
    this.hemi.intensity = L.hemiIntensity;
    this.sun.color.setHex(L.sunColor);
    this.sun.intensity = L.sunIntensity;
    this.renderer.toneMappingExposure = L.exposure;
    this.buildBiomeEnvMap();
    this.buildBiomeAtmosphere();

    // 1. Seamless biome-themed meadow + transparent path overlay + outer scenery
    this.buildLevelGround();

    // 2. Scenic OFF-PATH ponds (never puddles on cobblestones!)
    this.currentLevel.ponds.forEach((p) => this.buildPond3D(p));

    // 3. All fenced spectator enclosures using realistic per-species animal scales!
    const pal = this.activeBiome.palette;
    const specScales: Record<string, [number, number]> = {
      giraffe: [1.85, 1.52],
      lion: [2.25, 1.92],
      panda: [2.0, 1.68],
      flamingo: [1.62, 1.38],
      otter: [1.75, 1.48],
    };
    this.currentLevel.enclosures.forEach((enc) => {
      const [s1, s2] = specScales[enc.species] ?? [2.1, 1.75];
      const animals = [
        createSpectatorAnimalRig(enc.species, s1),
        createSpectatorAnimalRig(enc.species, s2),
      ];
      const live = buildGiraffeEnclosure3D(
        enc.x,
        enc.z,
        enc.rx,
        enc.rz,
        animals,
        enc.label,
        enc.floorColor ?? pal.enclosureFloor,
        enc.species
      );
      this.worldGroup.add(live.group);
      this.enclosures.push({ spec: { x: enc.x, z: enc.z, species: enc.species }, live, cheerCd: 0 });
    });

    // 4. Fences, benches, kiosk, trees, shrubs, tall grass, lampposts, exit gate
    this.buildFencesAndProps();
    this.buildTallGrassInstanced();

    this.currentLevel.lamps.forEach((pt) => {
      const lamp = buildLamppost3D(pt.x, pt.z);
      lamp.light.intensity = L.lampsLit ? 3.2 : 0;
      lamp.pool.visible = L.lampsLit;
      lamp.bulbMat.color.setHex(L.lampsLit ? 0xffe898 : 0xdad4be);
      this.worldGroup.add(lamp.group);
      this.lamps.push(lamp);
    });

    const gate = buildExitWallAndGate3D(makeBrickTexture());
    gate.group.position.set(this.currentLevel.gatePos.x, 0, this.currentLevel.gatePos.z);
    this.worldGroup.add(gate.group);
    this.gateHingeTop = gate.hingeTop;
    this.gateHingeBot = gate.hingeBot;
    this.registerOccluder(gate.group, this.currentLevel.gatePos.x, this.currentLevel.gatePos.z + 1.5, 2.2);

    // 5. Golden keys
    this.currentLevel.keys.forEach((kp) => {
      const mesh = buildGoldenKey3D();
      mesh.scale.setScalar(1.95);
      mesh.position.set(kp.x, 0.96, kp.z);
      this.worldGroup.add(mesh);
      this.keys.push({ mesh, x: kp.x, z: kp.z, collected: false });
    });

    // 6. Item pickups (balanced randomized variety including Balloons & Airhorn!)
    this.currentLevel.items.forEach((it) => {
      const id = pickWeightedItem();
      const mesh = buildItemPickup3D(id);
      mesh.scale.setScalar(ITEM_PICKUP_SCALES[id]);
      mesh.position.set(it.x, 0.55, it.z);
      this.worldGroup.add(mesh);
      this.pickups.push({ id, mesh, x: it.x, z: it.z, collected: false });
    });

    // 7. Spawn 3–6 independent keepers!
    const swGeo = new THREE.RingGeometry(0.72, 0.92, 24);
    swGeo.rotateX(-Math.PI / 2);
    this.currentLevel.keeperRoutes.forEach((route) => {
      const rig = buildKeeper3D();
      rig.root.scale.setScalar(1.55);
      rig.flashlightGroup.visible = L.keeperFlashlight;
      rig.flashlightLight.visible = L.keeperFlashlight && !this.isEco;
      rig.visionArc.visible = L.keeperFlashlight;
      rig.visionRim.visible = L.keeperFlashlight;
      rig.hearingRing.visible = false;
      if (L.keeperFlashlight) {
        rig.visionArc.scale.set(0.533, 1, 1.09);
        rig.visionRim.scale.set(0.533, 1, 1.09);
      }
      const kShGeo = new THREE.PlaneGeometry(1.18, 1.18);
      kShGeo.rotateX(-Math.PI / 2);
      const kSh = new THREE.Mesh(
        kShGeo,
        new THREE.MeshBasicMaterial({
          map: this.contactShadowTex,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
        })
      );
      kSh.position.y = 0.015;
      kSh.renderOrder = 2;
      rig.root.add(kSh);
      rig.root.position.set(route[0].x, 0, route[0].z);
      this.worldGroup.add(rig.root);

      const swipeRing = new THREE.Mesh(
        swGeo,
        new THREE.MeshBasicMaterial({ color: 0xff6b52, transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide })
      );
      swipeRing.position.y = 0.045;
      swipeRing.visible = false;
      this.worldGroup.add(swipeRing);

      this.keepers.push({
        rig,
        swipeRing,
        route,
        routeIdx: 1 % route.length,
        x: route[0].x,
        z: route[0].z,
        yaw: -Math.PI / 2,
        spinAngle: 0,
        tiltBack: 0,
        mode: 'patrol',
        patrolPauseTimer: 0,
        suspicion: 0,
        lastKnownPos: { ...this.currentLevel.spawn },
        searchTimer: 0,
        actionTimer: 0,
        swipeTarget: { x: 0, z: 0 },
        swipeHitChecked: false,
        netHeadScale: 1,
        pathRecalcTimer: 0,
        chaseTarget: { ...this.currentLevel.spawn },
        stuckTimer: 0,
        lastCheckX: route[0].x,
        lastCheckZ: route[0].z,
      });
    });

    this.ui.setLevel(this.currentLevel, this.activeBiome);
    this.resetLevel();
    if (this.started) {
      this.ui.showParkToast(this.currentLevel, this.activeBiome);
    }
  }

  private buildLevelGround(): void {
    const pal = this.activeBiome.palette;
    const meadowTex = makeSeamlessMeadowTexture(64, 64, pal);
    const meadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(420, 420),
      new THREE.MeshStandardMaterial({ map: meadowTex, roughness: 0.94 })
    );
    meadowPlane.rotation.x = -Math.PI / 2;
    meadowPlane.position.y = 0;
    meadowPlane.receiveShadow = true;
    this.worldGroup.add(meadowPlane);

    const pathTex = makePathOverlayTexture(SLAB_W, SLAB_D, {
      paths: this.currentLevel.paths,
      plazas: this.currentLevel.plazas,
      grassPatches: this.currentLevel.grassPatches,
      kioskPos: this.currentLevel.kioskPos,
      iceZones: this.currentLevel.iceZones,
      pathMortar: pal.pathMortar,
      pathStones: pal.pathStones,
      pathCurb: pal.pathCurb,
    });
    const pathOverlay = new THREE.Mesh(
      new THREE.PlaneGeometry(SLAB_W, SLAB_D),
      new THREE.MeshStandardMaterial({
        map: pathTex,
        transparent: true,
        roughness: 0.88,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    );
    pathOverlay.rotation.x = -Math.PI / 2;
    pathOverlay.position.y = 0.012;
    pathOverlay.receiveShadow = true;
    this.worldGroup.add(pathOverlay);

    // Outer background park scenery ring well beyond the 76x56m park (zero awkward edge!)
    const outerTrees: [number, number, number][] = [
      [-44, -30, 1.75],
      [-24, -33, 1.65],
      [0, -34, 1.75],
      [24, -33, 1.65],
      [44, -29, 1.75],
      [46, -4, 1.6],
      [45, 28, 1.6],
      [-46, 0, 1.65],
      [-44, 29, 1.55],
      [-18, 33, 1.55],
      [17, 33, 1.58],
    ];
    outerTrees.forEach(([tx, tz, sc], idx) => {
      const tree = buildSmoothPropCard('./assets/tree.png', 3.55 * sc, 3.35 * sc, -0.08);
      tree.position.set(tx, 0, tz);
      tree.rotation.y = BILLBOARD_YAW;
      if (idx % 2 === 1) tree.scale.x = -1;
      this.worldGroup.add(tree);
    });

    const rockMat = toonMat(0x9a8f7b);
    const bushMat = toonMat(pal.grassBladeColor);
    const outerProps: [number, number, number, boolean][] = [
      [-41, -12, 0.9, false],
      [-41.5, 13.5, 0.98, true],
      [41.5, -13.5, 0.92, false],
      [41, 14.5, 0.88, true],
      [-13, -30, 1.0, true],
      [13, -30.5, 0.92, false],
      [-9, 30, 0.88, true],
      [19, 29.8, 0.92, false],
    ];
    outerProps.forEach(([px, pz, r, isBush]) => {
      const m = new THREE.Mesh(
        new THREE.DodecahedronGeometry(r, isBush ? 1 : 0),
        isBush ? bushMat : rockMat
      );
      m.scale.set(1.25, isBush ? 0.78 : 0.62, 1.05);
      m.position.set(px, r * 0.35, pz);
      m.castShadow = true;
      m.receiveShadow = true;
      this.worldGroup.add(m);
    });
  }

  private buildPond3D(pond: LevelDef['ponds'][number]): void {
    const bank = new THREE.Mesh(
      new THREE.CylinderGeometry(pond.rx + 0.16, pond.rx + 0.24, 0.12, 28),
      toonMat(0x8c7b59)
    );
    bank.scale.set(1, 1, pond.rz / pond.rx);
    bank.position.set(pond.x, -0.01, pond.z);
    bank.receiveShadow = true;
    this.worldGroup.add(bank);

    const water = new THREE.Mesh(
      new THREE.CylinderGeometry(pond.rx, pond.rx * 0.96, 0.08, 28),
      new THREE.MeshPhysicalMaterial({
        color: this.activeBiome.palette.waterColor,
        map: this.waterCausticTex,
        roughness: 0.12,
        metalness: 0.08,
        clearcoat: 0.88,
        clearcoatRoughness: 0.14,
        transparent: true,
        opacity: 0.92,
      })
    );
    water.scale.set(1, 1, pond.rz / pond.rx);
    water.position.set(pond.x, 0.03, pond.z);
    water.receiveShadow = true;
    this.worldGroup.add(water);

    const rockMat = toonMat(0x978e7c);
    pond.rocks.forEach((r) => {
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r.r, 0), rockMat);
      m.scale.set(1.15, 0.65, 1.0);
      m.position.set(r.x, 0.12, r.z);
      m.castShadow = true;
      m.receiveShadow = true;
      this.worldGroup.add(m);
    });

    const padMat = toonMat(0x4f9f46);
    pond.lilies.forEach((lp) => {
      const pad = new THREE.Mesh(
        new THREE.CylinderGeometry(lp.r, lp.r, 0.03, 14, 1, false, 0.3, Math.PI * 1.85),
        padMat
      );
      pad.position.set(lp.x, 0.08, lp.z);
      this.worldGroup.add(pad);
      if (lp.bloom) {
        const lotus = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.12, 7), toonMat(0xf7a4be));
        lotus.rotation.x = Math.PI;
        lotus.position.set(lp.x - 0.05, 0.13, lp.z - 0.02);
        this.worldGroup.add(lotus);
      }
    });

    const ringGeo = new THREE.TorusGeometry(0.4, 0.015, 6, 22);
    ringGeo.rotateX(Math.PI / 2);
    const r1 = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45 }));
    r1.position.set(pond.x - 0.28, 0.085, pond.z - 0.08);
    this.worldGroup.add(r1);
    this.rippleRings.push(r1);
  }

  private buildFencesAndProps(): void {
    const pal = this.activeBiome.palette;
    const fenceTex = makeWoodPlankTexture(1, 1);
    const woodMat = toonMat(pal.fenceWood, { map: fenceTex });
    const railMat = toonMat(pal.fenceWood, { map: fenceTex });

    this.currentLevel.fences.forEach((run) => {
      run.points.forEach((pt, idx) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.072, 0.72, 8), woodMat);
        post.position.set(pt.x, 0.36, pt.z);
        post.castShadow = true;
        this.worldGroup.add(post);

        if (idx < run.points.length - 1) {
          const nxt = run.points[idx + 1];
          const dx = nxt.x - pt.x;
          const dz = nxt.z - pt.z;
          const len = Math.hypot(dx, dz);
          const ang = Math.atan2(dz, dx);
          [0.26, 0.52].forEach((ry) => {
            const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.065, 0.055), railMat);
            rail.position.set((pt.x + nxt.x) / 2, ry, (pt.z + nxt.z) / 2);
            rail.rotation.y = -ang;
            rail.castShadow = true;
            this.worldGroup.add(rail);
          });
        }
      });
    });

    this.currentLevel.benches.forEach((b) => {
      const bench = buildParkBench3D();
      bench.scale.setScalar(1.62);
      bench.position.set(b.x, 0, b.z);
      bench.rotation.y = b.yaw;
      this.worldGroup.add(bench);
    });

    const biomeUmbrellas: Record<BiomeId, number[]> = {
      savanna: [0xd95b43, 0xe2a83b, 0xc87432],
      rainforest: [0x2e8f5b, 0xe2b43b, 0x3b8ea5],
      coastal: [0x2b6cb0, 0xeb6a58, 0xf2f0e6],
      desert: [0xd47d3b, 0x3ca3a0, 0xe4b85b],
      alpine: [0xb83b44, 0x3f6f96, 0xe8ecee],
      twilight: [0xe6a13c, 0x5c6bc0, 0xd46a4e],
    };
    const umbrellaColors = biomeUmbrellas[this.activeBiome.id] ?? [0xd95b43, 0x3b8ea5, 0xe2a83b];
    this.currentLevel.zooProps.forEach((zp, idx) => {
      let mesh: THREE.Group;
      if (zp.kind === 'fountain') {
        const live = buildZooFountain3D(pal.waterColor, this.waterCausticTex);
        this.liveFountains.push(live);
        mesh = live.group;
        mesh.scale.setScalar(1.22);
      } else if (zp.kind === 'picnic') {
        mesh = buildPicnicArea3D(umbrellaColors[idx % umbrellaColors.length]);
        mesh.scale.setScalar(1.28);
      } else if (zp.kind === 'planter') {
        mesh = buildFlowerPlanter3D();
        mesh.scale.setScalar(1.25);
      } else {
        mesh = buildZooSignpost3D();
        mesh.scale.setScalar(1.3);
      }
      mesh.position.set(zp.x, 0, zp.z);
      if (zp.yaw) mesh.rotation.y = zp.yaw;
      this.worldGroup.add(mesh);
    });

    const kiosk = buildSmoothPropCard('./assets/kiosk.png', 3.1, 3.06, -0.08);
    kiosk.position.set(this.currentLevel.kioskPos.x - 0.25, 0, this.currentLevel.kioskPos.z + 0.1);
    kiosk.rotation.y = BILLBOARD_YAW;
    this.worldGroup.add(kiosk);

    this.currentLevel.trees.forEach((t, i) => {
      const w = 3.55 * t.scale;
      const h = 3.35 * t.scale;
      const tree = buildSmoothPropCard('./assets/tree.png', w, h, -0.08);
      tree.position.set(t.x, 0, t.z);
      tree.rotation.y = BILLBOARD_YAW;
      if (i % 2 === 1) tree.scale.x = -1;
      this.worldGroup.add(tree);
      if (t.z > 1.5) {
        this.registerOccluder(tree, t.x, t.z, 2.2);
      }
    });

    this.currentLevel.shrubs.forEach((s) => {
      const g = new THREE.Group();
      g.position.set(s.x, 0, s.z);
      g.scale.setScalar(s.scale);
      if (s.kind === 'fern') {
        const fernMat = toonMat(pal.grassBladeColor);
        for (let i = 0; i < 6; i++) {
          const frond = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.56, 4), fernMat);
          frond.rotation.z = 0.62;
          frond.rotation.y = (i / 6) * Math.PI * 2;
          frond.position.y = 0.2;
          g.add(frond);
        }
      } else if (s.kind === 'bush') {
        const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 1), toonMat(pal.grassBladeColor));
        bush.scale.set(1.2, 0.85, 1.05);
        bush.position.y = 0.24;
        bush.castShadow = true;
        g.add(bush);
      } else {
        const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), toonMat(pal.grassBladeColor));
        bush.position.y = 0.16;
        g.add(bush);
        [0xff90b3, 0xffe066, 0xffffff].forEach((fc, idx) => {
          const fl = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 6), toonMat(fc));
          fl.position.set((idx - 1) * 0.14, 0.3, (idx % 2) * 0.1);
          g.add(fl);
        });
      }
      this.worldGroup.add(g);
    });
  }

  private buildTallGrassInstanced(): void {
    const pal = this.activeBiome.palette;
    const bladeGeo = new THREE.PlaneGeometry(0.14, 0.92, 1, 4);
    bladeGeo.translate(0, 0.46, 0);
    const pos = bladeGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const t = y / 0.92;
      pos.setX(i, pos.getX(i) * (1 - t * 0.78));
      pos.setZ(i, Math.pow(t, 2) * 0.18);
    }
    bladeGeo.computeVertexNormals();

    const plumeGeo = new THREE.CylinderGeometry(0.025, 0.042, 0.22, 6);
    plumeGeo.translate(0, 0.96, 0.18);

    let seed = 4242;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const instances: GrassInstance[] = [];
    this.currentLevel.grassPatches.forEach((patch) => {
      patch.lobes.forEach((l) => {
        const count = 36;
        for (let i = 0; i < count; i++) {
          const ang = rand() * Math.PI * 2;
          const r = Math.sqrt(rand()) * 0.92;
          instances.push({
            x: l.x + Math.cos(ang) * l.rx * r,
            z: l.z + Math.sin(ang) * l.rz * r,
            scaleX: 0.78 + rand() * 0.48,
            scaleY: 0.72 + rand() * 0.56,
            rotY: rand() * Math.PI * 2,
            phase: rand() * Math.PI * 2,
            plume: rand() > 0.76,
          });
        }
      });
    });

    this.grassInstances = instances;
    if (instances.length === 0) return;

    const bladeMat = toonMat(pal.grassBladeColor, { side: THREE.DoubleSide });
    this.grassMesh = new THREE.InstancedMesh(bladeGeo, bladeMat, instances.length);
    this.grassMesh.castShadow = false;
    this.grassMesh.receiveShadow = true;

    const plumeCount = instances.filter((g) => g.plume).length;
    const plumeMat = toonMat(pal.grassPlumeColor);
    this.plumeMesh = new THREE.InstancedMesh(plumeGeo, plumeMat, Math.max(1, plumeCount));

    this.worldGroup.add(this.grassMesh, this.plumeMesh);
  }

  private registerOccluder(obj: THREE.Object3D, x: number, z: number, radius: number): void {
    const mats: THREE.Material[] = [];
    obj.traverse((child) => {
      const m = (child as THREE.Mesh).material;
      if (m && !Array.isArray(m) && (m as THREE.MeshStandardMaterial).opacity !== undefined) {
        if ((m as THREE.MeshBasicMaterial).colorWrite === false) return;
        const cloned = m.clone();
        cloned.transparent = true;
        (child as THREE.Mesh).material = cloned;
        mats.push(cloned);
      }
    });
    if (mats.length > 0) {
      this.occluders.push({ x, z, radius, materials: mats });
    }
  }

  private bindPointerSteering(): void {
    const dom = this.renderer.domElement;

    const projectToGround = (clientX: number, clientY: number): Vec2 | null => {
      const rect = dom.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1
      );
      this.raycaster.setFromCamera(ndc, this.camera);
      const hit = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(this.groundPlane, hit)) {
        return { x: hit.x, z: hit.z };
      }
      return null;
    };

    dom.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      this.pointerDownId = e.pointerId;
      dom.setPointerCapture(e.pointerId);
      if (this.netted) {
        this.handleBreakFreeTap();
        return;
      }
      const pt = projectToGround(e.clientX, e.clientY);
      if (pt) this.pointerTarget = pt;
    });

    dom.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.pointerDownId) return;
      const pt = projectToGround(e.clientX, e.clientY);
      if (pt) this.pointerTarget = pt;
    });

    const release = (e: PointerEvent) => {
      if (e.pointerId !== this.pointerDownId) return;
      this.pointerDownId = null;
      if (e.pointerType === 'touch') {
        this.pointerTarget = null;
      }
    };
    dom.addEventListener('pointerup', release);
    dom.addEventListener('pointercancel', release);
  }

  toggleMute(): boolean {
    this.sfx.muted = !this.sfx.muted;
    return this.sfx.muted;
  }

  setZoomPreset(preset: ZoomPreset): void {
    this.targetZoomMult = ZOOM_MULTS[preset];
  }

  startCampaign(): void {
    this.started = true;
    this.paused = false;
    this.ui.setRunMode(true);
    this.loadLevel('savanna');
  }

  startLevel(id: BiomeId): void {
    this.started = true;
    this.paused = false;
    this.ui.setRunMode(false);
    this.loadLevel(id);
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.pointerTarget = null;
    }
  }

  pauseForMenu(): void {
    this.started = false;
    this.paused = false;
    this.pointerTarget = null;
  }

  nextLevel(): void {
    this.started = true;
    this.paused = false;
    const nextIdx = (this.currentLevel.index + 1) % LEVELS.length;
    this.loadLevel(LEVELS[nextIdx].id);
  }

  private spawnPopup(x: number, y: number, z: number, text: string, color = '#ffe074'): void {
    this.projVec.set(x, y, z).project(this.camera);
    if (this.projVec.z > 1) return;
    const sx = (this.projVec.x * 0.5 + 0.5) * window.innerWidth;
    const sy = (-this.projVec.y * 0.5 + 0.5) * window.innerHeight;
    this.ui.spawnWorldPopup(sx, sy, text, color);
  }

  private spawnBurstParticles(x: number, y: number, z: number, color: number, count = 8, speed = 2.6): void {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.particleGeo, mat.clone());
      m.position.set(x, y, z);
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      const spd = speed * (0.55 + Math.random() * 0.75);
      this.worldGroup.add(m);
      this.particles.push({
        mesh: m,
        vx: Math.cos(ang) * spd,
        vy: 1.5 + Math.random() * 1.9,
        vz: Math.sin(ang) * spd,
        life: 0.55 + Math.random() * 0.25,
        maxLife: 0.75,
      });
    }
  }

  private spawnSmokeCloud(x: number, z: number): void {
    const g = new THREE.Group();
    g.position.set(x, 0.15, z);
    const puffs: [number, number, number, number][] = [
      [0, 1.15, 0, 1.65],
      [-1.15, 0.95, 0.65, 1.32],
      [1.2, 1.0, -0.55, 1.35],
      [0.55, 1.4, 1.05, 1.25],
      [-0.85, 1.3, -1.0, 1.25],
      [0.08, 1.95, 0.12, 1.15],
      [-0.45, 1.7, 0.55, 1.05],
      [0.55, 1.65, -0.55, 1.05],
    ];
    puffs.forEach(([px, py, pz, r]) => {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(r, 12, 10),
        new THREE.MeshStandardMaterial({
          color: 0xe6eef4,
          emissive: 0xaab8c4,
          emissiveIntensity: 0.28,
          roughness: 0.92,
          transparent: true,
          opacity: 0.88,
          depthWrite: false,
        })
      );
      m.position.set(px, py, pz);
      m.renderOrder = 25;
      g.add(m);
    });
    const ringGeo = new THREE.RingGeometry(2.35, 2.6, 36);
    ringGeo.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: 0xeef5fa,
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    ring.position.y = 0.04;
    ring.renderOrder = 24;
    g.add(ring);
    this.worldGroup.add(g);
    this.smokeClouds.push({ mesh: g, x, z, r: 2.6, life: 4.5, maxLife: 4.5 });
  }

  private getTapsToBreakFree(): number {
    // Escalating escape challenge: 1st net = 5 taps, 2nd = 8 taps, 3rd (Elephant) = 11 taps
    return 5 + Math.max(0, this.netsUsed - 1) * 3;
  }

  selectAnimal(id: PlayableAnimalId): void {
    const def = getAnimalDef(id);
    this.animalDef = def;
    this.scene.remove(this.playerRig.root);
    this.playerRig = createPlayableAnimalRig(def.id);
    this.playerRig.root.scale.setScalar(def.rigScale);
    this.playerRig.root.position.set(this.playerX, 0.02, this.playerZ);
    this.playerRig.root.rotation.y = this.playerYaw;
    this.scene.add(this.playerRig.root);

    this.dashTimer = 0;
    this.dashCd = 0;
    this.camoTimer = 0;
    this.chargeTimer = 0;
    this.slideTimer = 0;
    this.ui.setAnimal(def);
    this.ui.setNets(this.netsUsed, def.maxNets);
    this.ui.setDashCooldown(0);
    this.sfx.playItemPickup();
  }

  triggerDash(): void {
    if (!this.started || this.paused || this.finished || this.netted || this.dashCd > 0) return;
    this.boxDisguiseTimer = 0;
    this.dashCd = this.animalDef.abilityCd;

    switch (this.animalDef.id) {
      case 'monkey': {
        this.spawnTrap('banana');
        this.dashTimer = 0.34;
        this.setNotice('Banana Peel Dropped!', 0.9);
        this.spawnPopup(this.playerX, 1.35, this.playerZ, 'PEEL!', '#ffe159');
        this.sfx.playDash();
        break;
      }
      case 'cheetah':
        this.dashTimer = 1.1;
        this.setNotice('Cheetah Sprint!', 1.0);
        this.spawnPopup(this.playerX, 1.35, this.playerZ, 'ZOOM!', '#ffba52');
        this.spawnBurstParticles(this.playerX, 0.2, this.playerZ, 0xe8d5a8, 6, 2.0);
        this.sfx.playDash();
        break;
      case 'elephant':
        this.chargeTimer = 0.78;
        this.dashTimer = 0.78;
        this.setNotice('Elephant Charge!', 0.95);
        this.spawnPopup(this.playerX, 1.55, this.playerZ, 'CHARGE!', '#a8d5ff');
        this.sfx.playDash();
        break;
      case 'penguin':
        this.slideTimer = 0.85;
        this.dashTimer = 0.85;
        this.setNotice('Belly Slide!', 0.9);
        this.spawnPopup(this.playerX, 1.25, this.playerZ, 'SLIDE!', '#9ee7ff');
        this.spawnBurstParticles(this.playerX, 0.15, this.playerZ, 0xd8f3ff, 6, 1.8);
        this.sfx.playDash();
        break;
      case 'chameleon':
        this.camoTimer = 3.8;
        this.setNotice('Chameleon Camo!', 1.0);
        this.spawnPopup(this.playerX, 1.3, this.playerZ, 'CAMO!', '#7cf08f');
        this.sfx.playBoxToggle();
        break;
    }
  }

  private spawnTrap(kind: 'banana' | 'whoopee' | 'duck'): void {
    const offset = kind === 'duck' ? 1.05 : -0.78;
    const tx = this.playerX + Math.sin(this.playerYaw) * offset;
    const tz = this.playerZ + Math.cos(this.playerYaw) * offset;
    const mesh = kind === 'banana' ? buildBananaPeel3D() : buildItemPickup3D(kind);
    mesh.scale.setScalar(kind === 'banana' ? 2.7 : kind === 'whoopee' ? 1.75 : 1.95);
    mesh.position.set(tx, 0.08, tz);
    this.worldGroup.add(mesh);
    const throwSpd = kind === 'duck' ? 6.2 : 0;
    this.traps.push({
      kind,
      mesh,
      x: tx,
      z: tz,
      vx: Math.sin(this.playerYaw) * throwSpd,
      vz: Math.cos(this.playerYaw) * throwSpd,
      life: kind === 'duck' ? 8.5 : 16,
      quackTimer: 0.45,
    });
  }

  private setNotice(text: string, sec = 1.0): void {
    this.abilityNoticeText = text;
    this.abilityNoticeTimer = sec;
  }

  triggerItem(): void {
    if (!this.started || this.paused || this.finished || this.netted) return;
    if (this.boxDisguiseTimer > 0) {
      this.boxDisguiseTimer = 0;
      this.sfx.playBoxToggle();
      return;
    }
    if (this.heldItems.length === 0) return;
    const item = this.heldItems.shift()!;

    switch (item) {
      case 'box':
        this.boxDisguiseTimer = 4.8;
        this.setNotice('Box Disguise!', 0.95);
        this.spawnPopup(this.playerX, 1.35, this.playerZ, 'BOXED!', '#f4d28b');
        this.sfx.playBoxToggle();
        break;
      case 'smoke':
        this.spawnSmokeCloud(this.playerX, this.playerZ);
        this.setNotice('Smoke Cloud! LOS Blocked!', 1.15);
        this.spawnPopup(this.playerX, 1.45, this.playerZ, 'SMOKE!', '#e2eef5');
        this.spawnBurstParticles(this.playerX, 0.4, this.playerZ, 0xcfdbe2, 10, 2.4);
        this.sfx.playSmoke();
        break;
      case 'whoopee':
        this.spawnTrap('whoopee');
        this.setNotice('Whoopee Trap Planted!', 1.0);
        this.spawnPopup(this.playerX, 1.25, this.playerZ, 'TRAP!', '#ff85b3');
        this.sfx.playBoxToggle();
        break;
      case 'duck':
        this.spawnTrap('duck');
        this.setNotice('Decoy Duck Tossed!', 1.0);
        this.spawnPopup(this.playerX, 1.35, this.playerZ, 'QUACK!', '#ffe052');
        this.sfx.playDuck();
        break;
      case 'airhorn': {
        let hit = 0;
        this.keepers.forEach((k) => {
          if (Math.hypot(k.x - this.playerX, k.z - this.playerZ) < 7.2 && k.mode !== 'pinning') {
            k.mode = 'panic';
            k.actionTimer = 4.2;
            k.swipeRing.visible = false;
            this.spawnPopup(k.x, 1.9, k.z, 'PANIC!', '#ff7652');
            hit++;
          }
        });
        this.cameraShake = 0.24;
        this.spawnPopup(this.playerX, 1.5, this.playerZ, 'HOOOONK!', '#ff6b4a');
        this.setNotice(hit > 0 ? 'Airhorn! Keepers Fleeing!' : 'Airhorn Blast!', 1.2);
        this.sfx.playAirhorn();
        break;
      }
      case 'balloons':
        this.balloonTimer = 3.6;
        this.setNotice('Balloons! Float Over Fences!', 1.1);
        this.spawnPopup(this.playerX, 1.55, this.playerZ, 'FLOAT!', '#ff9ed2');
        this.sfx.playBreakFreePop();
        break;
    }
  }

  setDifficulty(mode: DifficultyMode): void {
    this.difficultyMode = mode;
  }

  setQuality(mode: QualityMode): void {
    const isMobile = window.matchMedia('(pointer: coarse)').matches;
    this.isEco = mode === 'eco' || (mode === 'auto' && isMobile);

    const dpr = Math.min(window.devicePixelRatio || 1, this.isEco ? 1.25 : 2.0);
    this.renderer.setPixelRatio(dpr);
    const sz = this.isEco ? 1024 : 2048;
    if (this.sun.shadow.mapSize.x !== sz) {
      this.sun.shadow.mapSize.set(sz, sz);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.keepers.forEach((k) => {
      k.rig.flashlightLight.visible = this.activeBiome.lighting.keeperFlashlight && !this.isEco;
    });
    this.scene.traverse((obj) => {
      if (obj.userData?.isOutline && !obj.userData?.isHeroOutline) {
        obj.visible = !this.isEco;
      }
    });
    this.onResize();
  }

  handleBreakFreeTap(): void {
    if (!this.netted || this.finished || this.paused) return;
    const needed = this.getTapsToBreakFree();
    this.breakFreeTaps += 1;
    this.netShake = 1.0;
    this.sfx.playBreakFreeTap();
    this.ui.setBreakFree(true, this.breakFreeTaps / needed);

    if (this.breakFreeTaps >= needed) {
      this.netted = false;
      this.breakFreeTaps = 0;
      this.invulnTimer = 2.6;
      this.cameraShake = 0.22;
      if (this.pinningKeeper) {
        this.pinningKeeper.mode = 'stunned';
        this.pinningKeeper.actionTimer = 2.6;
        this.pinningKeeper.spinAngle = 0;
        this.spawnPopup(this.pinningKeeper.x, 1.95, this.pinningKeeper.z, 'DIZZY!', '#ffe066');
        this.spawnBurstParticles(this.pinningKeeper.x, 1.1, this.pinningKeeper.z, 0xffe055, 10, 2.8);
        this.pinningKeeper = null;
      }
      this.spawnPopup(this.playerX, 1.45, this.playerZ, 'FREE!', '#7ef08c');
      this.ui.setBreakFree(false, 0);
      this.sfx.playBreakFreePop();
    }
  }

  private onResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const aspect = w / h;
    const isPortrait = h > w;

    this.camera.fov = isPortrait ? 34 : 28;
    this.camera.aspect = aspect;
    this.camDistScale = isPortrait ? 1.22 : 1.0;
    this.camHeight = isPortrait ? 16.5 : 13.8;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  };

  start(): void {
    this.lastTs = performance.now();
    const loop = (ts: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
      this.lastTs = ts;
      this.tick(dt);
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.onResize);
    this.renderer.dispose();
  }

  resetLevel(): void {
    this.playerX = this.currentLevel.spawn.x;
    this.playerZ = this.currentLevel.spawn.z;
    this.playerVx = 0;
    this.playerVz = 0;
    this.playerYaw = Math.PI / 2;
    this.camTarget.set(this.playerX, 0.35, this.playerZ);

    this.hiddenTime = 0;
    this.score = 0;
    this.dashTimer = 0;
    this.dashCd = 0;
    this.camoTimer = 0;
    this.chargeTimer = 0;
    this.slideTimer = 0;
    this.speedBoostTimer = 0;
    this.balloonTimer = 0;
    this.balloonLift = 0;
    this.heldItems = [];
    this.boxDisguiseTimer = 0;
    this.dodgeNoticeTimer = 0;
    this.abilityNoticeTimer = 0;
    this.itemRespawnTimer = 5.0;
    this.dustTimer = 0;
    this.cameraShake = 0;
    this.pointerTarget = null;
    this.playerRig.setAlpha(1);
    this.disguiseBoxMesh.visible = false;
    this.balloonMesh.visible = false;

    for (const t of this.traps) this.worldGroup.remove(t.mesh);
    this.traps = [];
    for (const sc of this.smokeClouds) this.worldGroup.remove(sc.mesh);
    this.smokeClouds = [];
    for (const pt of this.particles) this.worldGroup.remove(pt.mesh);
    this.particles = [];
    this.enclosures.forEach((e) => {
      e.cheerCd = 0;
    });

    this.netsUsed = 0;
    this.netted = false;
    this.breakFreeTaps = 0;
    this.netShake = 0;
    this.invulnTimer = 0;
    this.pinningKeeper = null;

    this.keepers.forEach((k) => {
      k.x = k.route[0].x;
      k.z = k.route[0].z;
      k.yaw = -Math.PI / 2;
      k.spinAngle = 0;
      k.tiltBack = 0;
      k.routeIdx = 1 % k.route.length;
      k.mode = 'patrol';
      k.patrolPauseTimer = 0;
      k.suspicion = 0;
      k.searchTimer = 0;
      k.actionTimer = 0;
      k.swipeHitChecked = false;
      k.netHeadScale = 1;
      k.stuckTimer = 0;
      k.lastCheckX = k.x;
      k.lastCheckZ = k.z;
      k.rig.root.rotation.set(0, k.yaw, 0);
      k.rig.netHead.scale.setScalar(1);
      k.rig.alertBadge.visible = false;
      k.rig.questionBadge.visible = false;
      k.rig.dizzyGroup.visible = false;
      k.swipeRing.visible = false;
    });

    this.keysCollected = 0;
    this.keys.forEach((k) => {
      k.collected = false;
      k.mesh.visible = true;
    });
    this.pickups.forEach((p) => {
      p.collected = false;
      p.mesh.visible = true;
    });

    this.gateOpen = false;
    this.gateOpenProg = 0;
    this.finished = false;
    this.paused = false;
    this.elapsed = 0;

    this.ui.setAnimal(this.animalDef);
    this.ui.setNets(0, this.animalDef.maxNets);
    this.ui.setBreakFree(false, 0);
    this.ui.setKeys(0, this.keys.length);
    this.ui.setTimerScore(0, 0);
    this.ui.setHeldItemQueue([], 0);
    this.ui.setDashCooldown(0);
    this.ui.setStatus('Exposed', 'default');
  }

  private tick(dt: number): void {
    this.ui.tickFps(dt);
    if (this.paused) {
      this.renderer.render(this.scene, this.camera);
      return;
    }

    this.elapsed += dt;
    this.updateCamera(dt);

    if (this.started && !this.finished) {
      this.updatePlayer(dt);
      this.updateTraps(dt);
      this.updateSmokeAndParticles(dt);
      this.keepers.forEach((k) => this.updateKeeper(k, dt));
      this.checkObjective(dt);
      this.updateCompass();
    } else {
      this.updateSmokeAndParticles(dt);
      this.ui.setCompass(false, 0, 0, 0, '🔑', false);
    }

    this.updateGateAndWorld(dt);
    this.updateOccluders(dt);
    this.drawMinimap();
    this.renderer.render(this.scene, this.camera);
  }

  private applyNetCapture(keeper: KeeperAgent): void {
    if (this.finished || this.netted || this.invulnTimer > 0) return;
    this.netsUsed += 1;
    this.boxDisguiseTimer = 0;
    this.camoTimer = 0;
    this.chargeTimer = 0;
    this.slideTimer = 0;
    this.balloonTimer = 0;
    this.playerRig.setAlpha(1);
    this.disguiseBoxMesh.visible = false;
    this.balloonMesh.visible = false;
    keeper.swipeRing.visible = false;
    this.ui.setNets(this.netsUsed, this.animalDef.maxNets);
    this.sfx.playNetCapture();

    const dx = this.playerX - keeper.x;
    const dz = this.playerZ - keeper.z;
    const d = Math.hypot(dx, dz) || 1;
    keeper.yaw = Math.atan2(dx, dz);
    const idealDist = 1.48;
    const tx = this.playerX - (dx / d) * idealDist;
    const tz = this.playerZ - (dz / d) * idealDist;
    if (isWalkable(tx, tz, false)) {
      keeper.x = tx;
      keeper.z = tz;
    }

    this.netted = true;
    this.pinningKeeper = keeper;
    keeper.mode = 'pinning';
    keeper.rig.alertBadge.visible = false;
    keeper.rig.questionBadge.visible = false;

    if (this.netsUsed >= this.animalDef.maxNets) {
      this.finished = true;
      const ns = this.animalDef.netScale;
      keeper.netHeadScale = ns;
      keeper.rig.netHead.scale.set(ns, ns * 0.925, ns);
      keeper.rig.netGroup.position.x = 0.05;
      keeper.rig.netGroup.rotation.x = 1.08;
      keeper.rig.netRig.rotation.x = 0.82;
      this.sfx.playDefeat();
      this.ui.showResult(
        false,
        this.elapsed,
        this.currentLevel.name,
        this.hiddenTime,
        this.netsUsed,
        this.animalDef.maxNets,
        this.score,
        this.currentLevel.index < LEVELS.length - 1
      );
      return;
    }

    this.breakFreeTaps = 0;
    this.netShake = 0.7;
    this.ui.setBreakFree(true, 0);
  }

  private updatePlayer(dt: number): void {
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.dashTimer > 0) this.dashTimer = Math.max(0, this.dashTimer - dt);
    if (this.dashCd > 0) this.dashCd = Math.max(0, this.dashCd - dt);
    if (this.camoTimer > 0) this.camoTimer = Math.max(0, this.camoTimer - dt);
    if (this.chargeTimer > 0) this.chargeTimer = Math.max(0, this.chargeTimer - dt);
    if (this.slideTimer > 0) this.slideTimer = Math.max(0, this.slideTimer - dt);
    if (this.speedBoostTimer > 0) this.speedBoostTimer = Math.max(0, this.speedBoostTimer - dt);
    const wasFloating = this.balloonTimer > 0;
    if (this.balloonTimer > 0) this.balloonTimer = Math.max(0, this.balloonTimer - dt);
    if (wasFloating && this.balloonTimer <= 0) {
      this.spawnBurstParticles(this.playerX, this.balloonLift + 0.8, this.playerZ, 0xff7aa8, 12, 3.0);
      if (!isWalkable(this.playerX, this.playerZ, this.gateOpen, false)) {
        const safe = this.navGrid.nearestWalkable(this.playerX, this.playerZ);
        this.playerX = safe.x;
        this.playerZ = safe.z;
        this.playerVx = 0;
        this.playerVz = 0;
        this.spawnPopup(this.playerX, 1.85, this.playerZ, 'POP! LANDED', '#ff9ec2');
      }
    }
    if (this.boxDisguiseTimer > 0) this.boxDisguiseTimer = Math.max(0, this.boxDisguiseTimer - dt);
    if (this.dodgeNoticeTimer > 0) this.dodgeNoticeTimer = Math.max(0, this.dodgeNoticeTimer - dt);
    if (this.abilityNoticeTimer > 0) this.abilityNoticeTimer = Math.max(0, this.abilityNoticeTimer - dt);

    this.ui.setDashCooldown(this.dashCd);
    this.ui.setTimerScore(this.elapsed, this.score);
    const heldDefs: ItemDef[] = this.heldItems.map((id) => getItemDef(id));
    this.ui.setHeldItemQueue(heldDefs, this.boxDisguiseTimer || this.balloonTimer);

    const input = this.ui.getInput();
    if (input.hasDirectInput) this.pointerTarget = null;

    let dirX = 0;
    let dirZ = 0;
    let moving = false;

    if (!this.netted) {
      if (input.hasDirectInput) {
        const moveX = this.camRight.x * input.dx - this.camForward.x * input.dz;
        const moveZ = this.camRight.z * input.dx - this.camForward.z * input.dz;
        const mLen = Math.hypot(moveX, moveZ) || 1;
        const mag = Math.min(1, Math.hypot(input.dx, input.dz));
        dirX = (moveX / mLen) * mag;
        dirZ = (moveZ / mLen) * mag;
        moving = true;
      } else if (this.pointerTarget) {
        const dx = this.pointerTarget.x - this.playerX;
        const dz = this.pointerTarget.z - this.playerZ;
        const d = Math.hypot(dx, dz);
        if (d < 0.24) {
          if (this.pointerDownId === null) this.pointerTarget = null;
        } else {
          dirX = dx / d;
          dirZ = dz / d;
          moving = true;
        }
      } else if (this.chargeTimer > 0 || this.slideTimer > 0) {
        dirX = Math.sin(this.playerYaw);
        dirZ = Math.cos(this.playerYaw);
        moving = true;
      }
    }

    this.playerMoving = moving;
    const disguised = this.boxDisguiseTimer > 0;
    const camo = this.camoTimer > 0;
    const floating = this.balloonTimer > 0;
    const dashing = this.dashTimer > 0;
    const invulnBoost = this.invulnTimer > 1.6 ? 1.25 : 1;
    const espressoBoost = this.speedBoostTimer > 0 ? 1.38 : 1;
    const onIce = !floating && isPointInIce(this.playerX, this.playerZ);
    const iceBoost = onIce ? this.animalDef.iceMult : 1;
    const camoPace = camo ? 0.85 : 1;
    const dashMult =
      this.animalDef.id === 'cheetah'
        ? 1.72
        : this.chargeTimer > 0
          ? 1.85
          : this.slideTimer > 0
            ? 1.78
            : 1.48;
    const speed =
      (disguised ? 1.05 : this.animalDef.speed * (dashing ? dashMult : 1) * camoPace) *
      invulnBoost *
      espressoBoost *
      iceBoost;

    // Crisp instant arcade steering on walkways; natural glide inertia on Alpine ice!
    const targetVx = moving ? dirX * speed : 0;
    const targetVz = moving ? dirZ * speed : 0;
    const accel = onIce ? 3.2 : 45;
    this.playerVx += (targetVx - this.playerVx) * Math.min(1, dt * accel);
    this.playerVz += (targetVz - this.playerVz) * Math.min(1, dt * accel);

    if (Math.hypot(this.playerVx, this.playerVz) > 0.04) {
      const moved = this.moveWithSmoothSlide(
        this.playerX,
        this.playerZ,
        this.playerVx * dt,
        this.playerVz * dt,
        this.gateOpen,
        floating
      );
      this.playerX = moved.x;
      this.playerZ = moved.z;
      if (moving) {
        const targetYaw = Math.atan2(dirX, dirZ);
        this.playerYaw += normalizeAngleDiff(targetYaw, this.playerYaw) * Math.min(1, dt * 12);
      }
      if ((dashing || this.speedBoostTimer > 0) && !floating) {
        this.dustTimer -= dt;
        if (this.dustTimer <= 0) {
          this.dustTimer = 0.12;
          this.spawnBurstParticles(
            this.playerX,
            0.12,
            this.playerZ,
            onIce ? 0xdbf4ff : 0xe4d2a4,
            2,
            0.9
          );
        }
      }
    }

    // Chameleon Camo breaks if physically bumping a keeper (< 0.75m)!
    if (camo) {
      for (const k of this.keepers) {
        if (Math.hypot(k.x - this.playerX, k.z - this.playerZ) < 0.75) {
          this.camoTimer = 0;
          this.setNotice('Camo Broken — Too Close!', 1.0);
          this.spawnPopup(this.playerX, 1.35, this.playerZ, 'BUMP!', '#ff8866');
          break;
        }
      }
    }

    if (this.pointerTarget && !this.netted) {
      this.steerRing.visible = true;
      this.steerRing.position.set(this.pointerTarget.x, 0.04, this.pointerTarget.z);
      this.steerRing.scale.setScalar(0.9 + Math.sin(this.elapsed * 7) * 0.14);
    } else {
      this.steerRing.visible = false;
    }

    const inGrass = !floating && Boolean(isPointInTallGrass(this.playerX, this.playerZ));
    this.playerHidden = !this.netted && (inGrass || disguised || this.camoTimer > 0);
    if (this.playerHidden) this.hiddenTime += dt;

    this.netShake = Math.max(0, this.netShake - dt * 4.5);
    const wriggleX = this.netted ? Math.sin(this.elapsed * 48) * (0.03 + this.netShake * 0.08) : 0;
    const targetLift = floating ? 2.45 : 0;
    this.balloonLift += (targetLift - this.balloonLift) * Math.min(1, dt * (floating ? 6.5 : 14));
    const floatY =
      this.balloonLift > 0.03 ? this.balloonLift + (floating ? Math.sin(this.elapsed * 5.2) * 0.16 : 0) : 0.02;

    this.playerRig.root.position.set(this.playerX + wriggleX, floatY, this.playerZ);
    this.playerRig.root.rotation.y = this.playerYaw;
    const shadowScale = Math.max(0.45, 1.0 - this.balloonLift * 0.18) * (this.animalDef.rigScale / 1.65);
    this.playerShadowMesh.position.set(this.playerX, 0.025, this.playerZ);
    this.playerShadowMesh.scale.setScalar(shadowScale);
    this.playerShadowMesh.visible = !disguised;
    (this.playerShadowMesh.material as THREE.MeshBasicMaterial).opacity =
      Math.max(0.2, 0.72 - this.balloonLift * 0.2) * (this.camoTimer > 0 ? 0.35 : 1);
    this.playerRig.updateAnimation({
      elapsed: this.elapsed,
      moving,
      sprinting: dashing || this.speedBoostTimer > 0,
      sliding: this.slideTimer > 0,
      charging: this.chargeTimer > 0,
      hidden: inGrass,
      caged: this.netted,
      camoAlpha: this.camoTimer > 0 ? 0.28 : 1.0,
    });
    const blinkVisible = this.invulnTimer <= 0 || Math.sin(this.elapsed * 26) > -0.35;
    this.playerRig.root.visible = !disguised && blinkVisible;

    this.disguiseBoxMesh.visible = disguised && blinkVisible;
    if (disguised) {
      this.disguiseBoxMesh.position.set(
        this.playerX,
        0.02 + (moving ? Math.abs(Math.sin(this.elapsed * 10)) * 0.06 : 0),
        this.playerZ
      );
      this.disguiseBoxMesh.rotation.y = this.playerYaw;
    }

    this.balloonMesh.visible = floating;
    if (floating) {
      this.balloonMesh.position.set(this.playerX, floatY + 0.95, this.playerZ);
      this.balloonMesh.rotation.y = this.elapsed * 1.4;
    }

    const anyChasing = this.keepers.some((k) => k.mode === 'chase' || k.mode === 'windup' || k.mode === 'swipe');
    const anySearching = this.keepers.some((k) => k.mode === 'suspicious' || k.mode === 'search');

    if (this.netted) {
      this.ui.setStatus('Pinned! Shake Free', 'alert');
    } else if (this.dodgeNoticeTimer > 0) {
      this.ui.setStatus('Dodged Net!', 'invuln');
    } else if (this.abilityNoticeTimer > 0) {
      this.ui.setStatus(this.abilityNoticeText, 'invuln');
    } else if (floating) {
      this.ui.setStatus(`Balloons (${this.balloonTimer.toFixed(1)}s)`, 'invuln');
    } else if (this.camoTimer > 0) {
      this.ui.setStatus(`Camo (${this.camoTimer.toFixed(1)}s)`, 'hidden');
    } else if (disguised) {
      this.ui.setStatus('Box Disguise', 'hidden');
    } else if (this.invulnTimer > 0) {
      this.ui.setStatus('Broke Free!', 'invuln');
    } else if (anyChasing) {
      this.ui.setStatus('Keeper Chasing!', 'alert');
    } else if (anySearching) {
      this.ui.setStatus('Keeper Searching…', 'open');
    } else if (this.gateOpen) {
      this.ui.setStatus('Gate Open — Run!', 'open');
    } else if (onIce) {
      this.ui.setStatus('Icy Trail!', 'open');
    } else {
      const st = this.activeBiome.getStealthStatus(this.playerX, this.playerZ, inGrass, this.currentLevel.lamps);
      this.ui.setStatus(st.text, st.variant);
    }
  }

  private updateTraps(dt: number): void {
    for (let i = this.traps.length - 1; i >= 0; i--) {
      const t = this.traps[i];
      t.life -= dt;
      t.mesh.rotation.y += dt * (t.kind === 'duck' ? 3.5 : 1.4);
      if (t.kind === 'duck') {
        // Bouncy forward toss with gentle friction
        if (Math.hypot(t.vx, t.vz) > 0.08) {
          const nx = t.x + t.vx * dt;
          const nz = t.z + t.vz * dt;
          if (isWalkable(nx, t.z, false)) t.x = nx;
          else t.vx *= -0.4;
          if (isWalkable(t.x, nz, false)) t.z = nz;
          else t.vz *= -0.4;
          const drag = Math.exp(-3.4 * dt);
          t.vx *= drag;
          t.vz *= drag;
          t.mesh.position.x = t.x;
          t.mesh.position.z = t.z;
        }
        const hop = Math.abs(Math.sin(this.elapsed * 8.5)) * (0.14 + Math.hypot(t.vx, t.vz) * 0.08);
        t.mesh.position.y = 0.04 + hop;
        t.quackTimer -= dt;
        if (t.quackTimer <= 0) {
          t.quackTimer = 1.85;
          this.spawnPopup(t.x, 0.85, t.z, 'QUACK!', '#ffe052');
          this.sfx.playDuck();
        }
        // Lure nearby keepers (including chasing ones!) to run over and investigate the quacking duck!
        this.keepers.forEach((k) => {
          if (
            (k.mode === 'patrol' || k.mode === 'search' || k.mode === 'chase' || k.mode === 'lured') &&
            Math.hypot(k.x - t.x, k.z - t.z) < 12.5
          ) {
            const newlyLured = k.mode !== 'lured';
            k.mode = 'lured';
            k.lastKnownPos = { x: t.x, z: t.z };
            k.actionTimer = Math.max(k.actionTimer, 2.2);
            k.swipeRing.visible = false;
            if (newlyLured) {
              k.pathRecalcTimer = 0;
              this.spawnPopup(k.x, 1.9, k.z, 'HUH?!', '#ffe052');
            }
          }
        });
      }

      let triggered = false;
      for (const k of this.keepers) {
        if (k.mode === 'recover' || k.mode === 'slipped' || k.mode === 'stunned' || k.mode === 'pinning') continue;
        const d = Math.hypot(k.x - t.x, k.z - t.z);
        if (t.kind === 'banana' && d < 1.15) {
          k.mode = 'slipped';
          k.actionTimer = 2.5;
          k.spinAngle = 0;
          k.swipeRing.visible = false;
          this.cameraShake = 0.16;
          this.setNotice('Keeper Slipped!', 1.0);
          this.spawnPopup(k.x, 1.9, k.z, 'SLIP!', '#ffe159');
          this.spawnBurstParticles(k.x, 0.6, k.z, 0xffe052, 8, 2.4);
          this.sfx.playSlip();
          triggered = true;
          break;
        }
        if (t.kind === 'whoopee' && d < 1.35) {
          this.keepers.forEach((other) => {
            if (Math.hypot(other.x - t.x, other.z - t.z) < 3.0 && other.mode !== 'pinning') {
              other.mode = 'stunned';
              other.actionTimer = 2.8;
              other.spinAngle = 0;
              other.swipeRing.visible = false;
              this.spawnPopup(other.x, 1.9, other.z, 'PFFFFT!', '#ff85b3');
            }
          });
          this.cameraShake = 0.22;
          this.spawnBurstParticles(t.x, 0.5, t.z, 0xff85b3, 12, 3.0);
          this.setNotice('Whoopee Blast! Keeper Stunned!', 1.1);
          this.sfx.playWhoopee();
          triggered = true;
          break;
        }
      }

      if (triggered || t.life <= 0) {
        this.worldGroup.remove(t.mesh);
        this.traps.splice(i, 1);
      }
    }
  }

  private updateSmokeAndParticles(dt: number): void {
    for (let i = this.smokeClouds.length - 1; i >= 0; i--) {
      const sc = this.smokeClouds[i];
      sc.life -= dt;
      const frac = Math.max(0, sc.life / sc.maxLife);
      sc.mesh.rotation.y += dt * 0.45;
      const pulse = 1.0 + (1 - frac) * 0.22 + Math.sin(this.elapsed * 3 + i) * 0.04;
      sc.mesh.scale.setScalar(pulse);
      sc.mesh.traverse((child) => {
        const mat = (child as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (mat && mat.opacity !== undefined) {
          mat.opacity = Math.min(0.88, frac * 1.35);
        }
      });
      if (sc.life <= 0) {
        this.worldGroup.remove(sc.mesh);
        this.smokeClouds.splice(i, 1);
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.vy -= 5.8 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.05, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      const frac = Math.max(0, p.life / p.maxLife);
      p.mesh.scale.setScalar(0.35 + frac * 0.75);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = frac * 0.9;
      if (p.life <= 0) {
        this.worldGroup.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
      }
    }
  }

  /**
   * Low-friction movement along curved walkways & plazas: tries full step, then axis slides,
   * then angled wall-glide probes (±25°, ±50°, ±75°) so neither player nor keepers snag on curbs!
   */
  private moveWithSmoothSlide(
    x: number,
    z: number,
    dx: number,
    dz: number,
    gateOpen: boolean,
    floating: boolean
  ): Vec2 {
    if (isWalkable(x + dx, z + dz, gateOpen, floating)) return { x: x + dx, z: z + dz };
    const sx = isWalkable(x + dx, z, gateOpen, floating);
    const sz = isWalkable(x, z + dz, gateOpen, floating);
    if (sx && !sz) return { x: x + dx, z };
    if (sz && !sx) return { x, z: z + dz };

    const step = Math.hypot(dx, dz);
    if (step > 1e-4) {
      const baseAng = Math.atan2(dz, dx);
      const probes = [0.42, -0.42, 0.85, -0.85, 1.28, -1.28];
      for (const off of probes) {
        const a = baseAng + off;
        const scale = Math.abs(off) > 1.0 ? 0.65 : 0.85;
        const px = x + Math.cos(a) * step * scale;
        const pz = z + Math.sin(a) * step * scale;
        if (isWalkable(px, pz, gateOpen, floating)) return { x: px, z: pz };
      }
    }
    return { x, z };
  }

  private steerKeeperToward(k: KeeperAgent, tx: number, tz: number, speed: number, dt: number, useAStar: boolean): boolean {
    let targetX = tx;
    let targetZ = tz;
    if (useAStar) {
      k.pathRecalcTimer -= dt;
      if (k.pathRecalcTimer <= 0) {
        k.pathRecalcTimer = 0.24;
        k.chaseTarget = this.navGrid.nextStep({ x: k.x, z: k.z }, { x: tx, z: tz });
      }
      targetX = k.chaseTarget.x;
      targetZ = k.chaseTarget.z;
    }
    const dx = targetX - k.x;
    const dz = targetZ - k.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.08) return false;

    const moved = this.moveWithSmoothSlide(k.x, k.z, (dx / d) * speed * dt, (dz / d) * speed * dt, false, false);
    k.x = moved.x;
    k.z = moved.z;

    // Stuck detection: if keeper makes < 0.14m progress over 0.45s, recenter & pick a different path!
    k.stuckTimer += dt;
    if (k.stuckTimer >= 0.45) {
      const progress = Math.hypot(k.x - k.lastCheckX, k.z - k.lastCheckZ);
      k.stuckTimer = 0;
      k.lastCheckX = k.x;
      k.lastCheckZ = k.z;
      if (progress < 0.14) {
        const safe = this.navGrid.nearestWalkable(k.x, k.z);
        k.x += (safe.x - k.x) * 0.65;
        k.z += (safe.z - k.z) * 0.65;
        k.pathRecalcTimer = 0;
        if (k.mode === 'patrol') {
          k.routeIdx = (k.routeIdx + 1) % k.route.length;
        } else if (k.mode === 'search' || k.mode === 'panic') {
          k.mode = 'patrol';
          k.routeIdx = (k.routeIdx + 1) % k.route.length;
        }
      }
    }

    const yaw = Math.atan2(dx, dz);
    k.yaw += normalizeAngleDiff(yaw, k.yaw) * Math.min(1, dt * 8.5);
    return true;
  }

  /**
   * Pac-Man-style whistle convergence: when a keeper spots the player, nearby keepers
   * within 24m converge via A* along adjacent walkways to flank and cut off escape routes!
   */
  private alertNearbyKeepers(spotter: KeeperAgent): void {
    if (this.difficultyMode === 'easy') return;
    const fwdX = Math.sin(this.playerYaw);
    const fwdZ = Math.cos(this.playerYaw);
    let flankIdx = 0;
    this.keepers.forEach((other) => {
      if (other === spotter) return;
      if (other.mode !== 'patrol' && other.mode !== 'suspicious' && other.mode !== 'search') return;
      if (Math.hypot(other.x - this.playerX, other.z - this.playerZ) < 24.0) {
        flankIdx += 1;
        // Alternate flanking ahead of vs. directly toward the player (Blinky / Pinky style!)
        const leadDist = flankIdx % 2 === 1 ? 4.2 : 0;
        const fx = this.playerX + fwdX * leadDist;
        const fz = this.playerZ + fwdZ * leadDist;
        other.mode = 'search';
        other.lastKnownPos = isWalkable(fx, fz, false) ? { x: fx, z: fz } : { x: this.playerX, z: this.playerZ };
        other.searchTimer = 6.2;
        other.pathRecalcTimer = 0;
      }
    });
  }

  private updateKeeper(k: KeeperAgent, dt: number): void {
    const toPDx = this.playerX - k.x;
    const toPDz = this.playerZ - k.z;
    const toPDist = Math.hypot(toPDx, toPDz);
    const toPYaw = Math.atan2(toPDx, toPDz);
    const angDiff = Math.abs(normalizeAngleDiff(toPYaw, k.yaw));

    const isEasy = this.difficultyMode === 'easy';
    const isNight = this.activeBiome.lighting.keeperFlashlight;
    const floating = this.balloonTimer > 0;
    const inGrass = !floating && Boolean(isPointInTallGrass(this.playerX, this.playerZ));
    const disguised = this.boxDisguiseTimer > 0;
    const camo = this.camoTimer > 0;
    const dashing = this.dashTimer > 0;
    const clearLOS = hasLineOfSight(k.x, k.z, this.playerX, this.playerZ, this.smokeClouds);
    const stealthFactor = camo ? 0.24 : this.animalDef.stealthMult;
    const canBeSeen = !this.netted && !disguised && !floating && this.invulnTimer <= 0 && clearLOS;

    // Daytime (Parks 1-5): Simple, classic 360° Pac-Man awareness radius (shorter in Easy Mode!)
    // Nighttime (Park 6 Twilight): Vision narrowed to the flashlight cone, with instant net throw on Normal!
    const dayDetectRange =
      (inGrass ? 1.8 : isEasy ? 5.4 : 8.5) * stealthFactor + (dashing && !inGrass && !camo ? (isEasy ? 1.0 : 1.8) : 0);
    const inFlashlightBeam =
      isNight && canBeSeen && !inGrass && !camo && toPDist < (isEasy ? 7.4 : 10.5) * stealthFactor && angDiff < 0.44;
    const spotted = isNight ? inFlashlightBeam || (canBeSeen && toPDist < (isEasy ? 1.7 : 2.2)) : canBeSeen && toPDist < dayDetectRange;

    const baseSpd = this.currentLevel.keeperSpeed * (isEasy ? 0.8 : 1.0);

    // Elephant Charge knocks keeper dizzy with BONK!
    if (
      this.chargeTimer > 0 &&
      k.mode !== 'stunned' &&
      k.mode !== 'slipped' &&
      k.mode !== 'pinning' &&
      toPDist < 1.35
    ) {
      k.mode = 'stunned';
      k.actionTimer = 2.6;
      k.spinAngle = 0;
      k.swipeRing.visible = false;
      this.cameraShake = 0.24;
      this.setNotice('Keeper Knocked Dizzy!', 1.1);
      this.spawnPopup(k.x, 1.95, k.z, 'BONK!', '#ffbe55');
      this.spawnBurstParticles(k.x, 0.9, k.z, 0xffe066, 10, 2.8);
      this.sfx.playBonk();
    }

    // Nighttime Twilight Challenge (Normal Mode): stepping into a keeper's flashlight beam triggers an instant net throw!
    if (
      !isEasy &&
      inFlashlightBeam &&
      this.slideTimer <= 0 &&
      (k.mode === 'patrol' || k.mode === 'chase' || k.mode === 'search')
    ) {
      this.sfx.playNetSwipe();
      this.spawnPopup(this.playerX, 2.0, this.playerZ, 'SPOTLIGHT NET!', '#ffe46b');
      this.applyNetCapture(k);
      return;
    }

    let keeperWalking = false;

    if (k.mode === 'pinning') {
      k.yaw += normalizeAngleDiff(toPYaw, k.yaw) * Math.min(1, dt * 10);
      k.swipeRing.visible = false;
    } else if (this.netted) {
      // Another keeper is currently pinning the player — stand back and watch
      k.swipeRing.visible = false;
      k.yaw += normalizeAngleDiff(toPYaw, k.yaw) * Math.min(1, dt * 6);
    } else if (k.mode === 'slipped') {
      k.actionTimer -= dt;
      k.spinAngle += dt * 11.5;
      k.tiltBack += (0.52 - k.tiltBack) * Math.min(1, dt * 10);
      k.swipeRing.visible = false;
      if (k.actionTimer <= 0) {
        k.spinAngle = 0;
        k.tiltBack = 0;
        k.mode = spotted ? 'chase' : 'patrol';
      }
    } else if (k.mode === 'stunned') {
      k.actionTimer -= dt;
      k.spinAngle += dt * 7.5;
      k.tiltBack += (Math.sin(this.elapsed * 9) * 0.14 - k.tiltBack) * Math.min(1, dt * 10);
      k.swipeRing.visible = false;
      if (this.invulnTimer > 1.4 && toPDist < 2.0 && toPDist > 0.01) {
        const bx = k.x - (toPDx / toPDist) * 1.15 * dt;
        const bz = k.z - (toPDz / toPDist) * 1.15 * dt;
        if (isWalkable(bx, k.z, false)) k.x = bx;
        if (isWalkable(k.x, bz, false)) k.z = bz;
      }
      if (k.actionTimer <= 0) {
        k.spinAngle = 0;
        k.tiltBack = 0;
        k.mode = spotted ? 'chase' : 'patrol';
      }
    } else if (k.mode === 'panic') {
      k.actionTimer -= dt;
      k.swipeRing.visible = false;
      const awayX = toPDist > 0.01 ? -toPDx / toPDist : 1;
      const awayZ = toPDist > 0.01 ? -toPDz / toPDist : 0;
      const fleeTargetX = Math.max(-WORLD.halfW + 1.5, Math.min(WORLD.halfW - 1.5, k.x + awayX * 7.0));
      const fleeTargetZ = Math.max(-WORLD.halfD + 1.5, Math.min(WORLD.halfD - 1.5, k.z + awayZ * 7.0));
      keeperWalking = this.steerKeeperToward(k, fleeTargetX, fleeTargetZ, baseSpd * 1.25, dt, true);
      if (k.actionTimer <= 0) {
        k.mode = 'patrol';
      }
    } else if (k.mode === 'recover') {
      k.actionTimer -= dt;
      k.swipeRing.visible = false;
      if (this.invulnTimer > 1.4 && toPDist < 1.8 && toPDist > 0.01) {
        const bx = k.x - (toPDx / toPDist) * 1.05 * dt;
        const bz = k.z - (toPDz / toPDist) * 1.05 * dt;
        if (isWalkable(bx, k.z, false)) k.x = bx;
        if (isWalkable(k.x, bz, false)) k.z = bz;
      }
      if (k.actionTimer <= 0) {
        k.mode = spotted ? 'chase' : 'patrol';
      }
    } else if (k.mode === 'windup') {
      k.actionTimer -= dt;
      const toSwX = k.swipeTarget.x - k.x;
      const toSwZ = k.swipeTarget.z - k.z;
      const toSwD = Math.hypot(toSwX, toSwZ) || 1;
      const toSwYaw = Math.atan2(toSwX, toSwZ);
      k.yaw += normalizeAngleDiff(toSwYaw, k.yaw) * Math.min(1, dt * 22);
      if (toSwD > 0.95) {
        const step = this.moveWithSmoothSlide(
          k.x,
          k.z,
          (toSwX / toSwD) * baseSpd * 0.72 * dt,
          (toSwZ / toSwD) * baseSpd * 0.72 * dt,
          false,
          false
        );
        k.x = step.x;
        k.z = step.z;
      }
      k.swipeRing.visible = true;
      k.swipeRing.position.set(k.swipeTarget.x, 0.045, k.swipeTarget.z);
      const windDur = isEasy ? 0.22 : 0.11;
      k.swipeRing.scale.setScalar(0.95 + (1 - Math.max(0, k.actionTimer / windDur)) * 0.35);
      if (k.actionTimer <= 0) {
        k.mode = 'swipe';
        k.actionTimer = isEasy ? 0.15 : 0.11;
        k.swipeHitChecked = false;
        this.sfx.playNetSwipe();
      }
    } else if (k.mode === 'swipe') {
      k.actionTimer -= dt;
      k.swipeRing.visible = true;
      const ldx = k.swipeTarget.x - k.x;
      const ldz = k.swipeTarget.z - k.z;
      const ld = Math.hypot(ldx, ldz);
      if (ld > 0.85) {
        const lungeSpd = isEasy ? 2.6 : 5.4;
        const lunge = this.moveWithSmoothSlide(k.x, k.z, (ldx / ld) * lungeSpd * dt, (ldz / ld) * lungeSpd * dt, false, false);
        k.x = lunge.x;
        k.z = lunge.z;
      }
      if (!k.swipeHitChecked && k.actionTimer <= (isEasy ? 0.075 : 0.055)) {
        k.swipeHitChecked = true;
        const distFromImpact = Math.hypot(this.playerX - k.swipeTarget.x, this.playerZ - k.swipeTarget.z);
        const curDistToKeeper = Math.hypot(this.playerX - k.x, this.playerZ - k.z);
        const slideImmune = this.slideTimer > 0;
        const hit =
          !this.netted &&
          !disguised &&
          !floating &&
          !slideImmune &&
          this.invulnTimer <= 0 &&
          clearLOS &&
          (isEasy ? distFromImpact < 0.96 : distFromImpact < 1.22 || curDistToKeeper < 1.32);
        if (hit) {
          this.applyNetCapture(k);
          return;
        } else {
          this.sfx.playNetMiss();
          this.dodgeNoticeTimer = 0.75;
          if (slideImmune && (distFromImpact < 1.4 || curDistToKeeper < 1.45)) {
            this.spawnPopup(this.playerX, 1.3, this.playerZ, 'SLIDE DODGE!', '#8ce8ff');
          }
        }
      }
      if (k.actionTimer <= 0) {
        k.swipeRing.visible = false;
        k.mode = 'recover';
        k.actionTimer = isEasy ? 0.55 : 0.36;
      }
    } else if (k.mode === 'patrol' || k.mode === 'suspicious') {
      k.swipeRing.visible = false;
      if (spotted) {
        k.mode = 'chase';
        k.lastKnownPos = { x: this.playerX, z: this.playerZ };
        k.pathRecalcTimer = 0;
        this.sfx.playAlert();
        this.alertNearbyKeepers(k);
      } else {
        // Continuous Pac-Man-style roaming with zero waypoint pauses!
        const wp = k.route[k.routeIdx];
        if (Math.hypot(wp.x - k.x, wp.z - k.z) < 0.95) {
          k.routeIdx = (k.routeIdx + 1) % k.route.length;
        } else {
          keeperWalking = this.steerKeeperToward(k, wp.x, wp.z, baseSpd * 0.92, dt, true);
        }
      }
    } else if (k.mode === 'chase') {
      if (spotted) {
        k.lastKnownPos = { x: this.playerX, z: this.playerZ };
      }
      if (toPDist <= NET_REACH && clearLOS && !disguised && !floating && this.invulnTimer <= 0) {
        k.mode = 'windup';
        k.actionTimer = isEasy ? 0.22 : 0.11;
        // Normal Mode leads along player velocity; Easy Mode aims straight at current position!
        const leadSec = isEasy ? 0 : 0.16;
        const leadX = this.playerX + this.playerVx * leadSec;
        const leadZ = this.playerZ + this.playerVz * leadSec;
        const ldx = leadX - k.x;
        const ldz = leadZ - k.z;
        const ld = Math.hypot(ldx, ldz) || 1;
        const clamped = Math.min(NET_REACH + 0.45, Math.max(0.85, ld));
        k.swipeTarget = {
          x: k.x + (ldx / ld) * clamped,
          z: k.z + (ldz / ld) * clamped,
        };
      } else if (!spotted) {
        k.mode = 'search';
        k.searchTimer = isEasy ? 2.4 : 4.5;
        k.pathRecalcTimer = 0;
      } else {
        const lead = this.playerMoving && toPDist > 2.2 ? 0.75 : 0;
        const predX = this.playerX + Math.sin(this.playerYaw) * lead;
        const predZ = this.playerZ + Math.cos(this.playerYaw) * lead;
        const tx = isWalkable(predX, predZ, false) ? predX : this.playerX;
        const tz = isWalkable(predX, predZ, false) ? predZ : this.playerZ;
        keeperWalking = this.steerKeeperToward(k, tx, tz, baseSpd * 1.12, dt, true);
      }
    } else if (k.mode === 'search') {
      if (spotted) {
        k.mode = 'chase';
        k.lastKnownPos = { x: this.playerX, z: this.playerZ };
        k.pathRecalcTimer = 0;
        this.sfx.playAlert();
        this.alertNearbyKeepers(k);
      } else {
        const distLast = Math.hypot(k.lastKnownPos.x - k.x, k.lastKnownPos.z - k.z);
        k.searchTimer -= dt;
        if (distLast > 0.85 && k.searchTimer > 0) {
          keeperWalking = this.steerKeeperToward(k, k.lastKnownPos.x, k.lastKnownPos.z, baseSpd * 0.98, dt, true);
        } else {
          k.mode = 'patrol';
        }
      }
    } else if (k.mode === 'lured') {
      // Distracted by a quacking rubber duck! Runs over to inspect it unless player bumps right into them.
      k.actionTimer -= dt;
      if (canBeSeen && toPDist < 1.8) {
        k.mode = 'chase';
        k.lastKnownPos = { x: this.playerX, z: this.playerZ };
        k.pathRecalcTimer = 0;
        this.sfx.playAlert();
      } else if (k.actionTimer <= 0) {
        k.mode = 'patrol';
      } else {
        const distDuck = Math.hypot(k.lastKnownPos.x - k.x, k.lastKnownPos.z - k.z);
        if (distDuck > 1.05) {
          keeperWalking = this.steerKeeperToward(k, k.lastKnownPos.x, k.lastKnownPos.z, baseSpd * 1.05, dt, true);
        } else {
          const toDuckYaw = Math.atan2(k.lastKnownPos.x - k.x, k.lastKnownPos.z - k.z);
          k.yaw += normalizeAngleDiff(toDuckYaw, k.yaw) * Math.min(1, dt * 8);
        }
      }
    }

    // Visual animations & physical net-pole posture
    const isDizzy = k.mode === 'slipped' || k.mode === 'stunned';
    const isChase = k.mode === 'chase' || k.mode === 'windup' || k.mode === 'swipe' || k.mode === 'panic';
    const isQuestion = k.mode === 'search' || k.mode === 'lured';
    const walk = keeperWalking ? Math.sin(this.elapsed * (isChase ? 13 : 8.5)) : 0;
    const pinRattle = k.mode === 'pinning' ? Math.sin(this.elapsed * 52) * this.netShake * 0.04 : 0;

    if (!isDizzy) {
      k.tiltBack += (0 - k.tiltBack) * Math.min(1, dt * 10);
    }

    k.rig.root.position.set(k.x + pinRattle, 0.02 + Math.abs(walk) * 0.03 + (k.mode === 'slipped' ? 0.08 : 0), k.z);
    k.rig.root.rotation.set(-k.tiltBack, k.yaw + k.spinAngle, isDizzy ? Math.sin(this.elapsed * 12) * 0.14 : 0);
    k.rig.legL.rotation.x = k.mode === 'slipped' ? -0.9 : walk * 0.62;
    k.rig.kneeL.rotation.x = keeperWalking ? Math.max(0, -walk) * 0.78 + 0.08 : 0.06;
    k.rig.legR.rotation.x = k.mode === 'slipped' ? 0.75 : -walk * 0.62;
    k.rig.kneeR.rotation.x = keeperWalking ? Math.max(0, walk) * 0.78 + 0.08 : 0.06;
    k.rig.armL.rotation.x = isDizzy
      ? -1.2 + Math.sin(this.elapsed * 16) * 0.35
      : isNight
        ? -0.85
        : k.mode === 'pinning'
          ? 0.5
          : -walk * 0.45;

    const targetHeadYaw =
      k.mode === 'patrol'
        ? Math.sin(this.elapsed * 2.2) * 0.25
        : k.mode === 'search'
          ? Math.sin(this.elapsed * 5.2) * 0.38
          : 0;
    k.rig.headGroup.rotation.y += (targetHeadYaw - k.rig.headGroup.rotation.y) * Math.min(1, dt * 8);

    let targetGroupX = isChase ? -0.22 + Math.sin(this.elapsed * 14) * 0.14 : Math.sin(this.elapsed * 4) * 0.05;
    let targetGroupPosX = 0.22;
    let targetRigX = 0.58;
    let targetHeadScale = 1.0;

    if (k.mode === 'windup') {
      targetGroupX = -1.15;
      targetRigX = 0.32;
    } else if (k.mode === 'swipe') {
      targetGroupX = 1.06;
      targetGroupPosX = 0.06;
      targetRigX = 0.82;
      targetHeadScale = 1.75;
    } else if (k.mode === 'pinning') {
      targetGroupX = 1.08 + Math.sin(this.elapsed * 48) * this.netShake * 0.1;
      targetGroupPosX = 0.05;
      targetRigX = 0.82;
      targetHeadScale = this.animalDef.netScale;
    } else if (k.mode === 'recover' || isDizzy) {
      targetGroupX = -0.55;
      targetRigX = 0.45;
    }

    k.rig.netGroup.position.x += (targetGroupPosX - k.rig.netGroup.position.x) * Math.min(1, dt * 16);
    k.rig.netGroup.rotation.x += (targetGroupX - k.rig.netGroup.rotation.x) * Math.min(1, dt * 16);
    k.rig.netRig.rotation.x += (targetRigX - k.rig.netRig.rotation.x) * Math.min(1, dt * 16);
    k.netHeadScale += (targetHeadScale - k.netHeadScale) * Math.min(1, dt * 14);
    k.rig.netHead.scale.set(k.netHeadScale, k.netHeadScale * 0.925, k.netHeadScale);

    // Zero daytime visual hints: only show the flashlight beam on the Twilight night park!
    const isCalm = k.mode === 'recover' || k.mode === 'pinning' || isDizzy || k.mode === 'panic';
    k.rig.hearingRing.visible = false;
    k.rig.visionArc.visible = isNight && !isCalm;
    k.rig.visionRim.visible = isNight && !isCalm;
    if (isNight && !isCalm) {
      k.rig.visionMat.color.setHex(isChase ? 0xff7b54 : 0xffe48c);
      k.rig.visionMat.opacity = isChase ? 0.28 : 0.22;
      k.rig.visionRimMat.color.setHex(isChase ? 0xff8562 : 0xffe99a);
      k.rig.visionRimMat.opacity = isChase ? 0.58 : 0.46;
    }

    k.rig.dizzyGroup.visible = isDizzy;
    if (isDizzy) {
      k.rig.dizzyGroup.rotation.y = this.elapsed * 5.2;
      k.rig.dizzyGroup.position.y = 1.62 + Math.sin(this.elapsed * 8) * 0.05;
    }

    k.rig.alertBadge.visible = isChase;
    if (isChase) {
      k.rig.alertBadge.position.y = 1.65 + Math.sin(this.elapsed * 12) * 0.07;
      k.rig.alertBadge.lookAt(this.camera.position);
    }

    k.rig.questionBadge.visible = isQuestion;
    if (isQuestion) {
      k.rig.questionBadge.scale.setScalar(0.92);
      k.rig.questionBadge.position.y = 1.65 + Math.sin(this.elapsed * 8) * 0.06;
      k.rig.questionBadge.lookAt(this.camera.position);
    }
  }

  private checkObjective(dt: number): void {
    this.keys.forEach((k) => {
      if (k.collected) return;
      k.mesh.rotation.y = this.elapsed * 1.9;
      k.mesh.position.y = 0.96 + Math.sin(this.elapsed * 3.2) * 0.18;
      if (Math.hypot(this.playerX - k.x, this.playerZ - k.z) < 1.35) {
        k.collected = true;
        k.mesh.visible = false;
        this.keysCollected += 1;
        this.score += 300;
        this.sfx.playKeyPickup();
        this.spawnPopup(k.x, 1.75, k.z, 'KEY! +300', '#ffe052');
        this.spawnBurstParticles(k.x, 0.95, k.z, 0xffd54f, 10, 2.4);
        this.ui.setKeys(this.keysCollected, this.keys.length);
        if (this.keysCollected >= this.keys.length) {
          this.gateOpen = true;
          this.setNotice('Gate Open — Escape!', 1.6);
          this.spawnPopup(this.playerX, 2.05, this.playerZ, 'GATE OPEN!', '#7ef08c');
        }
      }
    });

    this.pickups.forEach((p) => {
      if (p.collected) return;
      p.mesh.rotation.y = this.elapsed * 1.5;
      p.mesh.position.y = 0.55 + Math.sin(this.elapsed * 2.8) * 0.12;
      if (Math.hypot(this.playerX - p.x, this.playerZ - p.z) < 1.28) {
        const def = getItemDef(p.id);
        if (!def.instant && this.heldItems.length >= 3) return;
        p.collected = true;
        p.mesh.visible = false;
        this.sfx.playItemPickup();
        if (def.instant) {
          if (def.id === 'espresso') {
            this.speedBoostTimer = 5.0;
            this.score += 100;
            this.setNotice('Espresso Boost! (5s)', 1.1);
            this.spawnPopup(p.x, 1.5, p.z, 'SPEED +100', '#ffd070');
          } else {
            this.speedBoostTimer = 2.4;
            this.score += 250;
            this.setNotice('Berries! +250 Score', 1.1);
            this.spawnPopup(p.x, 1.5, p.z, '+250', '#ff82a8');
          }
        } else {
          this.heldItems.push(def.id);
          this.setNotice(`Picked up ${def.emoji} ${def.name}!`, 1.0);
          this.spawnPopup(p.x, 1.5, p.z, `${def.emoji} ${def.name}`, '#9ee7ff');
        }
      }
    });

    // Original-style lively item respawns: replenish every 5s whenever < 4 items remain!
    this.itemRespawnTimer -= dt;
    if (this.itemRespawnTimer <= 0) {
      const activeCount = this.pickups.filter((p) => !p.collected).length;
      this.itemRespawnTimer = activeCount < 4 ? 5.0 : 8.5;
      const emptySpots = this.pickups.filter(
        (p) => p.collected && Math.hypot(p.x - this.playerX, p.z - this.playerZ) > 5.0
      );
      if (emptySpots.length > 0) {
        const spot = emptySpots[Math.floor(Math.random() * emptySpots.length)];
        const newId = pickWeightedItem();
        this.worldGroup.remove(spot.mesh);
        spot.id = newId;
        spot.mesh = buildItemPickup3D(newId);
        spot.mesh.scale.setScalar(ITEM_PICKUP_SCALES[newId]);
        spot.mesh.position.set(spot.x, 0.55, spot.z);
        spot.collected = false;
        this.worldGroup.add(spot.mesh);
      }
    }

    if (this.gateOpen && this.playerX > this.currentLevel.freedomX) {
      this.finished = true;
      this.score += Math.max(100, Math.round(600 - this.elapsed * 8)) + (this.animalDef.maxNets - this.netsUsed) * 150;
      this.ui.recordLevelWin(this.currentLevel.id, this.elapsed, this.netsUsed);
      this.sfx.playVictory();
      this.ui.showResult(
        true,
        this.elapsed,
        this.currentLevel.name,
        this.hiddenTime,
        this.netsUsed,
        this.animalDef.maxNets,
        this.score,
        this.currentLevel.index < LEVELS.length - 1
      );
    }
  }

  private updateCompass(): void {
    let target: Vec2 | null = null;
    let isExit = false;
    if (this.gateOpen) {
      target = this.currentLevel.gatePos;
      isExit = true;
    } else {
      let bestD = Infinity;
      for (const k of this.keys) {
        if (k.collected) continue;
        const d = Math.hypot(k.x - this.playerX, k.z - this.playerZ);
        if (d < bestD) {
          bestD = d;
          target = { x: k.x, z: k.z };
        }
      }
    }
    if (!target) {
      this.ui.setCompass(false, 0, 0, 0, '🔑', false);
      return;
    }

    this.projVec.set(target.x, 0.7, target.z).project(this.camera);
    const inFront = this.projVec.z <= 1;
    const w = window.innerWidth;
    const h = window.innerHeight;
    let sx = (this.projVec.x * 0.5 + 0.5) * w;
    let sy = (-this.projVec.y * 0.5 + 0.5) * h;

    const padX = 56;
    const padTop = 92;
    const padBot = 112;
    const onScreen = inFront && sx > padX && sx < w - padX && sy > padTop && sy < h - padBot;
    if (onScreen) {
      this.ui.setCompass(false, 0, 0, 0, '🔑', isExit);
      return;
    }

    if (!inFront) {
      sx = w - sx;
      sy = h - sy;
    }
    const cx = w / 2;
    const cy = h / 2;
    const angle = Math.atan2(sy - cy, sx - cx);
    const rx = cx - padX;
    const ry = cy - Math.max(padTop, padBot);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const t = Math.min(Math.abs(rx / (cos || 1e-5)), Math.abs(ry / (sin || 1e-5)));
    const ex = Math.max(padX, Math.min(w - padX, cx + cos * t));
    const ey = Math.max(padTop, Math.min(h - padBot, cy + sin * t));

    this.ui.setCompass(true, ex, ey, angle, isExit ? '🚪' : '🔑', isExit);
  }

  private updateGateAndWorld(dt: number): void {
    const target = this.gateOpen ? 1 : 0;
    this.gateOpenProg += (target - this.gateOpenProg) * Math.min(1, dt * 4.0);
    this.gateHingeTop.rotation.y = -this.gateOpenProg * 1.45;
    this.gateHingeBot.rotation.y = this.gateOpenProg * 1.45;

    this.enclosures.forEach((entry) => {
      if (entry.cheerCd > 0) entry.cheerCd = Math.max(0, entry.cheerCd - dt);
      const nearEnc = Math.hypot(this.playerX - entry.spec.x, this.playerZ - entry.spec.z) < 4.4 || this.gateOpen;
      if (this.started && !this.finished && nearEnc && entry.cheerCd <= 0 && !this.gateOpen) {
        entry.cheerCd = 12.0;
        const lines = ENCLOSURE_CHEERS[entry.spec.species] ?? ['GO!'];
        const line = lines[Math.floor(Math.random() * lines.length)];
        this.score += 50;
        this.spawnPopup(entry.spec.x, 1.85, entry.spec.z, `${line} +50`, '#9dff9e');
        this.sfx.playCheer();
      }
      entry.live.animals.forEach((rig, idx) => {
        rig.updateAnimation({
          elapsed: this.elapsed + idx * 0.85,
          moving: false,
          sprinting: false,
          hidden: false,
          caged: false,
          cheer: nearEnc,
        });
      });
    });

    this.rippleRings.forEach((r, idx) => {
      const s = 0.5 + ((this.elapsed * 0.45 + idx * 0.35) % 1.0) * 1.25;
      r.scale.setScalar(s);
      (r.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.48 * (1 - (s - 0.5) / 1.25));
    });

    // Scroll sunlit water caustics gently across ponds & fountains
    this.waterCausticTex.offset.x = (this.elapsed * 0.055) % 1;
    this.waterCausticTex.offset.y = (this.elapsed * 0.038) % 1;

    // Animate parabolic fountain splash droplets & expanding basin ripples
    this.liveFountains.forEach((f, fIdx) => {
      f.ripples.forEach((rp, rIdx) => {
        const t = (this.elapsed * 0.65 + fIdx * 0.3 + rIdx * 0.5) % 1.0;
        rp.scale.setScalar(0.55 + t * 2.05);
        (rp.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.52;
      });
      f.droplets.forEach((d) => {
        const u = ((this.elapsed * d.speed * 0.55 + d.phase) % 1 + 1) % 1;
        const rad = 0.14 + u * d.radius;
        const y = 1.62 + Math.sin(u * Math.PI) * 0.42 - u * u * 1.26;
        d.mesh.position.set(Math.cos(d.angle) * rad, Math.max(0.36, y), Math.sin(d.angle) * rad);
        const sc = 0.65 + Math.sin(u * Math.PI) * 0.55;
        d.mesh.scale.setScalar(sc);
      });
    });

    // Drift ambient biome particles (snow flurries, Twilight fireflies, sunlit dust/spores)
    if (this.atmospherePoints) {
      const posAttr = this.atmospherePoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const isAlpine = this.activeBiome.id === 'alpine';
      const isTwilight = this.activeBiome.id === 'twilight';
      const halfW = WORLD.halfW + 7;
      const halfD = WORLD.halfD + 7;
      for (let i = 0; i < posAttr.count; i++) {
        const i3 = i * 3;
        if (isAlpine) {
          arr[i3] += Math.sin(this.elapsed * 0.9 + i) * dt * 0.45;
          arr[i3 + 1] -= dt * 1.35;
          arr[i3 + 2] += dt * 0.35;
          if (arr[i3 + 1] < 0.2) arr[i3 + 1] = 8.8;
        } else if (isTwilight) {
          arr[i3] += Math.sin(this.elapsed * 1.2 + i * 1.7) * dt * 0.65;
          arr[i3 + 1] += Math.cos(this.elapsed * 1.5 + i * 2.1) * dt * 0.32;
          arr[i3 + 2] += Math.cos(this.elapsed * 1.1 + i * 1.3) * dt * 0.65;
        } else {
          arr[i3] += dt * 0.42;
          arr[i3 + 1] += Math.sin(this.elapsed * 0.8 + i) * dt * 0.14;
          arr[i3 + 2] += Math.cos(this.elapsed * 0.7 + i) * dt * 0.18;
        }
        if (arr[i3] > halfW) arr[i3] = -halfW;
        if (arr[i3] < -halfW) arr[i3] = halfW;
        if (arr[i3 + 2] > halfD) arr[i3 + 2] = -halfD;
        if (arr[i3 + 2] < -halfD) arr[i3 + 2] = halfD;
      }
      posAttr.needsUpdate = true;
      if (isTwilight) {
        (this.atmospherePoints.material as THREE.PointsMaterial).opacity =
          0.62 + Math.sin(this.elapsed * 3.6) * 0.26;
      }
    }

    if (this.grassMesh && this.plumeMesh) {
      let pIdx = 0;
      this.grassInstances.forEach((g, i) => {
        const sway = Math.sin(this.elapsed * 2.1 + g.phase) * 0.14;
        const dx = g.x - this.playerX;
        const dz = g.z - this.playerZ;
        const dist = Math.hypot(dx, dz);
        let pushX = 0;
        let pushZ = 0;
        if (dist < 0.75 && dist > 0.001) {
          const push = (1 - dist / 0.75) * 0.74;
          pushX = (dz / dist) * push;
          pushZ = -(dx / dist) * push;
        }
        this.dummy.position.set(g.x, 0.01, g.z);
        this.dummy.rotation.set(sway + pushX, g.rotY, sway * 0.6 + pushZ);
        this.dummy.scale.set(g.scaleX, g.scaleY, g.scaleX);
        this.dummy.updateMatrix();
        this.grassMesh!.setMatrixAt(i, this.dummy.matrix);
        if (g.plume) {
          this.plumeMesh!.setMatrixAt(pIdx++, this.dummy.matrix);
        }
      });
      this.grassMesh.instanceMatrix.needsUpdate = true;
      this.plumeMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private updateOccluders(dt: number): void {
    this.occluders.forEach((occ) => {
      const behind =
        this.playerZ < occ.z + 0.25 &&
        Math.hypot(this.playerX - occ.x, this.playerZ - (occ.z - 0.8)) < occ.radius;
      const targetOpacity = behind ? 0.38 : 1.0;
      occ.materials.forEach((m) => {
        const cur = m.opacity ?? 1;
        m.opacity = cur + (targetOpacity - cur) * Math.min(1, dt * 8);
      });
    });
  }

  private drawMinimap(): void {
    const ctx = this.minimapCtx;
    if (!ctx) return;
    const W = ctx.canvas.width;
    const H = ctx.canvas.height;
    ctx.clearRect(0, 0, W, H);

    const mx = (x: number) => ((x + WORLD.halfW) / WORLD.width) * (W - 12) + 6;
    const mz = (z: number) => ((z + WORLD.halfD) / WORLD.depth) * (H - 12) + 6;

    ctx.strokeStyle = 'rgba(232, 214, 174, 0.72)';
    ctx.lineWidth = 3.6;
    ctx.lineCap = 'round';
    this.currentLevel.paths.forEach((seg) => {
      ctx.beginPath();
      const p0 = quadPoint(seg, 0);
      ctx.moveTo(mx(p0.x), mz(p0.z));
      for (let i = 1; i <= 10; i++) {
        const p = quadPoint(seg, i / 10);
        ctx.lineTo(mx(p.x), mz(p.z));
      }
      ctx.stroke();
    });

    ctx.fillStyle = 'rgba(232, 214, 174, 0.85)';
    this.currentLevel.plazas.forEach((pl) => {
      ctx.beginPath();
      ctx.arc(mx(pl.x), mz(pl.z), Math.max(2.6, (pl.r / WORLD.width) * W), 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.fillStyle = 'rgba(69, 179, 182, 0.72)';
    this.currentLevel.ponds.forEach((p) => {
      ctx.beginPath();
      ctx.ellipse(mx(p.x), mz(p.z), 7, 5, 0, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.fillStyle = 'rgba(196, 176, 106, 0.52)';
    this.currentLevel.enclosures.forEach((enc) => {
      ctx.beginPath();
      ctx.ellipse(mx(enc.x), mz(enc.z), 6.5, 4.2, 0, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.fillStyle = this.gateOpen ? '#7ef08c' : '#e07a5f';
    ctx.fillRect(mx(this.currentLevel.gatePos.x) - 2, mz(this.currentLevel.gatePos.z) - 6, 4, 12);

    this.keys.forEach((k) => {
      if (k.collected) return;
      ctx.fillStyle = '#ffd54f';
      ctx.beginPath();
      ctx.arc(mx(k.x), mz(k.z), 3.3, 0, Math.PI * 2);
      ctx.fill();
    });

    this.pickups.forEach((p) => {
      if (p.collected) return;
      ctx.fillStyle = '#7ec9ff';
      ctx.fillRect(mx(p.x) - 2.2, mz(p.z) - 2.2, 4.4, 4.4);
    });

    this.keepers.forEach((k) => {
      ctx.fillStyle =
        k.mode === 'chase' || k.mode === 'windup' || k.mode === 'swipe'
          ? '#ff523b'
          : k.mode === 'slipped' || k.mode === 'stunned'
            ? '#ffe066'
            : '#f2c249';
      ctx.beginPath();
      ctx.arc(mx(k.x), mz(k.z), 3.4, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.fillStyle = this.playerHidden ? '#72e087' : '#ffffff';
    ctx.strokeStyle = '#1b2618';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(mx(this.playerX), mz(this.playerZ), 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  private updateCamera(dt: number): void {
    const desiredX = this.started
      ? Math.max(-WORLD.halfW + 4.5, Math.min(WORLD.halfW - 3.5, this.playerX + Math.sin(this.playerYaw) * 0.65))
      : Math.sin(this.elapsed * 0.18) * 9.0;
    const desiredZ = this.started
      ? Math.max(-WORLD.halfD + 3.0, Math.min(WORLD.halfD - 2.5, this.playerZ + Math.cos(this.playerYaw) * 0.35))
      : Math.cos(this.elapsed * 0.14) * 5.0;
    this.camTarget.x += (desiredX - this.camTarget.x) * Math.min(1, dt * 6);
    this.camTarget.z += (desiredZ - this.camTarget.z) * Math.min(1, dt * 6);
    this.zoomMult += (this.targetZoomMult - this.zoomMult) * Math.min(1, dt * 7);

    // Keep directional sun shadow frustum scaled cleanly with 4-tier zoom!
    const frustum = 16 * Math.max(1, this.zoomMult * 0.85);
    if (Math.abs(this.sun.shadow.camera.right - frustum) > 0.5) {
      this.sun.shadow.camera.left = -frustum;
      this.sun.shadow.camera.right = frustum;
      this.sun.shadow.camera.top = frustum * 0.85;
      this.sun.shadow.camera.bottom = -frustum * 0.85;
      this.sun.shadow.camera.updateProjectionMatrix();
    }
    this.sun.target.position.set(this.camTarget.x, 0, this.camTarget.z);
    this.sun.position.set(this.camTarget.x + 14, 19, this.camTarget.z + 9);

    let shakeX = 0;
    let shakeY = 0;
    if (this.cameraShake > 0.005) {
      this.cameraShake = Math.max(0, this.cameraShake - dt * 1.4);
      shakeX = (Math.random() - 0.5) * this.cameraShake * 1.4;
      shakeY = (Math.random() - 0.5) * this.cameraShake * 1.1;
    }

    const dist = this.camDistScale * this.zoomMult;
    this.camera.position.set(
      this.camTarget.x + CAM_OFF_X * dist + shakeX,
      this.camHeight * this.zoomMult + shakeY,
      this.camTarget.z + CAM_OFF_Z * dist
    );
    this.camera.lookAt(this.camTarget.x, 0.42, this.camTarget.z);

    this.camera.getWorldDirection(this.camForward);
    this.camForward.y = 0;
    this.camForward.normalize();
    this.camRight.crossVectors(this.camForward, THREE.Object3D.DEFAULT_UP).normalize();
  }
}
