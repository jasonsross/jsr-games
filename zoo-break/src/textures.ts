import Phaser from 'phaser';
import {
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
  buildShrubTextures(scene);
  buildGrassTuftTextures(scene);
  buildKeyTexture(scene);
  buildBrickPillarTexture(scene);
  buildGateLeafTexture(scene);
  buildParticleTextures(scene);
  buildBoulderTexture(scene);
  buildFencePostTexture(scene);
  buildCageTexture(scene);
  buildAwarenessArcTexture(scene);
  buildAlertBadgeTexture(scene);
  buildSunbeamTexture(scene);
}

function buildCobblePatternCanvas(): HTMLCanvasElement {
  const [tile, tc] = makeCanvas(192, 192);
  const rand = seeded(6029);

  // Warm sandy mortar base
  tc.fillStyle = '#997e59';
  tc.fillRect(0, 0, 192, 192);

  const cols = ['#e2ca9e', '#d6b98b', '#ebd8b3', '#cbb083', '#dec293'];
  const rowH = 24;
  for (let row = 0; row < 8; row++) {
    const y = row * rowH;
    const offset = (row % 2) * 18;
    let x = -32 + offset;
    while (x < 216) {
      const w = 26 + Math.floor(rand() * 14);
      const h = rowH - 3.5;
      const col = cols[Math.floor(rand() * cols.length)];

      // Draw wrapped across tile edges so pattern repeats seamlessly!
      for (const ox of [0, -192, 192]) {
        const dx = x + ox;
        if (dx + w < -4 || dx > 196) continue;
        tc.fillStyle = col;
        tc.strokeStyle = 'rgba(84, 62, 38, 0.48)';
        tc.lineWidth = 1.6;
        tc.beginPath();
        tc.roundRect(dx + 1.5, y + 1.5, w - 3, h, 5.5);
        tc.fill();
        tc.stroke();

        // Warm top-right sunlit bevel highlight
        tc.fillStyle = 'rgba(255, 248, 224, 0.34)';
        tc.beginPath();
        tc.roundRect(dx + 3.5, y + 3, w - 7, h * 0.34, 3);
        tc.fill();

        // Soft bottom-left contact shade
        tc.fillStyle = 'rgba(72, 50, 28, 0.14)';
        tc.beginPath();
        tc.roundRect(dx + 3.5, y + h * 0.68, w - 7, h * 0.25, 2.5);
        tc.fill();
      }
      x += w;
    }
  }
  return tile;
}

function buildGroundMap(scene: Phaser.Scene): void {
  const [can, ctx] = makeCanvas(WORLD_PX_W, WORLD_PX_H);
  const rand = seeded(4207);

  // 1. Warm painterly golden-hour savanna meadow
  const bg = ctx.createLinearGradient(0, WORLD_PX_H, WORLD_PX_W, 0);
  bg.addColorStop(0, '#688c3b');
  bg.addColorStop(0.5, '#83a446');
  bg.addColorStop(1, '#a9bc57');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, WORLD_PX_W, WORLD_PX_H);

  // Soft watercolor light/shade patches
  for (let i = 0; i < 200; i++) {
    const px = rand() * WORLD_PX_W;
    const py = rand() * WORLD_PX_H;
    const rx = 40 + rand() * 88;
    const ry = rx * (0.45 + rand() * 0.3);
    const warm = rand() > 0.45;
    const g = ctx.createRadialGradient(px, py, 2, px, py, rx);
    g.addColorStop(0, warm ? 'rgba(222, 214, 114, 0.17)' : 'rgba(50, 82, 34, 0.16)');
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
  for (let i = 0; i < 980; i++) {
    const px = rand() * WORLD_PX_W;
    const py = rand() * WORLD_PX_H;
    const h = 5 + rand() * 8;
    const lean = (rand() - 0.5) * 6;
    ctx.strokeStyle = rand() > 0.48 ? 'rgba(182, 206, 86, 0.36)' : 'rgba(56, 90, 32, 0.32)';
    ctx.lineWidth = 1.6 + rand() * 1.1;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.quadraticCurveTo(px + lean * 0.5, py - h * 0.6, px + lean, py - h);
    ctx.stroke();
  }

  // Soft dirt apron under the keeper kiosk
  ctx.save();
  ctx.translate(wx(KIOSK_POS.x - 0.35), wz(KIOSK_POS.z + 0.45));
  ctx.scale(1, 0.62);
  const kg = ctx.createRadialGradient(0, 0, 14, 0, 0, 185);
  kg.addColorStop(0, 'rgba(176, 134, 82, 0.72)');
  kg.addColorStop(0.65, 'rgba(154, 122, 72, 0.36)');
  kg.addColorStop(1, 'rgba(154, 122, 72, 0)');
  ctx.fillStyle = kg;
  ctx.beginPath();
  ctx.arc(0, 0, 185, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 2. Unified seamless cobblestone walkway (merged silhouette + masked cobble pattern -> ZERO junction seams!)
  const drawIsoStrokeOn = (target: CanvasRenderingContext2D, widthAdd: number, color: string, oy = 0) => {
    target.save();
    target.scale(1, ISO_Y);
    target.strokeStyle = color;
    target.lineCap = 'round';
    target.lineJoin = 'round';
    PATHS.forEach((seg) => {
      target.lineWidth = seg.halfWidth * 2 * PX_PER_M + widthAdd;
      target.beginPath();
      target.moveTo(wx(seg.a.x), (seg.a.z + WORLD.halfD) * PX_PER_M + oy);
      target.quadraticCurveTo(
        wx(seg.ctrl.x),
        (seg.ctrl.z + WORLD.halfD) * PX_PER_M + oy,
        wx(seg.b.x),
        (seg.b.z + WORLD.halfD) * PX_PER_M + oy
      );
      target.stroke();
    });
    target.restore();
  };

  // Soft soil shadow hugging curb edge
  drawIsoStrokeOn(ctx, 40, 'rgba(54, 68, 28, 0.34)', 9);
  // Curb drop bevel
  drawIsoStrokeOn(ctx, 28, '#7a6246', 7);
  // Stone curb lip
  drawIsoStrokeOn(ctx, 22, '#c5ae8a', 0);
  // Subtle dark inner groove between curb and cobbles
  drawIsoStrokeOn(ctx, 4, '#6e563a', 0);

  // Build masked seamless cobblestone fill on an offscreen layer
  const [pathLayer, pctx] = makeCanvas(WORLD_PX_W, WORLD_PX_H);
  drawIsoStrokeOn(pctx, 0, '#ffffff', 0);
  pctx.globalCompositeOperation = 'source-in';
  const cobblePattern = pctx.createPattern(buildCobblePatternCanvas(), 'repeat');
  if (cobblePattern) {
    pctx.fillStyle = cobblePattern;
    pctx.fillRect(0, 0, WORLD_PX_W, WORLD_PX_H);
  }
  // Warm golden sunlight wash across the path surface (source-atop preserves cobblestones!)
  pctx.globalCompositeOperation = 'source-atop';
  const sunWash = pctx.createLinearGradient(0, WORLD_PX_H, WORLD_PX_W, 0);
  sunWash.addColorStop(0, 'rgba(92, 70, 42, 0.14)');
  sunWash.addColorStop(0.55, 'rgba(255, 246, 214, 0.06)');
  sunWash.addColorStop(1, 'rgba(255, 244, 198, 0.22)');
  pctx.fillStyle = sunWash;
  pctx.fillRect(0, 0, WORLD_PX_W, WORLD_PX_H);
  pctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(pathLayer, 0, 0);

  // Subtle sunlit worn center highlight
  drawIsoStrokeOn(ctx, -46, 'rgba(255, 246, 212, 0.12)', 0);

  // Curbside grass tufts breaking up the stone rim
  for (let i = 0; i < 64; i++) {
    const seg = PATHS[Math.floor(rand() * (PATHS.length - 1))];
    const t = rand();
    const p = quadPoint(seg, t);
    const p2 = quadPoint(seg, Math.min(1, t + 0.03));
    const ang = Math.atan2(p2.z - p.z, p2.x - p.x);
    const side = rand() > 0.5 ? 1 : -1;
    const gx = wx(p.x - Math.sin(ang) * side * (seg.halfWidth + 0.08));
    const gy = wz(p.z + Math.cos(ang) * side * (seg.halfWidth + 0.08));
    ctx.strokeStyle = rand() > 0.4 ? '#4b7c2c' : '#73a33e';
    ctx.lineWidth = 2.1;
    for (let b = -1; b <= 1; b++) {
      ctx.beginPath();
      ctx.moveTo(gx + b * 3, gy + 1);
      ctx.quadraticCurveTo(gx + b * 6, gy - 6, gx + b * 8, gy - 10 - rand() * 5);
      ctx.stroke();
    }
  }

  // 3. Organic feathered soil beds beneath the Tall Grass alcoves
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
      g.addColorStop(0, 'rgba(54, 82, 28, 0.72)');
      g.addColorStop(0.68, 'rgba(84, 118, 42, 0.52)');
      g.addColorStop(1, 'rgba(84, 118, 42, 0)');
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
  ctx.fillStyle = '#8b7a58';
  ctx.beginPath();
  ctx.arc(0, 0, prx + 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#5c4e36';
  ctx.beginPath();
  ctx.arc(0, 0, prx + 3, 0, Math.PI * 2);
  ctx.fill();
  const wg = ctx.createRadialGradient(-prx * 0.18, -prx * 0.12, 14, 0, 8, prx);
  wg.addColorStop(0, '#72d4cc');
  wg.addColorStop(0.55, '#3b9fa4');
  wg.addColorStop(1, '#246874');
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

  // Subtle shadow strips along fence lines
  ctx.strokeStyle = 'rgba(30, 38, 18, 0.24)';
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
    150
  );
  fg.addColorStop(0, 'rgba(255, 240, 168, 0.44)');
  fg.addColorStop(1, 'rgba(255, 240, 168, 0)');
  ctx.fillStyle = fg;
  ctx.beginPath();
  ctx.arc(wx(GATE_POS.x + 1.3), wz(GATE_POS.z), 150, 0, Math.PI * 2);
  ctx.fill();

  scene.textures.addCanvas('ground-map', can);
}

function buildShrubTextures(scene: Phaser.Scene): void {
  const [fc, fctx] = makeCanvas(96, 72);
  fctx.translate(48, 56);
  [-1.15, -0.72, -0.25, 0.25, 0.72, 1.15].forEach((a, i) => {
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
  [
    [-12, -22, '#f9a8bf'],
    [2, -28, '#ffe680'],
    [14, -18, '#ffffff'],
    [-2, -16, '#ff9c6e'],
  ].forEach(([x, y, c]) => {
    flctx.fillStyle = c as string;
    flctx.beginPath();
    flctx.arc(x as number, y as number, 4.5, 0, Math.PI * 2);
    flctx.fill();
  });
  scene.textures.addCanvas('flowers', flc);
}

function buildGrassTuftTextures(scene: Phaser.Scene): void {
  const drawBlade = (
    ctx: CanvasRenderingContext2D,
    ox: number,
    h: number,
    tipX: number,
    col: string,
    w = 4.6
  ) => {
    ctx.fillStyle = col;
    ctx.strokeStyle = '#294c18';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(ox - w, 0);
    ctx.quadraticCurveTo(ox + tipX * 0.45 - 2, h * 0.55, ox + tipX, h);
    ctx.quadraticCurveTo(ox + tipX * 0.45 + 3, h * 0.55, ox + w, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  };

  // Variant A: Broad sweeping leafy savanna grass clump (no cattail)
  {
    const [can, ctx] = makeCanvas(76, 68);
    ctx.translate(38, 62);
    drawBlade(ctx, -18, -32, -16, '#437828', 4.5);
    drawBlade(ctx, -10, -44, -8, '#659e36', 4.8);
    drawBlade(ctx, -1, -50, 2, '#8ec049', 5.0);
    drawBlade(ctx, 9, -42, 12, '#5c9532', 4.6);
    drawBlade(ctx, 18, -30, 18, '#467a29', 4.3);
    scene.textures.addCanvas('grass-tuft-a', can);
  }

  // Variant B: Low lush fern-tipped grass tuft with tiny sunlit tips
  {
    const [can, ctx] = makeCanvas(72, 62);
    ctx.translate(36, 56);
    drawBlade(ctx, -15, -28, -14, '#3e7025', 4.4);
    drawBlade(ctx, -6, -38, -5, '#72ad3c', 4.8);
    drawBlade(ctx, 4, -40, 7, '#a2cc54', 4.8);
    drawBlade(ctx, 14, -30, 15, '#548c2e', 4.4);
    scene.textures.addCanvas('grass-tuft-b', can);
  }

  // Variant C: Tall savanna grass with one delicate golden wheat/seed plume (used sparingly!)
  {
    const [can, ctx] = makeCanvas(72, 76);
    ctx.translate(36, 70);
    drawBlade(ctx, -14, -36, -11, '#4a7f2b', 4.4);
    drawBlade(ctx, -5, -48, -3, '#6ca438', 4.6);
    drawBlade(ctx, 3, -58, 6, '#96c44e', 4.2);
    drawBlade(ctx, 13, -38, 14, '#568d30', 4.4);
    ctx.fillStyle = '#d9b55c';
    ctx.strokeStyle = '#6c4d1a';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(6, -57, 3.2, 8.2, 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    scene.textures.addCanvas('grass-tuft-c', can);
  }
}

function buildKeyTexture(scene: Phaser.Scene): void {
  const [can, ctx] = makeCanvas(80, 64);
  ctx.translate(40, 32);
  ctx.rotate(-0.4);
  const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 30);
  g.addColorStop(0, 'rgba(255, 228, 102, 0.78)');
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

function buildCageTexture(scene: Phaser.Scene): void {
  const [can, ctx] = makeCanvas(120, 124);
  ctx.translate(60, 108);
  // Base shadow ring
  ctx.fillStyle = 'rgba(20, 22, 24, 0.25)';
  ctx.beginPath();
  ctx.ellipse(0, 2, 46, 16, 0, 0, Math.PI * 2);
  ctx.fill();

  // Iron cage bars
  strokeInk(ctx, '#1e2226', 4.5);
  ctx.fillStyle = 'rgba(42, 50, 58, 0.14)';
  ctx.beginPath();
  ctx.roundRect(-42, -88, 84, 88, 12);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = '#384048';
  ctx.lineWidth = 3.2;
  for (let x = -28; x <= 28; x += 14) {
    ctx.beginPath();
    ctx.moveTo(x, -86);
    ctx.lineTo(x, -2);
    ctx.stroke();
  }
  // Top dome ring & crossbar
  ctx.strokeStyle = '#1e2226';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-42, -48);
  ctx.lineTo(42, -48);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -94, 8, 0, Math.PI * 2);
  ctx.stroke();

  scene.textures.addCanvas('iron-cage', can);
}

function buildAwarenessArcTexture(scene: Phaser.Scene): void {
  // Subtle daytime line-of-sight wedge (soft dashed rim, NO harsh flashlight beam)
  const r = 240;
  const [can, ctx] = makeCanvas(r * 2, r * 2);
  ctx.translate(r, r);
  const half = 0.72;
  const g = ctx.createRadialGradient(0, 0, 18, 0, 0, r - 6);
  g.addColorStop(0, 'rgba(255, 255, 255, 0.18)');
  g.addColorStop(0.65, 'rgba(255, 255, 255, 0.08)');
  g.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, r - 6, -half, half);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
  ctx.lineWidth = 2.6;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.arc(0, 0, r - 8, -half, half);
  ctx.stroke();
  scene.textures.addCanvas('awareness-arc', can);
}

function buildAlertBadgeTexture(scene: Phaser.Scene): void {
  const [can, ctx] = makeCanvas(56, 56);
  ctx.translate(28, 28);
  ctx.fillStyle = '#e54834';
  strokeInk(ctx, '#4d140c', 3);
  ctx.beginPath();
  ctx.arc(0, 0, 20, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fff9eb';
  ctx.beginPath();
  ctx.roundRect(-3.8, -12, 7.6, 15, 3);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 9.5, 4, 0, Math.PI * 2);
  ctx.fill();
  scene.textures.addCanvas('alert-badge', can);
}

function buildSunbeamTexture(scene: Phaser.Scene): void {
  const [can, ctx] = makeCanvas(512, 512);
  const g = ctx.createLinearGradient(512, 0, 120, 512);
  g.addColorStop(0, 'rgba(255, 238, 174, 0.14)');
  g.addColorStop(0.55, 'rgba(255, 238, 174, 0.05)');
  g.addColorStop(1, 'rgba(255, 238, 174, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(260, 0);
  ctx.lineTo(440, 0);
  ctx.lineTo(190, 512);
  ctx.lineTo(20, 512);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(465, 0);
  ctx.lineTo(512, 0);
  ctx.lineTo(360, 512);
  ctx.lineTo(265, 512);
  ctx.closePath();
  ctx.fill();
  scene.textures.addCanvas('sunbeams', can);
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
