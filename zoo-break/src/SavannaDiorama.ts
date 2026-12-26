import * as THREE from 'three';
import {
  BARRELS,
  FENCES,
  FREEDOM_X,
  GATE_POS,
  GRASS_PATCHES,
  KEEPER_ROUTE,
  KEY_POS,
  KIOSK_POS,
  PATHS,
  POND,
  SHRUBS,
  SPAWN,
  TREES,
  WORLD,
  distToSegment,
  isPointInTallGrass,
  isWalkable,
  normalizeAngleDiff,
  quadPoint,
} from './layout';
import {
  ArticulatedKeeper,
  ArticulatedMonkey,
  buildAcaciaTree3D,
  buildBarrel3D,
  buildExitWallAndGate3D,
  buildGoldenKey3D,
  buildKeeper3D,
  buildKiosk3D,
  makeMeadowTexture,
  makeBrickTexture,
  buildMonkey3D,
} from './models';
import type { GameUI, QualityMode } from './ui';

interface GrassInstance {
  x: number;
  z: number;
  scale: number;
  rotY: number;
  phase: number;
  cattail: boolean;
}

export class SavannaDiorama {
  private container: HTMLElement;
  private ui: GameUI;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.OrthographicCamera;
  private sun: THREE.DirectionalLight;

  private isEco = false;
  private rafId = 0;
  private lastTs = 0;
  private elapsed = 0;
  private finished = false;

  private monkey: ArticulatedMonkey;
  private keeper: ArticulatedKeeper;
  private keyMesh: THREE.Group;
  private gateHingeTop: THREE.Group;
  private gateHingeBot: THREE.Group;
  private rippleRing1: THREE.Mesh;
  private rippleRing2: THREE.Mesh;
  private grassMesh!: THREE.InstancedMesh;
  private cattailMesh!: THREE.InstancedMesh;
  private grassInstances: GrassInstance[] = [];
  private dummy = new THREE.Object3D();

  private playerX = SPAWN.x;
  private playerZ = SPAWN.z;
  private playerYaw = Math.PI / 2;
  private playerHidden = false;
  private hiddenTime = 0;

  private keeperX = KEEPER_ROUTE[0].x;
  private keeperZ = KEEPER_ROUTE[0].z;
  private keeperYaw = -Math.PI / 2;
  private keeperRouteIdx = 1;
  private keeperAlert = false;

  private keyCollected = false;
  private gateOpen = false;
  private gateOpenProg = 0;

  private camTarget = new THREE.Vector3(SPAWN.x, 0.2, SPAWN.z);
  private viewFrustum = 7.2;
  private camPitchOffset = 0;

  constructor(container: HTMLElement, ui: GameUI) {
    this.container = container;
    this.ui = ui;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xdfdfb8);
    this.scene.fog = new THREE.Fog(0xdfdfb8, 22, 42);

    this.camera = new THREE.OrthographicCamera(-8, 8, 5, -5, 0.1, 60);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.container.appendChild(this.renderer.domElement);

    // Golden-hour sunlight + warm hemisphere sky bounce
    const hemi = new THREE.HemisphereLight(0xfff6d2, 0x4b6a30, 0.95);
    this.scene.add(hemi);

    this.sun = new THREE.DirectionalLight(0xffe7aa, 1.95);
    this.sun.position.set(10, 14, 7);
    this.sun.castShadow = true;
    this.sun.shadow.camera.left = -12;
    this.sun.shadow.camera.right = 12;
    this.sun.shadow.camera.top = 10;
    this.sun.shadow.camera.bottom = -10;
    this.sun.shadow.camera.near = 2;
    this.sun.shadow.camera.far = 36;
    this.sun.shadow.bias = -0.0008;
    this.scene.add(this.sun);

    const rim = new THREE.DirectionalLight(0xa4d8ff, 0.45);
    rim.position.set(-10, 7, -8);
    this.scene.add(rim);

    // Build diorama slab & static scenery
    this.buildDioramaBase();
    this.buildPathsInstanced();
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

    this.monkey = buildMonkey3D();
    this.monkey.root.position.set(this.playerX, 0, this.playerZ);
    this.scene.add(this.monkey.root);

    this.keeper = buildKeeper3D();
    this.keeper.root.position.set(this.keeperX, 0, this.keeperZ);
    this.scene.add(this.keeper.root);

    this.setQuality('auto');
    this.onResize();
    window.addEventListener('resize', this.onResize);

    this.ui.setKeys(0, 1);
    this.ui.setStatus('Exposed', 'default');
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
    this.keeper.torchLight.visible = !this.isEco;
    this.onResize();
  }

  private onResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const aspect = w / h;
    const isPortrait = h > w;

    // Portrait phones get a slightly tighter frustum + steeper camera pitch so sightlines stay clear!
    this.viewFrustum = isPortrait ? 6.6 : 5.9;
    this.camPitchOffset = isPortrait ? 2.6 : 0;

    this.camera.left = -this.viewFrustum * aspect;
    this.camera.right = this.viewFrustum * aspect;
    this.camera.top = this.viewFrustum;
    this.camera.bottom = -this.viewFrustum;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  };

  private buildDioramaBase(): void {
    const meadowTex = makeMeadowTexture();
    const topMat = new THREE.MeshStandardMaterial({ map: meadowTex, roughness: 0.92 });
    const soilMat = new THREE.MeshStandardMaterial({ color: 0x7c5c3e, roughness: 0.96 });

    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(WORLD.width + 1.8, 0.9, WORLD.depth + 1.8),
      [soilMat, soilMat, topMat, soilMat, soilMat, soilMat]
    );
    slab.position.y = -0.45;
    slab.receiveShadow = true;
    this.scene.add(slab);
  }

  private buildPathsInstanced(): void {
    // Raised mortar bed along curved path
    const bedGeo = new THREE.CylinderGeometry(1, 1.04, 0.06, 14);
    const bedMat = new THREE.MeshStandardMaterial({ color: 0x9c8260, roughness: 0.95 });
    const stoneGeo = new THREE.BoxGeometry(0.46, 0.09, 0.34);
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xe0c89d, roughness: 0.84 });
    const curbGeo = new THREE.BoxGeometry(0.32, 0.14, 0.22);
    const curbMat = new THREE.MeshStandardMaterial({ color: 0xbba27d, roughness: 0.9 });

    const bedTransforms: THREE.Matrix4[] = [];
    const stoneTransforms: THREE.Matrix4[] = [];
    const stoneColors: THREE.Color[] = [];
    const curbTransforms: THREE.Matrix4[] = [];
    const palette = [0xe4cca1, 0xd8bd8f, 0xeddab4, 0xcab084];

    const d = new THREE.Object3D();
    PATHS.forEach((seg, si) => {
      const steps = 28;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const p = quadPoint(seg, t);
        const p2 = quadPoint(seg, Math.min(1, t + 0.03));
        const ang = Math.atan2(p2.z - p.z, p2.x - p.x);
        const nx = -Math.sin(ang);
        const nz = Math.cos(ang);

        d.position.set(p.x, 0.015, p.z);
        d.rotation.set(0, 0, 0);
        d.scale.set(seg.halfWidth + 0.1, 1, seg.halfWidth + 0.1);
        d.updateMatrix();
        bedTransforms.push(d.matrix.clone());

        // Individual raised beveled cobbles
        const rows = 4;
        for (let r = 0; r < rows; r++) {
          const frac = ((r + (i % 2) * 0.45) / rows - 0.5) * 1.78;
          if (Math.abs(frac) > 1) continue;
          const jitter = Math.sin(i * 12.7 + r * 4.3 + si) * 0.04;
          d.position.set(
            p.x + nx * (seg.halfWidth - 0.18) * frac + jitter,
            0.04 + si * 0.002,
            p.z + nz * (seg.halfWidth - 0.18) * frac + jitter
          );
          d.rotation.set(0, -ang + jitter * 1.8, 0);
          d.scale.set(0.88 + Math.abs(jitter) * 3, 1, 0.86 + Math.abs(jitter) * 2.5);
          d.updateMatrix();
          stoneTransforms.push(d.matrix.clone());
          stoneColors.push(new THREE.Color(palette[(i + r + si) % palette.length]));
        }

        // Raised border curb blocks on outer edges (skip inside overlapping path junctions!)
        if (i % 2 === 0) {
          [-1, 1].forEach((side) => {
            const cx = p.x + nx * (seg.halfWidth + 0.04) * side;
            const cz = p.z + nz * (seg.halfWidth + 0.04) * side;
            const insideOther = PATHS.some(
              (other, oi) => oi !== si && distToSegment(cx, cz, other) < other.halfWidth + 0.04
            );
            if (insideOther) return;
            d.position.set(cx, 0.05, cz);
            d.rotation.set(0, -ang, 0);
            d.scale.set(1, 1, 1);
            d.updateMatrix();
            curbTransforms.push(d.matrix.clone());
          });
        }
      }
    });

    const beds = new THREE.InstancedMesh(bedGeo, bedMat, bedTransforms.length);
    beds.receiveShadow = true;
    bedTransforms.forEach((m, i) => beds.setMatrixAt(i, m));
    this.scene.add(beds);

    const stones = new THREE.InstancedMesh(stoneGeo, stoneMat, stoneTransforms.length);
    stones.receiveShadow = true;
    stones.castShadow = true;
    stoneTransforms.forEach((m, i) => {
      stones.setMatrixAt(i, m);
      stones.setColorAt(i, stoneColors[i]);
    });
    if (stones.instanceColor) stones.instanceColor.needsUpdate = true;
    this.scene.add(stones);

    const curbs = new THREE.InstancedMesh(curbGeo, curbMat, curbTransforms.length);
    curbs.receiveShadow = true;
    curbs.castShadow = true;
    curbTransforms.forEach((m, i) => curbs.setMatrixAt(i, m));
    this.scene.add(curbs);
  }

  private buildPond3D(): { r1: THREE.Mesh; r2: THREE.Mesh } {
    const bank = new THREE.Mesh(
      new THREE.CylinderGeometry(POND.rx + 0.18, POND.rx + 0.25, 0.14, 28),
      new THREE.MeshStandardMaterial({ color: 0x8c7b59, roughness: 0.94 })
    );
    bank.scale.set(1, 1, POND.rz / POND.rx);
    bank.position.set(POND.x, -0.02, POND.z);
    bank.receiveShadow = true;
    this.scene.add(bank);

    const water = new THREE.Mesh(
      new THREE.CylinderGeometry(POND.rx, POND.rx * 0.96, 0.08, 28),
      new THREE.MeshStandardMaterial({
        color: 0x42adb0,
        roughness: 0.16,
        metalness: 0.12,
        transparent: true,
        opacity: 0.88,
      })
    );
    water.scale.set(1, 1, POND.rz / POND.rx);
    water.position.set(POND.x, 0.03, POND.z);
    water.receiveShadow = true;
    this.scene.add(water);

    // Smooth faceted shoreline boulders
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x928977, roughness: 0.9 });
    POND.rocks.forEach((r) => {
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r.r, 0), rockMat);
      m.scale.set(1.15, 0.65, 1.0);
      m.position.set(r.x, 0.12, r.z);
      m.castShadow = true;
      m.receiveShadow = true;
      this.scene.add(m);
    });

    // Floating lily pads + pink lotus
    const padMat = new THREE.MeshStandardMaterial({ color: 0x4b9944, roughness: 0.72 });
    POND.lilies.forEach((lp) => {
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(lp.r, lp.r, 0.03, 14, 1, false, 0.3, Math.PI * 1.85), padMat);
      pad.position.set(lp.x, 0.08, lp.z);
      this.scene.add(pad);
      if (lp.bloom) {
        const lotus = new THREE.Mesh(
          new THREE.ConeGeometry(0.11, 0.12, 7),
          new THREE.MeshStandardMaterial({ color: 0xf7a4be, roughness: 0.6 })
        );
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
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x8f5f35, roughness: 0.88 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0xa67442, roughness: 0.84 });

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

    const kiosk = buildKiosk3D();
    kiosk.position.set(KIOSK_POS.x, 0, KIOSK_POS.z);
    kiosk.rotation.y = 0.22;
    this.scene.add(kiosk);

    BARRELS.forEach((b) => {
      const m = buildBarrel3D();
      m.position.set(b.x, 0, b.z);
      this.scene.add(m);
    });

    TREES.forEach((t) => {
      const tree = buildAcaciaTree3D(t.tint);
      tree.position.set(t.x, 0, t.z);
      tree.scale.setScalar(t.scale);
      this.scene.add(tree);
    });

    // Shrubs, ferns & flower beds
    SHRUBS.forEach((s) => {
      if (s.kind === 'bush') {
        const b = new THREE.Mesh(
          new THREE.DodecahedronGeometry(0.32 * s.scale, 1),
          new THREE.MeshStandardMaterial({ color: 0x4b8936, roughness: 0.85 })
        );
        b.scale.set(1.1, 0.72, 1.0);
        b.position.set(s.x, 0.2 * s.scale, s.z);
        b.castShadow = true;
        this.scene.add(b);
      } else {
        const g = new THREE.Group();
        g.position.set(s.x, 0, s.z);
        const frondMat = new THREE.MeshStandardMaterial({ color: s.kind === 'fern' ? 0x4d8e35 : 0x5c9d3b, roughness: 0.82 });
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
            const bl = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 6), new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 }));
            bl.position.set((i - 1) * 0.16, 0.28, (i % 2) * 0.12 - 0.06);
            g.add(bl);
          });
        }
        this.scene.add(g);
      }
    });
  }

  private buildTallGrassInstanced(): void {
    // Organic soil mound under tall-grass alcoves
    const soilMat = new THREE.MeshStandardMaterial({ color: 0x4e6e2c, roughness: 0.96 });
    GRASS_PATCHES.forEach((p) => {
      p.lobes.forEach((l) => {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(l.rx, l.rx * 1.08, 0.08, 16), soilMat);
        m.scale.set(1, 1, l.rz / l.rx);
        m.position.set(l.x, 0.025, l.z);
        m.receiveShadow = true;
        this.scene.add(m);
      });
    });

    // Populate dense 3D grass blades & cattail reeds using InstancedMesh!
    let seed = 8841;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    this.grassInstances = [];
    GRASS_PATCHES.forEach((patch) => {
      patch.lobes.forEach((l) => {
        const count = 42;
        for (let i = 0; i < count; i++) {
          const ang = rnd() * Math.PI * 2;
          const r = Math.sqrt(rnd()) * 0.94;
          this.grassInstances.push({
            x: l.x + Math.cos(ang) * l.rx * r,
            z: l.z + Math.sin(ang) * l.rz * r,
            scale: 0.72 + rnd() * 0.65,
            rotY: rnd() * Math.PI * 2,
            phase: rnd() * Math.PI * 2,
            cattail: rnd() < 0.14,
          });
        }
      });
    });

    const bladeGeo = new THREE.ConeGeometry(0.052, 0.86, 4);
    bladeGeo.translate(0, 0.43, 0);
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0x6ea63a, roughness: 0.78 });
    this.grassMesh = new THREE.InstancedMesh(bladeGeo, bladeMat, this.grassInstances.length);
    this.grassMesh.castShadow = true;
    this.grassMesh.receiveShadow = true;

    const grassCols = [0x588e30, 0x73ab3c, 0x8ec24a, 0x4b7e28];
    this.grassInstances.forEach((_, i) => {
      this.grassMesh.setColorAt(i, new THREE.Color(grassCols[i % grassCols.length]));
    });
    if (this.grassMesh.instanceColor) this.grassMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.grassMesh);

    const cattailGeo = new THREE.CapsuleGeometry(0.04, 0.12, 4, 6);
    cattailGeo.translate(0, 0.86, 0);
    const cattailMat = new THREE.MeshStandardMaterial({ color: 0x8c562b, roughness: 0.88 });
    const cattailCount = this.grassInstances.filter((g) => g.cattail).length;
    this.cattailMesh = new THREE.InstancedMesh(cattailGeo, cattailMat, cattailCount);
    this.scene.add(this.cattailMesh);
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

    this.keeperX = KEEPER_ROUTE[0].x;
    this.keeperZ = KEEPER_ROUTE[0].z;
    this.keeperYaw = -Math.PI / 2;
    this.keeperRouteIdx = 1;
    this.keeperAlert = false;

    this.keyCollected = false;
    this.keyMesh.visible = true;
    this.gateOpen = false;
    this.gateOpenProg = 0;
    this.finished = false;
    this.elapsed = 0;

    this.ui.setKeys(0, 1);
    this.ui.setStatus('Exposed', 'default');
  }

  private tick(dt: number): void {
    this.ui.tickFps(dt);
    this.elapsed += dt;

    if (!this.finished) {
      this.updatePlayer(dt);
      this.updateKeeper(dt);
      this.checkObjective();
    }

    this.updateGateAndWorld(dt);
    this.updateCamera(dt);
    this.renderer.render(this.scene, this.camera);
  }

  private updatePlayer(dt: number): void {
    const input = this.ui.getInput();
    const speed = input.sprint ? 3.6 : 2.4;
    const mag = Math.hypot(input.dx, input.dz);

    if (mag > 0.08) {
      // Map screen-space input smoothly into orthographic isometric XZ directions
      const nx = this.playerX + input.dx * speed * dt;
      const nz = this.playerZ + input.dz * speed * dt;
      if (isWalkable(nx, this.playerZ, this.gateOpen)) this.playerX = nx;
      if (isWalkable(this.playerX, nz, this.gateOpen)) this.playerZ = nz;

      const targetYaw = Math.atan2(input.dx, input.dz);
      this.playerYaw += normalizeAngleDiff(targetYaw, this.playerYaw) * Math.min(1, dt * 12);
    }

    this.playerHidden = Boolean(isPointInTallGrass(this.playerX, this.playerZ));
    if (this.playerHidden) this.hiddenTime += dt;

    const animSpd = input.sprint ? 16 : 11;
    const stride = mag > 0.08 ? Math.sin(this.elapsed * animSpd) : 0;
    const hop = mag > 0.08 ? Math.abs(stride) * 0.12 : 0;
    const crouchY = this.playerHidden ? 0.78 : 1.0;

    this.monkey.root.position.set(this.playerX, 0.05 + hop, this.playerZ);
    this.monkey.root.rotation.y = this.playerYaw;
    this.monkey.body.scale.set(1, crouchY, 1);
    this.monkey.legL.rotation.x = stride * 0.65;
    this.monkey.legR.rotation.x = -stride * 0.65;
    this.monkey.armL.rotation.x = -stride * 0.55;
    this.monkey.armR.rotation.x = stride * 0.55;
    this.monkey.tail.rotation.z = Math.sin(this.elapsed * 4.5) * 0.25;

    if (this.keeperAlert) {
      this.ui.setStatus('Spotted!', 'alert');
    } else if (this.playerHidden) {
      this.ui.setStatus('Hidden in Grass', 'hidden');
    } else if (this.gateOpen) {
      this.ui.setStatus('Gate Open — Run!', 'open');
    } else {
      this.ui.setStatus('Exposed', 'default');
    }
  }

  private updateKeeper(dt: number): void {
    const wp = KEEPER_ROUTE[this.keeperRouteIdx];
    const dx = wp.x - this.keeperX;
    const dz = wp.z - this.keeperZ;
    const d = Math.hypot(dx, dz);

    if (d < 0.18) {
      this.keeperRouteIdx = (this.keeperRouteIdx + 1) % KEEPER_ROUTE.length;
    } else {
      const spd = 1.5;
      this.keeperX += (dx / d) * spd * dt;
      this.keeperZ += (dz / d) * spd * dt;
      const targetYaw = Math.atan2(dx, dz);
      this.keeperYaw += normalizeAngleDiff(targetYaw, this.keeperYaw) * Math.min(1, dt * 6);
    }

    const walk = Math.sin(this.elapsed * 8.5);
    this.keeper.root.position.set(this.keeperX, 0.04, this.keeperZ);
    this.keeper.root.rotation.y = this.keeperYaw;
    this.keeper.legL.rotation.x = walk * 0.5;
    this.keeper.legR.rotation.x = -walk * 0.5;

    const sightRange = this.playerHidden ? 1.15 : 2.95;
    const toPDist = Math.hypot(this.playerX - this.keeperX, this.playerZ - this.keeperZ);
    const toPYaw = Math.atan2(this.playerX - this.keeperX, this.playerZ - this.keeperZ);
    const angDiff = Math.abs(normalizeAngleDiff(toPYaw, this.keeperYaw));

    const caught = toPDist < 0.62 || (toPDist < sightRange && angDiff < 0.56);
    this.keeperAlert = caught;
    this.keeper.coneMat.color.setHex(caught ? 0xff5a45 : 0xffe48c);
    this.keeper.coneMat.opacity = caught ? 0.36 : 0.24;

    if (caught) {
      this.finished = true;
      this.ui.showResult(false, this.elapsed, 'Three.js · 3D Diorama', this.hiddenTime);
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
      this.ui.showResult(true, this.elapsed, 'Three.js · 3D Diorama', this.hiddenTime);
    }
  }

  private updateGateAndWorld(dt: number): void {
    // Real 3D swinging iron double gates!
    const target = this.gateOpen ? 1 : 0;
    this.gateOpenProg += (target - this.gateOpenProg) * Math.min(1, dt * 4.0);
    this.gateHingeTop.rotation.y = -this.gateOpenProg * 1.45;
    this.gateHingeBot.rotation.y = this.gateOpenProg * 1.45;

    // Animated pond ripple rings
    const s1 = 0.5 + ((this.elapsed * 0.45) % 1.0) * 1.3;
    this.rippleRing1.scale.setScalar(s1);
    (this.rippleRing1.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.52 * (1 - (s1 - 0.5) / 1.3));
    const s2 = 0.5 + (((this.elapsed * 0.45) + 0.5) % 1.0) * 1.1;
    this.rippleRing2.scale.setScalar(s2);
    (this.rippleRing2.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.44 * (1 - (s2 - 0.5) / 1.1));

    // Instanced swaying tall-grass blades parting organically around the monkey!
    let cIdx = 0;
    this.grassInstances.forEach((g, i) => {
      const sway = Math.sin(this.elapsed * 2.1 + g.phase) * 0.14;
      const dx = g.x - this.playerX;
      const dz = g.z - this.playerZ;
      const dist = Math.hypot(dx, dz);
      let pushX = 0;
      let pushZ = 0;
      if (dist < 0.72 && dist > 0.001) {
        const push = (1 - dist / 0.72) * 0.72;
        pushX = (dz / dist) * push;
        pushZ = -(dx / dist) * push;
      }
      this.dummy.position.set(g.x, 0.04, g.z);
      this.dummy.rotation.set(sway + pushX, g.rotY, sway * 0.6 + pushZ);
      this.dummy.scale.setScalar(g.scale);
      this.dummy.updateMatrix();
      this.grassMesh.setMatrixAt(i, this.dummy.matrix);
      if (g.cattail) {
        this.cattailMesh.setMatrixAt(cIdx++, this.dummy.matrix);
      }
    });
    this.grassMesh.instanceMatrix.needsUpdate = true;
    this.cattailMesh.instanceMatrix.needsUpdate = true;
  }

  private updateCamera(dt: number): void {
    const desiredX = this.playerX + Math.sin(this.playerYaw) * 0.55;
    const desiredZ = this.playerZ + Math.cos(this.playerYaw) * 0.3;
    this.camTarget.x += (desiredX - this.camTarget.x) * Math.min(1, dt * 6);
    this.camTarget.z += (desiredZ - this.camTarget.z) * Math.min(1, dt * 6);

    // Classic golden isometric vantage; slightly steeper on portrait phones for better sightlines
    this.camera.position.set(this.camTarget.x + 1.5, 11.5 + this.camPitchOffset, this.camTarget.z + 11.5);
    this.camera.lookAt(this.camTarget.x, 0.25, this.camTarget.z);
  }
}
