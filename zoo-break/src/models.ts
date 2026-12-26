import * as THREE from 'three';

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function makeMeadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const rand = seeded(1234);

  const g = ctx.createLinearGradient(0, 512, 512, 0);
  g.addColorStop(0, '#6a9039');
  g.addColorStop(0.55, '#82a644');
  g.addColorStop(1, '#9aba50');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 140; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 18 + rand() * 44;
    const warm = rand() > 0.45;
    const rg = ctx.createRadialGradient(x, y, 2, x, y, r);
    rg.addColorStop(0, warm ? 'rgba(218, 214, 110, 0.16)' : 'rgba(48, 82, 32, 0.16)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = 0; i < 650; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    ctx.strokeStyle = rand() > 0.5 ? 'rgba(182, 208, 88, 0.34)' : 'rgba(54, 88, 32, 0.28)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rand() - 0.5) * 4, y - 4 - rand() * 6);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(1, 1);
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

  const fur = new THREE.MeshStandardMaterial({ color: 0xa4663a, roughness: 0.78 });
  const darkFur = new THREE.MeshStandardMaterial({ color: 0x7c4824, roughness: 0.82 });
  const cream = new THREE.MeshStandardMaterial({ color: 0xf1d5a8, roughness: 0.72 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1e140e, roughness: 0.25 });

  // Torso
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.2, 6, 12), fur);
  torso.position.y = 0.34;
  torso.castShadow = true;
  body.add(torso);

  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), cream);
  belly.scale.set(0.95, 1.15, 0.65);
  belly.position.set(0, 0.34, 0.13);
  body.add(belly);

  // Head
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 14), fur);
  head.position.set(0, 0.64, 0.04);
  head.castShadow = true;
  body.add(head);

  const face = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 12), cream);
  face.scale.set(1.05, 0.92, 0.7);
  face.position.set(0, 0.61, 0.15);
  body.add(face);

  // Round ears
  [-0.2, 0.2].forEach((ex) => {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), fur);
    ear.position.set(ex, 0.66, 0.02);
    ear.castShadow = true;
    body.add(ear);
    const inner = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 8), cream);
    inner.position.set(ex, 0.66, 0.065);
    body.add(inner);
  });

  // Eyes + sparkle
  [-0.065, 0.065].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), eyeMat);
    eye.position.set(ex, 0.64, 0.235);
    body.add(eye);
  });

  // Hair tuft
  const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.12, 6), darkFur);
  tuft.position.set(0, 0.85, 0.04);
  tuft.rotation.x = -0.25;
  body.add(tuft);

  // Limbs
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

  // Curled swinging tail
  const tail = new THREE.Group();
  tail.position.set(0, 0.24, -0.15);
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.05, -0.22),
    new THREE.Vector3(0, 0.28, -0.34),
    new THREE.Vector3(0, 0.42, -0.24),
    new THREE.Vector3(0, 0.36, -0.14),
  ]);
  const tailMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.035, 7, false), darkFur);
  tailMesh.castShadow = true;
  tail.add(tailMesh);
  body.add(tail);

  return { root, body, tail, legL, legR, armL, armR };
}

export interface ArticulatedKeeper {
  root: THREE.Group;
  legL: THREE.Mesh;
  legR: THREE.Mesh;
  torchLight: THREE.PointLight;
  cone: THREE.Mesh;
  coneMat: THREE.MeshBasicMaterial;
}

export function buildKeeper3D(): ArticulatedKeeper {
  const root = new THREE.Group();
  const khaki = new THREE.MeshStandardMaterial({ color: 0xbfa26d, roughness: 0.78 });
  const trousers = new THREE.MeshStandardMaterial({ color: 0x766242, roughness: 0.85 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xf1c89e, roughness: 0.65 });
  const hatMat = new THREE.MeshStandardMaterial({ color: 0xdcc28c, roughness: 0.7 });
  const bandMat = new THREE.MeshStandardMaterial({ color: 0x6b4b29, roughness: 0.8 });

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

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 12), skin);
  head.position.y = 0.88;
  head.castShadow = true;
  root.add(head);

  // Pith safari helmet
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.31, 0.04, 16), hatMat);
  brim.position.y = 1.01;
  brim.castShadow = true;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.195, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), hatMat);
  dome.position.y = 1.01;
  dome.castShadow = true;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 14), bandMat);
  band.position.y = 1.03;
  root.add(brim, dome, band);

  // Flashlight arm
  const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.2, 5, 8), khaki);
  arm.position.set(0.2, 0.56, 0.16);
  arm.rotation.x = Math.PI / 2.2;
  arm.castShadow = true;
  root.add(arm);

  const torch = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.032, 0.16, 8),
    new THREE.MeshStandardMaterial({ color: 0x33383b, roughness: 0.4, metalness: 0.4 })
  );
  torch.rotation.x = Math.PI / 2;
  torch.position.set(0.2, 0.55, 0.34);
  root.add(torch);

  const torchLight = new THREE.PointLight(0xffdd88, 1.4, 3.8, 1.5);
  torchLight.position.set(0.2, 0.65, 0.52);
  root.add(torchLight);

  // Ground-projected translucent warm flashlight sight cone
  const coneGeo = new THREE.CircleGeometry(2.95, 22, -0.56, 1.12);
  coneGeo.rotateX(-Math.PI / 2);
  coneGeo.rotateY(-Math.PI / 2); // align +Z forward
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xffe06e,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const cone = new THREE.Mesh(coneGeo, coneMat);
  cone.position.y = 0.115;
  root.add(cone);

  return { root, legL, legR, torchLight, cone, coneMat };
}

export function buildAcaciaTree3D(tint: number): THREE.Group {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7c5130, roughness: 0.9 });
  const leafDark = new THREE.MeshStandardMaterial({ color: new THREE.Color(tint).multiplyScalar(0.76), roughness: 0.85 });
  const leafMid = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.82 });
  const leafTop = new THREE.MeshStandardMaterial({ color: new THREE.Color(tint).lerp(new THREE.Color(0xa6cf4f), 0.38), roughness: 0.78 });

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.28, 1.45, 9), trunkMat);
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
  const wood = new THREE.MeshStandardMaterial({ color: 0x9c6b3d, roughness: 0.85 });
  const darkWood = new THREE.MeshStandardMaterial({ color: 0x6b4526, roughness: 0.9 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xc8985e, roughness: 0.8 });
  const thatch = new THREE.MeshStandardMaterial({ color: 0xd9ad54, roughness: 0.92 });

  const base = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.65, 1.1), wood);
  base.position.y = 0.325;
  base.castShadow = true;
  base.receiveShadow = true;
  g.add(base);

  const counter = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.1, 1.24), trim);
  counter.position.y = 0.68;
  counter.castShadow = true;
  g.add(counter);

  // Corner posts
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

  // Sloped thatch hip roof
  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.55, 0.72, 4), thatch);
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(1.18, 1, 0.85);
  roof.position.y = 1.88;
  roof.castShadow = true;
  roof.receiveShadow = true;
  g.add(roof);

  // Potted plant on counter
  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1, 0.07, 0.14, 8),
    new THREE.MeshStandardMaterial({ color: 0xc96c44, roughness: 0.8 })
  );
  pot.position.set(0.45, 0.8, 0.25);
  const bush = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0x4f913a, roughness: 0.85 })
  );
  bush.position.set(0.45, 0.94, 0.25);
  g.add(pot, bush);

  return g;
}

export function buildBarrel3D(): THREE.Group {
  const g = new THREE.Group();
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.22, 0.56, 12),
    new THREE.MeshStandardMaterial({ color: 0x8f5e34, roughness: 0.85 })
  );
  barrel.position.y = 0.28;
  barrel.castShadow = true;
  g.add(barrel);
  const hoopMat = new THREE.MeshStandardMaterial({ color: 0x3b3d3e, roughness: 0.5, metalness: 0.5 });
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
    emissiveIntensity: 0.48,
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
  const wallMat = new THREE.MeshStandardMaterial({ map: brickTex, roughness: 0.86 });
  const capMat = new THREE.MeshStandardMaterial({ color: 0xdccfb4, roughness: 0.78 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x202528, roughness: 0.4, metalness: 0.6 });
  const ivyMat = new THREE.MeshStandardMaterial({ color: 0x4b8735, roughness: 0.85 });

  // Upper brick wing
  const wingTop = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.32, 3.6), wallMat);
  wingTop.position.set(0, 0.66, -3.15);
  wingTop.castShadow = true;
  wingTop.receiveShadow = true;
  const capTop = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.12, 3.7), capMat);
  capTop.position.set(0, 1.36, -3.15);
  capTop.castShadow = true;
  group.add(wingTop, capTop);

  // Lower brick wing
  const wingBot = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.32, 3.7), wallMat);
  wingBot.position.set(0, 0.66, 2.95);
  wingBot.castShadow = true;
  wingBot.receiveShadow = true;
  const capBot = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.12, 3.8), capMat);
  capBot.position.set(0, 1.36, 2.95);
  capBot.castShadow = true;
  group.add(wingBot, capBot);

  // Brick gate pillars + ball finials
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

  // Ornate wrought-iron archway
  const arch = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.048, 8, 22, Math.PI), ironMat);
  arch.rotation.y = Math.PI / 2;
  arch.position.set(0, 1.65, -0.1);
  arch.castShadow = true;
  group.add(arch);

  // Ivy clusters draping across brick caps
  const ivySpots = [
    [-0.22, 1.4, -1.65],
    [-0.22, 1.28, -1.45],
    [-0.22, 1.42, 1.45],
    [-0.22, 1.25, 1.7],
    [-0.22, 1.4, 2.6],
  ];
  ivySpots.forEach(([ix, iy, iz]) => {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), ivyMat);
    m.position.set(ix, iy, iz);
    m.castShadow = true;
    group.add(m);
  });

  // Swinging double iron gates!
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
