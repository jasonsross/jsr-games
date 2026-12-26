import Phaser from 'phaser';
import {
  BARRELS,
  FENCES,
  GATE_POS,
  GRASS_PATCHES,
  KIOSK_POS,
  PATHS,
  POND,
  WORLD,
  quadPoint,
} from './layout';

// Shared projection scale: world (x, z) -> screen canvas pixels
export const PX_PER_M = 84;
export const ISO_Y = 0.68;

export function wx(x: number): number {
  return (x + WORLD.halfW) * PX_PER_M;
}

export function wz(z: number): number {
  return (z + WORLD.halfD) * PX_PER_M * ISO_Y;
}

export const WORLD_PX_W = Math.round(WORLD.width * PX_PER_M);
export const WORLD_PX_H = Math.round(WORLD.depth * PX_PER_M * ISO_Y);

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function strokeInk(ctx: CanvasRenderingContext2D, color = '#3c2e1f', lw = 2.6): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
}

export function registerSavannaTextures(scene: Phaser.Scene): void {
  buildGroundMap(scene);
  buildMonkeyTexture(scene);
  buildKeeperTexture(scene);
  buildTreeTexture(scene);
  buildKioskTexture(scene);
  buildBarrelTexture(scene);
  buildShrubTextures(scene);
  buildGrassTuftTexture(scene);
  buildKeyTexture(scene);
  buildBrickPillarTexture(scene);
  buildGateLeafTexture(scene);
  buildParticleTextures(scene);
  buildBoulderTexture(scene);
  buildFencePostTexture(scene);
}

function buildGroundMap(scene: Phaser.Scene): void {
  const [can, ctx] = makeCanvas(WORLD_PX_W, WORLD_PX_H);
  const rand = seeded(4207);

  // 1. Warm painterly golden-hour savanna meadow (seamless non-tiled wash!)
  const bg = ctx.createLinearGradient(0, WORLD_PX_H, WORLD_PX_W, 0);
  bg.addColorStop(0, '#6a8d3c');
  bg.addColorStop(0.5, '#82a346');
  bg.addColorStop(1, '#a7ba55');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, WORLD_PX_W, WORLD_PX_H);

  // Soft watercolor light/shade patches
  for (let i = 0; i < 190; i++) {
    const px = rand() * WORLD_PX_W;
    const py = rand() * WORLD_PX_H;
    const rx = 38 + rand() * 88;
    const ry = rx * (0.45 + rand() * 0.3);
    const warm = rand() > 0.45;
    const g = ctx.createRadialGradient(px, py, 2, px, py, rx);
    g.addColorStop(0, warm ? 'rgba(218, 212, 110, 0.16)' : 'rgba(54, 86, 36, 0.16)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.translate(px, py);
    ctx.scale(1, ry / rx);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Painted grass strokes across the meadow
  ctx.lineCap = 'round';
  for (let i = 0; i < 950; i++) {
    const px = rand() * WORLD_PX_W;
    const py = rand() * WORLD_PX_H;
    const h = 5 + rand() * 8;
    const lean = (rand() - 0.5) * 6;
    ctx.strokeStyle = rand() > 0.48 ? 'rgba(182, 206, 86, 0.35)' : 'rgba(58, 92, 34, 0.32)';
    ctx.lineWidth = 1.6 + rand() * 1.1;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.quadraticCurveTo(px + lean * 0.5, py - h * 0.6, px + lean, py - h);
    ctx.stroke();
  }

  // Soft dirt apron under the keeper kiosk & barrels
  ctx.save();
  ctx.translate(wx(KIOSK_POS.x - 0.4), wz(KIOSK_POS.z + 0.5));
  ctx.scale(1, 0.62);
  const kg = ctx.createRadialGradient(0, 0, 12, 0, 0, 175);
  kg.addColorStop(0, 'rgba(176, 134, 82, 0.72)');
  kg.addColorStop(0.65, 'rgba(154, 122, 72, 0.36)');
  kg.addColorStop(1, 'rgba(154, 122, 72, 0)');
  ctx.fillStyle = kg;
  ctx.beginPath();
  ctx.arc(0, 0, 175, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 2. Curved cobblestone walkway — outer grass shadow lip, stone curb, sandy mortar, individual warm stones
  const drawPathStroke = (widthAdd: number, color: string, offsetY = 0) => {
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    PATHS.forEach((seg) => {
      ctx.lineWidth = seg.halfWidth * 2 * PX_PER_M + widthAdd;
      ctx.beginPath();
      const p0 = quadPoint(seg, 0);
      ctx.moveTo(wx(p0.x), wz(p0.z) + offsetY);
      for (let i = 1; i <= 24; i++) {
        const pt = quadPoint(seg, i / 24);
        ctx.lineTo(wx(pt.x), wz(pt.z) + offsetY);
      }
      ctx.stroke();
    });
  };

  // Scale vertically slightly less cleanly by stroking in iso space:
  ctx.save();
  ctx.scale(1, ISO_Y);
  const drawIsoStroke = (widthAdd: number, color: string, oy = 0) => {
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    PATHS.forEach((seg) => {
      ctx.lineWidth = seg.halfWidth * 2 * PX_PER_M + widthAdd;
      ctx.beginPath();
      ctx.moveTo(wx(seg.a.x), (seg.a.z + WORLD.halfD) * PX_PER_M + oy);
      ctx.quadraticCurveTo(
        wx(seg.ctrl.x),
        (seg.ctrl.z + WORLD.halfD) * PX_PER_M + oy,
        wx(seg.b.x),
        (seg.b.z + WORLD.halfD) * PX_PER_M + oy
      );
      ctx.stroke();
    });
  };

  // Soft soil shadow hugging curb edge
  drawIsoStroke(38, 'rgba(66, 78, 34, 0.34)', 8);
  // Curb drop bevel
  drawIsoStroke(28, '#7c6549', 7);
  // Stone curb lip
  drawIsoStroke(24, '#bfa783', 0);
  // Inner mortar base
  drawIsoStroke(2, '#8b7355', 0);
  // Warm sandy base under cobbles
  drawIsoStroke(-4, '#ceb389', 0);

  // Hand-painted individual curved cobblestones along every path segment!
  const cobbleCols = ['#dfc69c', '#d5b98b', '#ead6af', '#c9ac7f', '#e3cca4'];
  PATHS.forEach((seg, sIdx) => {
    const crand = seeded(9001 + sIdx * 131);
    const steps = 34;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const p = quadPoint(seg, t);
      const p2 = quadPoint(seg, Math.min(1, t + 0.02));
      const ang = Math.atan2(p2.z - p.z, p2.x - p.x);
      const nx = -Math.sin(ang);
      const nz = Math.cos(ang);
      const hw = seg.halfWidth - 0.14;
      const rows = 5;
      for (let r = 0; r < rows; r++) {
        const frac = ((r + (i % 2) * 0.45) / rows - 0.5) * 1.85;
        if (Math.abs(frac) > 1) continue;
        const cx = wx(p.x + nx * hw * frac + (crand() - 0.5) * 0.06);
        const cy = (p.z + nz * hw * frac + WORLD.halfD + (crand() - 0.5) * 0.06) * PX_PER_M;
        const rw = 16 + crand() * 9;
        const rh = 11 + crand() * 7;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(ang + (crand() - 0.5) * 0.18);
        ctx.fillStyle = cobbleCols[Math.floor(crand() * cobbleCols.length)];
        ctx.strokeStyle = 'rgba(92, 68, 42, 0.42)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(-rw / 2, -rh / 2, rw, rh, 4.5);
        ctx.fill();
        ctx.stroke();
        // Top-right warm sunlight rim on each stone
        ctx.fillStyle = 'rgba(255, 246, 218, 0.35)';
        ctx.beginPath();
        ctx.roundRect(-rw / 2 + 2, -rh / 2 + 1.5, rw - 4, rh * 0.36, 3);
        ctx.fill();
        ctx.restore();
      }
    }
  });

  // Soft sunlit wear highlight down the center of the path
  drawIsoStroke(-36, 'rgba(255, 244, 206, 0.14)', 0);
  ctx.restore();

  // Curbside grass tufts breaking up the stone rim (eliminates "painted ribbon" look!)
  for (let i = 0; i < 60; i++) {
    const seg = PATHS[Math.floor(rand() * (PATHS.length - 1))];
    const t = rand();
    const p = quadPoint(seg, t);
    const p2 = quadPoint(seg, Math.min(1, t + 0.03));
    const ang = Math.atan2(p2.z - p.z, p2.x - p.x);
    const side = rand() > 0.5 ? 1 : -1;
    const gx = wx(p.x - Math.sin(ang) * side * (seg.halfWidth + 0.08));
    const gy = wz(p.z + Math.cos(ang) * side * (seg.halfWidth + 0.08));
    ctx.strokeStyle = rand() > 0.4 ? '#4d7e2e' : '#73a33e';
    ctx.lineWidth = 2.1;
    for (let b = -1; b <= 1; b++) {
      ctx.beginPath();
      ctx.moveTo(gx + b * 3, gy + 1);
      ctx.quadraticCurveTo(gx + b * 6, gy - 6, gx + b * 8, gy - 10 - rand() * 5);
      ctx.stroke();
    }
  }

  // Avoid unused helper warning
  void drawPathStroke;

  // 3. Organic feathered soil beds beneath the Tall Grass alcoves (NO harsh oval strokes!)
  GRASS_PATCHES.forEach((patch) => {
    patch.lobes.forEach((l) => {
      const px = wx(l.x);
      const py = wz(l.z);
      const rx = l.rx * PX_PER_M * 1.12;
      const ry = l.rz * PX_PER_M * ISO_Y * 1.12;
      ctx.save();
      ctx.translate(px, py);
      ctx.scale(1, ry / rx);
      const g = ctx.createRadialGradient(0, 0, rx * 0.1, 0, 0, rx);
      g.addColorStop(0, 'rgba(62, 88, 34, 0.72)');
      g.addColorStop(0.68, 'rgba(92, 124, 46, 0.54)');
      g.addColorStop(1, 'rgba(92, 124, 46, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  });

  // 4. Sunken turquoise lily-pad pond base
  const pdx = wx(POND.x);
  const pdy = wz(POND.z);
  const prx = POND.rx * PX_PER_M;
  const pry = POND.rz * PX_PER_M * ISO_Y;

  ctx.save();
  ctx.translate(pdx, pdy);
  ctx.scale(1, pry / prx);
  // Muddy mossy bank
  ctx.fillStyle = '#8b7a58';
  ctx.beginPath();
  ctx.arc(0, 0, prx + 12, 0, Math.PI * 2);
  ctx.fill();
  // Recessed bank bevel wall
  ctx.fillStyle = '#5c4e36';
  ctx.beginPath();
  ctx.arc(0, 0, prx + 3, 0, Math.PI * 2);
  ctx.fill();
  // Turquoise water gradient
  const wg = ctx.createRadialGradient(-prx * 0.18, -prx * 0.12, 14, 0, 8, prx);
  wg.addColorStop(0, '#6ed0c8');
  wg.addColorStop(0.55, '#3b9fa4');
  wg.addColorStop(1, '#266d78');
  ctx.fillStyle = wg;
  ctx.beginPath();
  ctx.arc(0, 7, prx - 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Lily pads & lotus flower
  POND.lilies.forEach((lp) => {
    const lx = wx(lp.x);
    const ly = wz(lp.z);
    const lr = lp.r * PX_PER_M;
    ctx.fillStyle = '#4c9844';
    strokeInk(ctx, '#285a26', 2);
    ctx.beginPath();
    ctx.ellipse(lx, ly, lr, lr * ISO_Y, 0, 0.25, Math.PI * 2 - 0.22);
    ctx.lineTo(lx, ly);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (lp.bloom) {
      ctx.fillStyle = '#f8a5bf';
      ctx.beginPath();
      ctx.arc(lx - 4, ly - 3, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffe582';
      ctx.beginPath();
      ctx.arc(lx - 4, ly - 3, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  // 5. Soft shadow bases under barrels & fence posts so everything grounds into the soil
  BARRELS.forEach((b) => {
    ctx.fillStyle = 'rgba(28, 34, 18, 0.26)';
    ctx.beginPath();
    ctx.ellipse(wx(b.x) - 6, wz(b.z) + 5, 22, 11, 0, 0, Math.PI * 2);
    ctx.fill();
  });

  // Subtle shadow strips along fence lines
  ctx.strokeStyle = 'rgba(30, 38, 18, 0.22)';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  FENCES.forEach((f) => {
    ctx.beginPath();
    f.points.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(wx(pt.x) - 7, wz(pt.z) + 6);
      else ctx.lineTo(wx(pt.x) - 7, wz(pt.z) + 6);
    });
    ctx.stroke();
  });

  // Freedom glow beyond exit archway
  const fg = ctx.createRadialGradient(
    wx(GATE_POS.x + 1.3),
    wz(GATE_POS.z),
    10,
    wx(GATE_POS.x + 1.3),
    wz(GATE_POS.z),
    140
  );
  fg.addColorStop(0, 'rgba(255, 240, 168, 0.42)');
  fg.addColorStop(1, 'rgba(255, 240, 168, 0)');
  ctx.fillStyle = fg;
  ctx.beginPath();
  ctx.arc(wx(GATE_POS.x + 1.3), wz(GATE_POS.z), 140, 0, Math.PI * 2);
  ctx.fill();

  scene.textures.addCanvas('ground-map', can);
}

function buildMonkeyTexture(scene: Phaser.Scene): void {
  const [can, ctx] = makeCanvas(128, 128);
  ctx.translate(64, 96);

  // Curled storybook tail
  ctx.strokeStyle = '#3b2416';
  ctx.lineWidth = 11;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-14, -18);
  ctx.bezierCurveTo(-48, -14, -52, -52, -32, -62);
  ctx.bezierCurveTo(-18, -69, -16, -50, -26, -48);
  ctx.stroke();
  ctx.strokeStyle = '#9c6239';
  ctx.lineWidth = 6.2;
  ctx.stroke();

  // Back leg & arm
  ctx.fillStyle = '#7e4b28';
  strokeInk(ctx, '#3b2416', 2.8);
  ctx.beginPath();
  ctx.ellipse(-10, -4, 9, 12, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Torso
  ctx.fillStyle = '#a4693e';
  ctx.beginPath();
  ctx.ellipse(0, -24, 18, 22, 0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Warm cream belly
  ctx.fillStyle = '#e8c99b';
  ctx.beginPath();
  ctx.ellipse(5, -22, 10, 14, 0.15, 0, Math.PI * 2);
  ctx.fill();

  // Front leg
  ctx.fillStyle = '#a4693e';
  ctx.beginPath();
  ctx.ellipse(11, -5, 9.5, 11.5, 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Ears
  [
    [-19, -58],
    [19, -58],
  ].forEach(([ex, ey]) => {
    ctx.fillStyle = '#a4693e';
    ctx.beginPath();
    ctx.arc(ex, ey, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ecc99c';
    ctx.beginPath();
    ctx.arc(ex, ey, 6.2, 0, Math.PI * 2);
    ctx.fill();
  });

  // Head
  ctx.fillStyle = '#a4693e';
  ctx.beginPath();
  ctx.ellipse(0, -56, 21, 19, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Tuft
  ctx.beginPath();
  ctx.moveTo(-5, -74);
  ctx.quadraticCurveTo(0, -86, 6, -74);
  ctx.fill();
  ctx.stroke();

  // Heart-shaped cream face mask
  ctx.fillStyle = '#f1d5a8';
  ctx.beginPath();
  ctx.ellipse(-6, -56, 9, 10, -0.2, 0, Math.PI * 2);
  ctx.ellipse(6, -56, 9, 10, 0.2, 0, Math.PI * 2);
  ctx.ellipse(0, -48, 13, 9.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Expressive eyes
  [
    [-6, -58],
    [6, -58],
  ].forEach(([ex, ey]) => {
    ctx.fillStyle = '#231710';
    ctx.beginPath();
    ctx.arc(ex, ey, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(ex + 1.2, ey - 1.3, 1.3, 0, Math.PI * 2);
    ctx.fill();
  });
  // Cheerful smile
  ctx.strokeStyle = '#5c331a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, -49, 6.2, 0.2, Math.PI - 0.2);
  ctx.stroke();

  // Cheek highlight
  ctx.fillStyle = 'rgba(255, 240, 210, 0.34)';
  ctx.beginPath();
  ctx.ellipse(-6, -68, 7, 3.5, -0.4, 0, Math.PI * 2);
  ctx.fill();

  scene.textures.addCanvas('monkey', can);
}

function buildKeeperTexture(scene: Phaser.Scene): void {
  const [can, ctx] = makeCanvas(128, 148);
  ctx.translate(64, 122);
  strokeInk(ctx, '#2b2218', 2.8);

  // Boots & legs
  ctx.fillStyle = '#4e3b28';
  ctx.beginPath();
  ctx.roundRect(-13, -18, 11, 20, 4);
  ctx.roundRect(2, -18, 11, 20, 4);
  ctx.fill();
  ctx.stroke();

  // Khaki trousers
  ctx.fillStyle = '#7e6c4b';
  ctx.beginPath();
  ctx.roundRect(-14, -36, 12, 22, 4);
  ctx.roundRect(2, -36, 12, 22, 4);
  ctx.fill();
  ctx.stroke();

  // Khaki safari shirt
  ctx.fillStyle = '#b99d6b';
  ctx.beginPath();
  ctx.roundRect(-17, -68, 34, 38, 10);
  ctx.fill();
  ctx.stroke();
  // Leather belt
  ctx.fillStyle = '#5a3d24';
  ctx.fillRect(-16, -42, 32, 6);
  ctx.fillStyle = '#eab64d';
  ctx.fillRect(-4, -42.5, 8, 7);

  // Arm holding flashlight
  ctx.fillStyle = '#b99d6b';
  ctx.beginPath();
  ctx.roundRect(12, -62, 20, 10, 5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#383d40';
  ctx.beginPath();
  ctx.roundRect(27, -61, 14, 8, 2.5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fff3b8';
  ctx.fillRect(39, -60, 4, 6);

  // Head
  ctx.fillStyle = '#f1c9a0';
  ctx.beginPath();
  ctx.arc(0, -82, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Eyes & smile
  ctx.fillStyle = '#251a12';
  ctx.beginPath();
  ctx.arc(-5, -82, 2.3, 0, Math.PI * 2);
  ctx.arc(5, -82, 2.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#6c422a';
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  ctx.arc(0, -76, 4.5, 0.25, Math.PI - 0.25);
  ctx.stroke();

  // Pith safari helmet
  strokeInk(ctx, '#2b2218', 2.8);
  ctx.fillStyle = '#d8be89';
  ctx.beginPath();
  ctx.ellipse(0, -92, 25, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -93, 17, Math.PI, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#7c5d36';
  ctx.fillRect(-16.5, -96, 33, 5);

  scene.textures.addCanvas('keeper', can);
}

function buildTreeTexture(scene: Phaser.Scene): void {
  const [can, ctx] = makeCanvas(240, 260);
  ctx.translate(120, 224);

  // Ground dappled shadow
  ctx.fillStyle = 'rgba(30, 44, 18, 0.26)';
  ctx.beginPath();
  ctx.ellipse(-18, 4, 72, 28, -0.08, 0, Math.PI * 2);
  ctx.fill();

  // Flared storybook trunk with roots
  strokeInk(ctx, '#382516', 3.2);
  ctx.fillStyle = '#7e5332';
  ctx.beginPath();
  ctx.moveTo(-26, 4);
  ctx.quadraticCurveTo(-15, -18, -14, -108);
  ctx.lineTo(14, -108);
  ctx.quadraticCurveTo(15, -18, 28, 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Sunlit bark highlight
  ctx.fillStyle = 'rgba(220, 172, 114, 0.35)';
  ctx.beginPath();
  ctx.roundRect(2, -102, 7, 94, 3);
  ctx.fill();

  // Lush layered canopy puffs (darker back, vibrant mid, warm sunlit top)
  const puffs = [
    [-46, -124, 42, '#2f5e27'],
    [48, -122, 42, '#35662b'],
    [0, -142, 54, '#3c712d'],
    [-54, -142, 34, '#4e8834'],
    [54, -142, 36, '#589438'],
    [-16, -166, 44, '#5e9b39'],
    [26, -164, 42, '#73af42'],
    [4, -186, 36, '#8fc44d'],
  ] as const;

  puffs.forEach(([px, py, r, col]) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  });

  // Warm upper-right sun rim speckles
  ctx.fillStyle = 'rgba(235, 248, 152, 0.34)';
  [
    [18, -196, 18],
    [46, -166, 15],
    [-8, -178, 12],
  ].forEach(([px, py, r]) => {
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  });

  scene.textures.addCanvas('acacia-tree', can);
}

function buildKioskTexture(scene: Phaser.Scene): void {
  const [can, ctx] = makeCanvas(220, 210);
  ctx.translate(110, 180);
  strokeInk(ctx, '#382516', 2.8);

  // Soft cast shadow
  ctx.fillStyle = 'rgba(26, 34, 16, 0.28)';
  ctx.beginPath();
  ctx.ellipse(-10, 6, 86, 26, 0, 0, Math.PI * 2);
  ctx.fill();

  // Back interior dark
  ctx.fillStyle = '#4e3521';
  ctx.fillRect(-58, -104, 116, 80);

  // Wooden counter body
  ctx.fillStyle = '#9c6b3d';
  ctx.beginPath();
  ctx.roundRect(-64, -46, 128, 48, 4);
  ctx.fill();
  ctx.stroke();

  // Vertical planks
  ctx.strokeStyle = 'rgba(54, 34, 18, 0.45)';
  ctx.lineWidth = 2;
  for (let x = -44; x <= 44; x += 22) {
    ctx.beginPath();
    ctx.moveTo(x, -44);
    ctx.lineTo(x, 0);
    ctx.stroke();
  }

  // Counter ledge
  strokeInk(ctx, '#382516', 2.8);
  ctx.fillStyle = '#c4925a';
  ctx.beginPath();
  ctx.roundRect(-70, -54, 140, 11, 3);
  ctx.fill();
  ctx.stroke();

  // Support posts
  ctx.fillStyle = '#7e522d';
  ctx.fillRect(-62, -108, 11, 56);
  ctx.strokeRect(-62, -108, 11, 56);
  ctx.fillRect(51, -108, 11, 56);
  ctx.strokeRect(51, -108, 11, 56);

  // Cute props on counter (watering pot + flower pot)
  ctx.fillStyle = '#d4d8da';
  ctx.beginPath();
  ctx.roundRect(-36, -70, 20, 16, 3);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#c86a42';
  ctx.beginPath();
  ctx.moveTo(24, -54);
  ctx.lineTo(20, -68);
  ctx.lineTo(38, -68);
  ctx.lineTo(34, -54);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#53943c';
  ctx.beginPath();
  ctx.arc(29, -74, 8, 0, Math.PI * 2);
  ctx.fill();

  // Thatch roof slope
  ctx.fillStyle = '#d8ae58';
  ctx.beginPath();
  ctx.moveTo(-88, -102);
  ctx.lineTo(-54, -158);
  ctx.lineTo(54, -158);
  ctx.lineTo(88, -102);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Straw ribbing highlights
  ctx.strokeStyle = 'rgba(138, 92, 26, 0.45)';
  ctx.lineWidth = 2.2;
  for (let x = -72; x <= 72; x += 12) {
    ctx.beginPath();
    ctx.moveTo(x * 0.62, -156);
    ctx.lineTo(x, -103);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255, 240, 184, 0.4)';
  ctx.lineWidth = 2;
  for (let x = -66; x <= 66; x += 12) {
    ctx.beginPath();
    ctx.moveTo(x * 0.62, -154);
    ctx.lineTo(x, -106);
    ctx.stroke();
  }

  scene.textures.addCanvas('kiosk', can);
}

function buildBarrelTexture(scene: Phaser.Scene): void {
  const [can, ctx] = makeCanvas(64, 72);
  ctx.translate(32, 60);
  strokeInk(ctx, '#382516', 2.6);
  ctx.fillStyle = '#8e5e34';
  ctx.beginPath();
  ctx.roundRect(-18, -42, 36, 44, 12);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#3d3e3f';
  ctx.fillRect(-18, -32, 36, 5);
  ctx.fillRect(-18, -14, 36, 5);
  ctx.fillStyle = '#b48250';
  ctx.beginPath();
  ctx.ellipse(0, -40, 15, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  scene.textures.addCanvas('barrel', can);
}

function buildShrubTextures(scene: Phaser.Scene): void {
  // Fern clump
  const [fc, fctx] = makeCanvas(96, 72);
  fctx.translate(48, 56);
  const fronds = [-1.15, -0.72, -0.25, 0.25, 0.72, 1.15];
  fronds.forEach((a, i) => {
    fctx.save();
    fctx.rotate(a);
    fctx.fillStyle = i % 2 === 0 ? '#3e7830' : '#589b3b';
    strokeInk(fctx, '#24471c', 1.8);
    fctx.beginPath();
    fctx.moveTo(0, 0);
    fctx.quadraticCurveTo(-10, -24, 0, -42);
    fctx.quadraticCurveTo(10, -24, 0, 0);
    fctx.fill();
    fctx.stroke();
    fctx.restore();
  });
  scene.textures.addCanvas('fern', fc);

  // Leafy bush
  const [bc, bctx] = makeCanvas(96, 76);
  bctx.translate(48, 58);
  [
    [-20, -14, 18, '#386d2a'],
    [20, -14, 18, '#3d742e'],
    [0, -24, 22, '#539137'],
    [-12, -26, 14, '#70ad42'],
  ].forEach(([x, y, r, col]) => {
    bctx.fillStyle = col as string;
    bctx.beginPath();
    bctx.arc(x as number, y as number, r as number, 0, Math.PI * 2);
    bctx.fill();
  });
  scene.textures.addCanvas('bush', bc);

  // Wildflower bed
  const [flc, flctx] = makeCanvas(86, 68);
  flctx.translate(43, 52);
  [
    [-16, -12, 14, '#3e752d'],
    [14, -10, 14, '#4e8a35'],
    [0, -18, 16, '#5c9d3b'],
  ].forEach(([x, y, r, col]) => {
    flctx.fillStyle = col as string;
    flctx.beginPath();
    flctx.arc(x as number, y as number, r as number, 0, Math.PI * 2);
    flctx.fill();
  });
  const blooms = [
    [-12, -22, '#f9a8bf'],
    [2, -28, '#ffe680'],
    [14, -18, '#ffffff'],
    [-2, -16, '#ff9c6e'],
  ] as const;
  blooms.forEach(([x, y, c]) => {
    flctx.fillStyle = c;
    flctx.beginPath();
    flctx.arc(x, y, 4.5, 0, Math.PI * 2);
    flctx.fill();
  });
  scene.textures.addCanvas('flowers', flc);
}

function buildGrassTuftTexture(scene: Phaser.Scene): void {
  const [can, ctx] = makeCanvas(68, 72);
  ctx.translate(34, 66);
  const blades = [
    [-18, -32, -8, '#4a7f2b'],
    [-10, -46, -2, '#6ba438'],
    [-2, -56, 3, '#97c74e'],
    [6, -48, 8, '#5f9a34'],
    [15, -36, 10, '#4d822c'],
  ] as const;
  ctx.lineCap = 'round';
  blades.forEach(([ox, h, tipX, col]) => {
    ctx.fillStyle = col;
    ctx.strokeStyle = '#2d521a';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(ox - 4.5, 0);
    ctx.quadraticCurveTo(ox + tipX * 0.4 - 2, h * 0.55, ox + tipX, h);
    ctx.quadraticCurveTo(ox + tipX * 0.4 + 3, h * 0.55, ox + 4.5, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  });
  // Golden seed head reed on center blade
  ctx.fillStyle = '#c89b44';
  ctx.beginPath();
  ctx.ellipse(2, -54, 3.6, 8.5, 0.15, 0, Math.PI * 2);
  ctx.fill();
  scene.textures.addCanvas('grass-tuft', can);
}

function buildKeyTexture(scene: Phaser.Scene): void {
  const [can, ctx] = makeCanvas(80, 64);
  ctx.translate(40, 32);
  ctx.rotate(-0.4);
  // Warm glow halo
  const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 30);
  g.addColorStop(0, 'rgba(255, 228, 102, 0.75)');
  g.addColorStop(1, 'rgba(255, 210, 60, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 30, 0, Math.PI * 2);
  ctx.fill();

  strokeInk(ctx, '#6e4208', 2.8);
  ctx.fillStyle = '#ffd54f';
  ctx.beginPath();
  ctx.arc(-13, 0, 10.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#9d6812';
  ctx.beginPath();
  ctx.arc(-13, 0, 4.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffd54f';
  ctx.beginPath();
  ctx.roundRect(-4, -3.6, 28, 7.2, 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillRect(12, 3, 5, 8);
  ctx.strokeRect(12, 3, 5, 8);
  ctx.fillRect(19, 3, 5, 6);
  ctx.strokeRect(19, 3, 5, 6);
  scene.textures.addCanvas('key-gold', can);
}

function buildBrickPillarTexture(scene: Phaser.Scene): void {
  const [can, ctx] = makeCanvas(76, 150);
  ctx.translate(38, 138);
  strokeInk(ctx, '#3f2818', 2.6);
  ctx.fillStyle = '#b86848';
  ctx.beginPath();
  ctx.roundRect(-22, -108, 44, 110, 3);
  ctx.fill();
  ctx.stroke();

  // Brick rows
  ctx.strokeStyle = 'rgba(72, 38, 22, 0.42)';
  ctx.lineWidth = 1.6;
  for (let y = -98; y < -4; y += 14) {
    ctx.beginPath();
    ctx.moveTo(-21, y);
    ctx.lineTo(21, y);
    ctx.stroke();
    const off = (Math.abs(y) / 14) % 2 === 0 ? 0 : 10;
    ctx.beginPath();
    ctx.moveTo(-8 + off, y);
    ctx.lineTo(-8 + off, y + 14);
    ctx.stroke();
  }

  // Ivy cascade over top-left corner
  [
    [-16, -98, 9],
    [-8, -90, 8],
    [-18, -80, 7],
    [14, -96, 7],
  ].forEach(([ix, iy, r]) => {
    ctx.fillStyle = '#4e8a38';
    ctx.beginPath();
    ctx.arc(ix, iy, r, 0, Math.PI * 2);
    ctx.fill();
  });

  // Stone cap + ball finial
  strokeInk(ctx, '#46392a', 2.4);
  ctx.fillStyle = '#d8ccb0';
  ctx.beginPath();
  ctx.roundRect(-27, -116, 54, 12, 3);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#e6dac0';
  ctx.beginPath();
  ctx.arc(0, -126, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  scene.textures.addCanvas('brick-pillar', can);
}

function buildGateLeafTexture(scene: Phaser.Scene): void {
  const [can, ctx] = makeCanvas(64, 118);
  ctx.translate(32, 108);
  ctx.strokeStyle = '#1f2326';
  ctx.lineWidth = 4.2;
  ctx.beginPath();
  ctx.roundRect(-24, -94, 48, 92, 4);
  ctx.stroke();
  ctx.lineWidth = 2.6;
  for (let x = -12; x <= 12; x += 12) {
    ctx.beginPath();
    ctx.moveTo(x, -94);
    ctx.lineTo(x, -2);
    ctx.stroke();
  }
  // Ornate scrollwork rings
  ctx.lineWidth = 2;
  [-70, -48, -26].forEach((y) => {
    ctx.beginPath();
    ctx.arc(0, y, 8, 0, Math.PI * 2);
    ctx.stroke();
  });
  ctx.fillStyle = '#d2aa4b';
  ctx.beginPath();
  ctx.arc(14, -48, 3.6, 0, Math.PI * 2);
  ctx.fill();
  scene.textures.addCanvas('gate-leaf', can);
}

function buildBoulderTexture(scene: Phaser.Scene): void {
  const [can, ctx] = makeCanvas(68, 48);
  ctx.translate(34, 34);
  strokeInk(ctx, '#474238', 2.2);
  ctx.fillStyle = '#978e7c';
  ctx.beginPath();
  ctx.ellipse(0, 0, 26, 16, -0.06, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 248, 224, 0.36)';
  ctx.beginPath();
  ctx.ellipse(6, -5, 13, 6.5, -0.1, 0, Math.PI * 2);
  ctx.fill();
  scene.textures.addCanvas('boulder', can);
}

function buildFencePostTexture(scene: Phaser.Scene): void {
  const [can, ctx] = makeCanvas(28, 56);
  ctx.translate(14, 50);
  strokeInk(ctx, '#382516', 2.2);
  ctx.fillStyle = '#8b5c34';
  ctx.beginPath();
  ctx.roundRect(-6, -42, 12, 44, 3);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#b48250';
  ctx.beginPath();
  ctx.ellipse(0, -41, 6, 3, 0, 0, Math.PI * 2);
  ctx.fill();
  scene.textures.addCanvas('fence-post', can);
}

function buildParticleTextures(scene: Phaser.Scene): void {
  const [sc, sctx] = makeCanvas(24, 24);
  const g = sctx.createRadialGradient(12, 12, 1, 12, 12, 11);
  g.addColorStop(0, 'rgba(255, 250, 200, 1)');
  g.addColorStop(0.5, 'rgba(255, 224, 110, 0.7)');
  g.addColorStop(1, 'rgba(255, 224, 110, 0)');
  sctx.fillStyle = g;
  sctx.fillRect(0, 0, 24, 24);
  scene.textures.addCanvas('sparkle', sc);

  const [lc, lctx] = makeCanvas(20, 14);
  lctx.fillStyle = '#8cc94e';
  lctx.beginPath();
  lctx.ellipse(10, 7, 8, 4.2, -0.3, 0, Math.PI * 2);
  lctx.fill();
  scene.textures.addCanvas('leaf-part', lc);
}
