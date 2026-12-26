import * as THREE from 'three';
import { addInkOutline, makeFurTexture, toonMat } from '../materials';
import { AnimalAnimState, BaseAnimalRig } from '../rigs/BaseAnimalRig';
import { PlayableAnimalId } from './AnimalCatalog';
import { buildMonkeyRig } from '../models';

const EYE_MAT = new THREE.MeshBasicMaterial({ color: 0x1b120c });
const GLINT_MAT = new THREE.MeshBasicMaterial({ color: 0xffffff });

function makeSpottedCoatTexture(baseHex: string, spotHex: string, seedOffset = 1): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 128, 128);
  let s = (7123 * seedOffset) >>> 0;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  ctx.fillStyle = spotHex;
  for (let i = 0; i < 42; i++) {
    const x = rand() * 128;
    const y = rand() * 128;
    const rx = 4 + rand() * 4.5;
    const ry = 3 + rand() * 3.5;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function addExpressiveEyes(
  parent: THREE.Object3D,
  xOff: number,
  y: number,
  z: number,
  radius = 0.036,
  irisColor?: number
): void {
  [-xOff, xOff].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(radius, 10, 10), EYE_MAT);
    eye.position.set(ex, y, z);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.34, 8, 8), GLINT_MAT);
    glint.position.set(ex + radius * 0.25, y + radius * 0.25, z + radius * 0.8);
    parent.add(eye, glint);
    if (irisColor !== undefined) {
      const iris = new THREE.Mesh(
        new THREE.SphereGeometry(radius * 0.65, 8, 8),
        new THREE.MeshBasicMaterial({ color: irisColor })
      );
      iris.position.set(ex, y, z + radius * 0.45);
      parent.add(iris);
    }
  });
}

// ============================================================================
// 1. CHEETAH RIG — Sleek golden spotted sprinter with black tear-marks & whip tail
// ============================================================================
export class CheetahRig extends BaseAnimalRig {
  private legs: THREE.Group[] = [];
  private tailPivot = new THREE.Group();
  private headGroup = new THREE.Group();

  constructor() {
    super();
    const coatTex = makeSpottedCoatTexture('#f0b94b', '#382414', 1);
    const coat = toonMat(0xffffff, { map: coatTex });
    const cream = toonMat(0xfae5ba);
    const dark = toonMat(0x2a1c12);

    // Sleek athletic torso
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.34, 10, 14), coat);
    torso.rotation.x = Math.PI / 2;
    torso.position.set(0, 0.34, 0);
    torso.castShadow = true;
    addInkOutline(torso, 1.07, true);
    this.body.add(torso);

    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.145, 12, 10), cream);
    belly.scale.set(0.9, 0.72, 1.7);
    belly.position.set(0, 0.28, 0.02);
    this.body.add(belly);

    // 4 agile legs
    const legPos: [number, number, number][] = [
      [-0.11, 0.26, 0.19],
      [0.11, 0.26, 0.19],
      [-0.11, 0.26, -0.19],
      [0.11, 0.26, -0.19],
    ];
    legPos.forEach(([x, y, z]) => {
      const pivot = new THREE.Group();
      pivot.position.set(x, y, z);
      const limb = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.17, 6, 8), coat);
      limb.position.y = -0.11;
      limb.castShadow = true;
      addInkOutline(limb, 1.1, true);
      const paw = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), cream);
      paw.scale.set(1, 0.65, 1.2);
      paw.position.set(0, -0.22, 0.02);
      pivot.add(limb, paw);
      this.body.add(pivot);
      this.legs.push(pivot);
    });

    // Expressive cheetah head with signature black tear-stripes
    this.headGroup.position.set(0, 0.48, 0.27);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.155, 14, 12), coat);
    skull.castShadow = true;
    addInkOutline(skull, 1.07, true);
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.082, 10, 8), cream);
    muzzle.scale.set(1.05, 0.82, 1.1);
    muzzle.position.set(0, -0.04, 0.125);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), dark);
    nose.position.set(0, -0.015, 0.195);
    this.headGroup.add(skull, muzzle, nose);

    // Rounded cat ears
    [-0.1, 0.1].forEach((ex) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.046, 8, 8), coat);
      ear.scale.set(1, 1.1, 0.55);
      ear.position.set(ex, 0.13, -0.01);
      addInkOutline(ear, 1.12, true);
      const inner = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 6), dark);
      inner.position.set(ex, 0.13, 0.012);
      this.headGroup.add(ear, inner);
    });

    // Signature cheetah black tear marks
    [-0.048, 0.048].forEach((tx) => {
      const tear = new THREE.Mesh(new THREE.CapsuleGeometry(0.009, 0.055, 4, 6), dark);
      tear.position.set(tx, -0.01, 0.15);
      tear.rotation.z = tx > 0 ? 0.22 : -0.22;
      this.headGroup.add(tear);
    });

    addExpressiveEyes(this.headGroup, 0.06, 0.025, 0.125, 0.032);
    this.body.add(this.headGroup);

    // Long spotted balance tail with black & cream rings
    this.tailPivot.position.set(0, 0.36, -0.27);
    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -0.04, -0.18),
      new THREE.Vector3(0, 0.06, -0.36),
      new THREE.Vector3(0, 0.18, -0.46),
    ]);
    const tail = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 12, 0.028, 8, false), coat);
    addInkOutline(tail, 1.16, true);
    const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.034, 8, 8), cream);
    tailTip.position.set(0, 0.18, -0.46);
    this.tailPivot.add(tail, tailTip);
    this.body.add(this.tailPivot);

    this.root.scale.setScalar(1.16);
  }

  updateAnimation({ elapsed, moving, sprinting, hidden, caged, cheer }: AnimalAnimState): void {
    const rate = sprinting ? 22 : 14;
    const stride = moving ? Math.sin(elapsed * rate) : 0;
    const gallop = moving ? Math.cos(elapsed * rate) : 0;
    const crouchY = hidden ? -0.1 : caged ? -0.04 : 0;
    const hop = cheer ? Math.abs(Math.sin(elapsed * 8)) * 0.14 : moving ? Math.abs(stride) * (sprinting ? 0.1 : 0.055) : Math.sin(elapsed * 3.5) * 0.015;

    this.body.position.y = hop + crouchY;
    this.body.rotation.x = sprinting ? 0.18 + gallop * 0.08 : moving ? gallop * 0.05 : 0;
    // Gallop gait: front pair together, back pair opposite
    this.legs[0].rotation.x = stride * (sprinting ? 0.95 : 0.68);
    this.legs[1].rotation.x = (sprinting ? stride : -stride) * (sprinting ? 0.92 : 0.68);
    this.legs[2].rotation.x = -stride * (sprinting ? 0.95 : 0.68);
    this.legs[3].rotation.x = (sprinting ? -stride : stride) * (sprinting ? 0.92 : 0.68);
    this.tailPivot.rotation.y = Math.sin(elapsed * (sprinting ? 14 : 6)) * 0.35;
    this.tailPivot.rotation.x = sprinting ? -0.25 : 0;
    this.headGroup.rotation.x = hidden ? 0.16 : 0;
  }
}

// ============================================================================
// 2. ELEPHANT RIG — Sturdy storybook elephant with flapping ears, tusks & trunk
// ============================================================================
export class ElephantRig extends BaseAnimalRig {
  private legs: THREE.Group[] = [];
  private earL = new THREE.Group();
  private earR = new THREE.Group();
  private trunkPivot = new THREE.Group();

  constructor() {
    super();
    const grey = toonMat(0x8e9ca8);
    const bellyMat = toonMat(0xaebbc6);
    const earInner = toonMat(0xdca8a8);
    const ivory = toonMat(0xfbf3de);
    const nailMat = toonMat(0xd8cfc0);

    // Barrel body
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 14), grey);
    torso.scale.set(1.05, 0.96, 1.22);
    torso.position.set(0, 0.42, -0.02);
    torso.castShadow = true;
    addInkOutline(torso, 1.06, true);
    this.body.add(torso);

    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), bellyMat);
    belly.position.set(0, 0.34, 0.05);
    this.body.add(belly);

    // 4 pillar legs with cute toenails
    const legPos: [number, number, number][] = [
      [-0.15, 0.25, 0.17],
      [0.15, 0.25, 0.17],
      [-0.15, 0.25, -0.17],
      [0.15, 0.25, -0.17],
    ];
    legPos.forEach(([x, y, z]) => {
      const pivot = new THREE.Group();
      pivot.position.set(x, y, z);
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.09, 0.24, 10), grey);
      col.position.y = -0.11;
      col.castShadow = true;
      addInkOutline(col, 1.08, true);
      const nail = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 6), nailMat);
      nail.position.set(0, -0.21, 0.075);
      pivot.add(col, nail);
      this.body.add(pivot);
      this.legs.push(pivot);
    });

    // Big friendly head
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 16, 14), grey);
    head.position.set(0, 0.58, 0.27);
    head.castShadow = true;
    addInkOutline(head, 1.06, true);
    this.body.add(head);

    // Big flapping ears
    const buildEar = (side: number): THREE.Group => {
      const g = new THREE.Group();
      g.position.set(side * 0.18, 0.6, 0.22);
      const outer = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), grey);
      outer.scale.set(0.28, 1.05, 0.82);
      outer.position.set(side * 0.09, -0.02, -0.02);
      outer.castShadow = true;
      addInkOutline(outer, 1.08, true);
      const inner = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), earInner);
      inner.scale.set(0.2, 0.88, 0.68);
      inner.position.set(side * 0.095, -0.02, 0.02);
      g.add(outer, inner);
      return g;
    };
    this.earL = buildEar(-1);
    this.earR = buildEar(1);
    this.body.add(this.earL, this.earR);

    // Curved ivory tusks
    [-0.085, 0.085].forEach((tx) => {
      const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.16, 8), ivory);
      tusk.position.set(tx, 0.48, 0.44);
      tusk.rotation.x = 1.25;
      tusk.rotation.z = tx > 0 ? -0.2 : 0.2;
      addInkOutline(tusk, 1.12, true);
      this.body.add(tusk);
    });

    // Articulated curved trunk
    this.trunkPivot.position.set(0, 0.54, 0.44);
    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -0.1, 0.12),
      new THREE.Vector3(0, -0.22, 0.16),
      new THREE.Vector3(0, -0.18, 0.24),
    ]);
    const trunk = new THREE.Mesh(new THREE.TubeGeometry(trunkCurve, 12, 0.052, 10, false), grey);
    trunk.castShadow = true;
    addInkOutline(trunk, 1.1, true);
    this.trunkPivot.add(trunk);
    this.body.add(this.trunkPivot);

    addExpressiveEyes(this.body, 0.095, 0.62, 0.43, 0.036);

    // Little tufted tail
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.18, 6), grey);
    tail.position.set(0, 0.36, -0.35);
    tail.rotation.x = 0.4;
    this.body.add(tail);

    this.root.scale.setScalar(1.24);
  }

  updateAnimation({ elapsed, moving, sprinting, charging, hidden, caged, cheer }: AnimalAnimState): void {
    const rate = charging ? 16 : 9;
    const stride = moving ? Math.sin(elapsed * rate) : 0;
    const crouchY = hidden ? -0.07 : caged ? -0.04 : 0;
    const stomp = cheer ? Math.abs(Math.sin(elapsed * 6.5)) * 0.1 : moving ? Math.abs(stride) * 0.045 : Math.sin(elapsed * 2.4) * 0.012;

    this.body.position.y = stomp + crouchY;
    this.body.rotation.x = charging ? 0.16 : 0;
    this.body.rotation.z = moving ? stride * 0.045 : 0;

    this.legs[0].rotation.x = stride * 0.48;
    this.legs[1].rotation.x = -stride * 0.48;
    this.legs[2].rotation.x = -stride * 0.48;
    this.legs[3].rotation.x = stride * 0.48;

    const flap = charging || sprinting || cheer ? Math.sin(elapsed * 14) * 0.38 : Math.sin(elapsed * 3) * 0.12;
    this.earL.rotation.y = -0.25 - flap;
    this.earR.rotation.y = 0.25 + flap;
    this.trunkPivot.rotation.x = charging ? -0.55 : cheer ? -0.65 + Math.sin(elapsed * 10) * 0.2 : Math.sin(elapsed * 3.5) * 0.12;
  }
}

// ============================================================================
// 3. PENGUIN RIG — Tuxedo waddler with flippers, orange beak & belly-slide pose
// ============================================================================
export class PenguinRig extends BaseAnimalRig {
  private footL = new THREE.Group();
  private footR = new THREE.Group();
  private wingL = new THREE.Group();
  private wingR = new THREE.Group();

  constructor() {
    super();
    const navy = toonMat(0x273647);
    const white = toonMat(0xf8f9fb);
    const orange = toonMat(0xf0932b);
    const cheek = toonMat(0xf7b731);

    // Plump oval tuxedo body
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.21, 16, 14), navy);
    torso.scale.set(0.95, 1.38, 0.88);
    torso.position.set(0, 0.38, 0);
    torso.castShadow = true;
    addInkOutline(torso, 1.07, true);
    this.body.add(torso);

    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.175, 14, 12), white);
    belly.scale.set(0.86, 1.24, 0.56);
    belly.position.set(0, 0.35, 0.105);
    this.body.add(belly);

    // Cute head + cheek accents + beak
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.165, 14, 12), navy);
    head.position.set(0, 0.67, 0.02);
    head.castShadow = true;
    addInkOutline(head, 1.07, true);
    this.body.add(head);

    const facePatch = new THREE.Mesh(new THREE.SphereGeometry(0.132, 12, 10), white);
    facePatch.scale.set(0.92, 0.85, 0.6);
    facePatch.position.set(0, 0.64, 0.11);
    this.body.add(facePatch);

    [-0.1, 0.1].forEach((cx) => {
      const ch = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), cheek);
      ch.scale.set(1, 0.7, 0.45);
      ch.position.set(cx, 0.61, 0.13);
      this.body.add(ch);
    });

    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.14, 8), orange);
    beak.rotation.x = Math.PI / 2 + 0.12;
    beak.position.set(0, 0.63, 0.21);
    addInkOutline(beak, 1.12, true);
    this.body.add(beak);

    addExpressiveEyes(this.body, 0.062, 0.69, 0.155, 0.032);

    // Flippers
    const buildWing = (side: number): THREE.Group => {
      const g = new THREE.Group();
      g.position.set(side * 0.19, 0.5, 0);
      const fl = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.18, 6, 8), navy);
      fl.scale.set(0.55, 1, 1.1);
      fl.position.set(side * 0.03, -0.1, 0);
      fl.castShadow = true;
      addInkOutline(fl, 1.1, true);
      g.add(fl);
      return g;
    };
    this.wingL = buildWing(-1);
    this.wingR = buildWing(1);
    this.body.add(this.wingL, this.wingR);

    // Webbed orange feet
    const buildFoot = (x: number): THREE.Group => {
      const g = new THREE.Group();
      g.position.set(x, 0.1, 0.04);
      const pad = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.045, 0.16), orange);
      pad.position.set(0, -0.05, 0.03);
      pad.castShadow = true;
      addInkOutline(pad, 1.1, true);
      g.add(pad);
      return g;
    };
    this.footL = buildFoot(-0.09);
    this.footR = buildFoot(0.09);
    this.body.add(this.footL, this.footR);

    this.root.scale.setScalar(1.16);
  }

  updateAnimation({ elapsed, moving, sprinting, sliding, hidden, caged, cheer }: AnimalAnimState): void {
    const isSlide = Boolean(sliding || sprinting);
    const waddle = moving ? Math.sin(elapsed * 13) : 0;
    const crouchY = hidden ? -0.1 : caged ? -0.05 : 0;

    if (isSlide) {
      // Iconic belly-slide pose!
      this.body.position.y = 0.16 + crouchY;
      this.body.rotation.x = 1.25;
      this.body.rotation.z = Math.sin(elapsed * 12) * 0.06;
      this.wingL.rotation.z = 0.85;
      this.wingR.rotation.z = -0.85;
      this.footL.rotation.x = 0.6;
      this.footR.rotation.x = 0.6;
    } else {
      const hop = cheer ? Math.abs(Math.sin(elapsed * 9)) * 0.16 : moving ? Math.abs(waddle) * 0.05 : 0;
      this.body.position.y = hop + crouchY;
      this.body.rotation.x = moving ? 0.08 : 0;
      this.body.rotation.z = moving ? waddle * 0.14 : 0;
      this.wingL.rotation.z = cheer ? 1.1 + Math.sin(elapsed * 16) * 0.4 : 0.22 + Math.abs(waddle) * 0.35;
      this.wingR.rotation.z = -(cheer ? 1.1 + Math.sin(elapsed * 16) * 0.4 : 0.22 + Math.abs(waddle) * 0.35);
      this.footL.rotation.x = waddle * 0.5;
      this.footR.rotation.x = -waddle * 0.5;
    }
  }
}

// ============================================================================
// 4. CHAMELEON RIG — Vibrant emerald stealth lizard with crest, turret eyes & spiral tail
// ============================================================================
export class ChameleonRig extends BaseAnimalRig {
  private legs: THREE.Group[] = [];
  private tailPivot = new THREE.Group();

  constructor() {
    super();
    const green = toonMat(0x4cb944);
    const lime = toonMat(0x9ee05a);
    const stripe = toonMat(0x2a7b4f);
    const yellow = toonMat(0xf5d742);

    // Arched chameleon back
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 12), green);
    torso.scale.set(0.86, 1.05, 1.48);
    torso.position.set(0, 0.32, 0);
    torso.castShadow = true;
    addInkOutline(torso, 1.07, true);
    this.body.add(torso);

    // Side stripes
    [-0.14, 0.14].forEach((sx) => {
      for (let i = -1; i <= 1; i++) {
        const band = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.14, 0.05), stripe);
        band.position.set(sx, 0.33, i * 0.1);
        this.body.add(band);
      }
    });

    // Dorsal ridge spikes
    for (let i = 0; i < 5; i++) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.075, 6), lime);
      spike.position.set(0, 0.49 - Math.abs(i - 2) * 0.02, 0.14 - i * 0.085);
      this.body.add(spike);
    }

    // Casque head crest + snout
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 14, 12), green);
    head.scale.set(0.95, 1.05, 1.25);
    head.position.set(0, 0.4, 0.25);
    head.castShadow = true;
    addInkOutline(head, 1.07, true);
    const crest = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.18, 8), lime);
    crest.position.set(0, 0.54, 0.19);
    crest.rotation.x = -0.45;
    addInkOutline(crest, 1.1, true);
    this.body.add(head, crest);

    // Iconic big turret eyes
    [-0.11, 0.11].forEach((ex) => {
      const turret = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 10), yellow);
      turret.position.set(ex, 0.44, 0.29);
      addInkOutline(turret, 1.1, true);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), EYE_MAT);
      pupil.position.set(ex * 1.15, 0.44, 0.34);
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 6), GLINT_MAT);
      glint.position.set(ex * 1.15 + 0.01, 0.455, 0.36);
      this.body.add(turret, pupil, glint);
    });

    // 4 grasping legs
    const legPos: [number, number, number][] = [
      [-0.13, 0.22, 0.15],
      [0.13, 0.22, 0.15],
      [-0.13, 0.22, -0.15],
      [0.13, 0.22, -0.15],
    ];
    legPos.forEach(([x, y, z]) => {
      const pivot = new THREE.Group();
      pivot.position.set(x, y, z);
      const limb = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.14, 6, 8), green);
      limb.position.y = -0.09;
      limb.castShadow = true;
      addInkOutline(limb, 1.1, true);
      pivot.add(limb);
      this.body.add(pivot);
      this.legs.push(pivot);
    });

    // Curled spiral tail
    this.tailPivot.position.set(0, 0.28, -0.24);
    const spiral = new THREE.TorusGeometry(0.11, 0.032, 8, 16, Math.PI * 1.65);
    const tailMesh = new THREE.Mesh(spiral, green);
    tailMesh.rotation.y = Math.PI / 2;
    tailMesh.position.set(0, 0.04, -0.1);
    addInkOutline(tailMesh, 1.14, true);
    this.tailPivot.add(tailMesh);
    this.body.add(this.tailPivot);

    this.root.scale.setScalar(1.15);
  }

  updateAnimation({ elapsed, moving, sprinting, hidden, caged, cheer, camoAlpha }: AnimalAnimState): void {
    const rate = sprinting ? 17 : 10;
    const stride = moving ? Math.sin(elapsed * rate) : 0;
    const crouchY = hidden ? -0.08 : caged ? -0.04 : 0;
    const hop = cheer ? Math.abs(Math.sin(elapsed * 8)) * 0.12 : moving ? Math.abs(stride) * 0.035 : Math.sin(elapsed * 2.8) * 0.01;

    this.body.position.y = hop + crouchY;
    this.body.rotation.z = moving ? stride * 0.08 : 0;
    this.legs[0].rotation.x = stride * 0.65;
    this.legs[1].rotation.x = -stride * 0.65;
    this.legs[2].rotation.x = -stride * 0.65;
    this.legs[3].rotation.x = stride * 0.65;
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

// Re-export texture helper for spectator rigs if needed
export { makeSpottedCoatTexture, addExpressiveEyes, makeFurTexture };
