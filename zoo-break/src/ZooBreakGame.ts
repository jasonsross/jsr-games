import * as THREE from 'three';
import { SoundFX } from './audio';
import { ALL_BIOMES, getBiomeById } from './biomes/AllBiomes';
import type { BaseBiome, BiomeId } from './biomes/BaseBiome';
import { PlayableAnimalDef, PlayableAnimalId, getAnimalDef } from './animals/AnimalCatalog';
import { createPlayableAnimalRig } from './animals/PlayableRigs';
import { createSpectatorAnimalRig } from './animals/SpectatorRigs';
import { ItemId, buildItemPickup3D, getItemDef } from './items/ItemCatalog';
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
import { makeWoodPlankTexture } from './materials';
import {
  ArticulatedKeeper,
  LiveEnclosure,
  ParkLamp,
  buildBananaPeel3D,
  buildCardboardBox3D,
  buildExitWallAndGate3D,
  buildGiraffeEnclosure3D,
  buildGoldenKey3D,
  buildKeeper3D,
  buildLamppost3D,
  buildSmoothPropCard,
  makeBrickTexture,
  makePathOverlayTexture,
  makeSeamlessMeadowTexture,
  toonMat,
} from './models';
import { CourtyardNavGrid } from './pathfinding';
import { BaseAnimalRig } from './rigs/BaseAnimalRig';
import type { GameUI, QualityMode, ZoomPreset } from './ui';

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
  life: number;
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

type KeeperMode = 'patrol' | 'suspicious' | 'chase' | 'search' | 'windup' | 'swipe' | 'pinning' | 'recover';

interface KeeperAgent {
  rig: ArticulatedKeeper;
  swipeRing: THREE.Mesh;
  route: Vec2[];
  routeIdx: number;
  x: number;
  z: number;
  yaw: number;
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
}

const TAPS_TO_BREAK_FREE = 4;
const SLAB_W = WORLD.width + 2.4;
const SLAB_D = WORLD.depth + 2.4;
const CAM_OFF_X = 6.2;
const CAM_OFF_Z = 13.4;
const BILLBOARD_YAW = Math.atan2(CAM_OFF_X, CAM_OFF_Z);
const NET_REACH = 1.38;

const ZOOM_MULTS: Record<ZoomPreset, number> = {
  close: 0.76,
  med: 1.0,
  wide: 1.32,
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
  private rafId = 0;
  private lastTs = 0;
  private elapsed = 0;
  private started = false;
  private finished = false;

  private currentLevel: LevelDef = LEVELS[0];
  private activeBiome: BaseBiome = ALL_BIOMES[0];
  private animalDef: PlayableAnimalDef = getAnimalDef('monkey');
  private playerRig: BaseAnimalRig;
  private disguiseBoxMesh: THREE.Group;
  private balloonMesh: THREE.Group;
  private steerRing: THREE.Mesh;

  // Per-level dynamic world references
  private keepers: KeeperAgent[] = [];
  private pinningKeeper: KeeperAgent | null = null;
  private keys: KeyEntry[] = [];
  private pickups: PickupEntry[] = [];
  private traps: WorldTrap[] = [];
  private enclosures: { spec: { x: number; z: number }; live: LiveEnclosure }[] = [];
  private lamps: ParkLamp[] = [];
  private occluders: OccluderEntry[] = [];
  private rippleRings: THREE.Mesh[] = [];
  private gateHingeTop!: THREE.Group;
  private gateHingeBot!: THREE.Group;
  private grassMesh: THREE.InstancedMesh | null = null;
  private plumeMesh: THREE.InstancedMesh | null = null;
  private grassInstances: GrassInstance[] = [];
  private dummy = new THREE.Object3D();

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
  private heldItem: ItemId | null = null;
  private boxDisguiseTimer = 0;
  private dodgeNoticeTimer = 0;
  private abilityNoticeText = '';
  private abilityNoticeTimer = 0;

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
  private camHeight = 8.9;
  private zoomMult = 1.0;
  private targetZoomMult = 1.0;
  private camForward = new THREE.Vector3();
  private camRight = new THREE.Vector3();

  private minimapCtx: CanvasRenderingContext2D | null;

  constructor(container: HTMLElement, ui: GameUI) {
    this.container = container;
    this.ui = ui;
    this.minimapCtx = ui.minimapCanvas.getContext('2d');

    this.scene = new THREE.Scene();
    this.scene.add(this.worldGroup);
    this.camera = new THREE.PerspectiveCamera(28, 16 / 9, 0.5, 130);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.container.appendChild(this.renderer.domElement);

    this.hemi = new THREE.HemisphereLight(0xfff9de, 0x527236, 1.25);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xffe8ae, 1.65);
    this.sun.position.set(11, 15, 7);
    this.sun.castShadow = true;
    this.sun.shadow.camera.left = -14;
    this.sun.shadow.camera.right = 14;
    this.sun.shadow.camera.top = 12;
    this.sun.shadow.camera.bottom = -12;
    this.sun.shadow.camera.near = 2;
    this.sun.shadow.camera.far = 42;
    this.sun.shadow.bias = -0.0008;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    const rim = new THREE.DirectionalLight(0xb2e0ff, 0.35);
    rim.position.set(-10, 7, -8);
    this.scene.add(rim);

    // Persistent player & helper visuals
    this.playerRig = createPlayableAnimalRig(this.animalDef.id);
    this.playerRig.root.scale.setScalar(this.animalDef.rigScale);
    this.scene.add(this.playerRig.root);

    this.disguiseBoxMesh = buildCardboardBox3D(0.95);
    this.disguiseBoxMesh.visible = false;
    this.scene.add(this.disguiseBoxMesh);

    this.balloonMesh = buildItemPickup3D('balloons');
    this.balloonMesh.scale.setScalar(1.45);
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
          heldItem: this.heldItem,
        },
        keepers: this.keepers.map((k) => ({ x: k.x, z: k.z, mode: k.mode })),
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
    this.enclosures = [];
    this.lamps = [];
    this.occluders = [];
    this.rippleRings = [];
    this.grassMesh = null;
    this.plumeMesh = null;
    this.grassInstances = [];
  }

  loadLevel(id: BiomeId): void {
    this.clearWorldGroup();
    this.currentLevel = getLevelById(id);
    this.activeBiome = getBiomeById(id);
    setActiveLevel(this.currentLevel);
    this.navGrid.rebuild();

    // Lighting & fog
    const L = this.activeBiome.lighting;
    this.scene.background = new THREE.Color(L.bgColor);
    this.scene.fog = new THREE.Fog(L.fogColor, 30, 62);
    this.hemi.color.setHex(L.hemiSky);
    this.hemi.groundColor.setHex(L.hemiGround);
    this.hemi.intensity = L.hemiIntensity;
    this.sun.color.setHex(L.sunColor);
    this.sun.intensity = L.sunIntensity;
    this.renderer.toneMappingExposure = L.exposure;

    // 1. Seamless biome-themed meadow + transparent path overlay + outer scenery
    this.buildLevelGround();

    // 2. Scenic OFF-PATH ponds (never puddles on cobblestones!)
    this.currentLevel.ponds.forEach((p) => this.buildPond3D(p));

    // 3. All fenced spectator enclosures using upgraded BaseAnimalRig species!
    const pal = this.activeBiome.palette;
    this.currentLevel.enclosures.forEach((enc) => {
      const animals = [
        createSpectatorAnimalRig(enc.species, 0.94),
        createSpectatorAnimalRig(enc.species, 0.78),
      ];
      const live = buildGiraffeEnclosure3D(enc.x, enc.z, enc.rx, enc.rz, animals, enc.label, pal.enclosureFloor);
      this.worldGroup.add(live.group);
      this.enclosures.push({ spec: { x: enc.x, z: enc.z }, live });
    });

    // 4. Fences, kiosk, trees, shrubs, tall grass, lampposts, exit gate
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
      mesh.position.set(kp.x, 0.65, kp.z);
      this.worldGroup.add(mesh);
      this.keys.push({ mesh, x: kp.x, z: kp.z, collected: false });
    });

    // 6. Item pickups (all 8 items across the 6 levels!)
    this.currentLevel.items.forEach((it) => {
      const mesh = buildItemPickup3D(it.id);
      mesh.position.set(it.x, 0.3, it.z);
      this.worldGroup.add(mesh);
      this.pickups.push({ id: it.id, mesh, x: it.x, z: it.z, collected: false });
    });

    // 7. Spawn 1–3 independent keepers!
    const swGeo = new THREE.RingGeometry(0.42, 0.56, 24);
    swGeo.rotateX(-Math.PI / 2);
    this.currentLevel.keeperRoutes.forEach((route) => {
      const rig = buildKeeper3D();
      rig.root.scale.setScalar(1.14);
      rig.flashlightGroup.visible = L.keeperFlashlight;
      rig.flashlightLight.visible = L.keeperFlashlight && !this.isEco;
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
      });
    });

    this.ui.setLevel(this.currentLevel, this.activeBiome);
    this.resetLevel();
  }

  private buildLevelGround(): void {
    const pal = this.activeBiome.palette;
    const meadowTex = makeSeamlessMeadowTexture(36, 36, pal);
    const meadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(220, 220),
      new THREE.MeshStandardMaterial({ map: meadowTex, roughness: 0.94 })
    );
    meadowPlane.rotation.x = -Math.PI / 2;
    meadowPlane.position.y = 0;
    meadowPlane.receiveShadow = true;
    this.worldGroup.add(meadowPlane);

    const pathTex = makePathOverlayTexture(SLAB_W, SLAB_D, {
      paths: this.currentLevel.paths,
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

    // Outer background park scenery ring well beyond the 36x24m park (zero awkward edge!)
    const outerTrees: [number, number, number][] = [
      [-22, -14, 1.5],
      [-12, -15.5, 1.45],
      [0, -16, 1.55],
      [12, -15.2, 1.45],
      [22, -13.5, 1.5],
      [23.5, -2, 1.4],
      [22.5, 12.5, 1.4],
      [-23, 0, 1.45],
      [-21.5, 13.5, 1.35],
      [-9, 15.2, 1.35],
      [8, 15.4, 1.38],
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
      [-19.5, -6, 0.7, false],
      [-20.0, 6.5, 0.78, true],
      [19.8, -6.5, 0.72, false],
      [19.5, 7.2, 0.68, true],
      [-6.5, -13.5, 0.8, true],
      [6.5, -13.8, 0.72, false],
      [-4.2, 13.4, 0.68, true],
      [9.4, 13.2, 0.72, false],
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
      new THREE.MeshStandardMaterial({
        color: this.activeBiome.palette.waterColor,
        roughness: 0.16,
        metalness: 0.1,
        transparent: true,
        opacity: 0.9,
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
    this.loadLevel('savanna');
  }

  startLevel(id: BiomeId): void {
    this.started = true;
    this.loadLevel(id);
  }

  pauseForMenu(): void {
    this.started = false;
    this.pointerTarget = null;
  }

  nextLevel(): void {
    this.started = true;
    const nextIdx = (this.currentLevel.index + 1) % LEVELS.length;
    this.loadLevel(LEVELS[nextIdx].id);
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
    if (this.finished || this.netted || this.dashCd > 0) return;
    this.boxDisguiseTimer = 0;
    this.dashCd = this.animalDef.abilityCd;

    switch (this.animalDef.id) {
      case 'monkey': {
        this.spawnTrap('banana');
        this.dashTimer = 0.34;
        this.setNotice('Banana Peel Dropped!', 0.9);
        this.sfx.playDash();
        break;
      }
      case 'cheetah':
        this.dashTimer = 0.95;
        this.setNotice('Cheetah Sprint!', 0.95);
        this.sfx.playDash();
        break;
      case 'elephant':
        this.chargeTimer = 0.72;
        this.dashTimer = 0.72;
        this.setNotice('Elephant Charge!', 0.9);
        this.sfx.playDash();
        break;
      case 'penguin':
        this.slideTimer = 0.78;
        this.dashTimer = 0.78;
        this.setNotice('Belly Slide!', 0.85);
        this.sfx.playDash();
        break;
      case 'chameleon':
        this.camoTimer = 4.0;
        this.setNotice('Chameleon Camo!', 1.0);
        this.sfx.playBoxToggle();
        break;
    }
  }

  private spawnTrap(kind: 'banana' | 'whoopee' | 'duck'): void {
    const offset = kind === 'duck' ? 0.9 : -0.48;
    const tx = this.playerX + Math.sin(this.playerYaw) * offset;
    const tz = this.playerZ + Math.cos(this.playerYaw) * offset;
    const mesh = kind === 'banana' ? buildBananaPeel3D() : buildItemPickup3D(kind);
    mesh.position.set(tx, 0.02, tz);
    this.worldGroup.add(mesh);
    this.traps.push({ kind, mesh, x: tx, z: tz, life: kind === 'duck' ? 8.5 : 15 });
  }

  private setNotice(text: string, sec = 1.0): void {
    this.abilityNoticeText = text;
    this.abilityNoticeTimer = sec;
  }

  triggerItem(): void {
    if (this.finished || this.netted) return;
    if (this.boxDisguiseTimer > 0) {
      this.boxDisguiseTimer = 0;
      this.sfx.playBoxToggle();
      return;
    }
    if (!this.heldItem) return;
    const item = this.heldItem;
    this.heldItem = null;

    switch (item) {
      case 'box':
        this.boxDisguiseTimer = 4.8;
        this.setNotice('Box Disguise!', 0.9);
        this.sfx.playBoxToggle();
        break;
      case 'banana':
        this.spawnTrap('banana');
        this.setNotice('Banana Peel Dropped!', 0.9);
        this.sfx.playDash();
        break;
      case 'whoopee':
        this.spawnTrap('whoopee');
        this.setNotice('Whoopee Trap Planted!', 1.0);
        this.sfx.playBoxToggle();
        break;
      case 'duck':
        this.spawnTrap('duck');
        this.setNotice('Decoy Duck Tossed!', 1.0);
        this.sfx.playSuspicious();
        break;
      case 'airhorn': {
        let hit = 0;
        this.keepers.forEach((k) => {
          if (Math.hypot(k.x - this.playerX, k.z - this.playerZ) < 5.5 && k.mode !== 'pinning') {
            k.mode = 'recover';
            k.actionTimer = 3.2;
            k.swipeRing.visible = false;
            hit++;
          }
        });
        this.setNotice(hit > 0 ? 'Airhorn Blast! Keepers Stunned!' : 'Airhorn Blast!', 1.15);
        this.sfx.playAlert();
        break;
      }
      case 'balloons':
        this.balloonTimer = 4.4;
        this.setNotice('Balloons! Float Over Fences!', 1.1);
        this.sfx.playBreakFreePop();
        break;
    }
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
    if (!this.netted || this.finished) return;
    this.breakFreeTaps += 1;
    this.netShake = 1.0;
    this.sfx.playBreakFreeTap();
    this.ui.setBreakFree(true, this.breakFreeTaps / TAPS_TO_BREAK_FREE);

    if (this.breakFreeTaps >= TAPS_TO_BREAK_FREE) {
      this.netted = false;
      this.breakFreeTaps = 0;
      this.invulnTimer = 2.6;
      if (this.pinningKeeper) {
        this.pinningKeeper.mode = 'recover';
        this.pinningKeeper.actionTimer = 2.2;
        this.pinningKeeper = null;
      }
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
    this.camHeight = isPortrait ? 11.4 : 8.9;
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
    this.heldItem = null;
    this.boxDisguiseTimer = 0;
    this.dodgeNoticeTimer = 0;
    this.abilityNoticeTimer = 0;
    this.pointerTarget = null;
    this.playerRig.setAlpha(1);
    this.disguiseBoxMesh.visible = false;
    this.balloonMesh.visible = false;

    for (const t of this.traps) this.worldGroup.remove(t.mesh);
    this.traps = [];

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
      k.routeIdx = 1 % k.route.length;
      k.mode = 'patrol';
      k.patrolPauseTimer = 0;
      k.suspicion = 0;
      k.searchTimer = 0;
      k.actionTimer = 0;
      k.swipeHitChecked = false;
      k.netHeadScale = 1;
      k.rig.netHead.scale.setScalar(1);
      k.rig.alertBadge.visible = false;
      k.rig.questionBadge.visible = false;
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
    this.elapsed = 0;

    this.ui.setAnimal(this.animalDef);
    this.ui.setNets(0, this.animalDef.maxNets);
    this.ui.setBreakFree(false, 0);
    this.ui.setKeys(0, this.keys.length);
    this.ui.setHeldItem(null, 0);
    this.ui.setDashCooldown(0);
    this.ui.setStatus('Exposed', 'default');
  }

  private tick(dt: number): void {
    this.ui.tickFps(dt);
    this.elapsed += dt;
    this.updateCamera(dt);

    if (this.started && !this.finished) {
      this.updatePlayer(dt);
      this.updateTraps(dt);
      this.keepers.forEach((k) => this.updateKeeper(k, dt));
      this.checkObjective();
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
    const idealDist = 1.21;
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
    if (this.balloonTimer > 0) this.balloonTimer = Math.max(0, this.balloonTimer - dt);
    if (this.boxDisguiseTimer > 0) this.boxDisguiseTimer = Math.max(0, this.boxDisguiseTimer - dt);
    if (this.dodgeNoticeTimer > 0) this.dodgeNoticeTimer = Math.max(0, this.dodgeNoticeTimer - dt);
    if (this.abilityNoticeTimer > 0) this.abilityNoticeTimer = Math.max(0, this.abilityNoticeTimer - dt);

    this.ui.setDashCooldown(this.dashCd);
    this.ui.setHeldItem(this.heldItem ? getItemDef(this.heldItem) : null, this.boxDisguiseTimer || this.balloonTimer);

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
    const dashMult =
      this.animalDef.id === 'cheetah'
        ? 1.72
        : this.chargeTimer > 0
          ? 1.85
          : this.slideTimer > 0
            ? 1.78
            : 1.48;
    const speed =
      (disguised ? 1.05 : this.animalDef.speed * (dashing ? dashMult : 1)) * invulnBoost * espressoBoost;

    // Alpine natural icy trail glide inertia!
    const onIce = !floating && isPointInIce(this.playerX, this.playerZ);
    const targetVx = moving ? dirX * speed : 0;
    const targetVz = moving ? dirZ * speed : 0;
    const accel = onIce ? 2.8 : 22;
    this.playerVx += (targetVx - this.playerVx) * Math.min(1, dt * accel);
    this.playerVz += (targetVz - this.playerVz) * Math.min(1, dt * accel);

    if (Math.hypot(this.playerVx, this.playerVz) > 0.04) {
      const nx = this.playerX + this.playerVx * dt;
      const nz = this.playerZ + this.playerVz * dt;
      if (isWalkable(nx, this.playerZ, this.gateOpen, floating)) this.playerX = nx;
      if (isWalkable(this.playerX, nz, this.gateOpen, floating)) this.playerZ = nz;
      if (moving) {
        const targetYaw = Math.atan2(dirX, dirZ);
        this.playerYaw += normalizeAngleDiff(targetYaw, this.playerYaw) * Math.min(1, dt * 12);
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
    this.playerHidden = !this.netted && (inGrass || disguised || camo);
    if (this.playerHidden) this.hiddenTime += dt;

    this.netShake = Math.max(0, this.netShake - dt * 4.5);
    const wriggleX = this.netted ? Math.sin(this.elapsed * 48) * (0.03 + this.netShake * 0.08) : 0;
    const floatY = floating ? 0.68 + Math.sin(this.elapsed * 5) * 0.1 : 0.02;

    this.playerRig.root.position.set(this.playerX + wriggleX, floatY, this.playerZ);
    this.playerRig.root.rotation.y = this.playerYaw;
    this.playerRig.updateAnimation({
      elapsed: this.elapsed,
      moving,
      sprinting: dashing || this.speedBoostTimer > 0,
      sliding: this.slideTimer > 0,
      charging: this.chargeTimer > 0,
      hidden: inGrass,
      caged: this.netted,
      camoAlpha: camo ? 0.28 : 1.0,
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
      this.balloonMesh.position.set(this.playerX, floatY + 0.72, this.playerZ);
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
    } else if (camo) {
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
        t.mesh.position.y = 0.04 + Math.abs(Math.sin(this.elapsed * 7)) * 0.1;
        // Lure nearby patrolling/searching keepers toward the decoy duck!
        this.keepers.forEach((k) => {
          if ((k.mode === 'patrol' || k.mode === 'search' || k.mode === 'suspicious') && Math.hypot(k.x - t.x, k.z - t.z) < 5.8) {
            k.mode = 'search';
            k.lastKnownPos = { x: t.x, z: t.z };
            k.searchTimer = 2.4;
          }
        });
      }

      let triggered = false;
      for (const k of this.keepers) {
        if (k.mode === 'recover' || k.mode === 'pinning') continue;
        const d = Math.hypot(k.x - t.x, k.z - t.z);
        if (t.kind === 'banana' && d < 0.68) {
          k.mode = 'recover';
          k.actionTimer = 2.4;
          k.swipeRing.visible = false;
          this.setNotice('Keeper Slipped!', 1.0);
          this.sfx.playNetMiss();
          triggered = true;
          break;
        }
        if (t.kind === 'whoopee' && d < 0.9) {
          this.keepers.forEach((other) => {
            if (Math.hypot(other.x - t.x, other.z - t.z) < 2.6 && other.mode !== 'pinning') {
              other.mode = 'recover';
              other.actionTimer = 2.8;
              other.swipeRing.visible = false;
            }
          });
          this.setNotice('Whoopee Blast! Keeper Stunned!', 1.1);
          this.sfx.playBreakFreePop();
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
    const nx = k.x + (dx / d) * speed * dt;
    const nz = k.z + (dz / d) * speed * dt;
    if (isWalkable(nx, k.z, false)) k.x = nx;
    if (isWalkable(k.x, nz, false)) k.z = nz;
    const yaw = Math.atan2(dx, dz);
    k.yaw += normalizeAngleDiff(yaw, k.yaw) * Math.min(1, dt * 8.5);
    return true;
  }

  private updateKeeper(k: KeeperAgent, dt: number): void {
    const toPDx = this.playerX - k.x;
    const toPDz = this.playerZ - k.z;
    const toPDist = Math.hypot(toPDx, toPDz);
    const toPYaw = Math.atan2(toPDx, toPDz);
    const angDiff = Math.abs(normalizeAngleDiff(toPYaw, k.yaw));

    const floating = this.balloonTimer > 0;
    const inGrass = !floating && Boolean(isPointInTallGrass(this.playerX, this.playerZ));
    const disguised = this.boxDisguiseTimer > 0;
    const camo = this.camoTimer > 0;
    const dashing = this.dashTimer > 0;
    const clearLOS = hasLineOfSight(k.x, k.z, this.playerX, this.playerZ);
    const stealthFactor = camo ? 0.24 : this.animalDef.stealthMult;
    const motionBonus = !inGrass && !camo && (this.playerMoving || dashing) ? (dashing ? 1.6 : 0.9) : 0;
    const sightRange = disguised
      ? 0
      : (this.activeBiome.getSightRange(this.playerX, this.playerZ, inGrass, this.currentLevel.lamps) + motionBonus) *
        stealthFactor;

    const hearingRadius = disguised
      ? 0
      : camo
        ? 0.72
        : dashing
          ? 3.6
          : inGrass
            ? this.playerMoving
              ? 1.45
              : 0.85
            : (this.playerMoving ? 2.35 : 1.9) * this.animalDef.stealthMult;
    const inVisionCone =
      !this.netted && !disguised && this.invulnTimer <= 0 && clearLOS && toPDist < sightRange && angDiff < 1.06;
    const heardClose =
      !this.netted && !disguised && this.invulnTimer <= 0 && toPDist < hearingRadius && (clearLOS || dashing);
    const instantSpot = inVisionCone && toPDist < (dashing ? 4.8 : 3.6);

    // Elephant Charge knocks keeper dizzy!
    if (this.chargeTimer > 0 && k.mode !== 'recover' && k.mode !== 'pinning' && toPDist < 1.25) {
      k.mode = 'recover';
      k.actionTimer = 2.5;
      k.swipeRing.visible = false;
      this.setNotice('Keeper Knocked Dizzy!', 1.1);
      this.sfx.playBreakFreePop();
    }

    let keeperWalking = false;

    if (k.mode === 'pinning') {
      k.yaw += normalizeAngleDiff(toPYaw, k.yaw) * Math.min(1, dt * 10);
      k.swipeRing.visible = false;
    } else if (this.netted) {
      // Another keeper is currently pinning the player — stand back and watch
      k.swipeRing.visible = false;
      k.yaw += normalizeAngleDiff(toPYaw, k.yaw) * Math.min(1, dt * 6);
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
        k.mode = inVisionCone || heardClose ? 'chase' : 'patrol';
      }
    } else if (k.mode === 'windup') {
      k.actionTimer -= dt;
      const toSwYaw = Math.atan2(k.swipeTarget.x - k.x, k.swipeTarget.z - k.z);
      k.yaw += normalizeAngleDiff(toSwYaw, k.yaw) * Math.min(1, dt * 14);
      k.swipeRing.visible = true;
      k.swipeRing.position.set(k.swipeTarget.x, 0.045, k.swipeTarget.z);
      k.swipeRing.scale.setScalar(0.88 + (1 - Math.max(0, k.actionTimer / 0.24)) * 0.25);
      if (k.actionTimer <= 0) {
        k.mode = 'swipe';
        k.actionTimer = 0.16;
        k.swipeHitChecked = false;
        this.sfx.playNetSwipe();
      }
    } else if (k.mode === 'swipe') {
      k.actionTimer -= dt;
      k.swipeRing.visible = true;
      const ldx = k.swipeTarget.x - k.x;
      const ldz = k.swipeTarget.z - k.z;
      const ld = Math.hypot(ldx, ldz);
      if (ld > 0.92) {
        const nx = k.x + (ldx / ld) * 1.55 * dt;
        const nz = k.z + (ldz / ld) * 1.55 * dt;
        if (isWalkable(nx, k.z, false)) k.x = nx;
        if (isWalkable(k.x, nz, false)) k.z = nz;
      }
      if (!k.swipeHitChecked && k.actionTimer <= 0.08) {
        k.swipeHitChecked = true;
        const distFromImpact = Math.hypot(this.playerX - k.swipeTarget.x, this.playerZ - k.swipeTarget.z);
        const hit = !this.netted && !disguised && !floating && this.invulnTimer <= 0 && clearLOS && distFromImpact < 0.88;
        if (hit) {
          this.applyNetCapture(k);
          return;
        } else {
          this.sfx.playNetMiss();
          this.dodgeNoticeTimer = 0.75;
        }
      }
      if (k.actionTimer <= 0) {
        k.swipeRing.visible = false;
        k.mode = 'recover';
        k.actionTimer = 0.52;
      }
    } else if (k.mode === 'patrol') {
      k.swipeRing.visible = false;
      if (instantSpot) {
        k.mode = 'chase';
        k.suspicion = 1;
        k.lastKnownPos = { x: this.playerX, z: this.playerZ };
        k.pathRecalcTimer = 0;
        this.sfx.playAlert();
      } else if (inVisionCone || heardClose) {
        k.mode = 'suspicious';
        k.suspicion = 0.35;
        k.lastKnownPos = { x: this.playerX, z: this.playerZ };
        this.sfx.playSuspicious();
      } else if (k.patrolPauseTimer > 0) {
        k.patrolPauseTimer -= dt;
        k.yaw += Math.sin(this.elapsed * 3.4) * 1.75 * dt;
      } else {
        const wp = k.route[k.routeIdx];
        if (Math.hypot(wp.x - k.x, wp.z - k.z) < 0.28) {
          k.routeIdx = (k.routeIdx + 1) % k.route.length;
          k.patrolPauseTimer = 0.85;
        } else {
          keeperWalking = this.steerKeeperToward(k, wp.x, wp.z, 1.72, dt, false);
        }
      }
    } else if (k.mode === 'suspicious') {
      if (instantSpot) {
        k.suspicion = 1;
      } else if (inVisionCone || heardClose) {
        k.suspicion = Math.min(1, k.suspicion + dt * (inVisionCone ? (this.playerMoving ? 2.6 : 2.1) : 1.85));
        k.lastKnownPos = { x: this.playerX, z: this.playerZ };
      } else {
        k.suspicion = Math.max(0, k.suspicion - dt * 0.45);
      }
      const toLastYaw = Math.atan2(k.lastKnownPos.x - k.x, k.lastKnownPos.z - k.z);
      k.yaw += normalizeAngleDiff(toLastYaw, k.yaw) * Math.min(1, dt * 9);
      if (Math.hypot(k.lastKnownPos.x - k.x, k.lastKnownPos.z - k.z) > 0.65) {
        keeperWalking = this.steerKeeperToward(k, k.lastKnownPos.x, k.lastKnownPos.z, 1.62, dt, true);
      }
      if (k.suspicion >= 1) {
        k.mode = 'chase';
        k.pathRecalcTimer = 0;
        this.sfx.playAlert();
      } else if (k.suspicion <= 0) {
        k.mode = 'patrol';
      }
    } else if (k.mode === 'chase') {
      if (inVisionCone || heardClose) {
        k.lastKnownPos = { x: this.playerX, z: this.playerZ };
      }
      if (toPDist <= NET_REACH && clearLOS && !disguised && !floating && this.invulnTimer <= 0) {
        k.mode = 'windup';
        k.actionTimer = 0.24;
        const aimDist = Math.min(1.1, Math.max(0.75, toPDist));
        k.swipeTarget = {
          x: k.x + (toPDx / (toPDist || 1)) * aimDist,
          z: k.z + (toPDz / (toPDist || 1)) * aimDist,
        };
      } else if (!inVisionCone && !heardClose) {
        k.mode = 'search';
        k.searchTimer = 3.0;
        k.pathRecalcTimer = 0;
      } else {
        const lead = this.playerMoving && toPDist > 1.8 ? 0.55 : 0;
        const predX = this.playerX + Math.sin(this.playerYaw) * lead;
        const predZ = this.playerZ + Math.cos(this.playerYaw) * lead;
        const tx = isWalkable(predX, predZ, false) ? predX : this.playerX;
        const tz = isWalkable(predX, predZ, false) ? predZ : this.playerZ;
        keeperWalking = this.steerKeeperToward(k, tx, tz, 2.42, dt, true);
      }
    } else if (k.mode === 'search') {
      if (inVisionCone || heardClose) {
        k.mode = 'chase';
        k.lastKnownPos = { x: this.playerX, z: this.playerZ };
        k.pathRecalcTimer = 0;
        this.sfx.playAlert();
      } else {
        const distLast = Math.hypot(k.lastKnownPos.x - k.x, k.lastKnownPos.z - k.z);
        if (distLast > 0.55) {
          keeperWalking = this.steerKeeperToward(k, k.lastKnownPos.x, k.lastKnownPos.z, 1.9, dt, true);
        } else {
          k.searchTimer -= dt;
          k.yaw += Math.sin(this.elapsed * 5.2) * 1.9 * dt;
          if (k.searchTimer <= 0) k.mode = 'patrol';
        }
      }
    }

    // Visual animations & physical net-pole posture
    const isChase = k.mode === 'chase' || k.mode === 'windup' || k.mode === 'swipe';
    const isQuestion = k.mode === 'suspicious' || k.mode === 'search';
    const isNight = this.activeBiome.lighting.keeperFlashlight;
    const walk = keeperWalking ? Math.sin(this.elapsed * (isChase ? 13 : 8.5)) : 0;
    const pinRattle = k.mode === 'pinning' ? Math.sin(this.elapsed * 52) * this.netShake * 0.04 : 0;

    k.rig.root.position.set(k.x + pinRattle, 0.02 + Math.abs(walk) * 0.03, k.z);
    k.rig.root.rotation.y = k.yaw;
    k.rig.legL.rotation.x = walk * 0.62;
    k.rig.kneeL.rotation.x = keeperWalking ? Math.max(0, -walk) * 0.78 + 0.08 : 0.06;
    k.rig.legR.rotation.x = -walk * 0.62;
    k.rig.kneeR.rotation.x = keeperWalking ? Math.max(0, walk) * 0.78 + 0.08 : 0.06;
    k.rig.armL.rotation.x = isNight ? -0.85 : k.mode === 'pinning' ? 0.5 : -walk * 0.45;

    const targetHeadYaw =
      k.mode === 'patrol'
        ? Math.sin(this.elapsed * 2.2) * 0.28
        : k.mode === 'search'
          ? Math.sin(this.elapsed * 5.8) * 0.42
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
    } else if (k.mode === 'recover') {
      targetGroupX = -0.35;
      targetRigX = 0.48;
    }

    k.rig.netGroup.position.x += (targetGroupPosX - k.rig.netGroup.position.x) * Math.min(1, dt * 16);
    k.rig.netGroup.rotation.x += (targetGroupX - k.rig.netGroup.rotation.x) * Math.min(1, dt * 16);
    k.rig.netRig.rotation.x += (targetRigX - k.rig.netRig.rotation.x) * Math.min(1, dt * 16);
    k.netHeadScale += (targetHeadScale - k.netHeadScale) * Math.min(1, dt * 14);
    k.rig.netHead.scale.set(k.netHeadScale, k.netHeadScale * 0.925, k.netHeadScale);

    const isCalm = k.mode === 'recover' || k.mode === 'pinning';
    k.rig.visionMat.color.setHex(
      isChase ? 0xff5a45 : isQuestion ? 0xf6c24a : isNight ? 0xffe48c : 0xffffff
    );
    k.rig.visionMat.opacity = isCalm ? 0.02 : isChase ? 0.2 : isQuestion ? 0.14 : isNight ? 0.22 : 0.07;
    k.rig.visionRimMat.color.setHex(
      isChase ? 0xff6b54 : isQuestion ? 0xffd262 : isNight ? 0xffe99a : 0xffffff
    );
    k.rig.visionRimMat.opacity = isCalm ? 0.06 : isChase ? 0.65 : isQuestion ? 0.5 : isNight ? 0.45 : 0.24;

    k.rig.hearingRing.scale.setScalar(dashing ? 1.55 : 1.0);
    k.rig.hearingMat.color.setHex(heardClose ? 0xffb84d : 0xffffff);
    k.rig.hearingMat.opacity = isCalm ? 0.03 : heardClose ? 0.42 : dashing ? 0.26 : 0.12;

    k.rig.alertBadge.visible = isChase;
    if (isChase) {
      k.rig.alertBadge.position.y = 1.65 + Math.sin(this.elapsed * 12) * 0.07;
      k.rig.alertBadge.lookAt(this.camera.position);
    }

    k.rig.questionBadge.visible = isQuestion;
    if (isQuestion) {
      const qScale = k.mode === 'suspicious' ? 0.72 + k.suspicion * 0.42 : 0.95;
      k.rig.questionBadge.scale.setScalar(qScale);
      k.rig.questionBadge.position.y = 1.65 + Math.sin(this.elapsed * 8) * 0.06;
      k.rig.questionBadge.lookAt(this.camera.position);
    }
  }

  private checkObjective(): void {
    this.keys.forEach((k) => {
      if (k.collected) return;
      k.mesh.rotation.y = this.elapsed * 1.9;
      k.mesh.position.y = 0.65 + Math.sin(this.elapsed * 3.2) * 0.14;
      if (Math.hypot(this.playerX - k.x, this.playerZ - k.z) < 0.82) {
        k.collected = true;
        k.mesh.visible = false;
        this.keysCollected += 1;
        this.score += 300;
        this.sfx.playKeyPickup();
        this.ui.setKeys(this.keysCollected, this.keys.length);
        if (this.keysCollected >= this.keys.length) {
          this.gateOpen = true;
          this.setNotice('Gate Open — Escape!', 1.4);
        }
      }
    });

    this.pickups.forEach((p) => {
      if (p.collected) return;
      p.mesh.rotation.y = this.elapsed * 1.5;
      p.mesh.position.y = 0.3 + Math.sin(this.elapsed * 2.8) * 0.08;
      if (Math.hypot(this.playerX - p.x, this.playerZ - p.z) < 0.78) {
        const def = getItemDef(p.id);
        p.collected = true;
        p.mesh.visible = false;
        this.sfx.playItemPickup();
        if (def.instant) {
          if (def.id === 'espresso') {
            this.speedBoostTimer = 5.0;
            this.score += 100;
            this.setNotice('Espresso Boost! (5s)', 1.1);
          } else {
            this.speedBoostTimer = 2.4;
            this.score += 250;
            this.setNotice('Berries! +250 Score', 1.1);
          }
        } else {
          this.heldItem = def.id;
          this.setNotice(`Picked up ${def.emoji} ${def.name}!`, 1.0);
        }
      }
    });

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

  private updateGateAndWorld(dt: number): void {
    const target = this.gateOpen ? 1 : 0;
    this.gateOpenProg += (target - this.gateOpenProg) * Math.min(1, dt * 4.0);
    this.gateHingeTop.rotation.y = -this.gateOpenProg * 1.45;
    this.gateHingeBot.rotation.y = this.gateOpenProg * 1.45;

    this.enclosures.forEach(({ spec, live }) => {
      const nearEnc = Math.hypot(this.playerX - spec.x, this.playerZ - spec.z) < 3.4 || this.gateOpen;
      live.animals.forEach((rig, idx) => {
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
    ctx.lineWidth = 4.5;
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

    ctx.fillStyle = 'rgba(69, 179, 182, 0.72)';
    this.currentLevel.ponds.forEach((p) => {
      ctx.beginPath();
      ctx.ellipse(mx(p.x), mz(p.z), 8, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.fillStyle = 'rgba(196, 176, 106, 0.52)';
    this.currentLevel.enclosures.forEach((enc) => {
      ctx.beginPath();
      ctx.ellipse(mx(enc.x), mz(enc.z), 7, 4.5, 0, 0, Math.PI * 2);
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
      ctx.fillStyle = k.mode === 'chase' || k.mode === 'windup' || k.mode === 'swipe' ? '#ff523b' : '#f2c249';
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
      : Math.sin(this.elapsed * 0.18) * 6.5;
    const desiredZ = this.started
      ? Math.max(-WORLD.halfD + 3.0, Math.min(WORLD.halfD - 2.5, this.playerZ + Math.cos(this.playerYaw) * 0.35))
      : Math.cos(this.elapsed * 0.14) * 3.5;
    this.camTarget.x += (desiredX - this.camTarget.x) * Math.min(1, dt * 6);
    this.camTarget.z += (desiredZ - this.camTarget.z) * Math.min(1, dt * 6);
    this.zoomMult += (this.targetZoomMult - this.zoomMult) * Math.min(1, dt * 7);

    // Keep directional sun shadow frustum centered on the active view across the full 36x24m park!
    this.sun.target.position.set(this.camTarget.x, 0, this.camTarget.z);
    this.sun.position.set(this.camTarget.x + 11, 15, this.camTarget.z + 7);

    const dist = this.camDistScale * this.zoomMult;
    this.camera.position.set(
      this.camTarget.x + CAM_OFF_X * dist,
      this.camHeight * this.zoomMult,
      this.camTarget.z + CAM_OFF_Z * dist
    );
    this.camera.lookAt(this.camTarget.x, 0.42, this.camTarget.z);

    this.camera.getWorldDirection(this.camForward);
    this.camForward.y = 0;
    this.camForward.normalize();
    this.camRight.crossVectors(this.camForward, THREE.Object3D.DEFAULT_UP).normalize();
  }
}
