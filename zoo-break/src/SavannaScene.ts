import Phaser from 'phaser';
import {
  BARRELS,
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
import { ISO_Y, PX_PER_M, WORLD_PX_H, WORLD_PX_W, registerSavannaTextures, wx, wz } from './textures';
import type { GameUI, QualityMode } from './ui';

interface GrassTuft {
  sprite: Phaser.GameObjects.Image;
  x: number;
  z: number;
  phase: number;
  baseScale: number;
  rustle: number;
}

export class SavannaScene extends Phaser.Scene {
  private ui: GameUI;
  private quality: QualityMode = 'auto';
  private isEco = false;

  private playerSprite!: Phaser.GameObjects.Image;
  private playerShadow!: Phaser.GameObjects.Ellipse;
  private playerX = SPAWN.x;
  private playerZ = SPAWN.z;
  private playerFace = 1;
  private playerHidden = false;
  private hiddenTime = 0;

  private keeperSprite!: Phaser.GameObjects.Image;
  private keeperShadow!: Phaser.GameObjects.Ellipse;
  private keeperCone!: Phaser.GameObjects.Graphics;
  private keeperX = KEEPER_ROUTE[0].x;
  private keeperZ = KEEPER_ROUTE[0].z;
  private keeperAngle = Math.PI;
  private keeperRouteIdx = 1;
  private keeperAlert = false;

  private keySprite!: Phaser.GameObjects.Image;
  private keyCollected = false;
  private gateOpen = false;
  private gateLeafTop!: Phaser.GameObjects.Image;
  private gateLeafBot!: Phaser.GameObjects.Image;
  private gateOpenProg = 0;

  private tufts: GrassTuft[] = [];
  private rippleGfx!: Phaser.GameObjects.Graphics;
  private sunBeamGfx!: Phaser.GameObjects.Graphics;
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
    if (this.sunBeamGfx) this.sunBeamGfx.setVisible(!this.isEco);
    if (this.dustEmitter) this.dustEmitter.emitting = !this.isEco;
  }

  preload(): void {
    registerSavannaTextures(this);
  }

  create(): void {
    this.setQuality(this.quality);

    // 1. Ground plane (seamless meadow + hand-painted curved cobblestones + pond + organic grass soil)
    const ground = this.add.image(0, 0, 'ground-map').setOrigin(0, 0);
    ground.setDepth(-100);

    // Animated water ripple overlay
    this.rippleGfx = this.add.graphics().setDepth(-50);

    // Keeper sight cone drawn on the ground plane beneath actors
    this.keeperCone = this.add.graphics().setDepth(-20);

    // 2. Wooden two-rail fence lines (rail graphics + depth-sorted posts)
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
    const wallGfx = this.add.graphics().setDepth(wz(-2.5));
    wallGfx.fillStyle(0xb66748, 1);
    wallGfx.lineStyle(3, 0x3f2818, 1);
    // Upper brick wing
    wallGfx.fillRect(wallX - 18, wz(-5.0) - 96, 36, wz(-1.2) - wz(-5.0) + 96);
    wallGfx.strokeRect(wallX - 18, wz(-5.0) - 96, 36, wz(-1.2) - wz(-5.0) + 96);
    // Lower brick wing
    const lowerTop = wz(0.8);
    wallGfx.fillRect(wallX - 18, lowerTop - 92, 36, wz(4.9) - lowerTop + 92);
    wallGfx.strokeRect(wallX - 18, lowerTop - 92, 36, wz(4.9) - lowerTop + 92);
    // Stone caps
    wallGfx.fillStyle(0xd8ccb0, 1);
    wallGfx.fillRect(wallX - 21, wz(-5.0) - 102, 42, wz(-1.2) - wz(-5.0) + 16);
    wallGfx.fillRect(wallX - 21, lowerTop - 98, 42, wz(4.9) - lowerTop + 14);
    wallGfx.setDepth(wz(GATE_POS.z) - 8);

    const pTop = this.add.image(wallX, wz(-1.25), 'brick-pillar').setOrigin(0.5, 0.92);
    pTop.setDepth(wz(-1.25));
    const pBot = this.add.image(wallX, wz(0.85), 'brick-pillar').setOrigin(0.5, 0.92);
    pBot.setDepth(wz(0.85) + 4);

    // Ornate archway curve spanning the two brick pillars
    const archGfx = this.add.graphics().setDepth(wz(0.85) + 6);
    archGfx.lineStyle(5, 0x1f2326, 1);
    archGfx.strokeEllipse(wallX, wz(-0.2) - 96, 44, wz(0.85) - wz(-1.25));

    this.gateLeafTop = this.add.image(wallX, wz(-0.78), 'gate-leaf').setOrigin(0.5, 0.92);
    this.gateLeafTop.setScale(0.75, 0.85);
    this.gateLeafTop.setDepth(wz(-0.78));
    this.gateLeafBot = this.add.image(wallX, wz(0.32), 'gate-leaf').setOrigin(0.5, 0.92);
    this.gateLeafBot.setScale(0.75, 0.85);
    this.gateLeafBot.setDepth(wz(0.32));

    // 5. Kiosk, barrels, perimeter acacia trees & ferns
    const kiosk = this.add.image(wx(KIOSK_POS.x), wz(KIOSK_POS.z), 'kiosk').setOrigin(0.5, 0.86);
    kiosk.setScale(0.95);
    kiosk.setDepth(wz(KIOSK_POS.z));

    BARRELS.forEach((b) => {
      const sp = this.add.image(wx(b.x), wz(b.z), 'barrel').setOrigin(0.5, 0.85);
      sp.setScale(0.86);
      sp.setDepth(wz(b.z));
    });

    SHRUBS.forEach((s) => {
      const sp = this.add.image(wx(s.x), wz(s.z), s.kind).setOrigin(0.5, 0.8);
      sp.setScale(s.scale * 0.95);
      sp.setDepth(wz(s.z));
    });

    TREES.forEach((t) => {
      const sp = this.add.image(wx(t.x), wz(t.z), 'acacia-tree').setOrigin(0.5, 0.88);
      sp.setScale(t.scale * 0.92);
      sp.setDepth(wz(t.z));
    });

    // 6. Organic depth-sorted Tall-Grass blades (monkey walks right BETWEEN back & front blades!)
    this.tufts = [];
    let seed = 777;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    GRASS_PATCHES.forEach((patch) => {
      patch.lobes.forEach((l) => {
        const count = 9;
        for (let i = 0; i < count; i++) {
          const ang = rnd() * Math.PI * 2;
          const dist = Math.sqrt(rnd()) * 0.88;
          const tx = l.x + Math.cos(ang) * l.rx * dist;
          const tz = l.z + Math.sin(ang) * l.rz * dist;
          const sc = 0.72 + rnd() * 0.42;
          const sp = this.add.image(wx(tx), wz(tz), 'grass-tuft').setOrigin(0.5, 0.94);
          sp.setScale(sc);
          sp.setDepth(wz(tz) + 2);
          this.tufts.push({
            sprite: sp,
            x: tx,
            z: tz,
            phase: rnd() * Math.PI * 2,
            baseScale: sc,
            rustle: 0,
          });
        }
      });
    });

    // 7. Collectible Golden Key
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

    // Leaf rustle emitter for tall-grass sneaking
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

    // Ambient golden savanna pollen motes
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

    // 8. Characters + contact shadows
    this.playerShadow = this.add.ellipse(wx(this.playerX), wz(this.playerZ), 46, 20, 0x1c2614, 0.34);
    this.playerShadow.setDepth(-15);
    this.playerSprite = this.add.image(wx(this.playerX), wz(this.playerZ), 'monkey').setOrigin(0.5, 0.82);
    this.playerSprite.setScale(0.76);

    this.keeperShadow = this.add.ellipse(wx(this.keeperX), wz(this.keeperZ), 50, 22, 0x1c2614, 0.34);
    this.keeperShadow.setDepth(-15);
    this.keeperSprite = this.add.image(wx(this.keeperX), wz(this.keeperZ), 'keeper').setOrigin(0.5, 0.85);
    this.keeperSprite.setScale(0.78);

    // 9. Additive golden-hour sunbeams drifting from top-right (WebGL atmosphere)
    this.sunBeamGfx = this.add.graphics().setScrollFactor(0).setDepth(10500);
    this.sunBeamGfx.setBlendMode(Phaser.BlendModes.ADD);
    this.sunBeamGfx.setVisible(!this.isEco);

    // Responsive camera setup (tightly clamped so no dark margin ever shows)
    this.cameras.main.setBounds(0, 0, WORLD_PX_W, WORLD_PX_H);
    this.updateCameraZoom();
    this.scale.on('resize', this.updateCameraZoom, this);
    this.cameras.main.centerOn(wx(this.playerX), wz(this.playerZ));

    this.ui.setKeys(0, 1);
    this.ui.setStatus('Exposed', 'default');
  }

  private updateCameraZoom(): void {
    const w = this.scale.width;
    const h = this.scale.height;
    const isPortrait = h > w;
    // Ensure viewport never zooms out past the ground map edges
    const minFit = Math.max(w / WORLD_PX_W, h / WORLD_PX_H);
    if (isPortrait) {
      this.baseZoom = Math.max(minFit, Math.min(1.05, w / 520));
    } else {
      this.baseZoom = Math.max(minFit, Math.min(1.02, Math.min(w / 1200, h / 690)));
    }
    this.cameras.main.setZoom(this.baseZoom);
  }

  resetSlice(): void {
    this.playerX = SPAWN.x;
    this.playerZ = SPAWN.z;
    this.playerFace = 1;
    this.playerHidden = false;
    this.hiddenTime = 0;

    this.keeperX = KEEPER_ROUTE[0].x;
    this.keeperZ = KEEPER_ROUTE[0].z;
    this.keeperAngle = Math.PI;
    this.keeperRouteIdx = 1;
    this.keeperAlert = false;

    this.keyCollected = false;
    this.keySprite.setVisible(true);
    this.sparkleEmitter.emitting = true;

    this.gateOpen = false;
    this.gateOpenProg = 0;
    this.finished = false;
    this.elapsed = 0;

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
    this.drawSunBeams();

    // Smooth camera follow centered slightly ahead of facing direction
    const targetX = wx(this.playerX + this.playerFace * 0.65);
    const targetY = wz(this.playerZ);
    const cam = this.cameras.main;
    cam.scrollX += (targetX - cam.width / 2 - cam.scrollX) * Math.min(1, dt * 6.5);
    cam.scrollY += (targetY - cam.height / 2 - cam.scrollY) * Math.min(1, dt * 6.5);
  }

  private updatePlayer(dt: number): void {
    const input = this.ui.getInput();
    const speed = input.sprint ? 3.55 : 2.35;
    const moving = Math.hypot(input.dx, input.dz) > 0.08;

    if (moving) {
      const nx = this.playerX + input.dx * speed * dt;
      const nz = this.playerZ + (input.dz * speed * dt) / ISO_Y * 0.85;
      if (isWalkable(nx, this.playerZ, this.gateOpen)) this.playerX = nx;
      if (isWalkable(this.playerX, nz, this.gateOpen)) this.playerZ = nz;
      if (Math.abs(input.dx) > 0.1) this.playerFace = input.dx > 0 ? 1 : -1;
    }

    const patch = isPointInTallGrass(this.playerX, this.playerZ);
    this.playerHidden = Boolean(patch);
    if (this.playerHidden) this.hiddenTime += dt;

    // Emit leaf rustles when moving inside tall grass
    if (moving && this.playerHidden) {
      this.stepTimer += dt;
      if (this.stepTimer > 0.18) {
        this.stepTimer = 0;
        this.leafEmitter.explode(3, wx(this.playerX), wz(this.playerZ) - 18);
      }
    }

    // Squash & stretch playful monkey hop
    const hop = moving ? Math.abs(Math.sin(this.elapsed * (input.sprint ? 16 : 11))) * 10 : Math.sin(this.elapsed * 3) * 1.5;
    const crouchY = this.playerHidden ? 0.84 : 1;
    this.playerSprite.setPosition(wx(this.playerX), wz(this.playerZ) - hop);
    this.playerSprite.setFlipX(this.playerFace < 0);
    this.playerSprite.setScale(0.76, 0.76 * crouchY);
    this.playerSprite.setAlpha(this.playerHidden ? 0.82 : 1);
    this.playerSprite.setDepth(wz(this.playerZ));
    this.playerShadow.setPosition(wx(this.playerX), wz(this.playerZ));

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
      const spd = 1.48;
      this.keeperX += (dx / d) * spd * dt;
      this.keeperZ += (dz / d) * spd * dt;
      const targetAng = Math.atan2(dz, dx);
      this.keeperAngle += normalizeAngleDiff(targetAng, this.keeperAngle) * Math.min(1, dt * 6);
    }

    const walkBob = Math.abs(Math.sin(this.elapsed * 8.5)) * 5.5;
    this.keeperSprite.setPosition(wx(this.keeperX), wz(this.keeperZ) - walkBob);
    this.keeperSprite.setFlipX(Math.cos(this.keeperAngle) < 0);
    this.keeperSprite.setDepth(wz(this.keeperZ));
    this.keeperShadow.setPosition(wx(this.keeperX), wz(this.keeperZ));

    // Sight cone check (tall grass cuts keeper vision drastically!)
    const sightRange = this.playerHidden ? 1.15 : 2.95;
    const coneHalf = 0.56;
    const toPlayerDist = Math.hypot(this.playerX - this.keeperX, this.playerZ - this.keeperZ);
    const toPlayerAng = Math.atan2(this.playerZ - this.keeperZ, this.playerX - this.keeperX);
    const angleDiff = Math.abs(normalizeAngleDiff(toPlayerAng, this.keeperAngle));

    const caught = toPlayerDist < 0.62 || (toPlayerDist < sightRange && angleDiff < coneHalf);
    this.keeperAlert = caught;

    // Render soft warm layered ground sight cone projecting from the keeper
    this.keeperCone.clear();
    const kx = wx(this.keeperX);
    const ky = wz(this.keeperZ) - 4;
    const conePx = 2.95 * PX_PER_M;
    const segs = 18;
    const drawCone = (radius: number, color: number, alpha: number, strokeAlpha = 0) => {
      this.keeperCone.fillStyle(color, alpha);
      this.keeperCone.beginPath();
      this.keeperCone.moveTo(kx, ky);
      for (let i = 0; i <= segs; i++) {
        const a = this.keeperAngle - coneHalf + (coneHalf * 2 * i) / segs;
        this.keeperCone.lineTo(kx + Math.cos(a) * radius, ky + Math.sin(a) * radius * ISO_Y);
      }
      this.keeperCone.closePath();
      this.keeperCone.fillPath();
      if (strokeAlpha > 0) {
        this.keeperCone.lineStyle(2, color, strokeAlpha);
        this.keeperCone.strokePath();
      }
    };
    const coneCol = caught ? 0xff5a45 : 0xffdf7a;
    drawCone(conePx, coneCol, caught ? 0.24 : 0.16, caught ? 0.52 : 0.3);
    drawCone(conePx * 0.62, coneCol, caught ? 0.22 : 0.14, 0);

    if (caught) {
      this.finished = true;
      this.cameras.main.shake(180, 0.008);
      this.ui.showResult(false, this.elapsed, 'Phaser 3 · 2D WebGL', this.hiddenTime);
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
      this.ui.showResult(true, this.elapsed, 'Phaser 3 · 2D WebGL', this.hiddenTime);
    }
  }

  private updateGate(dt: number): void {
    const target = this.gateOpen ? 1 : 0;
    this.gateOpenProg += (target - this.gateOpenProg) * Math.min(1, dt * 4.2);
    // Perspective swing Illusion for 2D gate leaves
    const scaleX = 0.75 * (1 - this.gateOpenProg * 0.72);
    this.gateLeafTop.setScale(scaleX, 0.85);
    this.gateLeafTop.x = wx(GATE_POS.x) + this.gateOpenProg * 28;
    this.gateLeafBot.setScale(scaleX, 0.85);
    this.gateLeafBot.x = wx(GATE_POS.x) + this.gateOpenProg * 28;
  }

  private updateGrassAndWater(): void {
    // Sway blades gently in savanna breeze, and bend/part them away from the monkey!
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

    // Pond ripple arcs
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

  private drawSunBeams(): void {
    if (this.isEco) return;
    const w = this.scale.width;
    const h = this.scale.height;
    this.sunBeamGfx.clear();
    const drift = Math.sin(this.elapsed * 0.4) * 26;
    const beams = [
      [w * 0.72 + drift, 0.055, 160],
      [w * 0.92 - drift * 0.5, 0.045, 220],
    ];
    beams.forEach(([x, alpha, bw]) => {
      this.sunBeamGfx.fillStyle(0xffe9a3, alpha);
      this.sunBeamGfx.beginPath();
      this.sunBeamGfx.moveTo(x, -20);
      this.sunBeamGfx.lineTo(x + bw, -20);
      this.sunBeamGfx.lineTo(x - 240 + bw, h + 20);
      this.sunBeamGfx.lineTo(x - 320, h + 20);
      this.sunBeamGfx.closePath();
      this.sunBeamGfx.fillPath();
    });
  }
}
