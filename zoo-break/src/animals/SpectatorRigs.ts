import * as THREE from 'three';
import { addInkOutline, toonMat } from '../materials';
import { AnimalAnimState, BaseAnimalRig } from '../rigs/BaseAnimalRig';
import { SpectatorAnimalId } from './AnimalCatalog';
import { makeSpottedCoatTexture } from './PlayableRigs';
import { JointedLimb, addDetailedEyes, buildJointedLimb, buildLatheMesh } from './AnatomyHelpers';

// ============================================================================
// 1. GIRAFFE RIG — Anatomically sloped shoulders, 2-joint tall legs, arched neck & ossicones
// ============================================================================
export class GiraffeRig extends BaseAnimalRig {
  private legs: JointedLimb[] = [];
  private neckPivot = new THREE.Group();
  private headPivot = new THREE.Group();
  private tailPivot = new THREE.Group();

  constructor(scale = 1.0) {
    super();
    const coatTex = makeSpottedCoatTexture('#f2c75c', '#8c4e1f', 3);
    const coat = toonMat(0xffffff, { map: coatTex });
    const cream = toonMat(0xfbe8b8);
    const brown = toonMat(0x6b3a17);
    const hoofMat = toonMat(0x3a2515);

    // Anatomically sloped giraffe torso (high shoulders -> tapered hindquarters!)
    const torso = buildLatheMesh(
      [
        [0.01, -0.34],
        [0.145, -0.28],
        [0.175, -0.08],
        [0.21, 0.14], // high shoulders
        [0.16, 0.28],
        [0.01, 0.33],
      ],
      coat,
      16,
      1.065
    );
    torso.rotation.x = Math.PI / 2 - 0.16;
    torso.position.set(0, 0.62, 0);
    this.body.add(torso);

    // 4 tall 2-joint articulated legs with knees & dark cloven hooves!
    const legSpecs: [number, number, number][] = [
      [-0.115, 0.56, 0.19],
      [0.115, 0.56, 0.19],
      [-0.11, 0.5, -0.2],
      [0.11, 0.5, -0.2],
    ];
    legSpecs.forEach(([x, y, z], idx) => {
      const upperLen = idx < 2 ? 0.26 : 0.23;
      const lowerLen = idx < 2 ? 0.25 : 0.22;
      const limb = buildJointedLimb({
        x,
        y,
        z,
        upperLen,
        lowerLen,
        upperRTop: 0.05,
        upperRBot: 0.036,
        lowerRTop: 0.034,
        lowerRBot: 0.028,
        upperMat: coat,
        footMat: hoofMat,
        footSize: [0.072, 0.055, 0.095],
      });
      this.body.add(limb.hip);
      this.legs.push(limb);
    });

    // Articulated tapered long neck + tufted mane + pivoting head + ossicones
    this.neckPivot.position.set(0, 0.72, 0.22);
    const neck = buildLatheMesh(
      [
        [0.115, 0.0],
        [0.095, 0.24],
        [0.075, 0.5],
        [0.062, 0.72],
      ],
      coat,
      14,
      1.07
    );
    neck.rotation.x = 0.16;
    this.neckPivot.add(neck);

    for (let i = 0; i < 6; i++) {
      const tuft = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.095, 0.058), brown);
      tuft.position.set(0, 0.12 + i * 0.1, -0.045 + i * 0.015);
      this.neckPivot.add(tuft);
    }

    this.headPivot.position.set(0, 0.72, 0.12);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.122, 14, 12), coat);
    head.scale.set(0.9, 0.88, 1.32);
    head.castShadow = true;
    addInkOutline(head, 1.07, true);
    const snout = new THREE.Mesh(new THREE.SphereGeometry(0.074, 10, 8), cream);
    snout.scale.set(0.92, 0.76, 1.24);
    snout.position.set(0, -0.035, 0.135);
    this.headPivot.add(head, snout);

    [-0.085, 0.085].forEach((ox) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), coat);
      ear.scale.set(1.25, 0.52, 0.42);
      ear.position.set(ox * 1.45, 0.05, -0.06);
      ear.rotation.z = ox > 0 ? 0.35 : -0.35;
      addInkOutline(ear, 1.1, true);
      const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.13, 6), coat);
      horn.position.set(ox * 0.65, 0.12, -0.02);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), brown);
      tip.position.set(ox * 0.65, 0.195, -0.02);
      this.headPivot.add(ear, horn, tip);
    });

    addDetailedEyes(this.headPivot, 0.068, 0.025, 0.095, 0.028, brown);
    this.neckPivot.add(this.headPivot);
    this.body.add(this.neckPivot);

    // Tail with brown tuft
    this.tailPivot.position.set(0, 0.58, -0.31);
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.28, 6), coat);
    tail.position.y = -0.13;
    const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 8), brown);
    tuft.position.y = -0.27;
    this.tailPivot.add(tail, tuft);
    this.body.add(this.tailPivot);

    this.root.scale.setScalar(scale);
  }

  updateAnimation({ elapsed, moving, cheer }: AnimalAnimState): void {
    const stride = moving ? Math.sin(elapsed * 9) : 0;
    const hop = cheer ? Math.abs(Math.sin(elapsed * 7.5)) * 0.12 : moving ? Math.abs(stride) * 0.04 : 0;
    this.body.position.y = hop;
    this.neckPivot.rotation.x = cheer ? Math.sin(elapsed * 9) * 0.2 : Math.sin(elapsed * 2.1) * 0.08;
    this.headPivot.rotation.y = Math.sin(elapsed * 1.5) * 0.24;
    this.tailPivot.rotation.z = Math.sin(elapsed * 5.2) * 0.24;

    this.legs[0].hip.rotation.x = stride * 0.45;
    this.legs[0].knee.rotation.x = moving ? -Math.max(0, stride) * 0.4 : 0;
    this.legs[1].hip.rotation.x = -stride * 0.45;
    this.legs[1].knee.rotation.x = moving ? -Math.max(0, -stride) * 0.4 : 0;
    this.legs[2].hip.rotation.x = -stride * 0.45;
    this.legs[2].knee.rotation.x = moving ? Math.max(0, -stride) * 0.4 : 0;
    this.legs[3].hip.rotation.x = stride * 0.45;
    this.legs[3].knee.rotation.x = moving ? Math.max(0, stride) * 0.4 : 0;
  }
}

// ============================================================================
// 2. LION RIG — Muscular LatheGeometry torso, 2-joint legs, layered mane & tufted tail
// ============================================================================
export class LionRig extends BaseAnimalRig {
  private legs: JointedLimb[] = [];
  private tailPivot = new THREE.Group();

  constructor(scale = 1.0) {
    super();
    const gold = toonMat(0xe5a944);
    const maneMat = toonMat(0x8a481e);
    const cream = toonMat(0xf9e2b3);
    const noseMat = toonMat(0x3a2112);

    const torso = buildLatheMesh(
      [
        [0.01, -0.34],
        [0.14, -0.28],
        [0.165, -0.1],
        [0.195, 0.14],
        [0.16, 0.28],
        [0.01, 0.34],
      ],
      gold,
      16,
      1.065
    );
    torso.rotation.x = Math.PI / 2;
    torso.position.set(0, 0.36, 0);
    this.body.add(torso);

    const mane = new THREE.Mesh(new THREE.DodecahedronGeometry(0.25, 1), maneMat);
    mane.scale.set(1.06, 1.06, 0.84);
    mane.position.set(0, 0.48, 0.22);
    mane.castShadow = true;
    addInkOutline(mane, 1.06, true);
    this.body.add(mane);

    const face = new THREE.Mesh(new THREE.SphereGeometry(0.155, 14, 12), gold);
    face.position.set(0, 0.48, 0.3);
    addInkOutline(face, 1.065, true);
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), cream);
    muzzle.position.set(0, 0.44, 0.41);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 8), noseMat);
    nose.position.set(0, 0.47, 0.475);
    this.body.add(face, muzzle, nose);
    addDetailedEyes(this.body, 0.06, 0.52, 0.425, 0.032, maneMat);

    const legSpecs: [number, number, number][] = [
      [-0.125, 0.3, 0.18],
      [0.125, 0.3, 0.18],
      [-0.125, 0.3, -0.18],
      [0.125, 0.3, -0.18],
    ];
    legSpecs.forEach(([x, y, z]) => {
      const limb = buildJointedLimb({
        x,
        y,
        z,
        upperLen: 0.14,
        lowerLen: 0.14,
        upperRTop: 0.062,
        upperRBot: 0.048,
        lowerRTop: 0.046,
        lowerRBot: 0.04,
        upperMat: gold,
        footMat: cream,
        footSize: [0.095, 0.055, 0.125],
      });
      this.body.add(limb.hip);
      this.legs.push(limb);
    });

    this.tailPivot.position.set(0, 0.38, -0.28);
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.34, 6), gold);
    tail.position.set(0, 0.06, -0.13);
    tail.rotation.x = -1.1;
    const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.058, 8, 8), maneMat);
    tuft.position.set(0, 0.15, -0.3);
    this.tailPivot.add(tail, tuft);
    this.body.add(this.tailPivot);

    this.root.scale.setScalar(scale);
  }

  updateAnimation({ elapsed, moving, cheer }: AnimalAnimState): void {
    const stride = moving ? Math.sin(elapsed * 11) : 0;
    this.body.position.y = cheer
      ? Math.abs(Math.sin(elapsed * 8)) * 0.14
      : moving
        ? Math.abs(stride) * 0.05
        : Math.sin(elapsed * 2.5) * 0.012;
    this.tailPivot.rotation.y = Math.sin(elapsed * 5) * 0.35;
    this.legs[0].hip.rotation.x = stride * 0.55;
    this.legs[1].hip.rotation.x = -stride * 0.55;
    this.legs[2].hip.rotation.x = -stride * 0.55;
    this.legs[3].hip.rotation.x = stride * 0.55;
  }
}

// ============================================================================
// 3. PANDA RIG — Sculpted bear torso, 2-joint arms, eye patches & expressive face
// ============================================================================
export class PandaRig extends BaseAnimalRig {
  private armL: JointedLimb;
  private armR: JointedLimb;

  constructor(scale = 1.0) {
    super();
    const white = toonMat(0xf7f7f4);
    const black = toonMat(0x232428);

    const torso = buildLatheMesh(
      [
        [0.01, 0.1],
        [0.19, 0.14],
        [0.23, 0.28],
        [0.21, 0.44],
        [0.16, 0.53],
        [0.01, 0.56],
      ],
      white,
      16,
      1.065
    );
    const chestBand = new THREE.Mesh(new THREE.CylinderGeometry(0.222, 0.228, 0.14, 16), black);
    chestBand.position.set(0, 0.44, 0);
    this.body.add(torso, chestBand);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.185, 16, 14), white);
    head.position.set(0, 0.65, 0.05);
    head.castShadow = true;
    addInkOutline(head, 1.065, true);
    this.body.add(head);

    [-0.14, 0.14].forEach((ex) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), black);
      ear.position.set(ex, 0.8, 0.02);
      addInkOutline(ear, 1.08, true);
      const patch = new THREE.Mesh(new THREE.SphereGeometry(0.056, 8, 8), black);
      patch.scale.set(0.85, 1.1, 0.45);
      patch.position.set(ex * 0.52, 0.67, 0.2);
      this.body.add(ear, patch);
    });
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), black);
    nose.position.set(0, 0.62, 0.235);
    this.body.add(nose);
    addDetailedEyes(this.body, 0.072, 0.67, 0.215, 0.026);

    this.armL = buildJointedLimb({
      x: -0.22,
      y: 0.47,
      z: 0.04,
      upperLen: 0.12,
      lowerLen: 0.11,
      upperRTop: 0.058,
      upperRBot: 0.048,
      lowerRTop: 0.046,
      lowerRBot: 0.042,
      upperMat: black,
      footSize: [0.09, 0.065, 0.1],
    });
    this.armR = buildJointedLimb({
      x: 0.22,
      y: 0.47,
      z: 0.04,
      upperLen: 0.12,
      lowerLen: 0.11,
      upperRTop: 0.058,
      upperRBot: 0.048,
      lowerRTop: 0.046,
      lowerRBot: 0.042,
      upperMat: black,
      footSize: [0.09, 0.065, 0.1],
    });
    this.body.add(this.armL.hip, this.armR.hip);

    [-0.11, 0.11].forEach((lx) => {
      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), black);
      foot.scale.set(1, 0.72, 1.22);
      foot.position.set(lx, 0.08, 0.04);
      this.body.add(foot);
    });

    this.root.scale.setScalar(scale);
  }

  updateAnimation({ elapsed, moving, cheer }: AnimalAnimState): void {
    const bounce = cheer
      ? Math.abs(Math.sin(elapsed * 8)) * 0.13
      : moving
        ? Math.abs(Math.sin(elapsed * 10)) * 0.05
        : Math.sin(elapsed * 2.5) * 0.015;
    this.body.position.y = bounce;
    const wave = cheer ? 1.8 + Math.sin(elapsed * 14) * 0.45 : Math.sin(elapsed * 3) * 0.15;
    this.armL.hip.rotation.z = wave * 0.6;
    this.armR.hip.rotation.z = -wave * 0.6;
  }
}

// ============================================================================
// 4. FLAMINGO RIG — Sculpted feathered teardrop body, S-curve neck & flapping wings
// ============================================================================
export class FlamingoRig extends BaseAnimalRig {
  private neckGroup = new THREE.Group();
  private wingL = new THREE.Group();
  private wingR = new THREE.Group();

  constructor(scale = 1.0) {
    super();
    const pink = toonMat(0xff7d9c);
    const deepPink = toonMat(0xe85a82);
    const beakTip = toonMat(0x232024);

    [-0.055, 0.055].forEach((lx) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.014, 0.44, 8), deepPink);
      leg.position.set(lx, 0.22, 0);
      leg.castShadow = true;
      this.body.add(leg);
    });

    const torso = buildLatheMesh(
      [
        [0.01, -0.22],
        [0.12, -0.14],
        [0.165, 0.02],
        [0.13, 0.16],
        [0.01, 0.22],
      ],
      pink,
      14,
      1.065
    );
    torso.rotation.x = Math.PI / 2;
    torso.position.set(0, 0.47, 0);
    this.body.add(torso);

    const buildWing = (side: number): THREE.Group => {
      const g = new THREE.Group();
      g.position.set(side * 0.13, 0.49, 0);
      const w = new THREE.Mesh(new THREE.SphereGeometry(0.135, 10, 8), deepPink);
      w.scale.set(0.32, 0.72, 1.18);
      w.position.set(side * 0.03, -0.02, -0.02);
      g.add(w);
      return g;
    };
    this.wingL = buildWing(-1);
    this.wingR = buildWing(1);
    this.body.add(this.wingL, this.wingR);

    this.neckGroup.position.set(0, 0.53, 0.16);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0.14, 0.07),
      new THREE.Vector3(0, 0.3, -0.01),
      new THREE.Vector3(0, 0.42, 0.06),
    ]);
    const neck = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.034, 8, false), pink);
    addInkOutline(neck, 1.14, true);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.078, 12, 10), pink);
    head.position.set(0, 0.43, 0.07);
    addInkOutline(head, 1.09, true);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.11, 8), beakTip);
    beak.position.set(0, 0.4, 0.16);
    beak.rotation.x = 1.85;
    this.neckGroup.add(neck, head, beak);
    addDetailedEyes(this.neckGroup, 0.048, 0.45, 0.115, 0.022);
    this.body.add(this.neckGroup);

    this.root.scale.setScalar(scale);
  }

  updateAnimation({ elapsed, cheer }: AnimalAnimState): void {
    this.body.position.y = cheer ? Math.abs(Math.sin(elapsed * 9)) * 0.12 : Math.sin(elapsed * 3) * 0.015;
    this.neckGroup.rotation.x = Math.sin(elapsed * 2.4) * 0.14;
    const flap = cheer ? Math.sin(elapsed * 16) * 0.75 : Math.sin(elapsed * 3.5) * 0.08;
    this.wingL.rotation.z = 0.15 + Math.abs(flap);
    this.wingR.rotation.z = -(0.15 + Math.abs(flap));
  }
}

// ============================================================================
// 5. OTTER RIG — Sleek aquatic LatheGeometry body, cream belly & rudder tail
// ============================================================================
export class OtterRig extends BaseAnimalRig {
  private tailPivot = new THREE.Group();

  constructor(scale = 1.0) {
    super();
    const brown = toonMat(0x7c5032);
    const cream = toonMat(0xeed4ae);
    const noseMat = toonMat(0x281910);

    const torso = buildLatheMesh(
      [
        [0.01, -0.26],
        [0.11, -0.2],
        [0.145, 0.0],
        [0.135, 0.18],
        [0.01, 0.25],
      ],
      brown,
      14,
      1.07
    );
    torso.rotation.x = Math.PI / 2;
    torso.position.set(0, 0.22, 0);
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), cream);
    belly.scale.set(0.85, 0.65, 1.4);
    belly.position.set(0, 0.18, 0.02);
    this.body.add(torso, belly);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 12, 10), brown);
    head.position.set(0, 0.34, 0.2);
    addInkOutline(head, 1.075, true);
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8), cream);
    muzzle.position.set(0, 0.31, 0.3);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), noseMat);
    nose.position.set(0, 0.33, 0.36);
    this.body.add(head, muzzle, nose);
    addDetailedEyes(this.body, 0.056, 0.37, 0.31, 0.026);

    this.tailPivot.position.set(0, 0.2, -0.22);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.34, 8), brown);
    tail.rotation.x = -Math.PI / 2;
    tail.position.z = -0.15;
    addInkOutline(tail, 1.1, true);
    this.tailPivot.add(tail);
    this.body.add(this.tailPivot);

    this.root.scale.setScalar(scale);
  }

  updateAnimation({ elapsed, cheer }: AnimalAnimState): void {
    this.body.position.y = cheer ? Math.abs(Math.sin(elapsed * 9.5)) * 0.14 : Math.sin(elapsed * 4) * 0.025;
    this.tailPivot.rotation.y = Math.sin(elapsed * 7) * 0.4;
  }
}

export function createSpectatorAnimalRig(id: SpectatorAnimalId, scale = 1.0): BaseAnimalRig {
  switch (id) {
    case 'lion':
      return new LionRig(scale);
    case 'panda':
      return new PandaRig(scale);
    case 'flamingo':
      return new FlamingoRig(scale);
    case 'otter':
      return new OtterRig(scale);
    case 'giraffe':
    default:
      return new GiraffeRig(scale);
  }
}
