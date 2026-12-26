import * as THREE from 'three';
import {
  addInkOutline,
  makeBarkTexture,
  makeFoliageTexture,
  makeFurTexture,
  makeKhakiTexture,
  makeThatchTexture,
  makeWoodPlankTexture,
  toonMat,
} from './materials';
import { AnimalAnimState, BaseAnimalRig } from './rigs/BaseAnimalRig';

export { makeBrickTexture, makeGroundAndPathTexture, toonMat } from './materials';

const texLoader = new THREE.TextureLoader();

/**
 * Renders a hand-painted transparent PNG prop in 3D space with silky anti-aliased edges
 * (transparent: true, no jagged alphaTest cutout on the visible mesh) paired with an
 * invisible alpha-cutout shadow caster so it still casts real shaped 3D shadows!
 */
export function buildSmoothPropCard(
  url: string,
  worldW: number,
  worldH: number,
  tiltX = -0.1
): THREE.Group {
  const texture = texLoader.load(url);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;

  const geo = new THREE.PlaneGeometry(worldW, worldH);
  geo.translate(0, worldH / 2, 0);

  // 1. Visible silky anti-aliased painted card
  const visMat = new THREE.MeshStandardMaterial({
    map: texture,
    transparent: true,
    alphaTest: 0.02,
    depthWrite: false,
    side: THREE.DoubleSide,
    roughness: 0.94,
    metalness: 0.0,
  });
  const visMesh = new THREE.Mesh(geo, visMat);
  visMesh.rotation.x = tiltX;
  visMesh.castShadow = false;
  visMesh.receiveShadow = false;

  // 2. Invisible alpha-cutout shadow-caster mesh (casts real shaped canopy/roof shadows!)
  const shadowMat = new THREE.MeshBasicMaterial({
    map: texture,
    alphaTest: 0.45,
    colorWrite: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const shadowMesh = new THREE.Mesh(geo, shadowMat);
  shadowMesh.rotation.x = tiltX;
  shadowMesh.castShadow = true;
  shadowMesh.receiveShadow = false;

  const group = new THREE.Group();
  group.add(shadowMesh, visMesh);
  return group;
}

/**
 * Sculpted storybook 3D Monkey rig with painted fur texture, expressive face
 * (muzzle, eye shine, rosy cheeks, brows, smile), ink outlines, and smooth limb/tail animation.
 */
export class MonkeyRig extends BaseAnimalRig {
  private head: THREE.Group;
  private tail: THREE.Group;
  private legL: THREE.Group;
  private legR: THREE.Group;
  private armL: THREE.Group;
  private armR: THREE.Group;

  constructor() {
    super();

    const furTex = makeFurTexture();
    const fur = toonMat(0xffffff, { map: furTex });
    const darkFur = toonMat(0x7a4622);
    const cream = toonMat(0xf5dab0);
    const cheekMat = toonMat(0xf09d82);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x20150e });
    const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const noseMat = toonMat(0xc97b58);

    // Torso + warm belly patch
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.21, 8, 14), fur);
    torso.position.y = 0.35;
    torso.castShadow = true;
    addInkOutline(torso, 1.075, true);
    this.body.add(torso);

    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.135, 14, 12), cream);
    belly.scale.set(0.95, 1.15, 0.68);
    belly.position.set(0, 0.34, 0.128);
    this.body.add(belly);

    // Expressive sculpted Head group
    this.head = new THREE.Group();
    this.head.position.set(0, 0.66, 0.04);
    this.body.add(this.head);

    const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.22, 18, 16), fur);
    cranium.castShadow = true;
    addInkOutline(cranium, 1.07, true);
    this.head.add(cranium);

    // Heart-shaped cream face mask + sculpted muzzle
    const upperFaceL = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), cream);
    upperFaceL.position.set(-0.06, 0.02, 0.145);
    upperFaceL.scale.set(1.0, 1.08, 0.55);
    const upperFaceR = upperFaceL.clone();
    upperFaceR.position.x = 0.06;
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.135, 14, 12), cream);
    muzzle.position.set(0, -0.055, 0.16);
    muzzle.scale.set(1.12, 0.78, 0.78);
    this.head.add(upperFaceL, upperFaceR, muzzle);

    // Cute nose & happy smile arc
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), noseMat);
    nose.scale.set(1.25, 0.8, 0.75);
    nose.position.set(0, -0.02, 0.255);
    this.head.add(nose);

    const smile = new THREE.Mesh(
      new THREE.TorusGeometry(0.055, 0.011, 6, 12, Math.PI * 0.85),
      eyeMat
    );
    smile.rotation.z = Math.PI * 1.075;
    smile.position.set(0, -0.068, 0.242);
    this.head.add(smile);

    // Big expressive eyes with white glints & warm brows
    [-0.072, 0.072].forEach((ex, i) => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 10), eyeMat);
      eye.position.set(ex, 0.028, 0.215);
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 6), glintMat);
      glint.position.set(ex + 0.013, 0.042, 0.248);
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.034, 8, 8), cheekMat);
      cheek.scale.set(1.2, 0.72, 0.4);
      cheek.position.set(ex * 1.48, -0.045, 0.205);
      const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.045, 4, 6), darkFur);
      brow.rotation.z = Math.PI / 2 + (i === 0 ? -0.18 : 0.18);
      brow.position.set(ex, 0.095, 0.21);
      this.head.add(eye, glint, cheek, brow);
    });

    // Big round storybook ears with ink outlines
    [-0.22, 0.22].forEach((ex) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), fur);
      ear.scale.set(0.95, 1.0, 0.62);
      ear.position.set(ex, 0.01, 0.01);
      ear.castShadow = true;
      addInkOutline(ear, 1.1, true);
      const inner = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), cream);
      inner.scale.set(0.92, 0.95, 0.45);
      inner.position.set(ex, 0.01, 0.052);
      this.head.add(ear, inner);
    });

    // Swept head fur tufts
    const tuft1 = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.13, 6), darkFur);
    tuft1.position.set(-0.01, 0.23, 0.01);
    tuft1.rotation.set(-0.22, 0, 0.15);
    const tuft2 = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.1, 6), fur);
    tuft2.position.set(0.045, 0.21, 0.02);
    tuft2.rotation.set(-0.18, 0, -0.25);
    this.head.add(tuft1, tuft2);

    // Articulated Legs with tan paws
    const buildLeg = (x: number): THREE.Group => {
      const pivot = new THREE.Group();
      pivot.position.set(x, 0.23, 0);
      const limb = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.14, 6, 10), fur);
      limb.position.y = -0.09;
      limb.castShadow = true;
      addInkOutline(limb, 1.1, true);
      const paw = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 8), cream);
      paw.scale.set(0.95, 0.62, 1.35);
      paw.position.set(0, -0.18, 0.035);
      pivot.add(limb, paw);
      return pivot;
    };
    this.legL = buildLeg(-0.105);
    this.legR = buildLeg(0.105);
    this.body.add(this.legL, this.legR);

    // Articulated Arms with tan hands
    const buildArm = (x: number, tilt: number): THREE.Group => {
      const pivot = new THREE.Group();
      pivot.position.set(x, 0.44, 0.03);
      const limb = new THREE.Mesh(new THREE.CapsuleGeometry(0.046, 0.14, 6, 10), fur);
      limb.position.y = -0.08;
      limb.rotation.z = tilt;
      limb.castShadow = true;
      addInkOutline(limb, 1.1, true);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), cream);
      hand.position.set(-tilt * 0.1, -0.17, 0.02);
      pivot.add(limb, hand);
      return pivot;
    };
    this.armL = buildArm(-0.2, 0.24);
    this.armR = buildArm(0.2, -0.24);
    this.body.add(this.armL, this.armR);

    // Expressive curled storybook tail
    this.tail = new THREE.Group();
    this.tail.position.set(0, 0.26, -0.15);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0.06, -0.24),
      new THREE.Vector3(0, 0.3, -0.36),
      new THREE.Vector3(0, 0.46, -0.24),
      new THREE.Vector3(0, 0.39, -0.13),
    ]);
    const tailMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.038, 8, false), darkFur);
    tailMesh.castShadow = true;
    addInkOutline(tailMesh, 1.12, true);
    this.tail.add(tailMesh);
    this.body.add(this.tail);
  }

  updateAnimation(state: AnimalAnimState): void {
    const { elapsed, moving, sprinting, hidden, caged } = state;
    const activeMove = moving && !caged;
    const animSpd = sprinting ? 16.5 : 11.5;
    const stride = activeMove ? Math.sin(elapsed * animSpd) : 0;
    const hop = activeMove ? Math.abs(stride) * (sprinting ? 0.14 : 0.1) : 0;
    const crouchY = hidden ? 0.8 : 1.0;
    const breathe = activeMove ? 1 : 1 + Math.sin(elapsed * 3.6) * 0.025;

    this.body.position.y = hop;
    this.body.scale.set(1, crouchY * breathe, 1);
    this.body.rotation.x = activeMove ? (sprinting ? 0.16 : 0.08) : 0;

    this.head.rotation.z = activeMove ? Math.sin(elapsed * animSpd * 0.5) * 0.06 : Math.sin(elapsed * 2.2) * 0.04;
    this.legL.rotation.x = stride * 0.72;
    this.legR.rotation.x = -stride * 0.72;
    this.armL.rotation.x = -stride * 0.62;
    this.armR.rotation.x = stride * 0.62;
    this.tail.rotation.z = Math.sin(elapsed * (activeMove ? 8.5 : 4.2)) * 0.28;
    this.tail.rotation.x = activeMove ? -0.15 : 0;
  }
}

function makeNetMeshTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);
  ctx.fillStyle = 'rgba(246, 236, 206, 0.24)';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(130, 106, 72, 0.85)';
  ctx.lineWidth = 3;
  const step = 16;
  for (let i = -128; i <= 256; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 128, 128);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i, 128);
    ctx.lineTo(i + 128, 0);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

let cachedNetTex: THREE.CanvasTexture | null = null;
function getNetTexture(): THREE.CanvasTexture {
  if (!cachedNetTex) cachedNetTex = makeNetMeshTexture();
  return cachedNetTex;
}

export interface ArticulatedKeeper {
  root: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  armL: THREE.Group;
  netGroup: THREE.Group;
  netRig: THREE.Group;
  netHead: THREE.Group;
  flashlightGroup: THREE.Group;
  flashlightLight: THREE.PointLight;
  visionArc: THREE.Mesh;
  visionMat: THREE.MeshBasicMaterial;
  visionRim: THREE.Line;
  visionRimMat: THREE.LineBasicMaterial;
  hearingRing: THREE.Mesh;
  hearingMat: THREE.MeshBasicMaterial;
  alertBadge: THREE.Group;
  questionBadge: THREE.Group;
}

export function buildKeeper3D(): ArticulatedKeeper {
  const root = new THREE.Group();
  const khakiTex = makeKhakiTexture();
  const khaki = toonMat(0xffffff, { map: khakiTex });
  const trousers = toonMat(0x88724e);
  const bootMat = toonMat(0x634022);
  const skin = toonMat(0xf5cda4);
  const hairMat = toonMat(0x5c3a1f);
  const hatMat = toonMat(0xe4cb96);
  const bandMat = toonMat(0x6e4b28);
  const buckleMat = toonMat(0xf2c249);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x221710 });
  const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

  const buildKeeperLeg = (x: number): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.34, 0);
    const shortLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.078, 0.16, 10), trousers);
    shortLeg.position.y = -0.06;
    shortLeg.castShadow = true;
    const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.056, 0.14, 10), skin);
    calf.position.y = -0.19;
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.17), bootMat);
    boot.position.set(0, -0.28, 0.03);
    boot.castShadow = true;
    addInkOutline(boot, 1.09, true);
    pivot.add(shortLeg, calf, boot);
    return pivot;
  };

  const legL = buildKeeperLeg(-0.11);
  const legR = buildKeeperLeg(0.11);
  root.add(legL, legR);

  // Safari shirt torso + belt + brass buckle
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.225, 0.44, 14), khaki);
  torso.position.y = 0.54;
  torso.castShadow = true;
  addInkOutline(torso, 1.07, true);
  root.add(torso);

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.232, 0.232, 0.065, 14), bandMat);
  belt.position.y = 0.37;
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.075, 0.05), buckleMat);
  buckle.position.set(0, 0.37, 0.225);
  const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.11, 0.08), bandMat);
  pouch.position.set(-0.22, 0.36, 0.04);
  root.add(belt, buckle, pouch);

  // Expressive head with eyes, brows, nose & friendly smile
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.195, 16, 14), skin);
  head.position.y = 0.9;
  head.castShadow = true;
  addInkOutline(head, 1.07, true);
  root.add(head);

  const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.198, 12, 10, 0, Math.PI * 2, 0.35, 1.3), hairMat);
  hairBack.position.set(0, 0.91, -0.025);
  root.add(hairBack);

  [-0.062, 0.062].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), eyeMat);
    eye.position.set(ex, 0.91, 0.175);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 6), glintMat);
    glint.position.set(ex + 0.009, 0.92, 0.198);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.015, 0.018), hairMat);
    brow.position.set(ex, 0.96, 0.172);
    root.add(eye, glint, brow);
  });
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), toonMat(0xe5ae84));
  nose.position.set(0, 0.875, 0.195);
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.009, 6, 10, Math.PI * 0.8), eyeMat);
  smile.rotation.z = Math.PI * 1.1;
  smile.position.set(0, 0.84, 0.182);
  root.add(nose, smile);

  // Pith safari helmet with ink outline
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.042, 18), hatMat);
  brim.position.y = 1.03;
  brim.castShadow = true;
  addInkOutline(brim, 1.06, true);
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.205, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hatMat
  );
  dome.position.y = 1.03;
  dome.castShadow = true;
  addInkOutline(dome, 1.07, true);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.052, 16), bandMat);
  band.position.y = 1.05;
  root.add(brim, dome, band);

  // Left arm (swings freely in daytime; holds warm flashlight in Twilight night mode!)
  const armL = new THREE.Group();
  armL.position.set(-0.24, 0.68, 0);
  const sleeveL = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.18, 6, 8), khaki);
  sleeveL.position.y = -0.11;
  sleeveL.castShadow = true;
  const handL = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 8), skin);
  handL.position.y = -0.24;
  armL.add(sleeveL, handL);

  const flashlightGroup = new THREE.Group();
  flashlightGroup.position.set(0, -0.23, 0.08);
  const torchBody = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.03, 0.18, 8), toonMat(0x2d3439));
  torchBody.rotation.x = Math.PI / 2;
  const torchLens = new THREE.Mesh(new THREE.CircleGeometry(0.035, 10), new THREE.MeshBasicMaterial({ color: 0xfff2b2 }));
  torchLens.position.z = 0.095;
  const flashlightLight = new THREE.PointLight(0xffe194, 2.2, 5.5, 1.4);
  flashlightLight.position.set(0, 0.05, 0.32);
  flashlightGroup.add(torchBody, torchLens, flashlightLight);
  flashlightGroup.visible = false;
  armL.add(flashlightGroup);
  root.add(armL);

  // Right arm holding the capture net pole (swings down & pins the animal directly with its own net!)
  const netGroup = new THREE.Group();
  netGroup.position.set(0.22, 0.66, 0.02);

  const armR = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.18, 6, 8), khaki);
  armR.position.set(0, -0.09, 0.07);
  armR.rotation.x = 0.62;
  armR.castShadow = true;
  const handR = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 8), skin);
  handR.position.set(0, -0.18, 0.16);
  netGroup.add(armR, handR);

  // Pole + ferrule attached to hand
  const netRig = new THREE.Group();
  netRig.position.set(0.0, -0.18, 0.17);
  netRig.rotation.x = 0.58;

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, 0.82, 8), toonMat(0x82532a));
  pole.position.y = 0.3;
  pole.castShadow = true;
  const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.026, 0.07, 8), toonMat(0xd4aa4a));
  ferrule.position.y = 0.7;
  netRig.add(pole, ferrule);

  // Net hoop & mesh scoop pivoted at ferrule tip so it smoothly scales up to fit any trapped animal!
  const netHead = new THREE.Group();
  netHead.position.set(0, 0.72, 0);

  const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.022, 8, 20), toonMat(0x9a6434));
  hoop.scale.set(0.96, 1.08, 1);
  hoop.position.y = 0.19;
  hoop.castShadow = true;
  addInkOutline(hoop, 1.1, true);

  const scoopGeo = new THREE.SphereGeometry(0.188, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56);
  const scoopMat = new THREE.MeshStandardMaterial({
    map: getNetTexture(),
    transparent: true,
    opacity: 0.94,
    side: THREE.DoubleSide,
    roughness: 0.9,
    depthWrite: false,
  });
  const scoop = new THREE.Mesh(scoopGeo, scoopMat);
  scoop.rotation.x = -Math.PI / 2;
  scoop.scale.set(0.96, 1.75, 1.08);
  scoop.position.set(0, 0.19, -0.01);

  netHead.add(hoop, scoop);
  netRig.add(netHead);
  netGroup.add(netRig);
  root.add(netGroup);

  // Wider ~110° awareness wedge (r=4.1m; soft white in day, warm amber when suspicious, red when chasing)
  const r = 4.0;
  const half = 0.96;
  const coneGeo = new THREE.CircleGeometry(r, 28, -half, half * 2);
  coneGeo.rotateX(-Math.PI / 2);
  coneGeo.rotateY(-Math.PI / 2);
  const visionMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.09,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const visionArc = new THREE.Mesh(coneGeo, visionMat);
  visionArc.position.y = 0.03;
  root.add(visionArc);

  const rimPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 24; i++) {
    const a = -half + (half * 2 * i) / 24;
    rimPts.push(new THREE.Vector3(Math.sin(a) * r, 0.035, Math.cos(a) * r));
  }
  const visionRimMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3 });
  const visionRim = new THREE.Line(new THREE.BufferGeometry().setFromPoints(rimPts), visionRimMat);
  root.add(visionRim);

  // Subtle 360° close awareness / hearing ring around the keeper
  const hearGeo = new THREE.RingGeometry(1.62, 1.72, 32);
  hearGeo.rotateX(-Math.PI / 2);
  const hearingMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const hearingRing = new THREE.Mesh(hearGeo, hearingMat);
  hearingRing.position.y = 0.028;
  root.add(hearingRing);

  // Floating 3D '!' red Chase badge
  const alertBadge = new THREE.Group();
  alertBadge.position.set(0, 1.65, 0);
  const disc = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), new THREE.MeshBasicMaterial({ color: 0xe84834 }));
  addInkOutline(disc, 1.12, true);
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.16, 0.06), new THREE.MeshBasicMaterial({ color: 0xfff8e6 }));
  bar.position.set(0, 0.04, 0.16);
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 6), new THREE.MeshBasicMaterial({ color: 0xfff8e6 }));
  dot.position.set(0, -0.08, 0.16);
  alertBadge.add(disc, bar, dot);
  alertBadge.visible = false;
  root.add(alertBadge);

  // Floating 3D '?' amber Suspicious / Search badge
  const questionBadge = new THREE.Group();
  questionBadge.position.set(0, 1.65, 0);
  const qDisc = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), new THREE.MeshBasicMaterial({ color: 0xf4b63f }));
  addInkOutline(qDisc, 1.12, true);
  const qHook = new THREE.Mesh(
    new THREE.TorusGeometry(0.052, 0.02, 6, 12, Math.PI * 1.45),
    new THREE.MeshBasicMaterial({ color: 0x2a1a08 })
  );
  qHook.rotation.z = -0.35;
  qHook.position.set(0, 0.055, 0.165);
  const qDot = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 6), new THREE.MeshBasicMaterial({ color: 0x2a1a08 }));
  qDot.position.set(0, -0.075, 0.165);
  questionBadge.add(qDisc, qHook, qDot);
  questionBadge.visible = false;
  root.add(questionBadge);

  return {
    root,
    legL,
    legR,
    armL,
    netGroup,
    netRig,
    netHead,
    flashlightGroup,
    flashlightLight,
    visionArc,
    visionMat,
    visionRim,
    visionRimMat,
    hearingRing,
    hearingMat,
    alertBadge,
    questionBadge,
  };
}

export interface LiveEnclosure {
  group: THREE.Group;
  giraffes: THREE.Group[];
}

export function buildGiraffeEnclosure3D(x: number, z: number, rx: number, rz: number): LiveEnclosure {
  const group = new THREE.Group();
  group.position.set(x, 0, z);

  // Warm savanna meadow floor inside enclosure
  const floor = new THREE.Mesh(
    new THREE.CylinderGeometry(rx, rx * 1.03, 0.08, 24),
    toonMat(0xc4b06a)
  );
  floor.scale.set(1, 1, rz / rx);
  floor.position.y = 0.02;
  floor.receiveShadow = true;
  group.add(floor);

  // Rustic wooden oval fence posts & rails around enclosure
  const woodMat = toonMat(0x8f5f35);
  const railMat = toonMat(0xaa7846);
  const posts = 14;
  for (let i = 0; i < posts; i++) {
    const a1 = (i / posts) * Math.PI * 2;
    const a2 = ((i + 1) / posts) * Math.PI * 2;
    const p1x = Math.cos(a1) * rx;
    const p1z = Math.sin(a1) * rz;
    const p2x = Math.cos(a2) * rx;
    const p2z = Math.sin(a2) * rz;

    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.062, 0.64, 7), woodMat);
    post.position.set(p1x, 0.32, p1z);
    post.castShadow = true;
    group.add(post);

    const len = Math.hypot(p2x - p1x, p2z - p1z);
    const ang = Math.atan2(p2z - p1z, p2x - p1x);
    [0.24, 0.46].forEach((ry) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.05, 0.045), railMat);
      rail.position.set((p1x + p2x) / 2, ry, (p1z + p2z) / 2);
      rail.rotation.y = -ang;
      rail.castShadow = true;
      group.add(rail);
    });
  }

  // Wooden signboard on the front edge ("GIRAFFE MEADOW")
  const signCanvas = document.createElement('canvas');
  signCanvas.width = 256;
  signCanvas.height = 64;
  const sctx = signCanvas.getContext('2d')!;
  sctx.fillStyle = '#6c4424';
  sctx.fillRect(0, 0, 256, 64);
  sctx.strokeStyle = '#d4a464';
  sctx.lineWidth = 6;
  sctx.strokeRect(4, 4, 248, 56);
  sctx.fillStyle = '#fff5dc';
  sctx.font = 'bold 24px Inter, sans-serif';
  sctx.textAlign = 'center';
  sctx.textBaseline = 'middle';
  sctx.fillText('GIRAFFE MEADOW', 128, 33);
  const signTex = new THREE.CanvasTexture(signCanvas);
  signTex.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(1.15, 0.28, 0.06),
    [woodMat, woodMat, woodMat, woodMat, new THREE.MeshBasicMaterial({ map: signTex }), woodMat]
  );
  sign.position.set(0, 0.42, rz + 0.06);
  group.add(sign);

  // Two cute toon-shaded 3D giraffes!
  const buildGiraffe = (gx: number, gz: number, rotY: number, scale: number): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(gx, 0.05, gz);
    g.rotation.y = rotY;
    g.scale.setScalar(scale);

    const coat = toonMat(0xf0be54);
    const spot = toonMat(0x9a5624);
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.3, 6, 10), coat);
    body.rotation.z = Math.PI / 2;
    body.position.y = 0.54;
    body.castShadow = true;
    addInkOutline(body, 1.07, false);
    g.add(body);

    // 4 slender legs
    [
      [-0.14, -0.09],
      [0.14, -0.09],
      [-0.14, 0.09],
      [0.14, 0.09],
    ].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.032, 0.48, 7), coat);
      leg.position.set(lx, 0.24, lz);
      leg.castShadow = true;
      g.add(leg);
    });

    // Long neck + spots + head + ossicones
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.72, 9), coat);
    neck.position.set(0.22, 0.92, 0);
    neck.rotation.z = -0.18;
    neck.castShadow = true;
    addInkOutline(neck, 1.08, false);
    g.add(neck);

    const head = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.12, 6, 10), coat);
    head.rotation.z = Math.PI / 2;
    head.position.set(0.32, 1.28, 0);
    head.castShadow = true;
    addInkOutline(head, 1.08, false);
    g.add(head);

    [-0.04, 0.04].forEach((oz) => {
      const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.1, 6), spot);
      horn.position.set(0.27, 1.38, oz);
      g.add(horn);
    });

    // Cute brown spots on torso & neck
    [
      [0, 0.62, 0.16],
      [-0.12, 0.56, 0.16],
      [0.2, 0.88, 0.08],
      [0.24, 1.06, 0.07],
    ].forEach(([sx, sy, sz]) => {
      const sp = new THREE.Mesh(new THREE.SphereGeometry(0.042, 6, 6), spot);
      sp.position.set(sx, sy, sz);
      g.add(sp);
    });

    return g;
  };

  const g1 = buildGiraffe(-0.48, -0.1, 0.65, 0.96);
  const g2 = buildGiraffe(0.45, 0.08, -2.2, 0.82);
  group.add(g1, g2);

  return { group, giraffes: [g1, g2] };
}

export interface ParkLamp {
  group: THREE.Group;
  bulbMat: THREE.MeshBasicMaterial;
  light: THREE.PointLight;
  pool: THREE.Mesh;
}

export function buildLamppost3D(x: number, z: number): ParkLamp {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  const iron = toonMat(0x23292d);

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.055, 1.85, 8), iron);
  pole.position.y = 0.92;
  pole.castShadow = true;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.14, 6), iron);
  cap.position.y = 1.98;
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xe8e2cc });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), bulbMat);
  bulb.position.y = 1.84;

  const light = new THREE.PointLight(0xffcf70, 0, 6.2, 1.4);
  light.position.set(0, 1.78, 0);

  const pool = new THREE.Mesh(
    new THREE.CircleGeometry(2.25, 24),
    new THREE.MeshBasicMaterial({
      color: 0xffd57a,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    })
  );
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.025;
  pool.visible = false;

  group.add(pole, cap, bulb, light, pool);
  return { group, bulbMat, light, pool };
}

export function buildCardboardBox3D(size = 0.72): THREE.Group {
  const g = new THREE.Group();
  const boxMat = toonMat(0xc79558);
  const tapeMat = toonMat(0xe5c792);
  const body = new THREE.Mesh(new THREE.BoxGeometry(size, size * 0.85, size), boxMat);
  body.position.y = (size * 0.85) / 2;
  body.castShadow = true;
  addInkOutline(body, 1.06, true);
  const tape = new THREE.Mesh(new THREE.BoxGeometry(size + 0.01, 0.08, size * 0.22), tapeMat);
  tape.position.y = size * 0.85 - 0.02;
  g.add(body, tape);
  return g;
}

export function buildAcaciaTree3D(tint: number): THREE.Group {
  const g = new THREE.Group();
  const barkTex = makeBarkTexture();
  const foliageTex = makeFoliageTexture();

  const trunkMat = toonMat(0xffffff, { map: barkTex });
  const vineMat = toonMat(0x5da038);
  const leafDark = toonMat(new THREE.Color(tint).multiplyScalar(0.84).getHex(), { map: foliageTex });
  const leafMid = toonMat(new THREE.Color(tint).lerp(new THREE.Color(0xffffff), 0.16).getHex(), { map: foliageTex });
  const leafTop = toonMat(new THREE.Color(tint).lerp(new THREE.Color(0xdef07c), 0.48).getHex(), { map: foliageTex });

  // Flared storybook trunk with root buttresses
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.34, 1.5, 10), trunkMat);
  trunk.position.y = 0.75;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  addInkOutline(trunk, 1.06, false);
  g.add(trunk);

  // Subtle curling vine wrapping around trunk (matching cover.jpg!)
  const vinePts: THREE.Vector3[] = [];
  for (let i = 0; i <= 14; i++) {
    const f = i / 14;
    const a = f * Math.PI * 2.4;
    const r = 0.31 - f * 0.12;
    vinePts.push(new THREE.Vector3(Math.cos(a) * r, 0.18 + f * 1.15, Math.sin(a) * r));
  }
  const vine = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(vinePts), 16, 0.026, 5, false), vineMat);
  g.add(vine);

  const puffs: [number, number, number, number, THREE.Material][] = [
    [-0.6, 1.56, 0.12, 0.58, leafDark],
    [0.6, 1.6, -0.15, 0.6, leafDark],
    [0, 1.74, 0, 0.76, leafMid],
    [-0.4, 1.92, -0.25, 0.52, leafMid],
    [0.38, 1.96, 0.25, 0.54, leafTop],
    [0.05, 2.2, 0.05, 0.52, leafTop],
  ];
  puffs.forEach(([x, y, z, r, mat]) => {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), mat);
    m.scale.set(1.14, 0.78, 1.06);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    addInkOutline(m, 1.055, false);
    g.add(m);
  });
  return g;
}

export function buildKiosk3D(): THREE.Group {
  const g = new THREE.Group();
  const woodTex = makeWoodPlankTexture(2, 1);
  const thatchTex = makeThatchTexture();

  const wood = toonMat(0xffffff, { map: woodTex });
  const darkWood = toonMat(0x6b4524);
  const trim = toonMat(0xd4a468);
  const thatch = toonMat(0xffffff, { map: thatchTex });
  const ridgeMat = toonMat(0xb68648);

  // Back interior shade box
  const interior = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.92, 0.94), toonMat(0x4d341f));
  interior.position.y = 1.08;
  g.add(interior);

  const base = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.66, 1.12), wood);
  base.position.y = 0.33;
  base.castShadow = true;
  base.receiveShadow = true;
  addInkOutline(base, 1.045, false);
  g.add(base);

  const counter = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.11, 1.28), trim);
  counter.position.y = 0.69;
  counter.castShadow = true;
  addInkOutline(counter, 1.04, false);
  g.add(counter);

  [
    [-0.8, -0.47],
    [0.8, -0.47],
    [-0.8, 0.47],
    [0.8, 0.47],
  ].forEach(([px, pz]) => {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.92, 0.12), darkWood);
    post.position.set(px, 1.14, pz);
    post.castShadow = true;
    g.add(post);
  });

  // Layered thatch hip roof with textured golden straw + ridge log!
  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.62, 0.78, 4), thatch);
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(1.2, 1, 0.88);
  roof.position.y = 1.92;
  roof.castShadow = true;
  roof.receiveShadow = true;
  addInkOutline(roof, 1.045, false);
  g.add(roof);

  const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.15, 8), ridgeMat);
  ridge.rotation.z = Math.PI / 2;
  ridge.position.y = 2.3;
  g.add(ridge);

  // Potted fern + silver watering can on/beside counter (matching cover.jpg!)
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.07, 0.14, 8), toonMat(0xc96c44));
  pot.position.set(0.48, 0.81, 0.28);
  const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.13, 0), toonMat(0x54983d));
  bush.position.set(0.48, 0.95, 0.28);
  const canBody = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.2, 10), toonMat(0x9fb0b8));
  canBody.position.set(-0.35, 0.84, 0.34);
  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.035, 0.2, 6), toonMat(0x9fb0b8));
  spout.rotation.z = -0.8;
  spout.position.set(-0.2, 0.89, 0.34);
  g.add(pot, bush, canBody, spout);

  return g;
}

export function buildBarrel3D(): THREE.Group {
  const g = new THREE.Group();
  const woodTex = makeWoodPlankTexture(1, 1);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.56, 12), toonMat(0xffffff, { map: woodTex }));
  barrel.position.y = 0.28;
  barrel.castShadow = true;
  addInkOutline(barrel, 1.07, false);
  g.add(barrel);
  const hoopMat = toonMat(0x3b3d3e);
  [0.14, 0.42].forEach((y) => {
    const h = new THREE.Mesh(new THREE.TorusGeometry(0.238, 0.02, 6, 14), hoopMat);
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
  addInkOutline(ring, 1.12, true);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.56, 10), gold);
  shaft.rotation.z = Math.PI / 2;
  shaft.position.x = 0.14;
  addInkOutline(shaft, 1.12, true);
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
    addInkOutline(ball, 1.09, false);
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
