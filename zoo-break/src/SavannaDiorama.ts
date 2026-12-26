import * as THREE from 'three';
import { SoundFX } from './audio';
import { BaseBiome } from './biomes/BaseBiome';
import { SavannaBiome } from './biomes/SavannaBiome';
import { TwilightBiome } from './biomes/TwilightBiome';
import {
  ENCLOSURE,
  FENCES,
  FREEDOM_X,
  GATE_POS,
  GRASS_PATCHES,
  ITEM_SPOT,
  KEEPER_ROUTE,
  KEY_POS,
  KIOSK_POS,
  LAMPS,
  PATHS,
  POND,
  SHRUBS,
  SPAWN,
  TREES,
  WORLD,
  hasLineOfSight,
  isPointInTallGrass,
  isWalkable,
  normalizeAngleDiff,
  quadPoint,
} from './layout';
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
import { PlayableAnimalDef, PlayableAnimalId, getAnimalDef } from './animals/AnimalCatalog';
import { createPlayableAnimalRig } from './animals/PlayableRigs';
import { GiraffeRig } from './animals/SpectatorRigs';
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

interface BananaPeelTrap {
  mesh: THREE.Group;
  x: number;
  z: number;
  life: number;
}

type KeeperMode = 'patrol' | 'suspicious' | 'chase' | 'search' | 'windup' | 'swipe' | 'pinning' | 'recover';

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

export class SavannaDiorama {
  private container: HTMLElement;
  private ui: GameUI;
  private sfx = new SoundFX();
  private navGrid = new CourtyardNavGrid();
  private biomes: BaseBiome[] = [new SavannaBiome(), new TwilightBiome()];
  private biomeIdx = 0;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private hemi: THREE.HemisphereLight;
  private sun: THREE.DirectionalLight;

  private isEco = false;
  private rafId = 0;
  private lastTs = 0;
  private elapsed = 0;
  private finished = false;

  private animalDef: PlayableAnimalDef = getAnimalDef('monkey');
  private monkey: BaseAnimalRig;
  private disguiseBoxMesh: THREE.Group;
  private keeper: ArticulatedKeeper;
  private keyMesh: THREE.Group;
  private boxPickupMesh: THREE.Group;
  private steerRing: THREE.Mesh;
  private swipeRing: THREE.Mesh;
  private enclosure: LiveEnclosure;
  private lamps: ParkLamp[] = [];
  private occluders: OccluderEntry[] = [];
  private peels: BananaPeelTrap[] = [];
  private gateHingeTop: THREE.Group;
  private gateHingeBot: THREE.Group;
  private rippleRing1: THREE.Mesh;
  private rippleRing2: THREE.Mesh;
  private grassMesh!: THREE.InstancedMesh;
  private plumeMesh!: THREE.InstancedMesh;
  private grassInstances: GrassInstance[] = [];
  private dummy = new THREE.Object3D();

  // Player state
  private playerX = SPAWN.x;
  private playerZ = SPAWN.z;
  private playerYaw = Math.PI / 2;
  private playerHidden = false;
  private playerMoving = false;
  private hiddenTime = 0;
  private dashTimer = 0;
  private dashCd = 0;
  private camoTimer = 0;
  private chargeTimer = 0;
  private slideTimer = 0;
  private hasBoxItem = false;
  private boxDisguiseTimer = 0;
  private dodgeNoticeTimer = 0;
  private abilityNoticeText = '';
  private abilityNoticeTimer = 0;

  // Net capture state (keeper pins animal directly with their own net pole!)
  private netsUsed = 0;
  private netted = false;
  private breakFreeTaps = 0;
  private netShake = 0;
  private invulnTimer = 0;

  // 4-state Keeper AI + active swipe & pinning state
  private keeperX = KEEPER_ROUTE[0].x;
  private keeperZ = KEEPER_ROUTE[0].z;
  private keeperYaw = -Math.PI / 2;
  private keeperRouteIdx = 1;
  private keeperMode: KeeperMode = 'patrol';
  private patrolPauseTimer = 0;
  private suspicion = 0;
  private lastKnownPos = { x: SPAWN.x, z: SPAWN.z };
  private searchTimer = 0;
  private actionTimer = 0;
  private swipeTarget = { x: 0, z: 0 };
  private swipeHitChecked = false;
  private netHeadScale = 1;
  private pathRecalcTimer = 0;
  private chaseTarget = { x: SPAWN.x, z: SPAWN.z };

  // Pointer steering (mouse click/drag on desktop + drag-anywhere on mobile)
  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private pointerTarget: { x: number; z: number } | null = null;
  private pointerDownId: number | null = null;

  private keyCollected = false;
  private boxCollected = false;
  private gateOpen = false;
  private gateOpenProg = 0;

  private camTarget = new THREE.Vector3(SPAWN.x, 0.35, SPAWN.z);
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
    this.camera = new THREE.PerspectiveCamera(28, 16 / 9, 0.5, 90);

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
    this.sun.shadow.camera.left = -12;
    this.sun.shadow.camera.right = 12;
    this.sun.shadow.camera.top = 10;
    this.sun.shadow.camera.bottom = -10;
    this.sun.shadow.camera.near = 2;
    this.sun.shadow.camera.far = 38;
    this.sun.shadow.bias = -0.0008;
    this.scene.add(this.sun);

    const rim = new THREE.DirectionalLight(0xb2e0ff, 0.35);
    rim.position.set(-10, 7, -8);
    this.scene.add(rim);

    // Build courtyard world
    this.buildDioramaBase();
    const ripples = this.buildPond3D();
    this.rippleRing1 = ripples.r1;
    this.rippleRing2 = ripples.r2;

    this.enclosure = buildGiraffeEnclosure3D(ENCLOSURE.x, ENCLOSURE.z, ENCLOSURE.rx, ENCLOSURE.rz, [
      new GiraffeRig(0.95),
      new GiraffeRig(0.76),
    ]);
    this.scene.add(this.enclosure.group);

    this.buildFencesAndProps();
    this.buildTallGrassInstanced();

    // Park lampposts (glowing warm 3D light pools in Twilight night mode!)
    LAMPS.forEach((pt) => {
      const lamp = buildLamppost3D(pt.x, pt.z);
      this.scene.add(lamp.group);
      this.lamps.push(lamp);
    });

    const gate = buildExitWallAndGate3D(makeBrickTexture());
    gate.group.position.set(GATE_POS.x, 0, GATE_POS.z);
    this.scene.add(gate.group);
    this.gateHingeTop = gate.hingeTop;
    this.gateHingeBot = gate.hingeBot;
    this.registerOccluder(gate.group, GATE_POS.x, GATE_POS.z + 1.5, 2.2);

    this.keyMesh = buildGoldenKey3D();
    this.keyMesh.position.set(KEY_POS.x, 0.65, KEY_POS.z);
    this.scene.add(this.keyMesh);

    this.boxPickupMesh = buildCardboardBox3D(0.55);
    this.boxPickupMesh.position.set(ITEM_SPOT.x, 0.32, ITEM_SPOT.z);
    this.scene.add(this.boxPickupMesh);

    // Subtle ground steer ring for click/drag-to-move feedback
    const srGeo = new THREE.RingGeometry(0.24, 0.34, 24);
    srGeo.rotateX(-Math.PI / 2);
    this.steerRing = new THREE.Mesh(
      srGeo,
      new THREE.MeshBasicMaterial({ color: 0xffe490, transparent: true, opacity: 0.78, depthWrite: false, side: THREE.DoubleSide })
    );
    this.steerRing.position.y = 0.04;
    this.steerRing.visible = false;
    this.scene.add(this.steerRing);

    // Swipe telegraph ring showing where the keeper's net will slam down (dodge window!)
    const swGeo = new THREE.RingGeometry(0.42, 0.56, 24);
    swGeo.rotateX(-Math.PI / 2);
    this.swipeRing = new THREE.Mesh(
      swGeo,
      new THREE.MeshBasicMaterial({ color: 0xff6b52, transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide })
    );
    this.swipeRing.position.y = 0.045;
    this.swipeRing.visible = false;
    this.scene.add(this.swipeRing);

    // Sculpted 3D Playable Animal + Cardboard Box Disguise
    this.monkey = createPlayableAnimalRig(this.animalDef.id);
    this.monkey.root.scale.setScalar(this.animalDef.rigScale);
    this.monkey.root.position.set(this.playerX, 0, this.playerZ);
    this.scene.add(this.monkey.root);

    this.disguiseBoxMesh = buildCardboardBox3D(0.95);
    this.disguiseBoxMesh.visible = false;
    this.scene.add(this.disguiseBoxMesh);

    this.keeper = buildKeeper3D();
    this.keeper.root.scale.setScalar(1.14);
    this.keeper.root.position.set(this.keeperX, 0, this.keeperZ);
    this.scene.add(this.keeper.root);

    this.bindPointerSteering();
    this.applyBiome(this.biomes[this.biomeIdx]);
    this.zoomMult = ZOOM_MULTS[this.ui.getZoomPreset()];
    this.targetZoomMult = this.zoomMult;
    this.setQuality('auto');
    this.onResize();
    window.addEventListener('resize', this.onResize);

    this.ui.setAnimal(this.animalDef);
    this.ui.setNets(0, this.animalDef.maxNets);
    this.ui.setKeys(0, 1);
    this.ui.setItemState(false, 0);
    this.ui.setDashCooldown(0);
    this.ui.setStatus('Exposed', 'default');

    (window as unknown as Record<string, unknown>).__ZOO_DEBUG__ = {
      getState: () => ({
        biome: this.biomes[this.biomeIdx].id,
        animal: this.animalDef.id,
        zoom: this.ui.getZoomPreset(),
        player: {
          x: this.playerX,
          z: this.playerZ,
          hidden: this.playerHidden,
          netted: this.netted,
          disguised: this.boxDisguiseTimer > 0,
          camo: this.camoTimer > 0,
          hasBox: this.hasBoxItem,
        },
        keeper: { x: this.keeperX, z: this.keeperZ, mode: this.keeperMode },
        netsUsed: this.netsUsed,
        maxNets: this.animalDef.maxNets,
        keyCollected: this.keyCollected,
        gateOpen: this.gateOpen,
        finished: this.finished,
      }),
      selectAnimal: (id: PlayableAnimalId) => this.selectAnimal(id),
      setZoom: (preset: ZoomPreset) => this.setZoomPreset(preset),
      toggleBiome: () => this.toggleBiome(),
      triggerCatch: () => this.applyNetCapture(),
      breakFreeTap: () => this.handleBreakFreeTap(),
      reset: () => this.resetSlice(),
    };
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

    const projectToGround = (clientX: number, clientY: number): { x: number; z: number } | null => {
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
      // On touch drag-anywhere, lifting finger stops steering; on desktop click, keep walking to clicked point!
      if (e.pointerType === 'touch') {
        this.pointerTarget = null;
      }
    };
    dom.addEventListener('pointerup', release);
    dom.addEventListener('pointercancel', release);
  }

  private get activeBiome(): BaseBiome {
    return this.biomes[this.biomeIdx];
  }

  toggleBiome(): void {
    this.biomeIdx = (this.biomeIdx + 1) % this.biomes.length;
    this.applyBiome(this.activeBiome);
  }

  private applyBiome(biome: BaseBiome): void {
    const L = biome.lighting;
    this.scene.background = new THREE.Color(L.bgColor);
    this.scene.fog = new THREE.Fog(L.fogColor, 30, 58);
    this.hemi.color.setHex(L.hemiSky);
    this.hemi.groundColor.setHex(L.hemiGround);
    this.hemi.intensity = L.hemiIntensity;
    this.sun.color.setHex(L.sunColor);
    this.sun.intensity = L.sunIntensity;
    this.renderer.toneMappingExposure = L.exposure;

    this.lamps.forEach((lamp) => {
      lamp.light.intensity = L.lampsLit ? 3.2 : 0;
      lamp.pool.visible = L.lampsLit;
      lamp.bulbMat.color.setHex(L.lampsLit ? 0xffe898 : 0xdad4be);
    });

    this.keeper.flashlightGroup.visible = L.keeperFlashlight;
    this.keeper.flashlightLight.visible = L.keeperFlashlight && !this.isEco;
    this.ui.setBiomeLabel(L.lampsLit, biome.label);
  }

  toggleMute(): boolean {
    this.sfx.muted = !this.sfx.muted;
    return this.sfx.muted;
  }

  setZoomPreset(preset: ZoomPreset): void {
    this.targetZoomMult = ZOOM_MULTS[preset];
  }

  selectAnimal(id: PlayableAnimalId): void {
    const def = getAnimalDef(id);
    this.animalDef = def;
    this.scene.remove(this.monkey.root);
    this.monkey = createPlayableAnimalRig(def.id);
    this.monkey.root.scale.setScalar(def.rigScale);
    this.monkey.root.position.set(this.playerX, 0.02, this.playerZ);
    this.monkey.root.rotation.y = this.playerYaw;
    this.scene.add(this.monkey.root);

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
        const px = this.playerX - Math.sin(this.playerYaw) * 0.48;
        const pz = this.playerZ - Math.cos(this.playerYaw) * 0.48;
        const peel = buildBananaPeel3D();
        peel.position.set(px, 0.02, pz);
        this.scene.add(peel);
        this.peels.push({ mesh: peel, x: px, z: pz, life: 14 });
        this.dashTimer = 0.34;
        this.abilityNoticeText = 'Banana Peel Dropped!';
        this.abilityNoticeTimer = 0.9;
        this.sfx.playDash();
        break;
      }
      case 'cheetah':
        this.dashTimer = 0.95;
        this.abilityNoticeText = 'Cheetah Sprint!';
        this.abilityNoticeTimer = 0.95;
        this.sfx.playDash();
        break;
      case 'elephant':
        this.chargeTimer = 0.72;
        this.dashTimer = 0.72;
        this.abilityNoticeText = 'Elephant Charge!';
        this.abilityNoticeTimer = 0.9;
        this.sfx.playDash();
        break;
      case 'penguin':
        this.slideTimer = 0.78;
        this.dashTimer = 0.78;
        this.abilityNoticeText = 'Belly Slide!';
        this.abilityNoticeTimer = 0.85;
        this.sfx.playDash();
        break;
      case 'chameleon':
        this.camoTimer = 4.0;
        this.abilityNoticeText = 'Chameleon Camo!';
        this.abilityNoticeTimer = 1.0;
        this.sfx.playBoxToggle();
        break;
    }
  }

  triggerItem(): void {
    if (this.finished || this.netted) return;
    if (this.boxDisguiseTimer > 0) {
      this.boxDisguiseTimer = 0;
      this.sfx.playBoxToggle();
      return;
    }
    if (this.hasBoxItem) {
      this.hasBoxItem = false;
      this.boxDisguiseTimer = 4.2;
      this.sfx.playBoxToggle();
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
    this.keeper.flashlightLight.visible = this.activeBiome.lighting.keeperFlashlight && !this.isEco;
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
      this.keeperMode = 'recover';
      this.actionTimer = 2.2;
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

  private buildDioramaBase(): void {
    // 1. Vast seamless painted meadow ground stretching smoothly to the horizon (zero rectangular seam!)
    const meadowTex = makeSeamlessMeadowTexture(28, 28);
    const meadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(160, 160),
      new THREE.MeshStandardMaterial({ map: meadowTex, roughness: 0.94 })
    );
    meadowPlane.rotation.x = -Math.PI / 2;
    meadowPlane.position.y = 0;
    meadowPlane.receiveShadow = true;
    this.scene.add(meadowPlane);

    // 2. Transparent cobblestone path & soil-bed overlay blending organically onto the meadow
    const pathTex = makePathOverlayTexture(SLAB_W, SLAB_D);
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
    this.scene.add(pathOverlay);

    // 3. Outer park background scenery (distant savanna trees & boulders blending into the horizon!)
    const outerTrees: [number, number, number][] = [
      [-11.5, -6.5, 1.3],
      [-7.2, -8.5, 1.25],
      [-1.2, -9.2, 1.35],
      [4.8, -8.4, 1.25],
      [10.8, -6.2, 1.3],
      [12.2, -0.5, 1.2],
      [11.4, 5.8, 1.15],
      [-11.8, 0.8, 1.22],
      [-10.6, 6.2, 1.1],
      [-3.5, 7.6, 1.05],
      [3.8, 7.8, 1.08],
    ];
    outerTrees.forEach(([tx, tz, sc], idx) => {
      const tree = buildSmoothPropCard('./assets/tree.png', 3.55 * sc, 3.35 * sc, -0.08);
      tree.position.set(tx, 0, tz);
      tree.rotation.y = BILLBOARD_YAW;
      if (idx % 2 === 1) tree.scale.x = -1;
      this.scene.add(tree);
    });

    const rockMat = toonMat(0x9a8f7b);
    const bushMat = toonMat(0x558d38);
    const outerProps: [number, number, number, boolean][] = [
      [-9.4, -3.5, 0.55, false],
      [-9.8, 3.2, 0.62, true],
      [9.6, -3.8, 0.58, false],
      [9.4, 4.1, 0.52, true],
      [-5.2, -6.4, 0.65, true],
      [2.6, -6.8, 0.54, false],
      [-1.8, 5.8, 0.48, true],
      [6.4, 5.6, 0.55, false],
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
      this.scene.add(m);
    });
  }

  private buildPond3D(): { r1: THREE.Mesh; r2: THREE.Mesh } {
    const bank = new THREE.Mesh(
      new THREE.CylinderGeometry(POND.rx + 0.18, POND.rx + 0.25, 0.12, 28),
      toonMat(0x8c7b59)
    );
    bank.scale.set(1, 1, POND.rz / POND.rx);
    bank.position.set(POND.x, -0.01, POND.z);
    bank.receiveShadow = true;
    this.scene.add(bank);

    const water = new THREE.Mesh(
      new THREE.CylinderGeometry(POND.rx, POND.rx * 0.96, 0.08, 28),
      new THREE.MeshStandardMaterial({
        color: 0x45b3b6,
        roughness: 0.16,
        metalness: 0.1,
        transparent: true,
        opacity: 0.9,
      })
    );
    water.scale.set(1, 1, POND.rz / POND.rx);
    water.position.set(POND.x, 0.03, POND.z);
    water.receiveShadow = true;
    this.scene.add(water);

    const rockMat = toonMat(0x978e7c);
    POND.rocks.forEach((r) => {
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r.r, 0), rockMat);
      m.scale.set(1.15, 0.65, 1.0);
      m.position.set(r.x, 0.12, r.z);
      m.castShadow = true;
      m.receiveShadow = true;
      this.scene.add(m);
    });

    const padMat = toonMat(0x4f9f46);
    POND.lilies.forEach((lp) => {
      const pad = new THREE.Mesh(
        new THREE.CylinderGeometry(lp.r, lp.r, 0.03, 14, 1, false, 0.3, Math.PI * 1.85),
        padMat
      );
      pad.position.set(lp.x, 0.08, lp.z);
      this.scene.add(pad);
      if (lp.bloom) {
        const lotus = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.12, 7), toonMat(0xf7a4be));
        lotus.rotation.x = Math.PI;
        lotus.position.set(lp.x - 0.05, 0.13, lp.z - 0.02);
        this.scene.add(lotus);
      }
    });

    const ringGeo = new THREE.TorusGeometry(0.45, 0.016, 6, 24);
    ringGeo.rotateX(Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 });
    const r1 = new THREE.Mesh(ringGeo, ringMat.clone());
    r1.position.set(POND.x - 0.45, 0.085, POND.z - 0.12);
    const r2 = new THREE.Mesh(ringGeo, ringMat.clone());
    r2.position.set(POND.x + 0.52, 0.085, POND.z + 0.2);
    this.scene.add(r1, r2);
    return { r1, r2 };
  }

  private buildFencesAndProps(): void {
    const fenceTex = makeWoodPlankTexture(1, 1);
    const woodMat = toonMat(0xead2b4, { map: fenceTex });
    const railMat = toonMat(0xf5e0c2, { map: fenceTex });

    FENCES.forEach((run) => {
      run.points.forEach((pt, idx) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.072, 0.72, 8), woodMat);
        post.position.set(pt.x, 0.36, pt.z);
        post.castShadow = true;
        this.scene.add(post);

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
            this.scene.add(rail);
          });
        }
      });
    });

    const kiosk = buildSmoothPropCard('./assets/kiosk.png', 3.1, 3.06, -0.08);
    kiosk.position.set(KIOSK_POS.x - 0.3, 0, KIOSK_POS.z + 0.1);
    kiosk.rotation.y = BILLBOARD_YAW;
    this.scene.add(kiosk);

    TREES.forEach((t, i) => {
      const w = 3.55 * t.scale;
      const h = 3.35 * t.scale;
      const tree = buildSmoothPropCard('./assets/tree.png', w, h, -0.08);
      tree.position.set(t.x, 0, t.z);
      tree.rotation.y = BILLBOARD_YAW;
      if (i % 2 === 1) tree.scale.x = -1;
      this.scene.add(tree);
      // South-side foreground trees fade softly if player ever walks behind them!
      if (t.z > 1.5) {
        this.registerOccluder(tree, t.x, t.z, 2.2);
      }
    });

    SHRUBS.forEach((s) => {
      if (s.kind === 'bush') {
        const b = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32 * s.scale, 1), toonMat(0x4e8e38));
        b.scale.set(1.1, 0.72, 1.0);
        b.position.set(s.x, 0.2 * s.scale, s.z);
        b.castShadow = true;
        this.scene.add(b);
      } else {
        const g = new THREE.Group();
        g.position.set(s.x, 0, s.z);
        const frondMat = toonMat(s.kind === 'fern' ? 0x529438 : 0x62a33e);
        for (let i = 0; i < 6; i++) {
          const f = new THREE.Mesh(new THREE.ConeGeometry(0.11 * s.scale, 0.42 * s.scale, 4), frondMat);
          const a = (i / 6) * Math.PI * 2;
          f.rotation.z = 0.8;
          f.rotation.y = a;
          f.position.set(Math.cos(a) * 0.14, 0.16 * s.scale, Math.sin(a) * 0.14);
          f.castShadow = true;
          g.add(f);
        }
        if (s.kind === 'flowers') {
          [0xf9a8bf, 0xffe680, 0xffffff].forEach((c, i) => {
            const bl = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 6), toonMat(c));
            bl.position.set((i - 1) * 0.16, 0.28, (i % 2) * 0.12 - 0.06);
            g.add(bl);
          });
        }
        this.scene.add(g);
      }
    });
  }

  private buildTallGrassInstanced(): void {
    let seed = 8841;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    this.grassInstances = [];
    GRASS_PATCHES.forEach((patch) => {
      patch.lobes.forEach((l) => {
        const count = 34;
        for (let i = 0; i < count; i++) {
          const ang = rnd() * Math.PI * 2;
          const r = Math.sqrt(rnd()) * 0.92;
          this.grassInstances.push({
            x: l.x + Math.cos(ang) * l.rx * r,
            z: l.z + Math.sin(ang) * l.rz * r,
            scaleX: 0.9 + rnd() * 0.55,
            scaleY: 0.65 + rnd() * 0.55,
            rotY: rnd() * Math.PI * 2,
            phase: rnd() * Math.PI * 2,
            plume: rnd() < 0.1,
          });
        }
      });
    });

    const bladeGeo = new THREE.PlaneGeometry(0.14, 0.78, 1, 3);
    const pos = bladeGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) + 0.39;
      const frac = y / 0.78;
      pos.setX(i, pos.getX(i) * (1 - frac * 0.92));
      pos.setY(i, y);
      pos.setZ(i, frac * frac * 0.22);
    }
    bladeGeo.computeVertexNormals();

    const bladeMat = toonMat(0xffffff, { side: THREE.DoubleSide });
    this.grassMesh = new THREE.InstancedMesh(bladeGeo, bladeMat, this.grassInstances.length);
    this.grassMesh.castShadow = false;
    this.grassMesh.receiveShadow = true;

    const grassCols = [0x5d9634, 0x77b040, 0x94c84e, 0x4f842c];
    this.grassInstances.forEach((_, i) => {
      this.grassMesh.setColorAt(i, new THREE.Color(grassCols[i % grassCols.length]));
    });
    if (this.grassMesh.instanceColor) this.grassMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.grassMesh);

    const plumeGeo = new THREE.CapsuleGeometry(0.036, 0.14, 4, 6);
    plumeGeo.translate(0, 0.84, 0.18);
    const plumeMat = toonMat(0xd9b55c);
    const plumeCount = this.grassInstances.filter((g) => g.plume).length;
    this.plumeMesh = new THREE.InstancedMesh(plumeGeo, plumeMat, plumeCount);
    this.plumeMesh.castShadow = false;
    this.scene.add(this.plumeMesh);
  }

  start(): void {
    this.lastTs = performance.now();
    const loop = (now: number) => {
      this.rafId = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - this.lastTs) / 1000);
      this.lastTs = now;
      this.tick(dt);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.onResize);
    this.renderer.dispose();
  }

  resetSlice(): void {
    this.playerX = SPAWN.x;
    this.playerZ = SPAWN.z;
    this.playerYaw = Math.PI / 2;
    this.playerHidden = false;
    this.playerMoving = false;
    this.hiddenTime = 0;
    this.dashTimer = 0;
    this.dashCd = 0;
    this.camoTimer = 0;
    this.chargeTimer = 0;
    this.slideTimer = 0;
    this.hasBoxItem = false;
    this.boxDisguiseTimer = 0;
    this.dodgeNoticeTimer = 0;
    this.abilityNoticeTimer = 0;
    this.pointerTarget = null;
    this.monkey.setAlpha(1);
    for (const p of this.peels) this.scene.remove(p.mesh);
    this.peels = [];

    this.netsUsed = 0;
    this.netted = false;
    this.breakFreeTaps = 0;
    this.netShake = 0;
    this.invulnTimer = 0;
    this.disguiseBoxMesh.visible = false;
    this.swipeRing.visible = false;

    this.keeperX = KEEPER_ROUTE[0].x;
    this.keeperZ = KEEPER_ROUTE[0].z;
    this.keeperYaw = -Math.PI / 2;
    this.keeperRouteIdx = 1;
    this.keeperMode = 'patrol';
    this.patrolPauseTimer = 0;
    this.suspicion = 0;
    this.searchTimer = 0;
    this.actionTimer = 0;
    this.swipeHitChecked = false;
    this.netHeadScale = 1;
    this.keeper.netHead.scale.setScalar(1);
    this.keeper.alertBadge.visible = false;
    this.keeper.questionBadge.visible = false;

    this.keyCollected = false;
    this.keyMesh.visible = true;
    this.boxCollected = false;
    this.boxPickupMesh.visible = true;
    this.gateOpen = false;
    this.gateOpenProg = 0;
    this.finished = false;
    this.elapsed = 0;

    this.ui.setNets(0, this.animalDef.maxNets);
    this.ui.setBreakFree(false, 0);
    this.ui.setKeys(0, 1);
    this.ui.setItemState(false, 0);
    this.ui.setDashCooldown(0);
    this.ui.setStatus('Exposed', 'default');
  }

  private tick(dt: number): void {
    this.ui.tickFps(dt);
    this.elapsed += dt;

    this.updateCamera(dt);

    if (!this.finished) {
      this.updatePlayer(dt);
      this.updateKeeper(dt);
      this.checkObjective();
    }

    this.updateGateAndWorld(dt);
    this.updateOccluders(dt);
    this.drawMinimap();
    this.renderer.render(this.scene, this.camera);
  }

  private applyNetCapture(): void {
    if (this.finished || this.netted || this.invulnTimer > 0) return;
    this.netsUsed += 1;
    this.boxDisguiseTimer = 0;
    this.camoTimer = 0;
    this.chargeTimer = 0;
    this.slideTimer = 0;
    this.monkey.setAlpha(1);
    this.disguiseBoxMesh.visible = false;
    this.swipeRing.visible = false;
    this.ui.setNets(this.netsUsed, this.animalDef.maxNets);
    this.sfx.playNetCapture();

    // Position the keeper at natural pole-pinning reach facing the trapped animal so THEIR OWN net pins them!
    const dx = this.playerX - this.keeperX;
    const dz = this.playerZ - this.keeperZ;
    const d = Math.hypot(dx, dz) || 1;
    this.keeperYaw = Math.atan2(dx, dz);
    const idealDist = 1.21;
    const tx = this.playerX - (dx / d) * idealDist;
    const tz = this.playerZ - (dz / d) * idealDist;
    if (isWalkable(tx, tz, false)) {
      this.keeperX = tx;
      this.keeperZ = tz;
    }

    this.netted = true;
    this.keeperMode = 'pinning';
    this.keeper.alertBadge.visible = false;
    this.keeper.questionBadge.visible = false;

    if (this.netsUsed >= this.animalDef.maxNets) {
      this.finished = true;
      const ns = this.animalDef.netScale;
      this.netHeadScale = ns;
      this.keeper.netHead.scale.set(ns, ns * 0.925, ns);
      this.keeper.netGroup.position.x = 0.05;
      this.keeper.netGroup.rotation.x = 1.08;
      this.keeper.netRig.rotation.x = 0.82;
      this.sfx.playDefeat();
      this.ui.showResult(false, this.elapsed, this.activeBiome.label, this.hiddenTime, this.netsUsed, this.animalDef.maxNets);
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
    if (this.boxDisguiseTimer > 0) this.boxDisguiseTimer = Math.max(0, this.boxDisguiseTimer - dt);
    if (this.dodgeNoticeTimer > 0) this.dodgeNoticeTimer = Math.max(0, this.dodgeNoticeTimer - dt);
    if (this.abilityNoticeTimer > 0) this.abilityNoticeTimer = Math.max(0, this.abilityNoticeTimer - dt);

    this.ui.setDashCooldown(this.dashCd);
    this.ui.setItemState(this.hasBoxItem, this.boxDisguiseTimer);

    const input = this.ui.getInput();
    if (input.hasDirectInput) {
      this.pointerTarget = null;
    }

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
        // Elephant Charge & Penguin Belly Slide propel forward even if no key is held!
        dirX = Math.sin(this.playerYaw);
        dirZ = Math.cos(this.playerYaw);
        moving = true;
      }
    }

    this.playerMoving = moving;
    const disguised = this.boxDisguiseTimer > 0;
    const camo = this.camoTimer > 0;
    const dashing = this.dashTimer > 0;
    const invulnBoost = this.invulnTimer > 1.6 ? 1.25 : 1;
    const dashMult =
      this.animalDef.id === 'cheetah'
        ? 1.72
        : this.chargeTimer > 0
          ? 1.85
          : this.slideTimer > 0
            ? 1.78
            : 1.48;
    const speed = (disguised ? 1.05 : this.animalDef.speed * (dashing ? dashMult : 1)) * invulnBoost;

    if (moving) {
      const nx = this.playerX + dirX * speed * dt;
      const nz = this.playerZ + dirZ * speed * dt;
      if (isWalkable(nx, this.playerZ, this.gateOpen)) this.playerX = nx;
      if (isWalkable(this.playerX, nz, this.gateOpen)) this.playerZ = nz;

      const targetYaw = Math.atan2(dirX, dirZ);
      this.playerYaw += normalizeAngleDiff(targetYaw, this.playerYaw) * Math.min(1, dt * 12);
    }

    if (this.pointerTarget && !this.netted) {
      this.steerRing.visible = true;
      this.steerRing.position.set(this.pointerTarget.x, 0.04, this.pointerTarget.z);
      const pulse = 0.9 + Math.sin(this.elapsed * 7) * 0.14;
      this.steerRing.scale.setScalar(pulse);
    } else {
      this.steerRing.visible = false;
    }

    const inGrass = Boolean(isPointInTallGrass(this.playerX, this.playerZ));
    this.playerHidden = !this.netted && (inGrass || disguised || camo);
    if (this.playerHidden) this.hiddenTime += dt;

    // Subtle wriggle when trapped under keeper's net pole
    this.netShake = Math.max(0, this.netShake - dt * 4.5);
    const wriggleX = this.netted ? Math.sin(this.elapsed * 48) * (0.03 + this.netShake * 0.08) : 0;

    this.monkey.root.position.set(this.playerX + wriggleX, 0.02, this.playerZ);
    this.monkey.root.rotation.y = this.playerYaw;
    this.monkey.updateAnimation({
      elapsed: this.elapsed,
      moving,
      sprinting: dashing,
      sliding: this.slideTimer > 0,
      charging: this.chargeTimer > 0,
      hidden: inGrass,
      caged: this.netted,
      camoAlpha: camo ? 0.28 : 1.0,
    });
    const blinkVisible = this.invulnTimer <= 0 || Math.sin(this.elapsed * 26) > -0.35;
    this.monkey.root.visible = !disguised && blinkVisible;

    this.disguiseBoxMesh.visible = disguised && blinkVisible;
    if (disguised) {
      this.disguiseBoxMesh.position.set(
        this.playerX,
        0.02 + (moving ? Math.abs(Math.sin(this.elapsed * 10)) * 0.06 : 0),
        this.playerZ
      );
      this.disguiseBoxMesh.rotation.y = this.playerYaw;
    }

    if (this.netted) {
      this.ui.setStatus('Pinned! Shake Free', 'alert');
    } else if (this.dodgeNoticeTimer > 0) {
      this.ui.setStatus('Dodged Net!', 'invuln');
    } else if (this.abilityNoticeTimer > 0) {
      this.ui.setStatus(this.abilityNoticeText, 'invuln');
    } else if (camo) {
      this.ui.setStatus(`Camo (${this.camoTimer.toFixed(1)}s)`, 'hidden');
    } else if (disguised) {
      this.ui.setStatus('Box Disguise', 'hidden');
    } else if (this.invulnTimer > 0) {
      this.ui.setStatus('Broke Free!', 'invuln');
    } else if (this.keeperMode === 'chase' || this.keeperMode === 'windup' || this.keeperMode === 'swipe') {
      this.ui.setStatus('Keeper Chasing!', 'alert');
    } else if (this.keeperMode === 'suspicious' || this.keeperMode === 'search') {
      this.ui.setStatus('Keeper Searching…', 'open');
    } else if (this.gateOpen) {
      this.ui.setStatus('Gate Open — Run!', 'open');
    } else {
      const st = this.activeBiome.getStealthStatus(this.playerX, this.playerZ, inGrass, LAMPS);
      this.ui.setStatus(st.text, st.variant);
    }
  }

  private steerKeeperToward(tx: number, tz: number, speed: number, dt: number, useAStar: boolean): boolean {
    let targetX = tx;
    let targetZ = tz;
    if (useAStar) {
      this.pathRecalcTimer -= dt;
      if (this.pathRecalcTimer <= 0) {
        this.pathRecalcTimer = 0.22;
        this.chaseTarget = this.navGrid.nextStep({ x: this.keeperX, z: this.keeperZ }, { x: tx, z: tz });
      }
      targetX = this.chaseTarget.x;
      targetZ = this.chaseTarget.z;
    }
    const dx = targetX - this.keeperX;
    const dz = targetZ - this.keeperZ;
    const d = Math.hypot(dx, dz);
    if (d < 0.08) return false;
    const nx = this.keeperX + (dx / d) * speed * dt;
    const nz = this.keeperZ + (dz / d) * speed * dt;
    if (isWalkable(nx, this.keeperZ, false)) this.keeperX = nx;
    if (isWalkable(this.keeperX, nz, false)) this.keeperZ = nz;
    const yaw = Math.atan2(dx, dz);
    this.keeperYaw += normalizeAngleDiff(yaw, this.keeperYaw) * Math.min(1, dt * 8.5);
    return true;
  }

  private updateKeeper(dt: number): void {
    const toPDx = this.playerX - this.keeperX;
    const toPDz = this.playerZ - this.keeperZ;
    const toPDist = Math.hypot(toPDx, toPDz);
    const toPYaw = Math.atan2(toPDx, toPDz);
    const angDiff = Math.abs(normalizeAngleDiff(toPYaw, this.keeperYaw));

    const inGrass = Boolean(isPointInTallGrass(this.playerX, this.playerZ));
    const disguised = this.boxDisguiseTimer > 0;
    const camo = this.camoTimer > 0;
    const dashing = this.dashTimer > 0;
    const clearLOS = hasLineOfSight(this.keeperX, this.keeperZ, this.playerX, this.playerZ);
    const stealthFactor = camo ? 0.24 : this.animalDef.stealthMult;
    const motionBonus = !inGrass && !camo && (this.playerMoving || dashing) ? (dashing ? 1.6 : 0.9) : 0;
    const sightRange = disguised
      ? 0
      : (this.activeBiome.getSightRange(this.playerX, this.playerZ, inGrass, LAMPS) + motionBonus) * stealthFactor;

    // 360° close awareness / hearing ring (alert at mid-close range, expands strongly when Dashing!)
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

    // Elephant Charge knocks the keeper dizzy into recover!
    if (this.chargeTimer > 0 && this.keeperMode !== 'recover' && this.keeperMode !== 'pinning' && toPDist < 1.25) {
      this.keeperMode = 'recover';
      this.actionTimer = 2.5;
      this.swipeRing.visible = false;
      this.abilityNoticeText = 'Keeper Knocked Dizzy!';
      this.abilityNoticeTimer = 1.1;
      this.sfx.playBreakFreePop();
    }

    // Check dropped Monkey Banana Peels — keeper slips & spins out!
    for (let i = this.peels.length - 1; i >= 0; i--) {
      const peel = this.peels[i];
      peel.life -= dt;
      peel.mesh.rotation.y += dt * 1.4;
      const distPeel = Math.hypot(this.keeperX - peel.x, this.keeperZ - peel.z);
      if (this.keeperMode !== 'recover' && this.keeperMode !== 'pinning' && distPeel < 0.66) {
        this.scene.remove(peel.mesh);
        this.peels.splice(i, 1);
        this.keeperMode = 'recover';
        this.actionTimer = 2.3;
        this.swipeRing.visible = false;
        this.abilityNoticeText = 'Keeper Slipped!';
        this.abilityNoticeTimer = 1.1;
        this.sfx.playNetMiss();
        continue;
      }
      if (peel.life <= 0) {
        this.scene.remove(peel.mesh);
        this.peels.splice(i, 1);
      }
    }

    let keeperWalking = false;

    if (this.keeperMode === 'pinning') {
      // Keeper holds their net pole firmly pinned over the trapped animal!
      this.keeperYaw += normalizeAngleDiff(toPYaw, this.keeperYaw) * Math.min(1, dt * 10);
      this.swipeRing.visible = false;
    } else if (this.keeperMode === 'recover') {
      this.actionTimer -= dt;
      this.swipeRing.visible = false;
      // Gentle stagger back after an escape
      if (this.invulnTimer > 1.4 && toPDist < 1.8 && toPDist > 0.01) {
        const bx = this.keeperX - (toPDx / toPDist) * 1.05 * dt;
        const bz = this.keeperZ - (toPDz / toPDist) * 1.05 * dt;
        if (isWalkable(bx, this.keeperZ, false)) this.keeperX = bx;
        if (isWalkable(this.keeperX, bz, false)) this.keeperZ = bz;
      }
      if (this.actionTimer <= 0) {
        this.keeperMode = inVisionCone || heardClose ? 'chase' : 'patrol';
      }
    } else if (this.keeperMode === 'windup') {
      // Telegraphed 0.24s wind-up — player can Dash or sidestep to dodge!
      this.actionTimer -= dt;
      const toSwYaw = Math.atan2(this.swipeTarget.x - this.keeperX, this.swipeTarget.z - this.keeperZ);
      this.keeperYaw += normalizeAngleDiff(toSwYaw, this.keeperYaw) * Math.min(1, dt * 14);
      this.swipeRing.visible = true;
      this.swipeRing.position.set(this.swipeTarget.x, 0.045, this.swipeTarget.z);
      this.swipeRing.scale.setScalar(0.88 + (1 - Math.max(0, this.actionTimer / 0.24)) * 0.25);
      if (this.actionTimer <= 0) {
        this.keeperMode = 'swipe';
        this.actionTimer = 0.16;
        this.swipeHitChecked = false;
        this.sfx.playNetSwipe();
      }
    } else if (this.keeperMode === 'swipe') {
      // Slam net down onto swipeTarget!
      this.actionTimer -= dt;
      this.swipeRing.visible = true;
      // Small forward lunge into the swipe
      const ldx = this.swipeTarget.x - this.keeperX;
      const ldz = this.swipeTarget.z - this.keeperZ;
      const ld = Math.hypot(ldx, ldz);
      if (ld > 0.92) {
        const nx = this.keeperX + (ldx / ld) * 1.55 * dt;
        const nz = this.keeperZ + (ldz / ld) * 1.55 * dt;
        if (isWalkable(nx, this.keeperZ, false)) this.keeperX = nx;
        if (isWalkable(this.keeperX, nz, false)) this.keeperZ = nz;
      }

      if (!this.swipeHitChecked && this.actionTimer <= 0.08) {
        this.swipeHitChecked = true;
        const distFromImpact = Math.hypot(this.playerX - this.swipeTarget.x, this.playerZ - this.swipeTarget.z);
        const hit =
          !this.netted &&
          !disguised &&
          this.invulnTimer <= 0 &&
          clearLOS &&
          distFromImpact < 0.88;
        if (hit) {
          this.applyNetCapture();
          return;
        } else {
          // Successfully dodged!
          this.sfx.playNetMiss();
          this.dodgeNoticeTimer = 0.75;
        }
      }

      if (this.actionTimer <= 0) {
        this.swipeRing.visible = false;
        this.keeperMode = 'recover';
        this.actionTimer = 0.52;
      }
    } else if (this.keeperMode === 'patrol') {
      this.swipeRing.visible = false;
      if (instantSpot) {
        this.keeperMode = 'chase';
        this.suspicion = 1;
        this.lastKnownPos = { x: this.playerX, z: this.playerZ };
        this.pathRecalcTimer = 0;
        this.sfx.playAlert();
      } else if (inVisionCone || heardClose) {
        this.keeperMode = 'suspicious';
        this.suspicion = 0.35;
        this.lastKnownPos = { x: this.playerX, z: this.playerZ };
        this.sfx.playSuspicious();
      } else if (this.patrolPauseTimer > 0) {
        // Deliberate wide left-right courtyard scan at junctions!
        this.patrolPauseTimer -= dt;
        this.keeperYaw += Math.sin(this.elapsed * 3.4) * 1.75 * dt;
      } else {
        const wp = KEEPER_ROUTE[this.keeperRouteIdx];
        const d = Math.hypot(wp.x - this.keeperX, wp.z - this.keeperZ);
        if (d < 0.28) {
          this.keeperRouteIdx = (this.keeperRouteIdx + 1) % KEEPER_ROUTE.length;
          this.patrolPauseTimer = 0.85;
        } else {
          keeperWalking = this.steerKeeperToward(wp.x, wp.z, 1.72, dt, false);
        }
      }
    } else if (this.keeperMode === 'suspicious') {
      // Turns & briskly investigates disturbance; fills quickly if player stays in sight!
      if (instantSpot) {
        this.suspicion = 1;
      } else if (inVisionCone || heardClose) {
        const fillRate = inVisionCone ? (this.playerMoving ? 2.6 : 2.1) : 1.85;
        this.suspicion = Math.min(1, this.suspicion + dt * fillRate);
        this.lastKnownPos = { x: this.playerX, z: this.playerZ };
      } else {
        this.suspicion = Math.max(0, this.suspicion - dt * 0.45);
      }

      const toLastYaw = Math.atan2(this.lastKnownPos.x - this.keeperX, this.lastKnownPos.z - this.keeperZ);
      this.keeperYaw += normalizeAngleDiff(toLastYaw, this.keeperYaw) * Math.min(1, dt * 9);
      const distLast = Math.hypot(this.lastKnownPos.x - this.keeperX, this.lastKnownPos.z - this.keeperZ);
      if (distLast > 0.65) {
        keeperWalking = this.steerKeeperToward(this.lastKnownPos.x, this.lastKnownPos.z, 1.62, dt, true);
      }

      if (this.suspicion >= 1) {
        this.keeperMode = 'chase';
        this.pathRecalcTimer = 0;
        this.sfx.playAlert();
      } else if (this.suspicion <= 0) {
        this.keeperMode = 'patrol';
      }
    } else if (this.keeperMode === 'chase') {
      if (inVisionCone || heardClose) {
        this.lastKnownPos = { x: this.playerX, z: this.playerZ };
      }

      // Within net-pole reach & unobstructed LOS -> start telegraphed swipe!
      if (toPDist <= NET_REACH && clearLOS && !disguised && this.invulnTimer <= 0) {
        this.keeperMode = 'windup';
        this.actionTimer = 0.24;
        const aimDist = Math.min(1.1, Math.max(0.75, toPDist));
        this.swipeTarget = {
          x: this.keeperX + (toPDx / (toPDist || 1)) * aimDist,
          z: this.keeperZ + (toPDz / (toPDist || 1)) * aimDist,
        };
      } else if (!inVisionCone && !heardClose) {
        // Lost sight -> sprint to Last Known Position and search thoroughly!
        this.keeperMode = 'search';
        this.searchTimer = 3.0;
        this.pathRecalcTimer = 0;
      } else {
        // Predictive intercept: slightly lead moving player's heading for smarter A* corner-cutting!
        const lead = this.playerMoving && toPDist > 1.8 ? 0.55 : 0;
        const predX = this.playerX + Math.sin(this.playerYaw) * lead;
        const predZ = this.playerZ + Math.cos(this.playerYaw) * lead;
        const tx = isWalkable(predX, predZ, false) ? predX : this.playerX;
        const tz = isWalkable(predX, predZ, false) ? predZ : this.playerZ;
        keeperWalking = this.steerKeeperToward(tx, tz, 2.42, dt, true);
      }
    } else if (this.keeperMode === 'search') {
      if (inVisionCone || heardClose) {
        this.keeperMode = 'chase';
        this.lastKnownPos = { x: this.playerX, z: this.playerZ };
        this.pathRecalcTimer = 0;
        this.sfx.playAlert();
      } else {
        const distLast = Math.hypot(this.lastKnownPos.x - this.keeperX, this.lastKnownPos.z - this.keeperZ);
        if (distLast > 0.55) {
          keeperWalking = this.steerKeeperToward(this.lastKnownPos.x, this.lastKnownPos.z, 1.85, dt, true);
        } else {
          // Arrived at last known spot -> glance left & right before giving up
          this.searchTimer -= dt;
          this.keeperYaw += Math.sin(this.elapsed * 5.2) * 1.9 * dt;
          if (this.searchTimer <= 0) {
            this.keeperMode = 'patrol';
          }
        }
      }
    }

    // Visual animations & physical net-pole posture
    const isChase = this.keeperMode === 'chase' || this.keeperMode === 'windup' || this.keeperMode === 'swipe';
    const isQuestion = this.keeperMode === 'suspicious' || this.keeperMode === 'search';
    const isNight = this.activeBiome.lighting.keeperFlashlight;
    const walk = keeperWalking ? Math.sin(this.elapsed * (isChase ? 13 : 8.5)) : 0;

    // Slight rattle on keeper when animal is struggling inside their pinned net
    const pinRattle = this.keeperMode === 'pinning' ? Math.sin(this.elapsed * 52) * this.netShake * 0.04 : 0;
    this.keeper.root.position.set(this.keeperX + pinRattle, 0.02 + Math.abs(walk) * 0.03, this.keeperZ);
    this.keeper.root.rotation.y = this.keeperYaw;
    this.keeper.legL.rotation.x = walk * 0.62;
    this.keeper.kneeL.rotation.x = keeperWalking ? Math.max(0, -walk) * 0.78 + 0.08 : 0.06;
    this.keeper.legR.rotation.x = -walk * 0.62;
    this.keeper.kneeR.rotation.x = keeperWalking ? Math.max(0, walk) * 0.78 + 0.08 : 0.06;
    this.keeper.armL.rotation.x = isNight ? -0.85 : this.keeperMode === 'pinning' ? 0.5 : -walk * 0.45;
    const targetHeadYaw =
      this.keeperMode === 'patrol'
        ? Math.sin(this.elapsed * 2.2) * 0.28
        : this.keeperMode === 'search'
          ? Math.sin(this.elapsed * 5.8) * 0.42
          : 0;
    this.keeper.headGroup.rotation.y += (targetHeadYaw - this.keeper.headGroup.rotation.y) * Math.min(1, dt * 8);

    // Smooth net pole rotation, centered two-hand hold & resizing to fit animal when pinning!
    let targetGroupX = isChase ? -0.22 + Math.sin(this.elapsed * 14) * 0.14 : Math.sin(this.elapsed * 4) * 0.05;
    let targetGroupPosX = 0.22;
    let targetRigX = 0.58;
    let targetHeadScale = 1.0;

    if (this.keeperMode === 'windup') {
      targetGroupX = -1.15;
      targetRigX = 0.32;
    } else if (this.keeperMode === 'swipe') {
      targetGroupX = 1.06;
      targetGroupPosX = 0.06;
      targetRigX = 0.82;
      targetHeadScale = 1.75;
    } else if (this.keeperMode === 'pinning') {
      targetGroupX = 1.08 + Math.sin(this.elapsed * 48) * this.netShake * 0.1;
      targetGroupPosX = 0.05;
      targetRigX = 0.82;
      targetHeadScale = this.animalDef.netScale; // Resizes keeper's actual net scoop to fit this animal!
    } else if (this.keeperMode === 'recover') {
      targetGroupX = -0.35;
      targetRigX = 0.48;
    }

    this.keeper.netGroup.position.x += (targetGroupPosX - this.keeper.netGroup.position.x) * Math.min(1, dt * 16);
    this.keeper.netGroup.rotation.x += (targetGroupX - this.keeper.netGroup.rotation.x) * Math.min(1, dt * 16);
    this.keeper.netRig.rotation.x += (targetRigX - this.keeper.netRig.rotation.x) * Math.min(1, dt * 16);
    this.netHeadScale += (targetHeadScale - this.netHeadScale) * Math.min(1, dt * 14);
    this.keeper.netHead.scale.set(this.netHeadScale, this.netHeadScale * 0.925, this.netHeadScale);

    // Vision cone + 360° hearing ring visual feedback
    const isCalm = this.keeperMode === 'recover' || this.keeperMode === 'pinning';
    this.keeper.visionMat.color.setHex(
      isChase ? 0xff5a45 : isQuestion ? 0xf6c24a : isNight ? 0xffe48c : 0xffffff
    );
    this.keeper.visionMat.opacity = isCalm ? 0.03 : isChase ? 0.22 : isQuestion ? 0.16 : isNight ? 0.24 : 0.09;
    this.keeper.visionRimMat.color.setHex(
      isChase ? 0xff6b54 : isQuestion ? 0xffd262 : isNight ? 0xffe99a : 0xffffff
    );
    this.keeper.visionRimMat.opacity = isCalm ? 0.08 : isChase ? 0.68 : isQuestion ? 0.54 : isNight ? 0.48 : 0.28;

    this.keeper.hearingRing.scale.setScalar(dashing ? 1.55 : 1.0);
    this.keeper.hearingMat.color.setHex(heardClose ? 0xffb84d : 0xffffff);
    this.keeper.hearingMat.opacity = isCalm ? 0.04 : heardClose ? 0.45 : dashing ? 0.28 : 0.14;

    // Floating '!' and '?' badges
    this.keeper.alertBadge.visible = isChase;
    if (isChase) {
      this.keeper.alertBadge.position.y = 1.65 + Math.sin(this.elapsed * 12) * 0.07;
      this.keeper.alertBadge.lookAt(this.camera.position);
    }

    this.keeper.questionBadge.visible = isQuestion;
    if (isQuestion) {
      const qScale = this.keeperMode === 'suspicious' ? 0.72 + this.suspicion * 0.42 : 0.95;
      this.keeper.questionBadge.scale.setScalar(qScale);
      this.keeper.questionBadge.position.y = 1.65 + Math.sin(this.elapsed * 8) * 0.06;
      this.keeper.questionBadge.lookAt(this.camera.position);
    }
  }

  private checkObjective(): void {
    if (!this.keyCollected) {
      this.keyMesh.rotation.y = this.elapsed * 1.9;
      this.keyMesh.position.y = 0.65 + Math.sin(this.elapsed * 3.2) * 0.14;
      if (Math.hypot(this.playerX - KEY_POS.x, this.playerZ - KEY_POS.z) < 0.78) {
        this.keyCollected = true;
        this.gateOpen = true;
        this.keyMesh.visible = false;
        this.sfx.playKeyPickup();
        this.ui.setKeys(1, 1);
      }
    }

    if (!this.boxCollected) {
      this.boxPickupMesh.rotation.y = this.elapsed * 1.4;
      this.boxPickupMesh.position.y = 0.32 + Math.sin(this.elapsed * 2.8) * 0.09;
      if (Math.hypot(this.playerX - ITEM_SPOT.x, this.playerZ - ITEM_SPOT.z) < 0.75) {
        this.boxCollected = true;
        this.hasBoxItem = true;
        this.boxPickupMesh.visible = false;
        this.sfx.playItemPickup();
        this.ui.setItemState(true, 0);
      }
    }

    if (this.gateOpen && this.playerX > FREEDOM_X) {
      this.finished = true;
      this.sfx.playVictory();
      this.ui.showResult(true, this.elapsed, this.activeBiome.label, this.hiddenTime, this.netsUsed, this.animalDef.maxNets);
    }
  }

  private updateGateAndWorld(dt: number): void {
    const target = this.gateOpen ? 1 : 0;
    this.gateOpenProg += (target - this.gateOpenProg) * Math.min(1, dt * 4.0);
    this.gateHingeTop.rotation.y = -this.gateOpenProg * 1.45;
    this.gateHingeBot.rotation.y = this.gateOpenProg * 1.45;

    // High-detail BaseAnimalRig spectators gently idle & cheer when player passes Giraffe Meadow or opens gate!
    const nearEnc = Math.hypot(this.playerX - ENCLOSURE.x, this.playerZ - ENCLOSURE.z) < 3.4 || this.gateOpen;
    this.enclosure.animals.forEach((rig, idx) => {
      rig.updateAnimation({
        elapsed: this.elapsed + idx * 0.85,
        moving: false,
        sprinting: false,
        hidden: false,
        caged: false,
        cheer: nearEnc,
      });
    });

    const s1 = 0.5 + ((this.elapsed * 0.45) % 1.0) * 1.3;
    this.rippleRing1.scale.setScalar(s1);
    (this.rippleRing1.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.52 * (1 - (s1 - 0.5) / 1.3));
    const s2 = 0.5 + (((this.elapsed * 0.45) + 0.5) % 1.0) * 1.1;
    this.rippleRing2.scale.setScalar(s2);
    (this.rippleRing2.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.44 * (1 - (s2 - 0.5) / 1.1));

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
      this.grassMesh.setMatrixAt(i, this.dummy.matrix);
      if (g.plume) {
        this.plumeMesh.setMatrixAt(pIdx++, this.dummy.matrix);
      }
    });
    this.grassMesh.instanceMatrix.needsUpdate = true;
    this.plumeMesh.instanceMatrix.needsUpdate = true;
  }

  private updateOccluders(dt: number): void {
    // Fade foreground walls/south-trees softly whenever the player walks behind them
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

    // Paths
    ctx.strokeStyle = 'rgba(232, 214, 174, 0.72)';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    PATHS.forEach((seg) => {
      ctx.beginPath();
      const p0 = quadPoint(seg, 0);
      ctx.moveTo(mx(p0.x), mz(p0.z));
      for (let i = 1; i <= 10; i++) {
        const p = quadPoint(seg, i / 10);
        ctx.lineTo(mx(p.x), mz(p.z));
      }
      ctx.stroke();
    });

    // Pond & Giraffe Meadow
    ctx.fillStyle = 'rgba(69, 179, 182, 0.75)';
    ctx.beginPath();
    ctx.ellipse(mx(POND.x), mz(POND.z), 10, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(196, 176, 106, 0.65)';
    ctx.beginPath();
    ctx.ellipse(mx(ENCLOSURE.x), mz(ENCLOSURE.z), 9, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Exit gate marker
    ctx.fillStyle = this.gateOpen ? '#7ef08c' : '#e07a5f';
    ctx.fillRect(mx(GATE_POS.x) - 2, mz(GATE_POS.z) - 6, 4, 12);

    // Key & Box markers
    if (!this.keyCollected) {
      ctx.fillStyle = '#ffd54f';
      ctx.beginPath();
      ctx.arc(mx(KEY_POS.x), mz(KEY_POS.z), 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
    if (!this.boxCollected) {
      ctx.fillStyle = '#7ec9ff';
      ctx.fillRect(mx(ITEM_SPOT.x) - 2.5, mz(ITEM_SPOT.z) - 2.5, 5, 5);
    }

    // Keeper dot
    ctx.fillStyle = this.keeperMode === 'chase' ? '#ff523b' : '#f2c249';
    ctx.beginPath();
    ctx.arc(mx(this.keeperX), mz(this.keeperZ), 3.6, 0, Math.PI * 2);
    ctx.fill();

    // Player dot
    ctx.fillStyle = this.playerHidden ? '#72e087' : '#ffffff';
    ctx.strokeStyle = '#1b2618';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(mx(this.playerX), mz(this.playerZ), 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  private updateCamera(dt: number): void {
    const desiredX = Math.max(-3.8, Math.min(4.6, this.playerX + Math.sin(this.playerYaw) * 0.55));
    const desiredZ = Math.max(-2.2, Math.min(2.2, this.playerZ + Math.cos(this.playerYaw) * 0.3));
    this.camTarget.x += (desiredX - this.camTarget.x) * Math.min(1, dt * 6);
    this.camTarget.z += (desiredZ - this.camTarget.z) * Math.min(1, dt * 6);
    this.zoomMult += (this.targetZoomMult - this.zoomMult) * Math.min(1, dt * 7);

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
