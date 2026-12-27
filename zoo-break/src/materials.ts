import * as THREE from 'three';
import { GRASS_PATCHES, KIOSK_POS, PATHS } from './layout';

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

let cachedToonRamp: THREE.DataTexture | null = null;
let cachedOutlineMat: THREE.MeshBasicMaterial | null = null;

export function getToonGradient(): THREE.DataTexture {
  if (cachedToonRamp) return cachedToonRamp;
  // Warm 4-band storybook cel-shading ramp
  const colors = new Uint8Array([
    126, 122, 118, 255,
    178, 176, 170, 255,
    224, 222, 218, 255,
    255, 255, 252, 255,
  ]);
  const tex = new THREE.DataTexture(colors, 4, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  cachedToonRamp = tex;
  return tex;
}

export function getInkOutlineMat(): THREE.MeshBasicMaterial {
  if (cachedOutlineMat) return cachedOutlineMat;
  cachedOutlineMat = new THREE.MeshBasicMaterial({
    color: 0x352417,
    side: THREE.BackSide,
  });
  return cachedOutlineMat;
}

export function toonMat(
  color: number,
  extra: Partial<THREE.MeshToonMaterialParameters> = {}
): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({
    color,
    gradientMap: getToonGradient(),
    ...extra,
  });
}

/**
 * Adds a subtle inverted-hull storybook ink outline around a 3D mesh.
 * Tagged with userData.isOutline so Eco quality mode can optionally toggle prop outlines.
 */
export function addInkOutline(
  mesh: THREE.Mesh,
  thickness = 1.07,
  isHero = true
): THREE.Mesh {
  const outline = new THREE.Mesh(mesh.geometry, getInkOutlineMat());
  outline.scale.setScalar(thickness);
  outline.userData.isOutline = true;
  outline.userData.isHeroOutline = isHero;
  outline.castShadow = false;
  outline.receiveShadow = false;
  mesh.add(outline);
  return outline;
}

function makeCanvasTex(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  return tex;
}

export function makeFurTexture(): THREE.CanvasTexture {
  return makeCanvasTex(128, 128, (ctx, w, h) => {
    const rand = seeded(3101);
    ctx.fillStyle = '#a8693b';
    ctx.fillRect(0, 0, w, h);
    ctx.lineCap = 'round';
    for (let i = 0; i < 320; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const len = 5 + rand() * 8;
      ctx.strokeStyle = rand() > 0.45 ? 'rgba(210, 150, 92, 0.36)' : 'rgba(98, 54, 24, 0.34)';
      ctx.lineWidth = 1.4 + rand() * 1.2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rand() - 0.5) * 3, y + len);
      ctx.stroke();
    }
  });
}

export function makeWoodPlankTexture(repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  return makeCanvasTex(
    192,
    192,
    (ctx, w, h) => {
      const rand = seeded(4411);
      ctx.fillStyle = '#9a683b';
      ctx.fillRect(0, 0, w, h);
      const planks = 6;
      const pw = w / planks;
      const shades = ['#9f6d3e', '#8e5e34', '#ab7846', '#946338'];
      for (let i = 0; i < planks; i++) {
        ctx.fillStyle = shades[i % shades.length];
        ctx.fillRect(i * pw + 1.5, 0, pw - 3, h);
        // Wood grain streaks
        for (let g = 0; g < 12; g++) {
          const gx = i * pw + 3 + rand() * (pw - 6);
          ctx.strokeStyle = rand() > 0.5 ? 'rgba(62, 36, 16, 0.24)' : 'rgba(232, 188, 126, 0.2)';
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.moveTo(gx, 0);
          ctx.bezierCurveTo(gx + (rand() - 0.5) * 4, h * 0.33, gx + (rand() - 0.5) * 4, h * 0.66, gx, h);
          ctx.stroke();
        }
        // Plank seam
        ctx.fillStyle = 'rgba(48, 28, 14, 0.55)';
        ctx.fillRect(i * pw, 0, 2, h);
      }
    },
    repeatX,
    repeatY
  );
}

export function makeThatchTexture(): THREE.CanvasTexture {
  return makeCanvasTex(256, 256, (ctx, w, h) => {
    const rand = seeded(5209);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#e5bf62');
    g.addColorStop(0.55, '#d4a649');
    g.addColorStop(1, '#ba8934');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Layered horizontal reed tiers
    for (let tier = 0; tier < 5; tier++) {
      const ty = (tier + 1) * (h / 5);
      ctx.fillStyle = 'rgba(110, 72, 22, 0.24)';
      ctx.fillRect(0, ty - 4, w, 5);
    }
    // Crisp golden straw fibers
    ctx.lineCap = 'round';
    for (let i = 0; i < 650; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const len = 14 + rand() * 24;
      ctx.strokeStyle =
        rand() > 0.55
          ? 'rgba(255, 238, 168, 0.45)'
          : rand() > 0.25
            ? 'rgba(146, 98, 30, 0.38)'
            : 'rgba(92, 58, 18, 0.34)';
      ctx.lineWidth = 1.6 + rand() * 1.2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rand() - 0.5) * 5, y + len);
      ctx.stroke();
    }
  });
}

export function makeBarkTexture(): THREE.CanvasTexture {
  return makeCanvasTex(128, 192, (ctx, w, h) => {
    const rand = seeded(6821);
    ctx.fillStyle = '#7e5230';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 120; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const len = 18 + rand() * 36;
      ctx.strokeStyle = rand() > 0.45 ? 'rgba(54, 30, 14, 0.42)' : 'rgba(196, 146, 96, 0.28)';
      ctx.lineWidth = 2 + rand() * 2.5;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + (rand() - 0.5) * 6, y + len * 0.5, x + (rand() - 0.5) * 4, y + len);
      ctx.stroke();
    }
  });
}

export function makeFoliageTexture(): THREE.CanvasTexture {
  return makeCanvasTex(192, 192, (ctx, w, h) => {
    const rand = seeded(7731);
    ctx.fillStyle = '#689d3a';
    ctx.fillRect(0, 0, w, h);
    const cols = ['#497d2c', '#5c9335', '#7cb342', '#9acb52', '#c2dc64'];
    for (let i = 0; i < 240; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const rx = 8 + rand() * 14;
      const ry = 5 + rand() * 9;
      ctx.fillStyle = cols[Math.floor(rand() * cols.length)];
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

export function makeKhakiTexture(): THREE.CanvasTexture {
  return makeCanvasTex(128, 128, (ctx, w, h) => {
    const rand = seeded(2904);
    ctx.fillStyle = '#c8ac78';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 220; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255, 244, 214, 0.16)' : 'rgba(98, 76, 42, 0.14)';
      ctx.fillRect(rand() * w, rand() * h, 4, 2);
    }
    // Subtle safari chest pockets & button placket
    ctx.strokeStyle = 'rgba(84, 62, 34, 0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(20, 44, 28, 28);
    ctx.strokeRect(80, 44, 28, 28);
    ctx.beginPath();
    ctx.moveTo(64, 24);
    ctx.lineTo(64, 118);
    ctx.stroke();
  });
}

export function makeBrickTexture(): THREE.CanvasTexture {
  return makeCanvasTex(
    256,
    128,
    (ctx) => {
      const rand = seeded(5511);
      ctx.fillStyle = '#6f513b';
      ctx.fillRect(0, 0, 256, 128);
      const cols = ['#b86644', '#c2714d', '#a6593a', '#c97b56'];
      for (let r = 0; r < 6; r++) {
        const off = (r % 2) * 21;
        for (let col = -1; col < 7; col++) {
          ctx.fillStyle = cols[Math.floor(rand() * cols.length)];
          ctx.beginPath();
          ctx.roundRect(col * 42 + off + 2, r * 21.5 + 2, 38, 17.5, 2.5);
          ctx.fill();
          ctx.fillStyle = 'rgba(255, 236, 200, 0.18)';
          ctx.fillRect(col * 42 + off + 4, r * 21.5 + 3.5, 34, 4);
        }
      }
    },
    1.5,
    1.2
  );
}

function buildCobbleTile(
  mortar = '#977b55',
  cols = ['#e3ca9e', '#d7ba8c', '#ecd9b4', '#ccb184', '#dfc395']
): HTMLCanvasElement {
  const tile = document.createElement('canvas');
  tile.width = 160;
  tile.height = 160;
  const tc = tile.getContext('2d')!;
  const rand = seeded(8123);

  tc.fillStyle = mortar;
  tc.fillRect(0, 0, 160, 160);
  const rowH = 20;
  for (let row = 0; row < 8; row++) {
    const y = row * rowH;
    const off = (row % 2) * 16;
    let x = -28 + off;
    while (x < 184) {
      const w = 22 + Math.floor(rand() * 12);
      const h = rowH - 3;
      const col = cols[Math.floor(rand() * cols.length)];
      for (const ox of [0, -160, 160]) {
        const dx = x + ox;
        if (dx + w < -4 || dx > 164) continue;
        tc.fillStyle = col;
        tc.strokeStyle = 'rgba(84, 62, 38, 0.5)';
        tc.lineWidth = 1.5;
        tc.beginPath();
        tc.roundRect(dx + 1.4, y + 1.4, w - 2.8, h, 4.5);
        tc.fill();
        tc.stroke();

        tc.fillStyle = 'rgba(255, 248, 224, 0.34)';
        tc.beginPath();
        tc.roundRect(dx + 3, y + 2.8, w - 6, h * 0.32, 2.5);
        tc.fill();
      }
      x += w;
    }
  }
  return tile;
}

/**
 * Seamlessly tileable painted meadow texture (toroidal wrap) themed by BiomePalette
 * so the vast ground plane has lush biome-specific detail with zero edges.
 */
export function makeSeamlessMeadowTexture(
  repeatX = 24,
  repeatY = 24,
  pal?: {
    groundBase: string;
    mottleWarm: string;
    mottleCool: string;
    tuftLight: string;
    tuftDark: string;
    flowers: string[];
  }
): THREE.CanvasTexture {
  const S = 512;
  const groundBase = pal?.groundBase ?? '#7ca242';
  const mottleWarm = pal?.mottleWarm ?? 'rgba(196, 206, 98, 0.24)';
  const mottleCool = pal?.mottleCool ?? 'rgba(54, 92, 34, 0.2)';
  const tuftLight = pal?.tuftLight ?? 'rgba(176, 206, 86, 0.44)';
  const tuftDark = pal?.tuftDark ?? 'rgba(52, 86, 30, 0.34)';
  const flowerCols = pal?.flowers ?? ['#fff4c2', '#f7d86c', '#f2a7b8', '#d9eef8'];

  const tex = makeCanvasTex(
    S,
    S,
    (ctx, w, h) => {
      const rand = seeded(9042);
      ctx.fillStyle = groundBase;
      ctx.fillRect(0, 0, w, h);

      const drawWrapped = (x: number, y: number, fn: (ox: number, oy: number) => void) => {
        for (const dx of [-w, 0, w]) {
          for (const dy of [-h, 0, h]) {
            fn(x + dx, y + dy);
          }
        }
      };

      for (let i = 0; i < 42; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const r = 38 + rand() * 72;
        const warm = rand() > 0.45;
        drawWrapped(x, y, (ox, oy) => {
          if (ox + r < 0 || ox - r > w || oy + r < 0 || oy - r > h) return;
          const rg = ctx.createRadialGradient(ox, oy, 4, ox, oy, r);
          rg.addColorStop(0, warm ? mottleWarm : mottleCool);
          rg.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = rg;
          ctx.beginPath();
          ctx.arc(ox, oy, r, 0, Math.PI * 2);
          ctx.fill();
        });
      }

      ctx.lineCap = 'round';
      for (let i = 0; i < 460; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const blades = 2 + Math.floor(rand() * 2);
        const col = rand() > 0.48 ? tuftLight : tuftDark;
        const len = 7 + rand() * 8;
        const lean = (rand() - 0.5) * 6;
        drawWrapped(x, y, (ox, oy) => {
          if (ox < -20 || ox > w + 20 || oy < -20 || oy > h + 20) return;
          ctx.strokeStyle = col;
          ctx.lineWidth = 1.8;
          for (let b = 0; b < blades; b++) {
            const bx = ox + (b - 0.5) * 4;
            ctx.beginPath();
            ctx.moveTo(bx, oy);
            ctx.lineTo(bx + lean + (b - 0.5) * 2.5, oy - len);
            ctx.stroke();
          }
        });
      }

      for (let i = 0; i < 36; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const isFlower = rand() > 0.42;
        const col = isFlower ? flowerCols[Math.floor(rand() * flowerCols.length)] : 'rgba(118, 102, 74, 0.38)';
        const r = isFlower ? 2.2 + rand() * 1.4 : 2.6 + rand() * 2;
        drawWrapped(x, y, (ox, oy) => {
          if (ox < -8 || ox > w + 8 || oy < -8 || oy > h + 8) return;
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(ox, oy, r, 0, Math.PI * 2);
          ctx.fill();
        });
      }
    },
    repeatX,
    repeatY
  );
  tex.anisotropy = 8;
  return tex;
}

/**
 * Transparent courtyard path & soil-bed overlay that blends directly onto the vast
 * seamless meadow plane — completely eliminating any rectangular playfield seam!
 */
export function makePathOverlayTexture(
  slabW: number,
  slabD: number,
  opts?: {
    paths?: typeof PATHS;
    plazas?: { x: number; z: number; r: number }[];
    grassPatches?: typeof GRASS_PATCHES;
    kioskPos?: typeof KIOSK_POS;
    iceZones?: { x: number; z: number; rx: number; rz: number }[];
    pathMortar?: string;
    pathStones?: string[];
    pathCurb?: string;
  }
): THREE.CanvasTexture {
  const W = 2048;
  const H = 1488;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;

  const paths = opts?.paths ?? PATHS;
  const plazas = opts?.plazas ?? [];
  const grassPatches = opts?.grassPatches ?? GRASS_PATCHES;
  const kioskPos = opts?.kioskPos ?? KIOSK_POS;

  const toU = (x: number) => ((x + slabW / 2) / slabW) * W;
  const toV = (z: number) => ((z + slabD / 2) / slabD) * H;
  const pxPerM = W / slabW;

  ctx.clearRect(0, 0, W, H);

  // 1. Soft dirt apron under keeper kiosk
  const kg = ctx.createRadialGradient(
    toU(kioskPos.x - 0.25),
    toV(kioskPos.z + 0.3),
    12,
    toU(kioskPos.x - 0.25),
    toV(kioskPos.z + 0.3),
    140
  );
  kg.addColorStop(0, 'rgba(156, 120, 74, 0.72)');
  kg.addColorStop(0.65, 'rgba(134, 108, 66, 0.32)');
  kg.addColorStop(1, 'rgba(134, 108, 66, 0)');
  ctx.fillStyle = kg;
  ctx.beginPath();
  ctx.arc(toU(kioskPos.x - 0.25), toV(kioskPos.z + 0.3), 140, 0, Math.PI * 2);
  ctx.fill();

  // 2. Unified seamless cobblestone walkway + circular intersection plazas
  const strokePaths = (target: CanvasRenderingContext2D, extraPx: number, color: string) => {
    target.strokeStyle = color;
    target.fillStyle = color;
    target.lineCap = 'round';
    target.lineJoin = 'round';
    paths.forEach((seg) => {
      target.lineWidth = seg.halfWidth * 2 * pxPerM + extraPx;
      target.beginPath();
      target.moveTo(toU(seg.a.x), toV(seg.a.z));
      target.quadraticCurveTo(toU(seg.ctrl.x), toV(seg.ctrl.z), toU(seg.b.x), toV(seg.b.z));
      target.stroke();
    });
    plazas.forEach((pl) => {
      target.beginPath();
      target.arc(toU(pl.x), toV(pl.z), pl.r * pxPerM + extraPx * 0.5, 0, Math.PI * 2);
      target.fill();
    });
  };

  strokePaths(ctx, 32, 'rgba(34, 44, 24, 0.3)');
  strokePaths(ctx, 18, opts?.pathCurb ?? '#c2aa85');
  strokePaths(ctx, 3, '#5a4938');

  const pathLayer = document.createElement('canvas');
  pathLayer.width = W;
  pathLayer.height = H;
  const pctx = pathLayer.getContext('2d')!;
  strokePaths(pctx, 0, '#ffffff');
  pctx.globalCompositeOperation = 'source-in';
  const pat = pctx.createPattern(buildCobbleTile(opts?.pathMortar, opts?.pathStones), 'repeat');
  if (pat) {
    pctx.fillStyle = pat;
    pctx.fillRect(0, 0, W, H);
  }
  pctx.globalCompositeOperation = 'source-atop';
  const wash = pctx.createLinearGradient(0, H, W, 0);
  wash.addColorStop(0, 'rgba(84, 64, 38, 0.12)');
  wash.addColorStop(1, 'rgba(255, 246, 206, 0.16)');
  pctx.fillStyle = wash;
  pctx.fillRect(0, 0, W, H);
  ctx.drawImage(pathLayer, 0, 0);

  // Optional Alpine natural icy trail patches (shimmering frost glaze on stones)
  if (opts?.iceZones) {
    opts.iceZones.forEach((iz) => {
      const cx = toU(iz.x);
      const cy = toV(iz.z);
      const rx = iz.rx * pxPerM;
      const ry = iz.rz * pxPerM;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, ry / rx);
      const ig = ctx.createRadialGradient(0, 0, rx * 0.2, 0, 0, rx);
      ig.addColorStop(0, 'rgba(182, 232, 255, 0.72)');
      ig.addColorStop(0.7, 'rgba(150, 214, 248, 0.45)');
      ig.addColorStop(1, 'rgba(150, 214, 248, 0)');
      ctx.fillStyle = ig;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  // 3. Soft soil beds beneath the tall-grass alcoves
  grassPatches.forEach((patch) => {
    patch.lobes.forEach((l) => {
      const cx = toU(l.x);
      const cy = toV(l.z);
      const rx = l.rx * pxPerM * 1.1;
      const ry = l.rz * pxPerM * 1.1;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, ry / rx);
      const gg = ctx.createRadialGradient(0, 0, rx * 0.15, 0, 0, rx);
      gg.addColorStop(0, 'rgba(42, 68, 24, 0.65)');
      gg.addColorStop(0.68, 'rgba(66, 98, 34, 0.42)');
      gg.addColorStop(1, 'rgba(66, 98, 34, 0)');
      ctx.fillStyle = gg;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Tileable sunlit water caustics & soft ripple highlights for ponds and fountains.
 */
export function makeWaterCausticTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 256, 256);

  // Soft tileable cyan-white shimmer bands & caustic cells
  const rand = seeded(9187);
  for (let i = 0; i < 48; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 14 + rand() * 26;
    for (const ox of [-256, 0, 256]) {
      for (const oy of [-256, 0, 256]) {
        const g = ctx.createRadialGradient(x + ox, y + oy, r * 0.15, x + ox, y + oy, r);
        g.addColorStop(0, 'rgba(180, 232, 245, 0.28)');
        g.addColorStop(0.65, 'rgba(255, 255, 255, 0.55)');
        g.addColorStop(1, 'rgba(145, 212, 230, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.lineWidth = 2.2;
  for (let i = 0; i < 24; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 10 + rand() * 18;
    for (const ox of [-256, 0, 256]) {
      for (const oy of [-256, 0, 256]) {
        ctx.beginPath();
        ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.2, 2.2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Soft radial ground contact shadow blob so characters feel crisply grounded under shade or Eco mode.
 */
export function makeContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  g.addColorStop(0, 'rgba(12, 20, 12, 0.46)');
  g.addColorStop(0.55, 'rgba(12, 20, 12, 0.22)');
  g.addColorStop(1, 'rgba(12, 20, 12, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

