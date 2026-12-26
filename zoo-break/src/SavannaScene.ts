import Phaser from 'phaser';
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
  isPointInTallGrass,
  isWalkable,
  normalizeAngleDiff,
} from './layout';
import { ISO_Y, WORLD_PX_H, WORLD_PX_W, registerSavannaTextures, wx, wz } from './textures';
import type { GameUI, QualityMode } from './ui';

interface GrassTuft {
  sprite: Phaser.GameObjects.Image;
  x: number;
  z: number;
  phase: number;
  rustle: number;
}

type KeeperMode = 'patrol' | 'chase' | 'cooldown';

const MAX_CAGES = 3;
const TAPS_TO_BREAK_FREE = 4;

export class SavannaScene extends Phaser.Scene {
  private ui: GameUI;
  private quality: QualityMode = 'auto';
  private isEco = false;

  private playerSprite!: Phaser.GameObjects.Image;
  private playerShadow!: Phaser.GameObjects.Ellipse;
  private cageSprite!: Phaser.GameObjects.Image;
  private playerX = SPAWN.x;
  private playerZ = SPAWN.z;
  private playerFace = 1;
  private playerHidden = false;
  private hiddenTime = 0;

  private cagesUsed = 0;
  private caged = false;
  private breakFreeTaps = 0;
  private cageShake = 0;
  private invulnTimer = 0;

  private keeperSprite!: Phaser.GameObjects.Image;
  private keeperShadow!: Phaser.GameObjects.Ellipse;
  private keeperVision!: Phaser.GameObjects.Image;
  private alertBadge!: Phaser.GameObjects.Image;
  private keeperX = KEEPER_ROUTE[0].x;
  private keeperZ = KEEPER_ROUTE[0].z;
  private keeperAngle = Math.PI;
  private keeperRouteIdx = 1;
  private keeperMode: KeeperMode = 'patrol';
  private loseSightTimer = 0;
  private keeperCooldown = 0;

  private keySprite!: Phaser.GameObjects.Image;
  private keyCollected = false;
  private gateOpen = false;
  private gateLeafTop!: Phaser.GameObjects.Image;
  private gateLeafBot!: Phaser.GameObjects.Image;
  private gateOpenProg = 0;

  private tufts: GrassTuft[] = [];
  private rippleGfx!: Phaser.GameObjects.Graphics;
  private sunBeamSprite!: Phaser.GameObjects.Image;
  private leafEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private sparkleEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private dustEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;

  private elapsed = 0;
  private finished = false;
  private stepTimer = 0;
  private baseZoom = 1;

  constructor(ui: GameUI) {
    super({ key: 'SavannaScene' });
    this.ui = ui;
  }

  setQuality(mode: QualityMode): void {
    this.quality = mode;
    const isMobile = window.matchMedia('(pointer: coarse)').matches;
    this.isEco = mode === 'eco' || (mode === 'auto' && isMobile);
    if (this.sunBeamSprite) this.sunBeamSprite.setVisible(!this.isEco);
    if (this.dustEmitter) this.dustEmitter.emitting = !this.isEco;
  }

  handleBreakFreeTap(): void {
    if (!this.caged || this.finished) return;
    this.breakFreeTaps += 1;
    this.cageShake = 1.0;
    this.ui.setBreakFree(true, this.breakFreeTaps / TAPS_TO_BREAK_FREE);
    this.cameras.main.shake(70, 0.004);

    if (this.breakFreeTaps >= TAPS_TO_BREAK_FREE) {
      this.caged = false;
      this.breakFreeTaps = 0;
      this.invulnTimer = 2.6;
      this.cageSprite.setVisible(false);
      this.ui.setBreakFree(false, 0);
      this.sparkleEmitter.explode(14, wx(this.playerX), wz(this.playerZ) - 24);
    }
  }

  preload(): void {
    registerSavannaTextures(this);
    // Load real hand-painted illustrated transparent PNG sprites matching cover.jpg!
    this.load.image('monkey', './assets/monkey.png');
    this.load.image('keeper', './assets/keeper.png');
    this.load.image('kiosk', './assets/kiosk.png');
    this.load.image('acacia-tree', './assets/tree.png');
  }

  create(): void {
    this.setQuality(this.quality);

    // 1. Ground plane (seamless meadow + unified masked cobblestones + pond + organic grass soil)
    const ground = this.add.image(0, 0, 'ground-map').setOrigin(0, 0);
    ground.setDepth(-100);

    // Animated water ripple overlay
    this.rippleGfx = this.add.graphics().setDepth(-50);

    // Subtle daytime awareness wedge (reusable sprite, no per-frame Graphics clear!)
    this.keeperVision = this.add.image(wx(this.keeperX), wz(this.keeperZ), 'awareness-arc');
    this.keeperVision.setDepth(-20);
    this.keeperVision.setScale(1.05, 1.05 * ISO_Y);
    this.keeperVision.setTint(0xfff5d6);
    this.keeperVision.setAlpha(0.65);

    // 2. Wooden two-rail fence lines
    const fenceGfx = this.add.graphics().setDepth(-5);
    FENCES.forEach((run) => {
      for (let i = 0; i < run.points.length - 1; i++) {
        const a = run.points[i];
        const b = run.points[i + 1];
        const ax = wx(a.x);
        const ay = wz(a.z);
        const bx = wx(b.x);
        const by = wz(b.z);
        fenceGfx.lineStyle(8.5, 0x382516, 1);
        fenceGfx.lineBetween(ax, ay - 14, bx, by - 14);
        fenceGfx.lineBetween(ax, ay - 28, bx, by - 28);
        fenceGfx.lineStyle(5, 0x9c6b3d, 1);
        fenceGfx.lineBetween(ax, ay - 14, bx, by - 14);
        fenceGfx.lineBetween(ax, ay - 28, bx, by - 28);
      }
      run.points.forEach((pt) => {
        const post = this.add.image(wx(pt.x), wz(pt.z), 'fence-post').setOrigin(0.5, 0.9);
        post.setDepth(wz(pt.z) + 1);
      });
    });

    // 3. Pond shoreline boulders
    POND.rocks.forEach((r) => {
      const b = this.add.image(wx(r.x), wz(r.z), 'boulder').setOrigin(0.5, 0.65);
      b.setScale(r.r * 2.15);
      b.setDepth(wz(r.z));
    });

    // 4. Brick exit wall + ornate wrought-iron double gates
    const wallX = wx(GATE_POS.x);
    const wallGfx = this.add.graphics().setDepth(wz(GATE_POS.z) - 8);
    wallGfx.fillStyle(0xb66748, 1);
    wallGfx.lineStyle(3, 0x3f2818, 1);
    wallGfx.fillRect(wallX - 18, wz(-5.0) - 96, 36, wz(-1.2) - wz(-5.0) + 96);
    wallGfx.strokeRect(wallX - 18, wz(-5.0) - 96, 36, wz(-1.2) - wz(-5.0) + 96);
    const lowerTop = wz(0.8);
    wallGfx.fillRect(wallX - 18, lowerTop - 92, 36, wz(4.9) - lowerTop + 92);
    wallGfx.strokeRect(wallX - 18, lowerTop - 92, 36, wz(4.9) - lowerTop + 92);
    wallGfx.fillStyle(0xd8ccb0, 1);
    wallGfx.fillRect(wallX - 21, wz(-5.0) - 102, 42, wz(-1.2) - wz(-5.0) + 16);
    wallGfx.fillRect(wallX - 21, lowerTop - 98, 42, wz(4.9) - lowerTop + 14);

    const pTop = this.add.image(wallX, wz(-1.25), 'brick-pillar').setOrigin(0.5, 0.92);
    pTop.setDepth(wz(-1.25));
    const pBot = this.add.image(wallX, wz(0.85), 'brick-pillar').setOrigin(0.5, 0.92);
    pBot.setDepth(wz(0.85) + 4);

    const archGfx = this.add.graphics().setDepth(wz(0.85) + 6);
    archGfx.lineStyle(5, 0x1f2326, 1);
    archGfx.strokeEllipse(wallX, wz(-0.2) - 96, 44, wz(0.85) - wz(-1.25));

    this.gateLeafTop = this.add.image(wallX, wz(-0.78), 'gate-leaf').setOrigin(0.5, 0.92);
    this.gateLeafTop.setScale(0.75, 0.85);
    this.gateLeafTop.setDepth(wz(-0.78));
    this.gateLeafBot = this.add.image(wallX, wz(0.32), 'gate-leaf').setOrigin(0.5, 0.92);
    this.gateLeafBot.setScale(0.75, 0.85);
    this.gateLeafBot.setDepth(wz(0.32));

    // 5. Illustrated Kiosk (with built-in barrels!), perimeter trees & ferns
    const kioskShadow = this.add.ellipse(wx(KIOSK_POS.x) - 16, wz(KIOSK_POS.z) + 6, 190, 56, 0x1e2812, 0.28);
    kioskShadow.setDepth(-30);
    const kiosk = this.add.image(wx(KIOSK_POS.x) - 10, wz(KIOSK_POS.z) + 14, 'kiosk').setOrigin(0.5, 0.86);
    kiosk.setScale(0.68);
    kiosk.setDepth(wz(KIOSK_POS.z));

    SHRUBS.forEach((s) => {
      const sp = this.add.image(wx(s.x), wz(s.z), s.kind).setOrigin(0.5, 0.8);
      sp.setScale(s.scale * 0.92);
      sp.setDepth(wz(s.z));
    });

    TREES.forEach((t) => {
      const sh = this.add.ellipse(wx(t.x) - 16, wz(t.z) + 4, 155 * t.scale, 56 * t.scale, 0x1c2c12, 0.26);
      sh.setDepth(-28);
      const sp = this.add.image(wx(t.x), wz(t.z) + 6, 'acacia-tree').setOrigin(0.5, 0.92);
      sp.setScale(t.scale * 0.62);
      sp.setDepth(wz(t.z));
    });

    // 6. Varied depth-sorted Tall-Grass tufts (3 natural silhouettes, rare seed plumes!)
    this.tufts = [];
    let seed = 777;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    GRASS_PATCHES.forEach((patch) => {
      patch.lobes.forEach((l) => {
        const count = 10;
        for (let i = 0; i < count; i++) {
          const ang = rnd() * Math.PI * 2;
          const dist = Math.sqrt(rnd()) * 0.88;
          const tx = l.x + Math.cos(ang) * l.rx * dist;
          const tz = l.z + Math.sin(ang) * l.rz * dist;
          const roll = rnd();
          const key = roll < 0.5 ? 'grass-tuft-a' : roll < 0.84 ? 'grass-tuft-b' : 'grass-tuft-c';
          const sc = 0.7 + rnd() * 0.38;
          const sp = this.add.image(wx(tx), wz(tz), key).setOrigin(0.5, 0.94);
          sp.setScale(sc);
          sp.setFlipX(rnd() > 0.5);
          sp.setDepth(wz(tz) + 2);
          this.tufts.push({
            sprite: sp,
            x: tx,
            z: tz,
            phase: rnd() * Math.PI * 2,
            rustle: 0,
          });
        }
      });
    });

    // 7. Collectible Golden Key + sparkles
    this.keySprite = this.add.image(wx(KEY_POS.x), wz(KEY_POS.z) - 20, 'key-gold');
    this.keySprite.setDepth(wz(KEY_POS.z) + 12);
    this.sparkleEmitter = this.add.particles(0, 0, 'sparkle', {
      x: wx(KEY_POS.x),
      y: wz(KEY_POS.z) - 20,
      speed: { min: 14, max: 44 },
      lifespan: 750,
      quantity: 1,
      frequency: 170,
      scale: { start: 0.75, end: 0 },
      alpha: { start: 0.95, end: 0 },
      blendMode: Phaser.BlendModes.ADD,
    });
    this.sparkleEmitter.setDepth(wz(KEY_POS.z) + 14);

    this.leafEmitter = this.add.particles(0, 0, 'leaf-part', {
      speed: { min: 32, max: 80 },
      angle: { min: -140, max: -40 },
      gravityY: 120,
      lifespan: 520,
      scale: { start: 0.85, end: 0.2 },
      alpha: { start: 0.95, end: 0 },
      emitting: false,
    });
    this.leafEmitter.setDepth(9999);

    this.dustEmitter = this.add.particles(0, 0, 'sparkle', {
      x: { min: 0, max: WORLD_PX_W },
      y: { min: 0, max: WORLD_PX_H },
      speedX: { min: -12, max: 6 },
      speedY: { min: 4, max: 14 },
      lifespan: 4200,
      frequency: 180,
      scale: { start: 0.35, end: 0 },
      alpha: { start: 0.36, end: 0 },
      blendMode: Phaser.BlendModes.ADD,
      emitting: !this.isEco,
    });
    this.dustEmitter.setDepth(10000);

    // 8. Illustrated Monkey, Capture Cage & Daytime Zookeeper (with Net!)
    this.playerShadow = this.add.ellipse(wx(this.playerX), wz(this.playerZ), 52, 22, 0x1c2614, 0.34);
    this.playerShadow.setDepth(-15);
    this.playerSprite = this.add.image(wx(this.playerX), wz(this.playerZ), 'monkey').setOrigin(0.5, 0.86);
    this.playerSprite.setScale(0.39);

    this.cageSprite = this.add.image(wx(this.playerX), wz(this.playerZ), 'iron-cage').setOrigin(0.5, 0.88);
    this.cageSprite.setVisible(false);

    this.keeperShadow = this.add.ellipse(wx(this.keeperX), wz(this.keeperZ), 54, 23, 0x1c2614, 0.34);
    this.keeperShadow.setDepth(-15);
    this.keeperSprite = this.add.image(wx(this.keeperX), wz(this.keeperZ), 'keeper').setOrigin(0.45, 0.88);
    this.keeperSprite.setScale(0.42);

    this.alertBadge = this.add.image(wx(this.keeperX), wz(this.keeperZ) - 102, 'alert-badge');
    this.alertBadge.setScale(0.62);
    this.alertBadge.setVisible(false);
    this.alertBadge.setDepth(9800);

    // 9. Reusable golden-hour sunbeam overlay (zero per-frame clear/redraw!)
    this.sunBeamSprite = this.add.image(0, 0, 'sunbeams').setOrigin(0, 0).setScrollFactor(0).setDepth(10500);
    this.sunBeamSprite.setBlendMode(Phaser.BlendModes.ADD);
    this.sunBeamSprite.setVisible(!this.isEco);

    // Responsive camera setup
    this.cameras.main.setBounds(0, 0, WORLD_PX_W, WORLD_PX_H);
    this.updateCameraZoom();
    this.scale.on('resize', this.updateCameraZoom, this);
    this.cameras.main.centerOn(wx(this.playerX), wz(this.playerZ));

    this.ui.setCages(0, MAX_CAGES);
    this.ui.setKeys(0, 1);
    this.ui.setStatus('Exposed', 'default');

    // Autonomous testing & telemetry hook
    (window as unknown as Record<string, unknown>).__ZOO_DEBUG__ = {
      getState: () => ({
        engine: 'phaser',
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

  private updateCameraZoom(): void {
    const w = this.scale.width;
    const h = this.scale.height;
    const isPortrait = h > w;
    const minFit = Math.max(w / WORLD_PX_W, h / WORLD_PX_H);
    if (isPortrait) {
      this.baseZoom = Math.max(minFit, Math.min(1.05, w / 520));
    } else {
      this.baseZoom = Math.max(minFit, Math.min(1.02, Math.min(w / 1200, h / 690)));
    }
    this.cameras.main.setZoom(this.baseZoom);
    if (this.sunBeamSprite) {
      this.sunBeamSprite.setDisplaySize(w, h);
    }
  }

  resetSlice(): void {
    this.playerX = SPAWN.x;
    this.playerZ = SPAWN.z;
    this.playerFace = 1;
    this.playerHidden = false;
    this.hiddenTime = 0;

    this.cagesUsed = 0;
    this.caged = false;
    this.breakFreeTaps = 0;
    this.cageShake = 0;
    this.invulnTimer = 0;
    this.cageSprite.setVisible(false);

    this.keeperX = KEEPER_ROUTE[0].x;
    this.keeperZ = KEEPER_ROUTE[0].z;
    this.keeperAngle = Math.PI;
    this.keeperRouteIdx = 1;
    this.keeperMode = 'patrol';
    this.loseSightTimer = 0;
    this.keeperCooldown = 0;
    this.alertBadge.setVisible(false);

    this.keyCollected = false;
    this.keySprite.setVisible(true);
    this.sparkleEmitter.emitting = true;

    this.gateOpen = false;
    this.gateOpenProg = 0;
    this.finished = false;
    this.elapsed = 0;

    this.ui.setCages(0, MAX_CAGES);
    this.ui.setBreakFree(false, 0);
    this.ui.setKeys(0, 1);
    this.ui.setStatus('Exposed', 'default');
  }

  update(_time: number, deltaMs: number): void {
    const dt = Math.min(0.05, deltaMs / 1000);
    this.ui.tickFps(dt);
    this.elapsed += dt;

    if (!this.finished) {
      this.updatePlayer(dt);
      this.updateKeeper(dt);
      this.checkObjective();
    }

    this.updateGate(dt);
    this.updateGrassAndWater();
    if (!this.isEco) {
      this.sunBeamSprite.setAlpha(0.82 + Math.sin(this.elapsed * 0.7) * 0.14);
    }

    const targetX = wx(this.playerX + this.playerFace * 0.55);
    const targetY = wz(this.playerZ);
    const cam = this.cameras.main;
    cam.scrollX += (targetX - cam.width / 2 - cam.scrollX) * Math.min(1, dt * 6.5);
    cam.scrollY += (targetY - cam.height / 2 - cam.scrollY) * Math.min(1, dt * 6.5);
  }

  private applyCageCapture(): void {
    if (this.finished || this.caged || this.invulnTimer > 0) return;
    this.cagesUsed += 1;
    this.ui.setCages(this.cagesUsed, MAX_CAGES);
    this.cameras.main.shake(170, 0.008);

    if (this.cagesUsed >= MAX_CAGES) {
      this.caged = true;
      this.finished = true;
      this.cageSprite.setPosition(wx(this.playerX), wz(this.playerZ));
      this.cageSprite.setDepth(wz(this.playerZ) + 4);
      this.cageSprite.setVisible(true);
      this.ui.showResult(false, this.elapsed, 'Phaser 3 · Illustrated 2D', this.hiddenTime, this.cagesUsed);
      return;
    }

    // Strikes 1 & 2: drop cage around monkey and let player tap to break free!
    this.caged = true;
    this.breakFreeTaps = 0;
    this.cageShake = 0.6;
    this.keeperMode = 'cooldown';
    this.keeperCooldown = 2.8;
    this.alertBadge.setVisible(false);
    this.cageSprite.setVisible(true);
    this.ui.setBreakFree(true, 0);
  }

  private updatePlayer(dt: number): void {
    if (this.invulnTimer > 0) {
      this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    }

    const input = this.ui.getInput();
    const boost = this.invulnTimer > 1.6 ? 1.25 : 1;
    const speed = (input.sprint ? 3.55 : 2.4) * boost;
    const moving = !this.caged && Math.hypot(input.dx, input.dz) > 0.08;

    if (moving) {
      // Normalized world-space speed on both axes
      const nx = this.playerX + input.dx * speed * dt;
      const nz = this.playerZ + input.dz * speed * dt;
      if (isWalkable(nx, this.playerZ, this.gateOpen)) this.playerX = nx;
      if (isWalkable(this.playerX, nz, this.gateOpen)) this.playerZ = nz;
      if (Math.abs(input.dx) > 0.1) this.playerFace = input.dx > 0 ? 1 : -1;
    }

    const patch = isPointInTallGrass(this.playerX, this.playerZ);
    this.playerHidden = !this.caged && Boolean(patch);
    if (this.playerHidden) this.hiddenTime += dt;

    if (moving && this.playerHidden) {
      this.stepTimer += dt;
      if (this.stepTimer > 0.18) {
        this.stepTimer = 0;
        this.leafEmitter.explode(3, wx(this.playerX), wz(this.playerZ) - 18);
      }
    }

    const hop = moving ? Math.abs(Math.sin(this.elapsed * (input.sprint ? 15 : 10.5))) * 9 : Math.sin(this.elapsed * 3) * 1.2;
    const crouchY = this.playerHidden ? 0.86 : 1;
    this.playerSprite.setPosition(wx(this.playerX), wz(this.playerZ) - hop);
    this.playerSprite.setFlipX(this.playerFace < 0);
    this.playerSprite.setScale(0.39, 0.39 * crouchY);

    const blink = this.invulnTimer > 0 ? (Math.sin(this.elapsed * 24) > 0 ? 0.55 : 1) : 1;
    this.playerSprite.setAlpha((this.playerHidden ? 0.84 : 1) * blink);
    this.playerSprite.setDepth(wz(this.playerZ));
    this.playerShadow.setPosition(wx(this.playerX), wz(this.playerZ));

    if (this.caged) {
      this.cageShake = Math.max(0, this.cageShake - dt * 4.5);
      const jitter = Math.sin(this.elapsed * 55) * this.cageShake * 6;
      this.cageSprite.setPosition(wx(this.playerX) + jitter, wz(this.playerZ));
      this.cageSprite.setDepth(wz(this.playerZ) + 4);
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
    const toPlayerDx = this.playerX - this.keeperX;
    const toPlayerDz = this.playerZ - this.keeperZ;
    const toPlayerDist = Math.hypot(toPlayerDx, toPlayerDz);
    const toPlayerAng = Math.atan2(toPlayerDz, toPlayerDx);
    const angleDiff = Math.abs(normalizeAngleDiff(toPlayerAng, this.keeperAngle));

    const sightRange = this.playerHidden ? 1.25 : 3.25;
    const seesPlayer =
      !this.caged &&
      this.invulnTimer <= 0 &&
      (toPlayerDist < 1.05 || (toPlayerDist < sightRange && angleDiff < 0.72));

    if (this.keeperMode === 'cooldown') {
      this.keeperCooldown -= dt;
      // Step gently away from caged player so break-free feels fair
      if (toPlayerDist < 1.7 && toPlayerDist > 0.01) {
        const bx = this.keeperX - (toPlayerDx / toPlayerDist) * 1.15 * dt;
        const bz = this.keeperZ - (toPlayerDz / toPlayerDist) * 1.15 * dt;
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
          const spd = 1.48;
          this.keeperX += (dx / d) * spd * dt;
          this.keeperZ += (dz / d) * spd * dt;
          const targetAng = Math.atan2(dz, dx);
          this.keeperAngle += normalizeAngleDiff(targetAng, this.keeperAngle) * Math.min(1, dt * 6);
        }
      }
    } else if (this.keeperMode === 'chase') {
      if (seesPlayer) {
        this.loseSightTimer = 1.65;
      } else {
        this.loseSightTimer -= dt;
      }

      if (this.loseSightTimer <= 0 || toPlayerDist > 4.6 || this.invulnTimer > 0) {
        this.keeperMode = 'patrol';
      } else if (toPlayerDist > 0.05) {
        const chaseSpd = 2.15;
        const nx = this.keeperX + (toPlayerDx / toPlayerDist) * chaseSpd * dt;
        const nz = this.keeperZ + (toPlayerDz / toPlayerDist) * chaseSpd * dt;
        if (isWalkable(nx, this.keeperZ, false)) this.keeperX = nx;
        if (isWalkable(this.keeperX, nz, false)) this.keeperZ = nz;
        this.keeperAngle += normalizeAngleDiff(toPlayerAng, this.keeperAngle) * Math.min(1, dt * 9);
      }

      // Close contact -> throw cage!
      if (toPlayerDist < 0.68 && !this.caged && this.invulnTimer <= 0) {
        this.applyCageCapture();
      }
    }

    const walkBob = Math.abs(Math.sin(this.elapsed * (this.keeperMode === 'chase' ? 12 : 8.5))) * 5.5;
    this.keeperSprite.setPosition(wx(this.keeperX), wz(this.keeperZ) - walkBob);
    this.keeperSprite.setFlipX(Math.cos(this.keeperAngle) < 0);
    this.keeperSprite.setDepth(wz(this.keeperZ));
    this.keeperShadow.setPosition(wx(this.keeperX), wz(this.keeperZ));

    // Update reusable daytime awareness arc (subtle white when patrolling, warm red-amber when chasing)
    this.keeperVision.setPosition(wx(this.keeperX), wz(this.keeperZ));
    this.keeperVision.setRotation(this.keeperAngle);
    const isChase = this.keeperMode === 'chase';
    this.keeperVision.setTint(isChase ? 0xff7056 : 0xfff6dc);
    this.keeperVision.setAlpha(this.keeperMode === 'cooldown' ? 0.18 : isChase ? 0.85 : 0.42);

    this.alertBadge.setVisible(isChase);
    if (isChase) {
      this.alertBadge.setPosition(wx(this.keeperX), wz(this.keeperZ) - 104 + Math.sin(this.elapsed * 12) * 3);
    }
  }

  private checkObjective(): void {
    if (!this.keyCollected) {
      this.keySprite.y = wz(KEY_POS.z) - 22 + Math.sin(this.elapsed * 3.4) * 7;
      if (Math.hypot(this.playerX - KEY_POS.x, this.playerZ - KEY_POS.z) < 0.78) {
        this.keyCollected = true;
        this.gateOpen = true;
        this.keySprite.setVisible(false);
        this.sparkleEmitter.emitting = false;
        this.sparkleEmitter.explode(16, wx(KEY_POS.x), wz(KEY_POS.z) - 20);
        this.ui.setKeys(1, 1);
      }
    }

    if (this.gateOpen && this.playerX > FREEDOM_X) {
      this.finished = true;
      this.ui.showResult(true, this.elapsed, 'Phaser 3 · Illustrated 2D', this.hiddenTime, this.cagesUsed);
    }
  }

  private updateGate(dt: number): void {
    const target = this.gateOpen ? 1 : 0;
    this.gateOpenProg += (target - this.gateOpenProg) * Math.min(1, dt * 4.2);
    const scaleX = 0.75 * (1 - this.gateOpenProg * 0.72);
    this.gateLeafTop.setScale(scaleX, 0.85);
    this.gateLeafTop.x = wx(GATE_POS.x) + this.gateOpenProg * 28;
    this.gateLeafBot.setScale(scaleX, 0.85);
    this.gateLeafBot.x = wx(GATE_POS.x) + this.gateOpenProg * 28;
  }

  private updateGrassAndWater(): void {
    this.tufts.forEach((t) => {
      const breeze = Math.sin(this.elapsed * 2.1 + t.phase) * 0.09;
      const d = Math.hypot(this.playerX - t.x, this.playerZ - t.z);
      let push = 0;
      if (d < 0.78) {
        t.rustle = Math.min(1, t.rustle + 0.25);
        push = (t.x >= this.playerX ? 1 : -1) * (1 - d / 0.78) * 0.48;
      } else {
        t.rustle *= 0.9;
      }
      t.sprite.setRotation(breeze + push);
      t.sprite.setAlpha(d < 0.5 && t.z > this.playerZ - 0.1 ? 0.86 : 1);
    });

    this.rippleGfx.clear();
    const px = wx(POND.x);
    const py = wz(POND.z);
    this.rippleGfx.lineStyle(2.2, 0xffffff, 0.34);
    const r1 = 18 + ((this.elapsed * 14) % 34);
    this.rippleGfx.strokeEllipse(px - 22, py - 4, r1 * 2, r1 * 1.15);
    this.rippleGfx.lineStyle(1.6, 0xffffff, 0.24);
    const r2 = 12 + ((this.elapsed * 11 + 16) % 28);
    this.rippleGfx.strokeEllipse(px + 28, py + 12, r2 * 2, r2 * 1.15);
  }
}
