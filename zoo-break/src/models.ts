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
import {
  JointedLimb,
  addDetailedEyes,
  buildJointedLimb,
  buildLatheMesh,
} from './animals/AnatomyHelpers';

export {
  makeBrickTexture,
  makePathOverlayTexture,
  makeSeamlessMeadowTexture,
  toonMat,
} from './materials';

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
  private legL: JointedLimb;
  private legR: JointedLimb;
  private armL: JointedLimb;
  private armR: JointedLimb;

  constructor() {
    super();

    const furTex = makeFurTexture();
    const fur = toonMat(0xffffff, { map: furTex });
    const darkFur = toonMat(0x7a4622);
    const cream = toonMat(0xf5dab0);
    const cheekMat = toonMat(0xf09d82);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x20150e });
    const noseMat = toonMat(0xc97b58);

    // Anatomically tapered monkey torso (narrow waist -> broad chest -> sculpted shoulders)
    const torso = buildLatheMesh(
      [
        [0.01, 0.16],
        [0.145, 0.19],
        [0.165, 0.27],
        [0.145, 0.37],
        [0.175, 0.47],
        [0.155, 0.54],
        [0.085, 0.58],
        [0.01, 0.59],
      ],
      fur,
      16,
      1.065
    );
    this.body.add(torso);

    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.135, 14, 12), cream);
    belly.scale.set(0.92, 1.22, 0.62);
    belly.position.set(0, 0.37, 0.12);
    this.body.add(belly);

    // Expressive sculpted Head group
    this.head = new THREE.Group();
    this.head.position.set(0, 0.68, 0.04);
    this.body.add(this.head);

    const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.215, 18, 16), fur);
    cranium.scale.set(1.0, 0.96, 1.04);
    cranium.castShadow = true;
    addInkOutline(cranium, 1.065, true);
    this.head.add(cranium);

    // Heart-shaped cream face mask + sculpted cheekbones & muzzle
    const upperFaceL = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 10), cream);
    upperFaceL.position.set(-0.06, 0.025, 0.145);
    upperFaceL.scale.set(1.0, 1.06, 0.55);
    const upperFaceR = upperFaceL.clone();
    upperFaceR.position.x = 0.06;
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.132, 14, 12), cream);
    muzzle.position.set(0, -0.055, 0.165);
    muzzle.scale.set(1.12, 0.78, 0.82);
    this.head.add(upperFaceL, upperFaceR, muzzle);

    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 8), noseMat);
    nose.scale.set(1.25, 0.8, 0.75);
    nose.position.set(0, -0.02, 0.262);
    this.head.add(nose);

    const smile = new THREE.Mesh(
      new THREE.TorusGeometry(0.055, 0.011, 6, 12, Math.PI * 0.85),
      eyeMat
    );
    smile.rotation.z = Math.PI * 1.075;
    smile.position.set(0, -0.068, 0.248);
    this.head.add(smile);

    addDetailedEyes(this.head, 0.07, 0.032, 0.205, 0.038, darkFur);
    [-0.105, 0.105].forEach((cx) => {
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), cheekMat);
      cheek.scale.set(1.2, 0.72, 0.4);
      cheek.position.set(cx, -0.045, 0.205);
      this.head.add(cheek);
    });

    // Big sculpted ears with inner ear rims
    [-0.215, 0.215].forEach((ex) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.092, 12, 10), fur);
      ear.scale.set(0.95, 1.02, 0.58);
      ear.position.set(ex, 0.01, 0.01);
      ear.castShadow = true;
      addInkOutline(ear, 1.09, true);
      const inner = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 8), cream);
      inner.scale.set(0.92, 0.95, 0.42);
      inner.position.set(ex, 0.01, 0.05);
      this.head.add(ear, inner);
    });

    // Swept head fur tufts
    const tuft1 = new THREE.Mesh(new THREE.ConeGeometry(0.046, 0.13, 6), darkFur);
    tuft1.position.set(-0.01, 0.225, 0.01);
    tuft1.rotation.set(-0.22, 0, 0.15);
    const tuft2 = new THREE.Mesh(new THREE.ConeGeometry(0.034, 0.1, 6), fur);
    tuft2.position.set(0.045, 0.205, 0.02);
    tuft2.rotation.set(-0.18, 0, -0.25);
    this.head.add(tuft1, tuft2);

    // 2-Joint Articulated Legs (thigh -> knee -> shin -> grasping foot)
    this.legL = buildJointedLimb({
      x: -0.105,
      y: 0.24,
      z: 0,
      upperLen: 0.12,
      lowerLen: 0.11,
      upperRTop: 0.056,
      upperRBot: 0.046,
      lowerRTop: 0.044,
      lowerRBot: 0.038,
      upperMat: fur,
      footMat: cream,
      footSize: [0.1, 0.058, 0.15],
    });
    this.legR = buildJointedLimb({
      x: 0.105,
      y: 0.24,
      z: 0,
      upperLen: 0.12,
      lowerLen: 0.11,
      upperRTop: 0.056,
      upperRBot: 0.046,
      lowerRTop: 0.044,
      lowerRBot: 0.038,
      upperMat: fur,
      footMat: cream,
      footSize: [0.1, 0.058, 0.15],
    });
    this.body.add(this.legL.hip, this.legR.hip);

    // 2-Joint Articulated Arms (upper arm -> elbow -> forearm -> nimble hand)
    this.armL = buildJointedLimb({
      x: -0.19,
      y: 0.49,
      z: 0.02,
      upperLen: 0.12,
      lowerLen: 0.115,
      upperRTop: 0.046,
      upperRBot: 0.038,
      lowerRTop: 0.036,
      lowerRBot: 0.032,
      upperMat: fur,
      footMat: cream,
      footSize: [0.085, 0.065, 0.095],
      footOffsetZ: 0.015,
    });
    this.armL.hip.rotation.z = 0.22;
    this.armR = buildJointedLimb({
      x: 0.19,
      y: 0.49,
      z: 0.02,
      upperLen: 0.12,
      lowerLen: 0.115,
      upperRTop: 0.046,
      upperRBot: 0.038,
      lowerRTop: 0.036,
      lowerRBot: 0.032,
      upperMat: fur,
      footMat: cream,
      footSize: [0.085, 0.065, 0.095],
      footOffsetZ: 0.015,
    });
    this.armR.hip.rotation.z = -0.22;
    this.body.add(this.armL.hip, this.armR.hip);

    // Expressive curled prehensile tail
    this.tail = new THREE.Group();
    this.tail.position.set(0, 0.25, -0.14);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0.06, -0.24),
      new THREE.Vector3(0, 0.3, -0.36),
      new THREE.Vector3(0, 0.46, -0.24),
      new THREE.Vector3(0, 0.39, -0.13),
    ]);
    const tailMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.036, 8, false), darkFur);
    tailMesh.castShadow = true;
    addInkOutline(tailMesh, 1.12, true);
    this.tail.add(tailMesh);
    this.body.add(this.tail);
  }

  updateAnimation(state: AnimalAnimState): void {
    const { elapsed, moving, sprinting, hidden, caged, cheer } = state;
    const activeMove = moving && !caged;
    const animSpd = sprinting ? 17 : 12;
    const stride = activeMove ? Math.sin(elapsed * animSpd) : 0;
    const hop = cheer
      ? Math.abs(Math.sin(elapsed * 8.5)) * 0.14
      : activeMove
        ? Math.abs(stride) * (sprinting ? 0.13 : 0.09)
        : 0;
    const crouchY = hidden ? 0.82 : 1.0;
    const breathe = activeMove ? 1 : 1 + Math.sin(elapsed * 3.6) * 0.025;

    this.body.position.y = hop;
    this.body.scale.set(1, crouchY * breathe, 1);
    this.body.rotation.x = activeMove ? (sprinting ? 0.2 : 0.1) : 0;

    this.head.rotation.z = activeMove ? Math.sin(elapsed * animSpd * 0.5) * 0.06 : Math.sin(elapsed * 2.2) * 0.04;
    this.head.rotation.y = activeMove ? 0 : Math.sin(elapsed * 1.6) * 0.14;

    // 2-joint knee & elbow articulation!
    this.legL.hip.rotation.x = stride * 0.78;
    this.legL.knee.rotation.x = activeMove ? Math.max(0, -stride) * 0.85 + 0.12 : 0.1;
    this.legR.hip.rotation.x = -stride * 0.78;
    this.legR.knee.rotation.x = activeMove ? Math.max(0, stride) * 0.85 + 0.12 : 0.1;

    this.armL.hip.rotation.x = -stride * 0.68;
    this.armL.knee.rotation.x = activeMove ? -0.35 - Math.max(0, stride) * 0.45 : -0.18;
    this.armR.hip.rotation.x = stride * 0.68;
    this.armR.knee.rotation.x = activeMove ? -0.35 - Math.max(0, -stride) * 0.45 : -0.18;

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
  headGroup: THREE.Group;
  legL: THREE.Group;
  kneeL: THREE.Group;
  legR: THREE.Group;
  kneeR: THREE.Group;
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
  dizzyGroup: THREE.Group;
}

export function buildKeeper3D(): ArticulatedKeeper {
  const root = new THREE.Group();
  const khakiTex = makeKhakiTexture();
  const khaki = toonMat(0xffffff, { map: khakiTex });
  const darkKhaki = toonMat(0x9a8255);
  const trousers = toonMat(0x88724e);
  const bootMat = toonMat(0x5c391d);
  const skin = toonMat(0xf5cda4);
  const hairMat = toonMat(0x543318);
  const hatMat = toonMat(0xe7cf9a);
  const bandMat = toonMat(0x6e4b28);
  const buckleMat = toonMat(0xf2c249);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x221710 });

  // 2-Joint Articulated Legs (khaki safari shorts -> knee -> calf -> hiking boot!)
  const legLimbL = buildJointedLimb({
    x: -0.105,
    y: 0.36,
    z: 0,
    upperLen: 0.16,
    lowerLen: 0.15,
    upperRTop: 0.082,
    upperRBot: 0.072,
    lowerRTop: 0.056,
    lowerRBot: 0.048,
    upperMat: trousers,
    lowerMat: skin,
    footMat: bootMat,
    footSize: [0.115, 0.09, 0.185],
    footOffsetZ: 0.032,
  });
  const legLimbR = buildJointedLimb({
    x: 0.105,
    y: 0.36,
    z: 0,
    upperLen: 0.16,
    lowerLen: 0.15,
    upperRTop: 0.082,
    upperRBot: 0.072,
    lowerRTop: 0.056,
    lowerRBot: 0.048,
    upperMat: trousers,
    lowerMat: skin,
    footMat: bootMat,
    footSize: [0.115, 0.09, 0.185],
    footOffsetZ: 0.032,
  });
  root.add(legLimbL.hip, legLimbR.hip);

  // Tapered safari jacket torso with sculpted shoulders, collar, epaulettes & utility belt
  const torso = buildLatheMesh(
    [
      [0.01, 0.31],
      [0.215, 0.33],
      [0.195, 0.43],
      [0.225, 0.57],
      [0.235, 0.69],
      [0.19, 0.76],
      [0.09, 0.79],
      [0.01, 0.8],
    ],
    khaki,
    16,
    1.06
  );
  root.add(torso);

  // Collar & shoulder epaulettes
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.028, 8, 14), darkKhaki);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.775;
  root.add(collar);
  [-0.2, 0.2].forEach((sx) => {
    const ep = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.025, 0.055), bandMat);
    ep.position.set(sx, 0.755, 0);
    ep.rotation.z = sx > 0 ? -0.22 : 0.22;
    root.add(ep);
  });

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.208, 0.212, 0.068, 16), bandMat);
  belt.position.y = 0.42;
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.078, 0.052), buckleMat);
  buckle.position.set(0, 0.42, 0.205);
  const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.115, 0.08), bandMat);
  pouch.position.set(-0.215, 0.41, 0.04);
  root.add(belt, buckle, pouch);

  // Articulated Head Group (turns left/right during scans & locks onto target!)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.91, 0);
  root.add(headGroup);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.075, 0.1, 10), skin);
  neck.position.y = -0.11;
  headGroup.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 14), skin);
  head.scale.set(0.98, 1.04, 1.0);
  head.castShadow = true;
  addInkOutline(head, 1.065, true);
  headGroup.add(head);

  const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.195, 12, 10, 0, Math.PI * 2, 0.35, 1.35), hairMat);
  hairBack.position.set(0, 0.01, -0.025);
  headGroup.add(hairBack);

  [-0.185, 0.185].forEach((ex) => {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), skin);
    ear.scale.set(0.55, 1.0, 0.8);
    ear.position.set(ex, 0.0, 0);
    headGroup.add(ear);
  });

  addDetailedEyes(headGroup, 0.062, 0.022, 0.165, 0.029, hairMat);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), toonMat(0xe5ae84));
  nose.scale.set(0.95, 1.15, 1.1);
  nose.position.set(0, -0.015, 0.192);
  const stacheL = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, 0.045, 4, 6), hairMat);
  stacheL.rotation.z = Math.PI / 2 - 0.2;
  stacheL.position.set(-0.032, -0.052, 0.185);
  const stacheR = stacheL.clone();
  stacheR.rotation.z = Math.PI / 2 + 0.2;
  stacheR.position.x = 0.032;
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.008, 6, 10, Math.PI * 0.8), eyeMat);
  smile.rotation.z = Math.PI * 1.1;
  smile.position.set(0, -0.068, 0.176);
  headGroup.add(nose, stacheL, stacheR, smile);

  // Sculpted pith safari helmet with curved contoured brim & top vent button
  const brim = buildLatheMesh(
    [
      [0.19, 0.12],
      [0.28, 0.115],
      [0.345, 0.095],
      [0.35, 0.115],
      [0.27, 0.145],
      [0.205, 0.15],
    ],
    hatMat,
    20,
    1.055
  );
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(0.206, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hatMat
  );
  dome.position.y = 0.125;
  dome.castShadow = true;
  addInkOutline(dome, 1.065, true);
  const hatButton = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.042, 0.025, 10), hatMat);
  hatButton.position.y = 0.335;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.212, 0.214, 0.054, 18), bandMat);
  band.position.y = 0.15;
  headGroup.add(brim, dome, hatButton, band);

  // Left arm (swings freely in daytime; holds warm flashlight in Twilight night mode!)
  const armL = new THREE.Group();
  armL.position.set(-0.24, 0.71, 0);
  const sleeveL = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.052, 0.14, 8), khaki);
  sleeveL.position.y = -0.07;
  sleeveL.castShadow = true;
  addInkOutline(sleeveL, 1.09, true);
  const forearmL = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.038, 0.13, 8), skin);
  forearmL.position.y = -0.18;
  forearmL.castShadow = true;
  const handL = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), skin);
  handL.position.y = -0.255;
  armL.add(sleeveL, forearmL, handL);

  const flashlightGroup = new THREE.Group();
  flashlightGroup.position.set(0, -0.245, 0.08);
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
  netGroup.position.set(0.22, 0.69, 0.02);

  const armR = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.18, 6, 8), khaki);
  armR.position.set(0, -0.09, 0.07);
  armR.rotation.x = 0.62;
  armR.castShadow = true;
  addInkOutline(armR, 1.09, true);
  const handR = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), skin);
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

  // Extended ~120° long-range awareness wedge (r=6.2m; soft white in day, warm amber when suspicious, red when chasing)
  const r = 6.2;
  const half = 1.06;
  const coneGeo = new THREE.CircleGeometry(r, 32, -half, half * 2);
  coneGeo.rotateX(-Math.PI / 2);
  coneGeo.rotateY(-Math.PI / 2);
  const visionMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.08,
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
  const visionRimMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.28 });
  const visionRim = new THREE.Line(new THREE.BufferGeometry().setFromPoints(rimPts), visionRimMat);
  root.add(visionRim);

  // Subtle 360° close awareness / hearing ring around the keeper
  const hearGeo = new THREE.RingGeometry(1.94, 2.04, 36);
  hearGeo.rotateX(-Math.PI / 2);
  const hearingMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const hearingRing = new THREE.Mesh(hearGeo, hearingMat);
  hearingRing.position.y = 0.028;
  root.add(hearingRing);

  const makeBadgeSprite = (symbol: string, bgHex: string, fgHex: string): THREE.Sprite => {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    // Crisp circular badge with dark ink rim + warm highlight
    ctx.beginPath();
    ctx.arc(64, 64, 54, 0, Math.PI * 2);
    ctx.fillStyle = bgHex;
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#1f160d';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(54, 42, 16, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fill();

    ctx.font = '900 78px "Bricolage Grotesque", "Inter", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(26, 16, 8, 0.55)';
    ctx.strokeText(symbol, 64, 68);
    ctx.fillStyle = fgHex;
    ctx.fillText(symbol, 64, 68);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sp = new THREE.Sprite(mat);
    sp.scale.set(0.52, 0.52, 1);
    sp.renderOrder = 30;
    return sp;
  };

  // Floating crisp '!' red Chase badge
  const alertBadge = new THREE.Group();
  alertBadge.position.set(0, 1.72, 0);
  alertBadge.add(makeBadgeSprite('!', '#e84834', '#fff8e6'));
  alertBadge.visible = false;
  root.add(alertBadge);

  // Floating crisp '?' amber Search / Lured badge
  const questionBadge = new THREE.Group();
  questionBadge.position.set(0, 1.72, 0);
  questionBadge.add(makeBadgeSprite('?', '#f4b63f', '#241606'));
  questionBadge.visible = false;
  root.add(questionBadge);

  // Orbiting 3D golden dizzy stars shown when slipped, bonked, or shaken off a net!
  const dizzyGroup = new THREE.Group();
  dizzyGroup.position.set(0, 1.48, 0);
  const starMat = new THREE.MeshBasicMaterial({ color: 0xffe04a });
  for (let i = 0; i < 3; i++) {
    const ang = (i / 3) * Math.PI * 2;
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), starMat);
    star.position.set(Math.cos(ang) * 0.34, Math.sin(ang * 2) * 0.04, Math.sin(ang) * 0.34);
    addInkOutline(star, 1.15, true);
    dizzyGroup.add(star);
  }
  dizzyGroup.visible = false;
  root.add(dizzyGroup);

  return {
    root,
    headGroup,
    legL: legLimbL.hip,
    kneeL: legLimbL.knee,
    legR: legLimbR.hip,
    kneeR: legLimbR.knee,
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
    dizzyGroup,
  };
}

export interface LiveEnclosure {
  group: THREE.Group;
  animals: BaseAnimalRig[];
}

export function buildMonkeyRig(): BaseAnimalRig {
  return new MonkeyRig();
}

export function buildBananaPeel3D(): THREE.Group {
  const g = new THREE.Group();
  const yellow = toonMat(0xf5cf38);
  const tipMat = toonMat(0x5a3b1a);
  for (let i = 0; i < 3; i++) {
    const ang = (i / 3) * Math.PI * 2;
    const petal = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.16, 6, 8), yellow);
    petal.rotation.z = 1.25;
    petal.rotation.y = ang;
    petal.position.set(Math.cos(ang) * 0.09, 0.05, Math.sin(ang) * 0.09);
    petal.castShadow = true;
    addInkOutline(petal, 1.12, true);
    g.add(petal);
  }
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.036, 0.09, 6), tipMat);
  stem.position.y = 0.1;
  g.add(stem);
  return g;
}

export function buildGiraffeEnclosure3D(
  x: number,
  z: number,
  rx: number,
  rz: number,
  animals: BaseAnimalRig[] = [],
  label = 'GIRAFFE MEADOW',
  floorColor = 0xc4b06a,
  species: string = 'giraffe'
): LiveEnclosure {
  const group = new THREE.Group();
  group.position.set(x, 0, z);

  // Rounded-rectangle paddock contour (feels like a real curated zoo exhibit instead of a random circle!)
  const cornerR = Math.min(rx, rz) * 0.42;
  const hw = rx;
  const hd = rz;
  const shape = new THREE.Shape();
  shape.moveTo(-hw + cornerR, -hd);
  shape.lineTo(hw - cornerR, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + cornerR);
  shape.lineTo(hw, hd - cornerR);
  shape.quadraticCurveTo(hw, hd, hw - cornerR, hd);
  shape.lineTo(-hw + cornerR, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - cornerR);
  shape.lineTo(-hw, -hd + cornerR);
  shape.quadraticCurveTo(-hw, -hd, -hw + cornerR, -hd);

  const isWaterHabitat = species === 'flamingo' || species === 'otter';

  // Stone/mulch curb rim framing the exhibit
  const rimGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.14, bevelEnabled: false });
  rimGeo.rotateX(Math.PI / 2);
  const rim = new THREE.Mesh(rimGeo, toonMat(isWaterHabitat ? 0x8b8575 : 0x7a6544));
  rim.scale.set(1.045, 1, 1.055);
  rim.position.y = 0.08;
  rim.receiveShadow = true;
  group.add(rim);

  // Inner habitat floor (lush turf, warm sand, or shimmering water lagoon)
  const floorGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.1, bevelEnabled: false });
  floorGeo.rotateX(Math.PI / 2);
  const floorMat = isWaterHabitat
    ? new THREE.MeshStandardMaterial({
        color: floorColor,
        roughness: 0.18,
        metalness: 0.1,
        transparent: true,
        opacity: 0.92,
      })
    : toonMat(floorColor);
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.y = 0.11;
  floor.receiveShadow = true;
  group.add(floor);

  // Rustic wooden post-and-rail paddock fence tracing the rounded-rectangle perimeter
  const woodMat = toonMat(0x8a5b32);
  const railMat = toonMat(0xa87544);
  const perimPts = shape.getSpacedPoints(18);
  for (let i = 0; i < perimPts.length - 1; i++) {
    const p1 = perimPts[i];
    const p2 = perimPts[i + 1];
    const p1x = p1.x;
    const p1z = p1.y;
    const p2x = p2.x;
    const p2z = p2.y;

    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.86, 7), woodMat);
    post.position.set(p1x, 0.43, p1z);
    post.castShadow = true;
    group.add(post);

    const len = Math.hypot(p2x - p1x, p2z - p1z);
    const ang = Math.atan2(p2z - p1z, p2x - p1x);
    [0.3, 0.62].forEach((ry) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.065, 0.055), railMat);
      rail.position.set((p1x + p2x) / 2, ry, (p1z + p2z) / 2);
      rail.rotation.y = -ang;
      rail.castShadow = true;
      group.add(rail);
    });
  }

  // Species-specific interior habitat props so every exhibit looks like a real zoo enclosure!
  const rockMat = toonMat(0x968b78);
  const rockDark = toonMat(0x786e5d);
  if (species === 'lion') {
    // Stepped sunning rock kopje + fallen savanna log
    const kopje1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 0), rockMat);
    kopje1.scale.set(1.4, 0.58, 1.0);
    kopje1.position.set(0, 0.36, -rz * 0.28);
    kopje1.castShadow = true;
    kopje1.receiveShadow = true;
    const kopje2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.62, 0), rockDark);
    kopje2.scale.set(1.2, 0.52, 0.9);
    kopje2.position.set(-rx * 0.32, 0.24, -rz * 0.16);
    kopje2.castShadow = true;
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 1.45, 7), toonMat(0x6e4a2b));
    log.rotation.z = Math.PI / 2;
    log.rotation.y = 0.25;
    log.position.set(rx * 0.28, 0.2, rz * 0.26);
    log.castShadow = true;
    group.add(kopje1, kopje2, log);
  } else if (species === 'panda') {
    // Clumps of tall segmented bamboo stalks + zen boulder
    const bamMat = toonMat(0x559c42);
    const leafMat = toonMat(0x3e8232);
    const clusters: [number, number][] = [
      [-rx * 0.55, -rz * 0.38],
      [-rx * 0.45, -rz * 0.28],
      [rx * 0.52, -rz * 0.34],
      [rx * 0.42, -rz * 0.24],
    ];
    clusters.forEach(([bx, bz], idx) => {
      const h = 1.65 + (idx % 2) * 0.55;
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.068, h, 6), bamMat);
      stalk.position.set(bx, h / 2 + 0.05, bz);
      stalk.castShadow = true;
      const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), leafMat);
      crown.scale.set(1.2, 0.65, 1.1);
      crown.position.set(bx, h + 0.08, bz);
      group.add(stalk, crown);
    });
    const zenRock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 1), rockMat);
    zenRock.scale.set(1.2, 0.65, 1.0);
    zenRock.position.set(0, 0.26, -rz * 0.3);
    group.add(zenRock);
  } else if (species === 'giraffe') {
    // Raised wooden hay feeder + shade boulder
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 1.55, 7), woodMat);
    post.position.set(0, 0.78, -rz * 0.34);
    const trough = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.26, 0.45), railMat);
    trough.position.set(0, 1.48, -rz * 0.34);
    const hay = new THREE.Mesh(new THREE.DodecahedronGeometry(0.3, 0), toonMat(0xe0be5a));
    hay.scale.set(1.3, 0.7, 0.9);
    hay.position.set(0, 1.66, -rz * 0.34);
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.52, 0), rockMat);
    rock.scale.set(1.3, 0.55, 1.0);
    rock.position.set(-rx * 0.45, 0.22, rz * 0.22);
    group.add(post, trough, hay, rock);
  } else {
    // Flamingo / Otter lagoon: stepping boulders & shoreline reeds
    [
      [-rx * 0.55, -rz * 0.25, 0.52],
      [rx * 0.52, -rz * 0.32, 0.48],
      [0, -rz * 0.36, 0.42],
    ].forEach(([bx, bz, br]) => {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(br, 0), rockMat);
      rock.scale.set(1.25, 0.55, 1.0);
      rock.position.set(bx, 0.22, bz);
      rock.castShadow = true;
      group.add(rock);
    });
    const reedMat = toonMat(0x4b8f42);
    [-rx * 0.62, rx * 0.6].forEach((rxPos) => {
      const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.85, 5), reedMat);
      tuft.position.set(rxPos, 0.42, rz * 0.25);
      group.add(tuft);
    });
  }

  // Wooden exhibit signboard mounted cleanly on the front viewing rail
  const signCanvas = document.createElement('canvas');
  signCanvas.width = 256;
  signCanvas.height = 64;
  const sctx = signCanvas.getContext('2d')!;
  sctx.fillStyle = '#5c381c';
  sctx.fillRect(0, 0, 256, 64);
  sctx.strokeStyle = '#e0b26c';
  sctx.lineWidth = 6;
  sctx.strokeRect(4, 4, 248, 56);
  sctx.fillStyle = '#fff6df';
  sctx.font = 'bold 21px Inter, sans-serif';
  sctx.textAlign = 'center';
  sctx.textBaseline = 'middle';
  sctx.fillText(label, 128, 33);
  const signTex = new THREE.CanvasTexture(signCanvas);
  signTex.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(1.48, 0.36, 0.08),
    [woodMat, woodMat, woodMat, woodMat, new THREE.MeshBasicMaterial({ map: signTex }), woodMat]
  );
  sign.position.set(0, 0.62, rz + 0.09);
  group.add(sign);

  // Place high-detail BaseAnimalRig spectators inside enclosure spaced by enclosure size
  const sx = Math.max(0.75, rx * 0.38);
  const sz = Math.max(0.18, rz * 0.16);
  const placements: [number, number, number][] = [
    [-sx, sz * 0.4, 0.65],
    [sx, sz * 0.6, -0.78],
  ];
  animals.forEach((rig, idx) => {
    const [gx, gz, rotY] = placements[idx % placements.length];
    rig.root.position.set(gx, 0.12, gz);
    rig.root.rotation.y = rotY;
    group.add(rig.root);
  });

  return { group, animals };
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

export function buildParkBench3D(): THREE.Group {
  const g = new THREE.Group();
  const wood = toonMat(0x9a6738);
  const iron = toonMat(0x283034);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.07, 0.36), wood);
  seat.position.set(0, 0.36, 0);
  seat.castShadow = true;
  seat.receiveShadow = true;
  const back = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.28, 0.06), wood);
  back.position.set(0, 0.56, -0.15);
  back.rotation.x = -0.16;
  back.castShadow = true;
  g.add(seat, back);
  [-0.48, 0.48].forEach((lx) => {
    const legF = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.36, 0.06), iron);
    legF.position.set(lx, 0.18, 0.12);
    const legB = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.62, 0.06), iron);
    legB.position.set(lx, 0.31, -0.14);
    g.add(legF, legB);
  });
  return g;
}

export interface LiveFountain {
  group: THREE.Group;
  droplets: { mesh: THREE.Mesh; angle: number; phase: number; speed: number; radius: number }[];
  ripples: THREE.Mesh[];
}

export function buildZooFountain3D(waterColor = 0x3ba8c4, waterTex?: THREE.Texture): LiveFountain {
  const g = new THREE.Group();
  const stone = toonMat(0xdcd3c0);
  const stoneTrim = toonMat(0xc5baa4);
  const stoneDark = toonMat(0x8e8471);

  const waterMat = new THREE.MeshPhysicalMaterial({
    color: waterColor,
    map: waterTex ?? null,
    roughness: 0.1,
    metalness: 0.08,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
    transparent: true,
    opacity: 0.88,
  });

  const streamMat = new THREE.MeshPhysicalMaterial({
    color: 0xb8f0ff,
    emissive: 0x5cc4dc,
    emissiveIntensity: 0.18,
    roughness: 0.12,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });

  // 1. Hollow carved stone outer wall (ring wall + dark recessed basin floor -> ZERO Z-fighting!)
  const basePlinth = new THREE.Mesh(new THREE.CylinderGeometry(1.78, 1.88, 0.12, 24), stoneTrim);
  basePlinth.position.y = 0.06;
  basePlinth.receiveShadow = true;
  const basinFloor = new THREE.Mesh(new THREE.CylinderGeometry(1.48, 1.48, 0.08, 24), stoneDark);
  basinFloor.position.y = 0.12;
  const rimTorus = new THREE.Mesh(new THREE.TorusGeometry(1.54, 0.17, 10, 28), stone);
  rimTorus.rotation.x = Math.PI / 2;
  rimTorus.position.y = 0.34;
  rimTorus.castShadow = true;
  rimTorus.receiveShadow = true;
  const outerWall = new THREE.Mesh(new THREE.CylinderGeometry(1.66, 1.74, 0.34, 24, 1, true), stoneTrim);
  outerWall.position.y = 0.23;
  outerWall.castShadow = true;
  outerWall.receiveShadow = true;
  g.add(basePlinth, basinFloor, outerWall, rimTorus);

  // 2. Shimmering water disc seated cleanly INSIDE the stone rim
  const waterDisc = new THREE.Mesh(new THREE.CircleGeometry(1.44, 28), waterMat);
  waterDisc.rotation.x = -Math.PI / 2;
  waterDisc.position.y = 0.34;
  waterDisc.receiveShadow = true;
  g.add(waterDisc);

  // 3. Expanding concentric water ripples
  const ripples: THREE.Mesh[] = [];
  for (let i = 0; i < 2; i++) {
    const rGeo = new THREE.RingGeometry(0.45, 0.53, 28);
    rGeo.rotateX(-Math.PI / 2);
    const rMesh = new THREE.Mesh(
      rGeo,
      new THREE.MeshBasicMaterial({
        color: 0xe8fbff,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    rMesh.position.y = 0.355;
    g.add(rMesh);
    ripples.push(rMesh);
  }

  // 4. Sculpted pedestal & upper stone bowl
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.38, 1.08, 12), stoneDark);
  col.position.y = 0.66;
  col.castShadow = true;
  const upperBowl = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.28, 0.26, 16), stone);
  upperBowl.position.y = 1.22;
  upperBowl.castShadow = true;
  const upperWater = new THREE.Mesh(new THREE.CircleGeometry(0.62, 18), waterMat);
  upperWater.rotation.x = -Math.PI / 2;
  upperWater.position.y = 1.36;
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), stoneTrim);
  finial.position.y = 1.48;
  g.add(col, upperBowl, upperWater, finial);

  // 5. Four graceful curved parabolic water arcs pouring from the top spout into the basin!
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(Math.cos(ang) * 0.14, 1.62, Math.sin(ang) * 0.14),
      new THREE.Vector3(Math.cos(ang) * 0.68, 1.56, Math.sin(ang) * 0.68),
      new THREE.Vector3(Math.cos(ang) * 1.02, 0.36, Math.sin(ang) * 1.02)
    );
    const arc = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.048, 6, false), streamMat);
    g.add(arc);
  }

  // 6. Animated sparkling water droplets rising from the spout and splashing into the basin
  const dropGeo = new THREE.SphereGeometry(0.068, 6, 6);
  const dropMat = new THREE.MeshBasicMaterial({ color: 0xe6fbff, transparent: true, opacity: 0.85 });
  const droplets: LiveFountain['droplets'] = [];
  for (let i = 0; i < 10; i++) {
    const m = new THREE.Mesh(dropGeo, dropMat);
    g.add(m);
    droplets.push({
      mesh: m,
      angle: (i / 10) * Math.PI * 2,
      phase: (i / 10) * Math.PI * 2,
      speed: 1.8 + (i % 3) * 0.35,
      radius: 0.72 + (i % 2) * 0.32,
    });
  }

  return { group: g, droplets, ripples };
}

export function buildPicnicArea3D(umbrellaColor = 0xd95b43): THREE.Group {
  const g = new THREE.Group();
  const wood = toonMat(0x9e6a3a);
  const dark = toonMat(0x6e4724);
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.1, 0.78), wood);
  top.position.y = 0.64;
  top.castShadow = true;
  g.add(top);
  [-0.55, 0.55].forEach((bz) => {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.08, 0.28), wood);
    bench.position.set(0, 0.36, bz);
    bench.castShadow = true;
    g.add(bench);
  });
  [-0.52, 0.52].forEach((lx) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.64, 1.15), dark);
    leg.position.set(lx, 0.32, 0);
    g.add(leg);
  });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 2.25, 8), dark);
  pole.position.y = 1.15;
  const canopy = new THREE.Mesh(new THREE.ConeGeometry(1.28, 0.52, 8), toonMat(umbrellaColor));
  canopy.position.y = 2.24;
  canopy.castShadow = true;
  g.add(pole, canopy);
  return g;
}

export function buildFlowerPlanter3D(): THREE.Group {
  const g = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.38, 0.68), toonMat(0x8c5e35));
  box.position.y = 0.19;
  box.castShadow = true;
  const soil = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.1, 0.54), toonMat(0x4f3a25));
  soil.position.y = 0.36;
  const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 1), toonMat(0x4c913d));
  bush.scale.set(2.0, 0.75, 0.85);
  bush.position.y = 0.54;
  g.add(box, soil, bush);
  [
    [-0.45, 0xff7fa8],
    [-0.15, 0xffe05a],
    [0.18, 0xff9d5c],
    [0.46, 0xffffff],
  ].forEach(([fx, col]) => {
    const fl = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 6), toonMat(col as number));
    fl.position.set(fx as number, 0.72, ((fx as number) * 10) % 2 === 0 ? 0.12 : -0.1);
    g.add(fl);
  });
  return g;
}

export function buildZooSignpost3D(): THREE.Group {
  const g = new THREE.Group();
  const wood = toonMat(0x7c4e28);
  const plank = toonMat(0xdcb474);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.085, 1.9, 7), wood);
  post.position.y = 0.95;
  post.castShadow = true;
  const arm1 = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.22, 0.06), plank);
  arm1.position.set(0.32, 1.62, 0);
  arm1.rotation.y = 0.25;
  const arm2 = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.22, 0.06), plank);
  arm2.position.set(-0.28, 1.32, 0);
  arm2.rotation.y = -0.35;
  g.add(post, arm1, arm2);
  return g;
}
