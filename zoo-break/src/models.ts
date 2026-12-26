import * as THREE from 'three';
import { GRASS_PATCHES, KIOSK_POS, PATHS, WORLD } from './layout';

const texLoader = new THREE.TextureLoader();

export interface AnimatedSpriteCard {
  root: THREE.Group;
  card: THREE.Mesh;
  texture: THREE.Texture;
  frames: number;
  setFrame: (idx: number) => void;
}

export function buildAnimatedSpriteCard(
  url: string,
  frames: number,
  worldW: number,
  worldH: number
): AnimatedSpriteCard {
  const texture = texLoader.load(url);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.repeat.set(1 / frames, 1);
  texture.offset.set(0, 0);

  const geo = new THREE.PlaneGeometry(worldW, worldH);
  // Bottom-center pivot so feet plant right on y = 0!
  geo.translate(0, worldH / 2, 0);

  const mat = new THREE.MeshStandardMaterial({
    map: texture,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.92,
    metalness: 0.0,
  });

  const card = new THREE.Mesh(geo, mat);
  card.castShadow = true;
  card.receiveShadow = false;

  const root = new THREE.Group();
  root.add(card);

  return {
    root,
    card,
    texture,
    frames,
    setFrame: (idx: number) => {
      const f = ((idx % frames) + frames) % frames;
      texture.offset.x = f / frames;
    },
  };
}

export function buildStaticSpriteCard(url: string, worldW: number, worldH: number, tiltX = -0.14): THREE.Group {
  const texture = texLoader.load(url);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;

  const geo = new THREE.PlaneGeometry(worldW, worldH);
  geo.translate(0, worldH / 2, 0);

  const mat = new THREE.MeshStandardMaterial({
    map: texture,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.94,
    metalness: 0.0,
  });

  const card = new THREE.Mesh(geo, mat);
  card.rotation.x = tiltX;
  card.castShadow = true;
  card.receiveShadow = false;

  const root = new THREE.Group();
  root.add(card);
  return root;
}

export interface HD2DKeeperRig {
  root: THREE.Group;
  sprite: AnimatedSpriteCard;
  visionGroup: THREE.Group;
  visionMat: THREE.MeshBasicMaterial;
  visionRimMat: THREE.LineBasicMaterial;
  alertBadge: THREE.Group;
}

export function buildHD2DKeeper(): HD2DKeeperRig {
  const root = new THREE.Group();
  const sprite = buildAnimatedSpriteCard('./assets/keeper-sheet.png', 4, 1.55, 1.55);
  root.add(sprite.root);

  // Vision arc rotates independently along ground heading while the 2D card stays facing the camera!
  const visionGroup = new THREE.Group();
  const r = 3.2;
  const half = 0.72;
  const coneGeo = new THREE.CircleGeometry(r, 24, -half, half * 2);
  coneGeo.rotateX(-Math.PI / 2);
  coneGeo.rotateY(-Math.PI / 2);
  const visionMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.11,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const visionArc = new THREE.Mesh(coneGeo, visionMat);
  visionArc.position.y = 0.03;
  visionGroup.add(visionArc);

  const rimPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 20; i++) {
    const a = -half + (half * 2 * i) / 20;
    rimPts.push(new THREE.Vector3(Math.sin(a) * r, 0.035, Math.cos(a) * r));
  }
  const visionRimMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.34 });
  const visionRim = new THREE.Line(new THREE.BufferGeometry().setFromPoints(rimPts), visionRimMat);
  visionGroup.add(visionRim);
  root.add(visionGroup);

  const alertBadge = new THREE.Group();
  alertBadge.position.set(0, 1.78, 0);
  const disc = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), new THREE.MeshBasicMaterial({ color: 0xe84834 }));
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.16, 0.06), new THREE.MeshBasicMaterial({ color: 0xfff8e6 }));
  bar.position.set(0, 0.04, 0.16);
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 6), new THREE.MeshBasicMaterial({ color: 0xfff8e6 }));
  dot.position.set(0, -0.08, 0.16);
  alertBadge.add(disc, bar, dot);
  alertBadge.visible = false;
  root.add(alertBadge);

  return { root, sprite, visionGroup, visionMat, visionRimMat, alertBadge };
}

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

let cachedToonRamp: THREE.DataTexture | null = null;

export function getToonGradient(): THREE.DataTexture {
  if (cachedToonRamp) return cachedToonRamp;
  // Crisp 4-band storybook cel-shading ramp
  const colors = new Uint8Array([
    118, 118, 118, 255,
    172, 172, 172, 255,
    222, 222, 222, 255,
    255, 255, 255, 255,
  ]);
  const tex = new THREE.DataTexture(colors, 4, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  cachedToonRamp = tex;
  return tex;
}

export function toonMat(color: number, extra: Partial<THREE.MeshToonMaterialParameters> = {}): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({
    color,
    gradientMap: getToonGradient(),
    ...extra,
  });
}

function buildCobbleTile(): HTMLCanvasElement {
  const tile = document.createElement('canvas');
  tile.width = 160;
  tile.height = 160;
  const tc = tile.getContext('2d')!;
  const rand = seeded(8123);

  tc.fillStyle = '#977b55';
  tc.fillRect(0, 0, 160, 160);
  const cols = ['#e3ca9e', '#d7ba8c', '#ecd9b4', '#ccb184', '#dfc395'];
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

export function makeGroundAndPathTexture(slabW: number, slabD: number): THREE.CanvasTexture {
  const W = 2048;
  const H = 1344;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const rand = seeded(1234);

  const toU = (x: number) => ((x + slabW / 2) / slabW) * W;
  const toV = (z: number) => ((z + slabD / 2) / slabD) * H;
  const pxPerM = W / slabW;

  // 1. Seamless golden-hour savanna meadow
  const g = ctx.createLinearGradient(0, H, W, 0);
  g.addColorStop(0, '#6a9039');
  g.addColorStop(0.5, '#82a545');
  g.addColorStop(1, '#a6ba55');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  for (let i = 0; i < 240; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const r = 48 + rand() * 110;
    const warm = rand() > 0.45;
    const rg = ctx.createRadialGradient(x, y, 4, x, y, r);
    rg.addColorStop(0, warm ? 'rgba(222, 214, 110, 0.17)' : 'rgba(46, 80, 30, 0.16)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.lineCap = 'round';
  for (let i = 0; i < 1200; i++) {
    const x = rand() * W;
    const y = rand() * H;
    ctx.strokeStyle = rand() > 0.5 ? 'rgba(182, 208, 88, 0.34)' : 'rgba(54, 88, 32, 0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rand() - 0.5) * 6, y - 6 - rand() * 8);
    ctx.stroke();
  }

  // Soft dirt apron under the keeper kiosk
  const kg = ctx.createRadialGradient(toU(KIOSK_POS.x - 0.3), toV(KIOSK_POS.z + 0.35), 14, toU(KIOSK_POS.x - 0.3), toV(KIOSK_POS.z + 0.35), 220);
  kg.addColorStop(0, 'rgba(176, 134, 82, 0.72)');
  kg.addColorStop(0.65, 'rgba(154, 122, 72, 0.34)');
  kg.addColorStop(1, 'rgba(154, 122, 72, 0)');
  ctx.fillStyle = kg;
  ctx.beginPath();
  ctx.arc(toU(KIOSK_POS.x - 0.3), toV(KIOSK_POS.z + 0.35), 220, 0, Math.PI * 2);
  ctx.fill();

  // 2. Unified seamless cobblestone walkway (merged silhouette, ZERO junction overlap!)
  const strokePaths = (target: CanvasRenderingContext2D, extraPx: number, color: string) => {
    target.strokeStyle = color;
    target.lineCap = 'round';
    target.lineJoin = 'round';
    PATHS.forEach((seg) => {
      target.lineWidth = seg.halfWidth * 2 * pxPerM + extraPx;
      target.beginPath();
      target.moveTo(toU(seg.a.x), toV(seg.a.z));
      target.quadraticCurveTo(toU(seg.ctrl.x), toV(seg.ctrl.z), toU(seg.b.x), toV(seg.b.z));
      target.stroke();
    });
  };

  // Grass shadow hugging curb
  strokePaths(ctx, 42, 'rgba(54, 68, 28, 0.32)');
  // Stone curb border
  strokePaths(ctx, 26, '#c2aa85');
  // Inner curb mortar groove
  strokePaths(ctx, 4, '#6e563a');

  // Masked seamless cobbles
  const pathLayer = document.createElement('canvas');
  pathLayer.width = W;
  pathLayer.height = H;
  const pctx = pathLayer.getContext('2d')!;
  strokePaths(pctx, 0, '#ffffff');
  pctx.globalCompositeOperation = 'source-in';
  const pat = pctx.createPattern(buildCobbleTile(), 'repeat');
  if (pat) {
    pctx.fillStyle = pat;
    pctx.fillRect(0, 0, W, H);
  }
  pctx.globalCompositeOperation = 'source-atop';
  const wash = pctx.createLinearGradient(0, H, W, 0);
  wash.addColorStop(0, 'rgba(84, 64, 38, 0.12)');
  wash.addColorStop(1, 'rgba(255, 246, 206, 0.18)');
  pctx.fillStyle = wash;
  pctx.fillRect(0, 0, W, H);
  ctx.drawImage(pathLayer, 0, 0);

  // 3. Soft soil beds beneath the tall-grass alcoves
  GRASS_PATCHES.forEach((patch) => {
    patch.lobes.forEach((l) => {
      const cx = toU(l.x);
      const cy = toV(l.z);
      const rx = l.rx * pxPerM * 1.1;
      const ry = l.rz * pxPerM * 1.1;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, ry / rx);
      const gg = ctx.createRadialGradient(0, 0, rx * 0.15, 0, 0, rx);
      gg.addColorStop(0, 'rgba(52, 80, 26, 0.72)');
      gg.addColorStop(0.68, 'rgba(80, 112, 38, 0.48)');
      gg.addColorStop(1, 'rgba(80, 112, 38, 0)');
      ctx.fillStyle = gg;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  });

  // Unused WORLD check guard
  void WORLD;

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function makeBrickTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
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
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1.5, 1.2);
  return tex;
}

export interface ArticulatedMonkey {
  root: THREE.Group;
  body: THREE.Group;
  tail: THREE.Group;
  legL: THREE.Mesh;
  legR: THREE.Mesh;
  armL: THREE.Mesh;
  armR: THREE.Mesh;
}

export function buildMonkey3D(): ArticulatedMonkey {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const fur = toonMat(0xa8693b);
  const darkFur = toonMat(0x7c4824);
  const cream = toonMat(0xf4d9ad);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1e140e });

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.2, 6, 12), fur);
  torso.position.y = 0.34;
  torso.castShadow = true;
  body.add(torso);

  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), cream);
  belly.scale.set(0.95, 1.15, 0.65);
  belly.position.set(0, 0.34, 0.13);
  body.add(belly);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 16, 14), fur);
  head.position.set(0, 0.65, 0.04);
  head.castShadow = true;
  body.add(head);

  const face = new THREE.Mesh(new THREE.SphereGeometry(0.155, 14, 12), cream);
  face.scale.set(1.05, 0.92, 0.7);
  face.position.set(0, 0.62, 0.15);
  body.add(face);

  [-0.21, 0.21].forEach((ex) => {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.088, 10, 10), fur);
    ear.position.set(ex, 0.67, 0.02);
    ear.castShadow = true;
    body.add(ear);
    const inner = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), cream);
    inner.position.set(ex, 0.67, 0.068);
    body.add(inner);
  });

  [-0.068, 0.068].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.034, 8, 8), eyeMat);
    eye.position.set(ex, 0.65, 0.242);
    body.add(eye);
  });

  const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.13, 6), darkFur);
  tuft.position.set(0, 0.87, 0.04);
  tuft.rotation.x = -0.25;
  body.add(tuft);

  const legGeo = new THREE.CapsuleGeometry(0.055, 0.14, 5, 8);
  const legL = new THREE.Mesh(legGeo, fur);
  legL.position.set(-0.1, 0.14, 0);
  legL.castShadow = true;
  const legR = new THREE.Mesh(legGeo, fur);
  legR.position.set(0.1, 0.14, 0);
  legR.castShadow = true;
  body.add(legL, legR);

  const armGeo = new THREE.CapsuleGeometry(0.045, 0.14, 5, 8);
  const armL = new THREE.Mesh(armGeo, fur);
  armL.position.set(-0.2, 0.36, 0.04);
  armL.rotation.z = 0.25;
  armL.castShadow = true;
  const armR = new THREE.Mesh(armGeo, fur);
  armR.position.set(0.2, 0.36, 0.04);
  armR.rotation.z = -0.25;
  armR.castShadow = true;
  body.add(armL, armR);

  const tail = new THREE.Group();
  tail.position.set(0, 0.24, -0.15);
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.05, -0.22),
    new THREE.Vector3(0, 0.28, -0.34),
    new THREE.Vector3(0, 0.42, -0.24),
    new THREE.Vector3(0, 0.36, -0.14),
  ]);
  const tailMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.036, 7, false), darkFur);
  tailMesh.castShadow = true;
  tail.add(tailMesh);
  body.add(tail);

  return { root, body, tail, legL, legR, armL, armR };
}

export interface ArticulatedKeeper {
  root: THREE.Group;
  legL: THREE.Mesh;
  legR: THREE.Mesh;
  netGroup: THREE.Group;
  visionArc: THREE.Mesh;
  visionMat: THREE.MeshBasicMaterial;
  visionRim: THREE.Line;
  visionRimMat: THREE.LineBasicMaterial;
  alertBadge: THREE.Group;
}

export function buildKeeper3D(): ArticulatedKeeper {
  const root = new THREE.Group();
  const khaki = toonMat(0xc4a874);
  const trousers = toonMat(0x7c6848);
  const skin = toonMat(0xf4cca2);
  const hatMat = toonMat(0xe2c994);
  const bandMat = toonMat(0x6b4b29);

  const legGeo = new THREE.CapsuleGeometry(0.068, 0.22, 5, 8);
  const legL = new THREE.Mesh(legGeo, trousers);
  legL.position.set(-0.11, 0.18, 0);
  legL.castShadow = true;
  const legR = new THREE.Mesh(legGeo, trousers);
  legR.position.set(0.11, 0.18, 0);
  legR.castShadow = true;
  root.add(legL, legR);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.44, 12), khaki);
  torso.position.y = 0.52;
  torso.castShadow = true;
  root.add(torso);

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.225, 0.06, 12), bandMat);
  belt.position.y = 0.36;
  root.add(belt);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.185, 14, 12), skin);
  head.position.y = 0.88;
  head.castShadow = true;
  root.add(head);

  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.32, 0.04, 16), hatMat);
  brim.position.y = 1.01;
  brim.castShadow = true;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.195, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), hatMat);
  dome.position.y = 1.01;
  dome.castShadow = true;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 14), bandMat);
  band.position.y = 1.03;
  root.add(brim, dome, band);

  // Daytime capture net (NO flashlight!)
  const netGroup = new THREE.Group();
  netGroup.position.set(0.22, 0.54, 0.12);
  const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.2, 5, 8), khaki);
  arm.rotation.x = Math.PI / 2.6;
  arm.position.set(0, 0, 0.06);
  arm.castShadow = true;
  netGroup.add(arm);

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 0.85, 7), toonMat(0x7d4f28));
  pole.rotation.x = Math.PI / 3.2;
  pole.position.set(0.02, 0.14, 0.34);
  pole.castShadow = true;
  netGroup.add(pole);

  const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.022, 7, 16), toonMat(0x9a6434));
  hoop.position.set(0.02, 0.42, 0.66);
  hoop.rotation.x = 0.35;
  hoop.castShadow = true;
  netGroup.add(hoop);

  const meshBag = new THREE.Mesh(
    new THREE.ConeGeometry(0.175, 0.34, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xf4ecd8, wireframe: true, transparent: true, opacity: 0.72 })
  );
  meshBag.position.set(0.02, 0.32, 0.78);
  meshBag.rotation.x = -Math.PI * 0.62;
  netGroup.add(meshBag);
  root.add(netGroup);

  // Subtle daytime awareness wedge (soft ground tint + crisp rim, NO flashlight beam)
  const r = 3.2;
  const half = 0.72;
  const coneGeo = new THREE.CircleGeometry(r, 24, -half, half * 2);
  coneGeo.rotateX(-Math.PI / 2);
  coneGeo.rotateY(-Math.PI / 2);
  const visionMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.11,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const visionArc = new THREE.Mesh(coneGeo, visionMat);
  visionArc.position.y = 0.03;
  root.add(visionArc);

  // Crisp subtle outer rim line for readability on sunlit cobbles
  const rimPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 20; i++) {
    const a = -half + (half * 2 * i) / 20;
    rimPts.push(new THREE.Vector3(Math.sin(a) * r, 0.035, Math.cos(a) * r));
  }
  const visionRimMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.34 });
  const visionRim = new THREE.Line(new THREE.BufferGeometry().setFromPoints(rimPts), visionRimMat);
  root.add(visionRim);

  // Floating 3D '!' alert badge when chasing
  const alertBadge = new THREE.Group();
  alertBadge.position.set(0, 1.58, 0);
  const disc = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), new THREE.MeshBasicMaterial({ color: 0xe84834 }));
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.16, 0.06), new THREE.MeshBasicMaterial({ color: 0xfff8e6 }));
  bar.position.set(0, 0.04, 0.16);
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 6), new THREE.MeshBasicMaterial({ color: 0xfff8e6 }));
  dot.position.set(0, -0.08, 0.16);
  alertBadge.add(disc, bar, dot);
  alertBadge.visible = false;
  root.add(alertBadge);

  return { root, legL, legR, netGroup, visionArc, visionMat, visionRim, visionRimMat, alertBadge };
}

export function buildCage3D(): THREE.Group {
  const g = new THREE.Group();
  const iron = toonMat(0x283036);
  const topRing = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.032, 7, 18), iron);
  topRing.rotation.x = Math.PI / 2;
  topRing.position.y = 0.96;
  const midRing = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.025, 7, 18), iron);
  midRing.rotation.x = Math.PI / 2;
  midRing.position.y = 0.5;
  const botRing = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.032, 7, 18), iron);
  botRing.rotation.x = Math.PI / 2;
  botRing.position.y = 0.06;
  g.add(topRing, midRing, botRing);

  const barGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.94, 6);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const b = new THREE.Mesh(barGeo, iron);
    b.position.set(Math.cos(a) * 0.46, 0.51, Math.sin(a) * 0.46);
    b.castShadow = true;
    g.add(b);
  }
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.025, 6, 12), iron);
  handle.position.y = 1.08;
  g.add(handle);
  return g;
}

export function buildAcaciaTree3D(tint: number): THREE.Group {
  const g = new THREE.Group();
  const trunkMat = toonMat(0x825532);
  const leafDark = toonMat(new THREE.Color(tint).multiplyScalar(0.76).getHex());
  const leafMid = toonMat(tint);
  const leafTop = toonMat(new THREE.Color(tint).lerp(new THREE.Color(0xb8d858), 0.42).getHex());

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.29, 1.45, 9), trunkMat);
  trunk.position.y = 0.72;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  g.add(trunk);

  const puffs: [number, number, number, number, THREE.Material][] = [
    [-0.55, 1.55, 0.1, 0.56, leafDark],
    [0.55, 1.58, -0.15, 0.58, leafDark],
    [0, 1.72, 0, 0.72, leafMid],
    [-0.38, 1.88, -0.25, 0.5, leafMid],
    [0.36, 1.92, 0.25, 0.52, leafTop],
    [0.05, 2.15, 0.05, 0.5, leafTop],
  ];
  puffs.forEach(([x, y, z, r, mat]) => {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), mat);
    m.scale.set(1.12, 0.78, 1.05);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  });
  return g;
}

export function buildKiosk3D(): THREE.Group {
  const g = new THREE.Group();
  const wood = toonMat(0xa06e3f);
  const darkWood = toonMat(0x6d4626);
  const trim = toonMat(0xcfa064);
  const thatch = toonMat(0xdeb359);

  const base = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.65, 1.1), wood);
  base.position.y = 0.325;
  base.castShadow = true;
  base.receiveShadow = true;
  g.add(base);

  const counter = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.1, 1.24), trim);
  counter.position.y = 0.68;
  counter.castShadow = true;
  g.add(counter);

  [
    [-0.78, -0.46],
    [0.78, -0.46],
    [-0.78, 0.46],
    [0.78, 0.46],
  ].forEach(([px, pz]) => {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.88, 0.11), darkWood);
    post.position.set(px, 1.12, pz);
    post.castShadow = true;
    g.add(post);
  });

  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.55, 0.72, 4), thatch);
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(1.18, 1, 0.85);
  roof.position.y = 1.88;
  roof.castShadow = true;
  roof.receiveShadow = true;
  g.add(roof);

  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.07, 0.14, 8), toonMat(0xc96c44));
  pot.position.set(0.45, 0.8, 0.25);
  const bush = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), toonMat(0x54983d));
  bush.position.set(0.45, 0.94, 0.25);
  g.add(pot, bush);

  return g;
}

export function buildBarrel3D(): THREE.Group {
  const g = new THREE.Group();
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.56, 12), toonMat(0x936236));
  barrel.position.y = 0.28;
  barrel.castShadow = true;
  g.add(barrel);
  const hoopMat = toonMat(0x3b3d3e);
  [0.14, 0.42].forEach((y) => {
    const h = new THREE.Mesh(new THREE.TorusGeometry(0.236, 0.018, 6, 14), hoopMat);
    h.rotation.x = Math.PI / 2;
    h.position.y = y;
    g.add(h);
  });
  return g;
}

export function buildGoldenKey3D(): THREE.Group {
  const g = new THREE.Group();
  const gold = new THREE.MeshStandardMaterial({
    color: 0xffd54f,
    emissive: 0xffa000,
    emissiveIntensity: 0.5,
    metalness: 0.85,
    roughness: 0.22,
  });

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.055, 10, 18), gold);
  ring.position.x = -0.22;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.56, 10), gold);
  shaft.rotation.z = Math.PI / 2;
  shaft.position.x = 0.14;
  const tooth1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.06), gold);
  tooth1.position.set(0.24, -0.09, 0);
  const tooth2 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.11, 0.06), gold);
  tooth2.position.set(0.36, -0.07, 0);

  g.add(ring, shaft, tooth1, tooth2);
  g.rotation.z = 0.28;
  return g;
}

export function buildExitWallAndGate3D(brickTex: THREE.CanvasTexture): {
  group: THREE.Group;
  hingeTop: THREE.Group;
  hingeBot: THREE.Group;
} {
  const group = new THREE.Group();
  const wallMat = toonMat(0xffffff, { map: brickTex });
  const capMat = toonMat(0xe2d5ba);
  const ironMat = toonMat(0x23292d);
  const ivyMat = toonMat(0x508e39);

  const wingTop = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.32, 3.6), wallMat);
  wingTop.position.set(0, 0.66, -3.15);
  wingTop.castShadow = true;
  wingTop.receiveShadow = true;
  const capTop = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.12, 3.7), capMat);
  capTop.position.set(0, 1.36, -3.15);
  capTop.castShadow = true;
  group.add(wingTop, capTop);

  const wingBot = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.32, 3.7), wallMat);
  wingBot.position.set(0, 0.66, 2.95);
  wingBot.castShadow = true;
  wingBot.receiveShadow = true;
  const capBot = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.12, 3.8), capMat);
  capBot.position.set(0, 1.36, 2.95);
  capBot.castShadow = true;
  group.add(wingBot, capBot);

  [-1.25, 1.05].forEach((pz) => {
    const pil = new THREE.Mesh(new THREE.BoxGeometry(0.66, 1.65, 0.66), wallMat);
    pil.position.set(0, 0.825, pz);
    pil.castShadow = true;
    pil.receiveShadow = true;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.14, 0.78), capMat);
    cap.position.set(0, 1.7, pz);
    cap.castShadow = true;
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), capMat);
    ball.position.set(0, 1.94, pz);
    ball.castShadow = true;
    group.add(pil, cap, ball);
  });

  const arch = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.048, 8, 22, Math.PI), ironMat);
  arch.rotation.y = Math.PI / 2;
  arch.position.set(0, 1.65, -0.1);
  arch.castShadow = true;
  group.add(arch);

  [
    [-0.22, 1.4, -1.65],
    [-0.22, 1.28, -1.45],
    [-0.22, 1.42, 1.45],
    [-0.22, 1.25, 1.7],
    [-0.22, 1.4, 2.6],
  ].forEach(([ix, iy, iz]) => {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), ivyMat);
    m.position.set(ix, iy, iz);
    m.castShadow = true;
    group.add(m);
  });

  const buildLeaf = (dir: number): THREE.Group => {
    const hinge = new THREE.Group();
    const frameW = 1.05;
    const barGeo = new THREE.CylinderGeometry(0.025, 0.025, 1.38, 6);
    for (let i = 0; i <= 4; i++) {
      const b = new THREE.Mesh(barGeo, ironMat);
      b.position.set(0, 0.72, dir * (0.1 + i * 0.22));
      b.castShadow = true;
      hinge.add(b);
    }
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, frameW), ironMat);
    topRail.position.set(0, 1.38, dir * (frameW / 2));
    const botRail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, frameW), ironMat);
    botRail.position.set(0, 0.16, dir * (frameW / 2));
    hinge.add(topRail, botRail);
    return hinge;
  };

  const hingeTop = buildLeaf(1);
  hingeTop.position.set(0, 0, -1.16);
  const hingeBot = buildLeaf(-1);
  hingeBot.position.set(0, 0, 0.96);
  group.add(hingeTop, hingeBot);

  return { group, hingeTop, hingeBot };
}
