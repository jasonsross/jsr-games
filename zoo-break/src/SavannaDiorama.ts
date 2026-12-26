import * as THREE from 'three';
import {
  FENCES,
  FREEDOM_X,
  GATE_POS,
  GRASS_PATCHES,
  KEEPER_ROUTE,
  KEY_POS,
  KIOSK_POS,
  POND,
  SHRUBS,
  SPAWN,
  TREES,
  WORLD,
  isPointInTallGrass,
  isWalkable,
  normalizeAngleDiff,
} from './layout';
import {
  ArticulatedKeeper,
  MonkeyRig,
  buildCage3D,
  buildExitWallAndGate3D,
  buildGoldenKey3D,
  buildKeeper3D,
  buildSmoothPropCard,
  makeBrickTexture,
  makeGroundAndPathTexture,
  toonMat,
} from './models';
import { makeWoodPlankTexture } from './materials';
import { BaseAnimalRig } from './rigs/BaseAnimalRig';
import type { GameUI, QualityMode } from './ui';

interface GrassInstance {
  x: number;
  z: number;
  scaleX: number;
  scaleY: number;
  rotY: number;
  phase: number;
  plume: boolean;
}

type KeeperMode = 'patrol' | 'chase' | 'cooldown';

const MAX_CAGES = 3;
const TAPS_TO_BREAK_FREE = 4;
const SLAB_W = WORLD.width + 2.4;
const SLAB_D = WORLD.depth + 2.4;
const CAM_OFF_X = 6.2;
const CAM_OFF_Z = 13.4;
const BILLBOARD_YAW = Math.atan2(CAM_OFF_X, CAM_OFF_Z);

export class SavannaDiorama {
  private container: HTMLElement;
  private ui: GameUI;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sun: THREE.DirectionalLight;

  private isEco = false;
  private rafId = 0;
  private lastTs = 0;
  private elapsed = 0;
  private finished = false;

  private monkey: BaseAnimalRig;
  private cageMesh: THREE.Group;
  private keeper: ArticulatedKeeper;
  private keyMesh: THREE.Group;
  private gateHingeTop: THREE.Group;
  private gateHingeBot: THREE.Group;
  private rippleRing1: THREE.Mesh;
  private rippleRing2: THREE.Mesh;
  private grassMesh!: THREE.InstancedMesh;
  private plumeMesh!: THREE.InstancedMesh;
  private grassInstances: GrassInstance[] = [];
  private dummy = new THREE.Object3D();

  private playerX = SPAWN.x;
  private playerZ = SPAWN.z;
  private playerYaw = Math.PI / 2;
  private playerHidden = false;
  private hiddenTime = 0;

  private cagesUsed = 0;
  private caged = false;
  private breakFreeTaps = 0;
  private cageDropAnim = 0;
  private cageShake = 0;
  private invulnTimer = 0;

  private keeperX = KEEPER_ROUTE[0].x;
  private keeperZ = KEEPER_ROUTE[0].z;
  private keeperYaw = -Math.PI / 2;
  private keeperRouteIdx = 1;
  private keeperMode: KeeperMode = 'patrol';
  private loseSightTimer = 0;
  private keeperCooldown = 0;

  private keyCollected = false;
  private gateOpen = false;
  private gateOpenProg = 0;

  private camTarget = new THREE.Vector3(SPAWN.x, 0.35, SPAWN.z);
  private camDistScale = 1.0;
  private camHeight = 8.9;
  // Camera ground-plane basis for natural camera-relative WASD/joystick movement
  private camForward = new THREE.Vector3();
  private camRight = new THREE.Vector3();

  constructor(container: HTMLElement, ui: GameUI) {
    this.container = container;
    this.ui = ui;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x6f943c);
    this.scene.fog = new THREE.Fog(0xa6bd64, 30, 58);

    // Low-FOV 28° perspective camera: clean isometric readability + subtle natural 3D parallax!
    this.camera = new THREE.PerspectiveCamera(28, 16 / 9, 0.5, 90);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.container.appendChild(this.renderer.domElement);

    // Warm golden-hour savanna daylight balanced for 3D toon heroes & hand-painted landmarks
    const hemi = new THREE.HemisphereLight(0xfff9de, 0x527236, 1.22);
    this.scene.add(hemi);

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

    const rim = new THREE.DirectionalLight(0xb2e0ff, 0.38);
    rim.position.set(-10, 7, -8);
    this.scene.add(rim);

    // Build seamless terrain skirt + unified cobblestone diorama slab
    this.buildDioramaBase();
    const ripples = this.buildPond3D();
    this.rippleRing1 = ripples.r1;
    this.rippleRing2 = ripples.r2;
    this.buildFencesAndProps();
    this.buildTallGrassInstanced();

    const gate = buildExitWallAndGate3D(makeBrickTexture());
    gate.group.position.set(GATE_POS.x, 0, GATE_POS.z);
    this.scene.add(gate.group);
    this.gateHingeTop = gate.hingeTop;
    this.gateHingeBot = gate.hingeBot;

    this.keyMesh = buildGoldenKey3D();
    this.keyMesh.position.set(KEY_POS.x, 0.65, KEY_POS.z);
    this.scene.add(this.keyMesh);

    this.monkey = new MonkeyRig();
    this.monkey.root.scale.setScalar(1.18);
    this.monkey.root.position.set(this.playerX, 0, this.playerZ);
    this.scene.add(this.monkey.root);

    this.cageMesh = buildCage3D();
    this.cageMesh.scale.setScalar(1.18);
    this.cageMesh.visible = false;
    this.scene.add(this.cageMesh);

    this.keeper = buildKeeper3D();
    this.keeper.root.scale.setScalar(1.14);
    this.keeper.root.position.set(this.keeperX, 0, this.keeperZ);
    this.scene.add(this.keeper.root);

    this.setQuality('auto');
    this.onResize();
    window.addEventListener('resize', this.onResize);

    this.ui.setCages(0, MAX_CAGES);
    this.ui.setKeys(0, 1);
    this.ui.setStatus('Exposed', 'default');

    // Autonomous testing & telemetry hook
    (window as unknown as Record<string, unknown>).__ZOO_DEBUG__ = {
      getState: () => ({
        engine: 'three',
        player: { x: this.playerX, z: this.playerZ, hidden: this.playerHidden, caged: this.caged, invuln: this.invulnTimer },
        keeper: { x: this.keeperX, z: this.keeperZ, mode: this.keeperMode },
        cagesUsed: this.cagesUsed,
        keyCollected: this.keyCollected,
        gateOpen: this.gateOpen,
        finished: this.finished,
      }),
      teleport: (x: number, z: number) => {
        this.playerX = x;
        this.playerZ = z;
      },
      triggerCatch: () => this.applyCageCapture(),
      breakFreeTap: () => this.handleBreakFreeTap(),
      reset: () => this.resetSlice(),
    };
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
    this.scene.traverse((obj) => {
      if (obj.userData?.isOutline && !obj.userData?.isHeroOutline) {
        obj.visible = !this.isEco;
      }
    });
    this.onResize();
  }

  handleBreakFreeTap(): void {
    if (!this.caged || this.finished) return;
    this.breakFreeTaps += 1;
    this.cageShake = 1.0;
    this.ui.setBreakFree(true, this.breakFreeTaps / TAPS_TO_BREAK_FREE);

    if (this.breakFreeTaps >= TAPS_TO_BREAK_FREE) {
      this.caged = false;
      this.breakFreeTaps = 0;
      this.invulnTimer = 2.6;
      this.cageMesh.visible = false;
      this.ui.setBreakFree(false, 0);
    }
  }

  private onResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const aspect = w / h;
    const isPortrait = h > w;

    // Warm ~31° desktop hero angle, ~35° mobile portrait angle so faces & animations read clearly!
    this.camera.fov = isPortrait ? 34 : 28;
    this.camera.aspect = aspect;
    this.camDistScale = isPortrait ? 1.22 : 1.0;
    this.camHeight = isPortrait ? 11.4 : 8.9;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  };

  private buildDioramaBase(): void {
    // Broad surrounding meadow plane so no awkward void/cream margin ever appears at viewport edges!
    const outerSkirt = new THREE.Mesh(
      new THREE.PlaneGeometry(72, 72),
      new THREE.MeshStandardMaterial({ color: 0x6f943c, roughness: 0.96 })
    );
    outerSkirt.rotation.x = -Math.PI / 2;
    outerSkirt.position.y = -0.06;
    outerSkirt.receiveShadow = true;
    this.scene.add(outerSkirt);

    // Unified seamless meadow + masked cobblestone courtyard top surface (zero waffle overlaps!)
    const groundTex = makeGroundAndPathTexture(SLAB_W, SLAB_D);
    const topMat = new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.9 });
    const rimMat = toonMat(0x6b8c38);

    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(SLAB_W, 0.14, SLAB_D),
      [rimMat, rimMat, topMat, rimMat, rimMat, rimMat]
    );
    slab.position.y = -0.07;
    slab.receiveShadow = true;
    this.scene.add(slab);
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
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(lp.r, lp.r, 0.03, 14, 1, false, 0.3, Math.PI * 1.85), padMat);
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

    // Hand-painted storybook Kiosk (with built-in barrels!) — smooth anti-aliased alpha + real 3D shadow!
    const kiosk = buildSmoothPropCard('./assets/kiosk.png', 3.1, 3.06, -0.08);
    kiosk.position.set(KIOSK_POS.x - 0.3, 0, KIOSK_POS.z + 0.1);
    kiosk.rotation.y = BILLBOARD_YAW;
    this.scene.add(kiosk);

    // Hand-painted storybook Savanna Trees — smooth anti-aliased alpha + real shaped canopy shadows!
    TREES.forEach((t, i) => {
      const w = 3.55 * t.scale;
      const h = 3.35 * t.scale;
      const tree = buildSmoothPropCard('./assets/tree.png', w, h, -0.08);
      tree.position.set(t.x, 0, t.z);
      tree.rotation.y = BILLBOARD_YAW;
      if (i % 2 === 1) tree.scale.x = -1;
      this.scene.add(tree);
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
    // Soft curved leafy grass blades (NO per-blade castShadow -> huge mobile/WebGL FPS win!)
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

    // Flattened ribbon-like curved blade geometry (looks like lush grass, not stiff cones!)
    const bladeGeo = new THREE.PlaneGeometry(0.14, 0.78, 1, 3);
    const pos = bladeGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) + 0.39; // 0 .. 0.78
      const frac = y / 0.78;
      // Taper width smoothly to a pointed tip and gently arch forward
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
    this.hiddenTime = 0;

    this.cagesUsed = 0;
    this.caged = false;
    this.breakFreeTaps = 0;
    this.cageDropAnim = 0;
    this.cageShake = 0;
    this.invulnTimer = 0;
    this.cageMesh.visible = false;

    this.keeperX = KEEPER_ROUTE[0].x;
    this.keeperZ = KEEPER_ROUTE[0].z;
    this.keeperYaw = -Math.PI / 2;
    this.keeperRouteIdx = 1;
    this.keeperMode = 'patrol';
    this.loseSightTimer = 0;
    this.keeperCooldown = 0;
    this.keeper.alertBadge.visible = false;

    this.keyCollected = false;
    this.keyMesh.visible = true;
    this.gateOpen = false;
    this.gateOpenProg = 0;
    this.finished = false;
    this.elapsed = 0;

    this.ui.setCages(0, MAX_CAGES);
    this.ui.setBreakFree(false, 0);
    this.ui.setKeys(0, 1);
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
    this.renderer.render(this.scene, this.camera);
  }

  private applyCageCapture(): void {
    if (this.finished || this.caged || this.invulnTimer > 0) return;
    this.cagesUsed += 1;
    this.ui.setCages(this.cagesUsed, MAX_CAGES);

    this.cageMesh.visible = true;
    this.cageDropAnim = 1.0;

    if (this.cagesUsed >= MAX_CAGES) {
      this.caged = true;
      this.finished = true;
      this.cageMesh.position.set(this.playerX, 0.02, this.playerZ);
      this.ui.showResult(false, this.elapsed, 'Three.js · Toon 3D', this.hiddenTime, this.cagesUsed);
      return;
    }

    this.caged = true;
    this.breakFreeTaps = 0;
    this.cageShake = 0.6;
    this.keeperMode = 'cooldown';
    this.keeperCooldown = 2.8;
    this.keeper.alertBadge.visible = false;
    this.ui.setBreakFree(true, 0);
  }

  private updatePlayer(dt: number): void {
    if (this.invulnTimer > 0) {
      this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    }

    const input = this.ui.getInput();
    const boost = this.invulnTimer > 1.6 ? 1.25 : 1;
    const speed = (input.sprint ? 3.6 : 2.4) * boost;
    const mag = Math.hypot(input.dx, input.dz);

    if (!this.caged && mag > 0.08) {
      // Camera-relative ground-plane movement so Up/Down/Left/Right match the isometric view naturally!
      const moveX = this.camRight.x * input.dx - this.camForward.x * input.dz;
      const moveZ = this.camRight.z * input.dx - this.camForward.z * input.dz;
      const mLen = Math.hypot(moveX, moveZ) || 1;
      const dirX = (moveX / mLen) * Math.min(1, mag);
      const dirZ = (moveZ / mLen) * Math.min(1, mag);

      const nx = this.playerX + dirX * speed * dt;
      const nz = this.playerZ + dirZ * speed * dt;
      if (isWalkable(nx, this.playerZ, this.gateOpen)) this.playerX = nx;
      if (isWalkable(this.playerX, nz, this.gateOpen)) this.playerZ = nz;

      const targetYaw = Math.atan2(dirX, dirZ);
      this.playerYaw += normalizeAngleDiff(targetYaw, this.playerYaw) * Math.min(1, dt * 12);
    }

    this.playerHidden = !this.caged && Boolean(isPointInTallGrass(this.playerX, this.playerZ));
    if (this.playerHidden) this.hiddenTime += dt;

    const moving = !this.caged && mag > 0.08;
    this.monkey.root.position.set(this.playerX, 0.02, this.playerZ);
    this.monkey.root.rotation.y = this.playerYaw;
    this.monkey.updateAnimation({
      elapsed: this.elapsed,
      moving,
      sprinting: input.sprint,
      hidden: this.playerHidden,
      caged: this.caged,
    });
    this.monkey.root.visible = this.invulnTimer <= 0 || Math.sin(this.elapsed * 26) > -0.35;

    if (this.caged) {
      this.cageDropAnim = Math.max(0, this.cageDropAnim - dt * 5);
      this.cageShake = Math.max(0, this.cageShake - dt * 4.5);
      const jitter = Math.sin(this.elapsed * 55) * this.cageShake * 0.09;
      this.cageMesh.position.set(this.playerX + jitter, 0.02 + this.cageDropAnim * 1.6, this.playerZ);
    }

    if (this.caged) {
      this.ui.setStatus('Caged! Break Free', 'alert');
    } else if (this.invulnTimer > 0) {
      this.ui.setStatus('Broke Free!', 'invuln');
    } else if (this.keeperMode === 'chase') {
      this.ui.setStatus('Keeper Chasing!', 'alert');
    } else if (this.playerHidden) {
      this.ui.setStatus('Hidden in Grass', 'hidden');
    } else if (this.gateOpen) {
      this.ui.setStatus('Gate Open — Run!', 'open');
    } else {
      this.ui.setStatus('Exposed', 'default');
    }
  }

  private updateKeeper(dt: number): void {
    const toPDx = this.playerX - this.keeperX;
    const toPDz = this.playerZ - this.keeperZ;
    const toPDist = Math.hypot(toPDx, toPDz);
    const toPYaw = Math.atan2(toPDx, toPDz);
    const angDiff = Math.abs(normalizeAngleDiff(toPYaw, this.keeperYaw));

    const sightRange = this.playerHidden ? 1.25 : 3.25;
    const seesPlayer =
      !this.caged &&
      this.invulnTimer <= 0 &&
      (toPDist < 1.05 || (toPDist < sightRange && angDiff < 0.72));

    if (this.keeperMode === 'cooldown') {
      this.keeperCooldown -= dt;
      if (toPDist < 1.7 && toPDist > 0.01) {
        const bx = this.keeperX - (toPDx / toPDist) * 1.15 * dt;
        const bz = this.keeperZ - (toPDz / toPDist) * 1.15 * dt;
        if (isWalkable(bx, this.keeperZ, false)) this.keeperX = bx;
        if (isWalkable(this.keeperX, bz, false)) this.keeperZ = bz;
      }
      if (this.keeperCooldown <= 0 && !this.caged) {
        this.keeperMode = 'patrol';
      }
    } else if (this.keeperMode === 'patrol') {
      if (seesPlayer) {
        this.keeperMode = 'chase';
        this.loseSightTimer = 1.65;
      } else {
        const wp = KEEPER_ROUTE[this.keeperRouteIdx];
        const dx = wp.x - this.keeperX;
        const dz = wp.z - this.keeperZ;
        const d = Math.hypot(dx, dz);
        if (d < 0.2) {
          this.keeperRouteIdx = (this.keeperRouteIdx + 1) % KEEPER_ROUTE.length;
        } else {
          const spd = 1.5;
          this.keeperX += (dx / d) * spd * dt;
          this.keeperZ += (dz / d) * spd * dt;
          const targetYaw = Math.atan2(dx, dz);
          this.keeperYaw += normalizeAngleDiff(targetYaw, this.keeperYaw) * Math.min(1, dt * 6);
        }
      }
    } else if (this.keeperMode === 'chase') {
      if (seesPlayer) {
        this.loseSightTimer = 1.65;
      } else {
        this.loseSightTimer -= dt;
      }

      if (this.loseSightTimer <= 0 || toPDist > 4.6 || this.invulnTimer > 0) {
        this.keeperMode = 'patrol';
      } else if (toPDist > 0.05) {
        const chaseSpd = 2.15;
        const nx = this.keeperX + (toPDx / toPDist) * chaseSpd * dt;
        const nz = this.keeperZ + (toPDz / toPDist) * chaseSpd * dt;
        if (isWalkable(nx, this.keeperZ, false)) this.keeperX = nx;
        if (isWalkable(this.keeperX, nz, false)) this.keeperZ = nz;
        this.keeperYaw += normalizeAngleDiff(toPYaw, this.keeperYaw) * Math.min(1, dt * 9);
      }

      if (toPDist < 0.68 && !this.caged && this.invulnTimer <= 0) {
        this.applyCageCapture();
      }
    }

    const isChase = this.keeperMode === 'chase';
    const walk = Math.sin(this.elapsed * (isChase ? 12.5 : 8.5));
    this.keeper.root.position.set(this.keeperX, 0.02, this.keeperZ);
    this.keeper.root.rotation.y = this.keeperYaw;
    this.keeper.legL.rotation.x = walk * 0.52;
    this.keeper.legR.rotation.x = -walk * 0.52;
    this.keeper.armL.rotation.x = -walk * 0.45;
    this.keeper.netGroup.rotation.x = isChase ? -0.25 + Math.sin(this.elapsed * 14) * 0.2 : Math.sin(this.elapsed * 4) * 0.06;

    // Subtle daytime vision arc (coral-red when chasing, soft white when patrolling)
    this.keeper.visionMat.color.setHex(isChase ? 0xff5a45 : 0xffffff);
    this.keeper.visionMat.opacity = this.keeperMode === 'cooldown' ? 0.04 : isChase ? 0.24 : 0.1;
    this.keeper.visionRimMat.color.setHex(isChase ? 0xff6b54 : 0xffffff);
    this.keeper.visionRimMat.opacity = this.keeperMode === 'cooldown' ? 0.1 : isChase ? 0.72 : 0.34;

    this.keeper.alertBadge.visible = isChase;
    if (isChase) {
      this.keeper.alertBadge.position.y = 1.58 + Math.sin(this.elapsed * 12) * 0.07;
      this.keeper.alertBadge.lookAt(this.camera.position);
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
        this.ui.setKeys(1, 1);
      }
    }

    if (this.gateOpen && this.playerX > FREEDOM_X) {
      this.finished = true;
      this.ui.showResult(true, this.elapsed, 'Three.js · Toon 3D', this.hiddenTime, this.cagesUsed);
    }
  }

  private updateGateAndWorld(dt: number): void {
    const target = this.gateOpen ? 1 : 0;
    this.gateOpenProg += (target - this.gateOpenProg) * Math.min(1, dt * 4.0);
    this.gateHingeTop.rotation.y = -this.gateOpenProg * 1.45;
    this.gateHingeBot.rotation.y = this.gateOpenProg * 1.45;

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

  private updateCamera(dt: number): void {
    const desiredX = Math.max(-3.8, Math.min(4.6, this.playerX + Math.sin(this.playerYaw) * 0.55));
    const desiredZ = Math.max(-2.2, Math.min(2.2, this.playerZ + Math.cos(this.playerYaw) * 0.3));
    this.camTarget.x += (desiredX - this.camTarget.x) * Math.min(1, dt * 6);
    this.camTarget.z += (desiredZ - this.camTarget.z) * Math.min(1, dt * 6);

    // Warm ~31–35° hero vantage showing character faces, animations, and tall upright storybook trees!
    this.camera.position.set(
      this.camTarget.x + CAM_OFF_X * this.camDistScale,
      this.camHeight,
      this.camTarget.z + CAM_OFF_Z * this.camDistScale
    );
    this.camera.lookAt(this.camTarget.x, 0.42, this.camTarget.z);

    // Compute camera ground-plane basis for natural camera-relative movement
    this.camera.getWorldDirection(this.camForward);
    this.camForward.y = 0;
    this.camForward.normalize();
    this.camRight.crossVectors(this.camForward, THREE.Object3D.DEFAULT_UP).normalize();
  }
}
