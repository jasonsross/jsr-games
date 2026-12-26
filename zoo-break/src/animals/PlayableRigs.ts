import * as THREE from 'three';
import { addInkOutline, makeFurTexture, toonMat } from '../materials';
import { AnimalAnimState, BaseAnimalRig } from '../rigs/BaseAnimalRig';
import { PlayableAnimalId } from './AnimalCatalog';
import { buildMonkeyRig } from '../models';
import {
  EYE_DARK_MAT,
  EYE_GLINT_MAT,
  JointedLimb,
  addDetailedEyes,
  buildJointedLimb,
  buildLatheMesh,
} from './AnatomyHelpers';

export function makeSpottedCoatTexture(baseHex: string, spotHex: string, seedOffset = 1): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle painted fur grain
  let s = (7123 * seedOffset) >>> 0;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  ctx.strokeStyle = 'rgba(255, 245, 210, 0.16)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 180; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rand() - 0.5) * 4, y + 7);
    ctx.stroke();
  }

  // Organic multi-sized spots
  ctx.fillStyle = spotHex;
  for (let i = 0; i < 72; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const rx = 5 + rand() * 6.5;
    const ry = 4 + rand() * 5.2;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// ============================================================================
// 1. CHEETAH RIG — Deep-chested, tucked-waist sprinter with 2-joint legs & whip tail
// ============================================================================
export class CheetahRig extends BaseAnimalRig {
  private legs: JointedLimb[] = [];
  private tailBase = new THREE.Group();
  private tailMid = new THREE.Group();
  private headGroup = new THREE.Group();
  private neckGroup = new THREE.Group();

  constructor() {
    super();
    const coatTex = makeSpottedCoatTexture('#f0b94b', '#2f1d10', 1);
    const coat = toonMat(0xffffff, { map: coatTex });
    const cream = toonMat(0xfae5ba);
    const dark = toonMat(0x26180f);

    // Sculpted feline torso: deep chest -> tucked athletic waist -> muscular haunches!
    const torso = buildLatheMesh(
      [
        [0.01, -0.34],
        [0.125, -0.29],
        [0.15, -0.18],
        [0.122, -0.02], // tucked waist
        [0.165, 0.14], // deep ribcage/chest
        [0.145, 0.27],
        [0.085, 0.33],
        [0.01, 0.35],
      ],
      coat,
      16,
      1.065
    );
    torso.rotation.x = Math.PI / 2;
    torso.position.set(0, 0.37, 0);
    this.body.add(torso);

    const chestCream = new THREE.Mesh(new THREE.SphereGeometry(0.135, 12, 10), cream);
    chestCream.scale.set(0.86, 0.78, 1.5);
    chestCream.position.set(0, 0.31, 0.08);
    this.body.add(chestCream);

    // 4 true 2-joint articulated feline legs (thigh/shoulder -> knee -> shin -> paw)
    const legSpecs: [number, number, number][] = [
      [-0.115, 0.32, 0.2],
      [0.115, 0.32, 0.2],
      [-0.115, 0.32, -0.21],
      [0.115, 0.32, -0.21],
    ];
    legSpecs.forEach(([x, y, z]) => {
      const limb = buildJointedLimb({
        x,
        y,
        z,
        upperLen: 0.15,
        lowerLen: 0.15,
        upperRTop: 0.056,
        upperRBot: 0.04,
        lowerRTop: 0.038,
        lowerRBot: 0.032,
        upperMat: coat,
        footMat: cream,
        footSize: [0.082, 0.048, 0.115],
      });
      this.body.add(limb.hip);
      this.legs.push(limb);
    });

    // Articulated neck + feline head with sculpted brow, cheek ruff & black tear-stripes
    this.neckGroup.position.set(0, 0.44, 0.26);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.105, 0.18, 12), coat);
    neck.rotation.x = 0.42;
    neck.position.set(0, 0.05, 0.04);
    neck.castShadow = true;
    addInkOutline(neck, 1.07, true);
    this.neckGroup.add(neck);

    this.headGroup.position.set(0, 0.14, 0.11);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.145, 16, 14), coat);
    skull.scale.set(0.98, 0.92, 1.1);
    skull.castShadow = true;
    addInkOutline(skull, 1.065, true);
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.078, 12, 10), cream);
    muzzle.scale.set(1.04, 0.78, 1.18);
    muzzle.position.set(0, -0.04, 0.135);
    const chin = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), cream);
    chin.position.set(0, -0.075, 0.14);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), dark);
    nose.scale.set(1.25, 0.85, 0.85);
    nose.position.set(0, -0.015, 0.205);
    this.headGroup.add(skull, muzzle, chin, nose);

    // Rounded cat ears with dark backing & cream inner tufts
    [-0.098, 0.098].forEach((ex) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), coat);
      ear.scale.set(1, 1.12, 0.52);
      ear.position.set(ex, 0.125, -0.01);
      addInkOutline(ear, 1.1, true);
      const inner = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 6), cream);
      inner.position.set(ex, 0.125, 0.014);
      this.headGroup.add(ear, inner);
    });

    // Iconic cheetah black tear marks
    [-0.048, 0.048].forEach((tx) => {
      const tear = new THREE.Mesh(new THREE.CapsuleGeometry(0.01, 0.06, 4, 6), dark);
      tear.position.set(tx, -0.008, 0.158);
      tear.rotation.z = tx > 0 ? 0.24 : -0.24;
      this.headGroup.add(tear);
    });

    addDetailedEyes(this.headGroup, 0.06, 0.028, 0.128, 0.032, dark);
    this.neckGroup.add(this.headGroup);
    this.body.add(this.neckGroup);

    // 2-segment articulated spotted whip tail with cream tip
    this.tailBase.position.set(0, 0.39, -0.32);
    const seg1 = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.032, 0.26, 8), coat);
    seg1.rotation.x = Math.PI / 2 + 0.15;
    seg1.position.set(0, -0.02, -0.12);
    addInkOutline(seg1, 1.12, true);
    this.tailBase.add(seg1);

    this.tailMid.position.set(0, -0.04, -0.24);
    const seg2 = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.28, 8), coat);
    seg2.rotation.x = Math.PI / 2 - 0.55;
    seg2.position.set(0, 0.07, -0.12);
    addInkOutline(seg2, 1.12, true);
    const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.034, 8, 8), cream);
    tailTip.position.set(0, 0.15, -0.24);
    this.tailMid.add(seg2, tailTip);
    this.tailBase.add(this.tailMid);
    this.body.add(this.tailBase);

    this.root.scale.setScalar(1.16);
  }

  updateAnimation({ elapsed, moving, sprinting, hidden, caged, cheer }: AnimalAnimState): void {
    const rate = sprinting ? 22 : 14;
    const stride = moving ? Math.sin(elapsed * rate) : 0;
    const gallop = moving ? Math.cos(elapsed * rate) : 0;
    const crouchY = hidden ? -0.1 : caged ? -0.04 : 0;
    const hop = cheer
      ? Math.abs(Math.sin(elapsed * 8.5)) * 0.15
      : moving
        ? Math.abs(stride) * (sprinting ? 0.1 : 0.055)
        : Math.sin(elapsed * 3.5) * 0.014;

    this.body.position.y = hop + crouchY;
    this.body.rotation.x = sprinting ? 0.14 + gallop * 0.09 : moving ? gallop * 0.05 : 0;

    // 2-joint gallop gait with bending knees!
    const amp = sprinting ? 0.92 : 0.68;
    this.legs[0].hip.rotation.x = stride * amp;
    this.legs[0].knee.rotation.x = moving ? -0.25 - Math.max(0, stride) * 0.7 : -0.1;
    this.legs[1].hip.rotation.x = (sprinting ? stride * 0.85 : -stride) * amp;
    this.legs[1].knee.rotation.x = moving ? -0.25 - Math.max(0, sprinting ? stride : -stride) * 0.7 : -0.1;
    this.legs[2].hip.rotation.x = -stride * amp;
    this.legs[2].knee.rotation.x = moving ? 0.25 + Math.max(0, -stride) * 0.7 : 0.12;
    this.legs[3].hip.rotation.x = (sprinting ? -stride * 0.85 : stride) * amp;
    this.legs[3].knee.rotation.x = moving ? 0.25 + Math.max(0, sprinting ? -stride : stride) * 0.7 : 0.12;

    this.tailBase.rotation.y = Math.sin(elapsed * (sprinting ? 14 : 6)) * 0.32;
    this.tailMid.rotation.y = Math.sin(elapsed * (sprinting ? 14 : 6) - 0.8) * 0.35;
    this.neckGroup.rotation.x = hidden ? 0.2 : sprinting ? 0.12 : 0;
    this.headGroup.rotation.y = moving ? 0 : Math.sin(elapsed * 1.9) * 0.18;
  }
}

// ============================================================================
// 2. ELEPHANT RIG — Sculpted domed cranium, 2-joint legs, 3-segment curling trunk & tusks
// ============================================================================
export class ElephantRig extends BaseAnimalRig {
  private legs: JointedLimb[] = [];
  private earL = new THREE.Group();
  private earR = new THREE.Group();
  private trunk1 = new THREE.Group();
  private trunk2 = new THREE.Group();
  private trunk3 = new THREE.Group();

  constructor() {
    super();
    const grey = toonMat(0x8a99a6);
    const darkGrey = toonMat(0x707f8c);
    const bellyMat = toonMat(0xa8b7c4);
    const earInner = toonMat(0xdca8a8);
    const ivory = toonMat(0xfbf3de);
    const nailMat = toonMat(0xd8cfc0);

    // Sculpted domed savanna elephant torso (high shoulder hump -> sloped back!)
    const torso = buildLatheMesh(
      [
        [0.01, -0.36],
        [0.21, -0.31],
        [0.26, -0.15],
        [0.295, 0.06],
        [0.275, 0.24],
        [0.19, 0.34],
        [0.01, 0.37],
      ],
      grey,
      16,
      1.055
    );
    torso.rotation.x = Math.PI / 2;
    torso.scale.set(1.02, 1.0, 1.06);
    torso.position.set(0, 0.46, -0.02);
    this.body.add(torso);

    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), bellyMat);
    belly.position.set(0, 0.36, 0.04);
    this.body.add(belly);

    // 4 heavy 2-joint pillar legs with ankle folds & toenails
    const legSpecs: [number, number, number][] = [
      [-0.16, 0.32, 0.18],
      [0.16, 0.32, 0.18],
      [-0.16, 0.32, -0.18],
      [0.16, 0.32, -0.18],
    ];
    legSpecs.forEach(([x, y, z]) => {
      const limb = buildJointedLimb({
        x,
        y,
        z,
        upperLen: 0.15,
        lowerLen: 0.14,
        upperRTop: 0.095,
        upperRBot: 0.084,
        lowerRTop: 0.082,
        lowerRBot: 0.088,
        upperMat: grey,
        footMat: darkGrey,
        footSize: [0.18, 0.075, 0.2],
        footOffsetZ: 0.015,
        outline: 1.07,
      });
      // Cute ivory toenails on front of each foot
      [-0.035, 0, 0.035].forEach((nx) => {
        const nail = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 6), nailMat);
        nail.position.set(nx, -0.155, 0.09);
        limb.knee.add(nail);
      });
      this.body.add(limb.hip);
      this.legs.push(limb);
    });

    // Domed cranium + sculpted forehead boss
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.215, 16, 14), grey);
    head.scale.set(1.0, 1.08, 1.02);
    head.position.set(0, 0.62, 0.27);
    head.castShadow = true;
    addInkOutline(head, 1.06, true);
    this.body.add(head);

    // Sculpted African-style fanned ears
    const buildEar = (side: number): THREE.Group => {
      const g = new THREE.Group();
      g.position.set(side * 0.19, 0.65, 0.22);
      const outer = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 12), grey);
      outer.scale.set(0.24, 1.12, 0.88);
      outer.position.set(side * 0.1, -0.02, -0.02);
      outer.castShadow = true;
      addInkOutline(outer, 1.08, true);
      const inner = new THREE.Mesh(new THREE.SphereGeometry(0.145, 10, 8), earInner);
      inner.scale.set(0.18, 0.92, 0.72);
      inner.position.set(side * 0.105, -0.02, 0.02);
      g.add(outer, inner);
      return g;
    };
    this.earL = buildEar(-1);
    this.earR = buildEar(1);
    this.body.add(this.earL, this.earR);

    // Curved ivory tusks
    [-0.09, 0.09].forEach((tx) => {
      const tuskCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(tx, 0.51, 0.41),
        new THREE.Vector3(tx * 1.18, 0.46, 0.52),
        new THREE.Vector3(tx * 1.12, 0.5, 0.62),
      ]);
      const tusk = new THREE.Mesh(new THREE.TubeGeometry(tuskCurve, 10, 0.024, 8, false), ivory);
      addInkOutline(tusk, 1.12, true);
      this.body.add(tusk);
    });

    // 3-Segment Articulated Curling Trunk!
    this.trunk1.position.set(0, 0.57, 0.44);
    const t1 = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.056, 0.16, 10), grey);
    t1.position.set(0, -0.07, 0.04);
    t1.rotation.x = -0.35;
    t1.castShadow = true;
    addInkOutline(t1, 1.09, true);
    this.trunk1.add(t1);

    this.trunk2.position.set(0, -0.14, 0.08);
    const t2 = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.044, 0.15, 10), grey);
    t2.position.set(0, -0.065, 0.03);
    t2.rotation.x = -0.25;
    addInkOutline(t2, 1.09, true);
    this.trunk2.add(t2);

    this.trunk3.position.set(0, -0.13, 0.06);
    const t3 = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.034, 0.13, 10), grey);
    t3.position.set(0, -0.04, 0.05);
    t3.rotation.x = 0.55;
    addInkOutline(t3, 1.1, true);
    this.trunk3.add(t3);

    this.trunk2.add(this.trunk3);
    this.trunk1.add(this.trunk2);
    this.body.add(this.trunk1);

    addDetailedEyes(this.body, 0.098, 0.66, 0.43, 0.036, darkGrey);

    // Tufted tail
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.22, 6), grey);
    tail.position.set(0, 0.39, -0.37);
    tail.rotation.x = 0.42;
    const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), darkGrey);
    tuft.position.set(0, 0.28, -0.43);
    this.body.add(tail, tuft);

    this.root.scale.setScalar(1.24);
  }

  updateAnimation({ elapsed, moving, sprinting, charging, hidden, caged, cheer }: AnimalAnimState): void {
    const rate = charging ? 16 : 9;
    const stride = moving ? Math.sin(elapsed * rate) : 0;
    const crouchY = hidden ? -0.07 : caged ? -0.04 : 0;
    const stomp = cheer
      ? Math.abs(Math.sin(elapsed * 6.5)) * 0.1
      : moving
        ? Math.abs(stride) * 0.045
        : Math.sin(elapsed * 2.4) * 0.012;

    this.body.position.y = stomp + crouchY;
    this.body.rotation.x = charging ? 0.14 : 0;
    this.body.rotation.z = moving ? stride * 0.042 : 0;

    this.legs[0].hip.rotation.x = stride * 0.48;
    this.legs[0].knee.rotation.x = moving ? Math.max(0, -stride) * 0.45 : 0.05;
    this.legs[1].hip.rotation.x = -stride * 0.48;
    this.legs[1].knee.rotation.x = moving ? Math.max(0, stride) * 0.45 : 0.05;
    this.legs[2].hip.rotation.x = -stride * 0.48;
    this.legs[2].knee.rotation.x = moving ? Math.max(0, stride) * 0.45 : 0.05;
    this.legs[3].hip.rotation.x = stride * 0.48;
    this.legs[3].knee.rotation.x = moving ? Math.max(0, -stride) * 0.45 : 0.05;

    const flap = charging || sprinting || cheer ? Math.sin(elapsed * 14) * 0.42 : Math.sin(elapsed * 3) * 0.14;
    this.earL.rotation.y = -0.25 - flap;
    this.earR.rotation.y = 0.25 + flap;

    // 3-segment trunk raises & curls dynamically during Charge / Cheer!
    const trunkLift = charging ? -0.58 : cheer ? -0.68 + Math.sin(elapsed * 9) * 0.18 : Math.sin(elapsed * 3.2) * 0.1;
    this.trunk1.rotation.x = trunkLift;
    this.trunk2.rotation.x = trunkLift * 0.75;
    this.trunk3.rotation.x = trunkLift * 0.65;
  }
}

// ============================================================================
// 3. PENGUIN RIG — Smooth LatheGeometry teardrop body, sculpted wings & webbed feet
// ============================================================================
export class PenguinRig extends BaseAnimalRig {
  private footL = new THREE.Group();
  private footR = new THREE.Group();
  private wingL = new THREE.Group();
  private wingR = new THREE.Group();
  private headGroup = new THREE.Group();

  constructor() {
    super();
    const navy = toonMat(0x253547);
    const slate = toonMat(0x374c63);
    const white = toonMat(0xf8f9fb);
    const orange = toonMat(0xf0932b);
    const cheek = toonMat(0xf7b731);

    // Smooth hydrodynamic LatheGeometry penguin torso!
    const torso = buildLatheMesh(
      [
        [0.01, 0.08],
        [0.16, 0.11],
        [0.215, 0.23],
        [0.21, 0.39],
        [0.17, 0.54],
        [0.12, 0.62],
        [0.01, 0.64],
      ],
      navy,
      18,
      1.06
    );
    torso.scale.set(0.98, 1.0, 0.9);
    this.body.add(torso);

    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.178, 14, 12), white);
    belly.scale.set(0.86, 1.32, 0.52);
    belly.position.set(0, 0.35, 0.11);
    this.body.add(belly);

    // Articulated head with golden cheek crests & contoured upper/lower beak
    this.headGroup.position.set(0, 0.67, 0.02);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.162, 16, 14), navy);
    head.scale.set(0.98, 0.95, 1.02);
    head.castShadow = true;
    addInkOutline(head, 1.065, true);
    const facePatch = new THREE.Mesh(new THREE.SphereGeometry(0.132, 12, 10), white);
    facePatch.scale.set(0.92, 0.85, 0.58);
    facePatch.position.set(0, -0.025, 0.095);
    this.headGroup.add(head, facePatch);

    [-0.1, 0.1].forEach((cx) => {
      const ch = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 8), cheek);
      ch.scale.set(1, 0.72, 0.45);
      ch.position.set(cx, -0.05, 0.115);
      this.headGroup.add(ch);
    });

    const upperBeak = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.15, 8), orange);
    upperBeak.rotation.x = Math.PI / 2 + 0.12;
    upperBeak.position.set(0, -0.03, 0.195);
    addInkOutline(upperBeak, 1.1, true);
    const lowerBeak = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.11, 8), toonMat(0xd4761b));
    lowerBeak.rotation.x = Math.PI / 2 + 0.25;
    lowerBeak.position.set(0, -0.055, 0.175);
    this.headGroup.add(upperBeak, lowerBeak);

    addDetailedEyes(this.headGroup, 0.062, 0.025, 0.138, 0.032);
    this.body.add(this.headGroup);

    // Tapered airfoil flippers
    const buildWing = (side: number): THREE.Group => {
      const g = new THREE.Group();
      g.position.set(side * 0.195, 0.52, 0);
      const fl = buildLatheMesh(
        [
          [0.01, -0.26],
          [0.038, -0.2],
          [0.058, -0.09],
          [0.048, 0.0],
          [0.01, 0.02],
        ],
        slate,
        10,
        1.09
      );
      fl.scale.set(0.45, 1.0, 1.15);
      fl.position.set(side * 0.02, 0, 0);
      g.add(fl);
      return g;
    };
    this.wingL = buildWing(-1);
    this.wingR = buildWing(1);
    this.body.add(this.wingL, this.wingR);

    // Sculpted 3-toed webbed feet
    const buildFoot = (x: number): THREE.Group => {
      const g = new THREE.Group();
      g.position.set(x, 0.09, 0.04);
      [-0.036, 0, 0.036].forEach((tx, idx) => {
        const toe = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.1, 4, 6), orange);
        toe.rotation.x = Math.PI / 2;
        toe.rotation.z = idx === 0 ? 0.22 : idx === 2 ? -0.22 : 0;
        toe.position.set(tx, -0.045, 0.045);
        toe.castShadow = true;
        addInkOutline(toe, 1.12, true);
        g.add(toe);
      });
      return g;
    };
    this.footL = buildFoot(-0.09);
    this.footR = buildFoot(0.09);
    this.body.add(this.footL, this.footR);

    // Cute little tail stub
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.12, 8), navy);
    tail.rotation.x = -Math.PI / 2 - 0.35;
    tail.position.set(0, 0.15, -0.18);
    this.body.add(tail);

    this.root.scale.setScalar(1.16);
  }

  updateAnimation({ elapsed, moving, sprinting, sliding, hidden, caged, cheer }: AnimalAnimState): void {
    const isSlide = Boolean(sliding || sprinting);
    const waddle = moving ? Math.sin(elapsed * 13) : 0;
    const crouchY = hidden ? -0.1 : caged ? -0.05 : 0;

    if (isSlide) {
      this.body.position.y = 0.16 + crouchY;
      this.body.rotation.x = 1.25;
      this.body.rotation.z = Math.sin(elapsed * 12) * 0.06;
      this.headGroup.rotation.x = -0.85;
      this.wingL.rotation.z = 0.92;
      this.wingR.rotation.z = -0.92;
      this.footL.rotation.x = 0.6;
      this.footR.rotation.x = 0.6;
    } else {
      const hop = cheer ? Math.abs(Math.sin(elapsed * 9)) * 0.16 : moving ? Math.abs(waddle) * 0.05 : 0;
      this.body.position.y = hop + crouchY;
      this.body.rotation.x = moving ? 0.08 : 0;
      this.body.rotation.z = moving ? waddle * 0.14 : 0;
      this.headGroup.rotation.x = 0;
      this.headGroup.rotation.y = moving ? 0 : Math.sin(elapsed * 2.1) * 0.22;
      this.wingL.rotation.z = cheer ? 1.15 + Math.sin(elapsed * 16) * 0.4 : 0.22 + Math.abs(waddle) * 0.38;
      this.wingR.rotation.z = -(cheer ? 1.15 + Math.sin(elapsed * 16) * 0.4 : 0.22 + Math.abs(waddle) * 0.38);
      this.footL.rotation.x = waddle * 0.55;
      this.footR.rotation.x = -waddle * 0.55;
    }
  }
}

// ============================================================================
// 4. CHAMELEON RIG — Laterally compressed arched body, 2-joint grasping legs & eye turrets
// ============================================================================
export class ChameleonRig extends BaseAnimalRig {
  private legs: JointedLimb[] = [];
  private tailPivot = new THREE.Group();
  private eyeL = new THREE.Group();
  private eyeR = new THREE.Group();

  constructor() {
    super();
    const green = toonMat(0x4cb944);
    const lime = toonMat(0x9ee05a);
    const stripe = toonMat(0x2a7b4f);
    const yellow = toonMat(0xf5d742);

    // Sculpted laterally-compressed arched chameleon body
    const torso = buildLatheMesh(
      [
        [0.01, -0.28],
        [0.11, -0.22],
        [0.175, -0.05],
        [0.18, 0.1],
        [0.135, 0.22],
        [0.01, 0.26],
      ],
      green,
      14,
      1.065
    );
    torso.rotation.x = Math.PI / 2;
    torso.scale.set(0.76, 1.0, 1.16);
    torso.position.set(0, 0.34, 0);
    this.body.add(torso);

    // Painted-style tiger flank stripes
    [-0.125, 0.125].forEach((sx) => {
      for (let i = -1; i <= 1; i++) {
        const band = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.15, 0.048), stripe);
        band.position.set(sx, 0.34, i * 0.11);
        this.body.add(band);
      }
    });

    // Articulated dorsal ridge spikes
    for (let i = 0; i < 6; i++) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.08, 6), lime);
      spike.position.set(0, 0.53 - Math.abs(i - 2.5) * 0.022, 0.18 - i * 0.08);
      this.body.add(spike);
    }

    // Casque helmet head crest + snout
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.142, 14, 12), green);
    head.scale.set(0.88, 1.02, 1.28);
    head.position.set(0, 0.42, 0.27);
    head.castShadow = true;
    addInkOutline(head, 1.07, true);
    const crest = new THREE.Mesh(new THREE.ConeGeometry(0.092, 0.2, 8), lime);
    crest.position.set(0, 0.57, 0.2);
    crest.rotation.x = -0.48;
    addInkOutline(crest, 1.1, true);
    this.body.add(head, crest);

    // Independently rotating iconic turret eyes!
    const buildTurret = (side: number): THREE.Group => {
      const g = new THREE.Group();
      g.position.set(side * 0.105, 0.45, 0.31);
      const cone = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 10), yellow);
      addInkOutline(cone, 1.1, true);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), EYE_DARK_MAT);
      pupil.position.set(side * 0.02, 0, 0.046);
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 6), EYE_GLINT_MAT);
      glint.position.set(side * 0.025, 0.015, 0.066);
      g.add(cone, pupil, glint);
      return g;
    };
    this.eyeL = buildTurret(-1);
    this.eyeR = buildTurret(1);
    this.body.add(this.eyeL, this.eyeR);

    // 4 true 2-joint grasping zygodactyl legs
    const legSpecs: [number, number, number][] = [
      [-0.12, 0.26, 0.16],
      [0.12, 0.26, 0.16],
      [-0.12, 0.26, -0.16],
      [0.12, 0.26, -0.16],
    ];
    legSpecs.forEach(([x, y, z]) => {
      const limb = buildJointedLimb({
        x,
        y,
        z,
        upperLen: 0.11,
        lowerLen: 0.11,
        upperRTop: 0.04,
        upperRBot: 0.032,
        lowerRTop: 0.032,
        lowerRBot: 0.028,
        upperMat: green,
        footMat: lime,
        footSize: [0.075, 0.04, 0.095],
      });
      this.body.add(limb.hip);
      this.legs.push(limb);
    });

    // Tightly coiled 3D spiral tail
    this.tailPivot.position.set(0, 0.3, -0.25);
    const spiral = new THREE.TorusGeometry(0.115, 0.032, 8, 18, Math.PI * 1.72);
    const tailMesh = new THREE.Mesh(spiral, green);
    tailMesh.rotation.y = Math.PI / 2;
    tailMesh.position.set(0, 0.04, -0.11);
    addInkOutline(tailMesh, 1.13, true);
    this.tailPivot.add(tailMesh);
    this.body.add(this.tailPivot);

    this.root.scale.setScalar(1.15);
  }

  updateAnimation({ elapsed, moving, sprinting, hidden, caged, cheer, camoAlpha }: AnimalAnimState): void {
    const rate = sprinting ? 17 : 10;
    const stride = moving ? Math.sin(elapsed * rate) : 0;
    const crouchY = hidden ? -0.08 : caged ? -0.04 : 0;
    const hop = cheer
      ? Math.abs(Math.sin(elapsed * 8)) * 0.12
      : moving
        ? Math.abs(stride) * 0.035
        : Math.sin(elapsed * 2.8) * 0.01;

    this.body.position.y = hop + crouchY;
    this.body.rotation.z = moving ? stride * 0.08 : 0;
    this.legs[0].hip.rotation.x = stride * 0.68;
    this.legs[0].knee.rotation.x = moving ? -0.35 - Math.max(0, stride) * 0.5 : -0.2;
    this.legs[1].hip.rotation.x = -stride * 0.68;
    this.legs[1].knee.rotation.x = moving ? -0.35 - Math.max(0, -stride) * 0.5 : -0.2;
    this.legs[2].hip.rotation.x = -stride * 0.68;
    this.legs[2].knee.rotation.x = moving ? 0.35 + Math.max(0, -stride) * 0.5 : 0.2;
    this.legs[3].hip.rotation.x = stride * 0.68;
    this.legs[3].knee.rotation.x = moving ? 0.35 + Math.max(0, stride) * 0.5 : 0.2;

    // Independent chameleon eye turret scanning!
    this.eyeL.rotation.y = Math.sin(elapsed * 2.3) * 0.35;
    this.eyeR.rotation.y = Math.cos(elapsed * 1.7) * 0.35;
    this.tailPivot.rotation.x = Math.sin(elapsed * 5) * 0.18;

    if (camoAlpha !== undefined) {
      this.setAlpha(camoAlpha);
    }
  }
}

export function createPlayableAnimalRig(id: PlayableAnimalId): BaseAnimalRig {
  switch (id) {
    case 'cheetah':
      return new CheetahRig();
    case 'elephant':
      return new ElephantRig();
    case 'penguin':
      return new PenguinRig();
    case 'chameleon':
      return new ChameleonRig();
    case 'monkey':
    default:
      return buildMonkeyRig();
  }
}

export { makeFurTexture };
