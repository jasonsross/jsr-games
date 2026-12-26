import * as THREE from 'three';
import { addInkOutline, toonMat } from '../materials';
import { AnimalAnimState, BaseAnimalRig } from '../rigs/BaseAnimalRig';
import { SpectatorAnimalId } from './AnimalCatalog';
import { addExpressiveEyes, makeSpottedCoatTexture } from './PlayableRigs';

// ============================================================================
// 1. GIRAFFE RIG — High-detail spotted giraffe with ossicones, mane & long neck
// ============================================================================
export class GiraffeRig extends BaseAnimalRig {
  private legs: THREE.Group[] = [];
  private neckPivot = new THREE.Group();
  private tailPivot = new THREE.Group();

  constructor(scale = 1.0) {
    super();
    const coatTex = makeSpottedCoatTexture('#f2c75c', '#8c4e1f', 3);
    const coat = toonMat(0xffffff, { map: coatTex });
    const cream = toonMat(0xfbe8b8);
    const brown = toonMat(0x6b3a17);
    const hoofMat = toonMat(0x3a2515);

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.34, 10, 14), coat);
    torso.rotation.x = Math.PI / 2;
    torso.position.set(0, 0.56, 0);
    torso.castShadow = true;
    addInkOutline(torso, 1.07, true);
    this.body.add(torso);

    // 4 tall slender legs with dark hooves
    const legPos: [number, number, number][] = [
      [-0.11, 0.44, 0.18],
      [0.11, 0.44, 0.18],
      [-0.11, 0.44, -0.18],
      [0.11, 0.44, -0.18],
    ];
    legPos.forEach(([x, y, z]) => {
      const pivot = new THREE.Group();
      pivot.position.set(x, y, z);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.032, 0.42, 8), coat);
      leg.position.y = -0.2;
      leg.castShadow = true;
      addInkOutline(leg, 1.1, true);
      const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, 0.06, 8), hoofMat);
      hoof.position.y = -0.41;
      pivot.add(leg, hoof);
      this.body.add(pivot);
      this.legs.push(pivot);
    });

    // Articulated long neck + mane + expressive head + ossicones
    this.neckPivot.position.set(0, 0.64, 0.2);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.105, 0.68, 12), coat);
    neck.position.set(0, 0.32, 0.04);
    neck.rotation.x = 0.14;
    neck.castShadow = true;
    addInkOutline(neck, 1.08, true);
    this.neckPivot.add(neck);

    // Tufted brown mane along back of neck
    for (let i = 0; i < 5; i++) {
      const tuft = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.09, 0.055), brown);
      tuft.position.set(0, 0.12 + i * 0.11, -0.04 + i * 0.014);
      this.neckPivot.add(tuft);
    }

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 14, 12), coat);
    head.scale.set(0.92, 0.9, 1.28);
    head.position.set(0, 0.68, 0.14);
    head.castShadow = true;
    addInkOutline(head, 1.08, true);
    const snout = new THREE.Mesh(new THREE.SphereGeometry(0.078, 10, 8), cream);
    snout.scale.set(0.95, 0.8, 1.15);
    snout.position.set(0, 0.64, 0.26);
    this.neckPivot.add(head, snout);

    // Ears & ossicones (horns)
    [-0.085, 0.085].forEach((ox) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), coat);
      ear.scale.set(1.2, 0.55, 0.45);
      ear.position.set(ox * 1.4, 0.74, 0.06);
      ear.rotation.z = ox > 0 ? 0.35 : -0.35;
      addInkOutline(ear, 1.12, true);
      const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.12, 6), coat);
      horn.position.set(ox * 0.65, 0.8, 0.1);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), brown);
      tip.position.set(ox * 0.65, 0.87, 0.1);
      this.neckPivot.add(ear, horn, tip);
    });

    addExpressiveEyes(this.neckPivot, 0.068, 0.71, 0.22, 0.028);
    this.body.add(this.neckPivot);

    // Tail with brown tuft
    this.tailPivot.position.set(0, 0.56, -0.28);
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.26, 6), coat);
    tail.position.y = -0.12;
    const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), brown);
    tuft.position.y = -0.25;
    this.tailPivot.add(tail, tuft);
    this.body.add(this.tailPivot);

    this.root.scale.setScalar(scale);
  }

  updateAnimation({ elapsed, moving, cheer }: AnimalAnimState): void {
    const stride = moving ? Math.sin(elapsed * 9) : 0;
    const hop = cheer ? Math.abs(Math.sin(elapsed * 7.5)) * 0.12 : moving ? Math.abs(stride) * 0.04 : 0;
    this.body.position.y = hop;
    this.neckPivot.rotation.x = cheer ? Math.sin(elapsed * 9) * 0.22 : Math.sin(elapsed * 2.1) * 0.09;
    this.neckPivot.rotation.y = Math.sin(elapsed * 1.4) * 0.18;
    this.tailPivot.rotation.z = Math.sin(elapsed * 5.2) * 0.22;
    this.legs[0].rotation.x = stride * 0.45;
    this.legs[1].rotation.x = -stride * 0.45;
    this.legs[2].rotation.x = -stride * 0.45;
    this.legs[3].rotation.x = stride * 0.45;
  }
}

// ============================================================================
// 2. LION RIG — Regal golden big cat with sculpted fluffy mane & tufted tail
// ============================================================================
export class LionRig extends BaseAnimalRig {
  private legs: THREE.Group[] = [];
  private tailPivot = new THREE.Group();

  constructor(scale = 1.0) {
    super();
    const gold = toonMat(0xe5a944);
    const maneMat = toonMat(0x8a481e);
    const cream = toonMat(0xf9e2b3);
    const noseMat = toonMat(0x3a2112);

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.34, 10, 14), gold);
    torso.rotation.x = Math.PI / 2;
    torso.position.set(0, 0.34, 0);
    torso.castShadow = true;
    addInkOutline(torso, 1.07, true);
    this.body.add(torso);

    // Sculpted layered mane ruff
    const mane = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 1), maneMat);
    mane.scale.set(1.06, 1.04, 0.84);
    mane.position.set(0, 0.46, 0.22);
    mane.castShadow = true;
    addInkOutline(mane, 1.06, true);
    this.body.add(mane);

    const face = new THREE.Mesh(new THREE.SphereGeometry(0.155, 14, 12), gold);
    face.position.set(0, 0.46, 0.3);
    addInkOutline(face, 1.07, true);
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), cream);
    muzzle.position.set(0, 0.42, 0.41);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 8), noseMat);
    nose.position.set(0, 0.45, 0.475);
    this.body.add(face, muzzle, nose);
    addExpressiveEyes(this.body, 0.06, 0.5, 0.425, 0.032);

    const legPos: [number, number, number][] = [
      [-0.12, 0.25, 0.17],
      [0.12, 0.25, 0.17],
      [-0.12, 0.25, -0.17],
      [0.12, 0.25, -0.17],
    ];
    legPos.forEach(([x, y, z]) => {
      const p = new THREE.Group();
      p.position.set(x, y, z);
      const l = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.16, 6, 8), gold);
      l.position.y = -0.11;
      l.castShadow = true;
      addInkOutline(l, 1.09, true);
      p.add(l);
      this.body.add(p);
      this.legs.push(p);
    });

    this.tailPivot.position.set(0, 0.36, -0.26);
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.32, 6), gold);
    tail.position.set(0, 0.06, -0.12);
    tail.rotation.x = -1.1;
    const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), maneMat);
    tuft.position.set(0, 0.14, -0.28);
    this.tailPivot.add(tail, tuft);
    this.body.add(this.tailPivot);

    this.root.scale.setScalar(scale);
  }

  updateAnimation({ elapsed, moving, cheer }: AnimalAnimState): void {
    const stride = moving ? Math.sin(elapsed * 11) : 0;
    this.body.position.y = cheer ? Math.abs(Math.sin(elapsed * 8)) * 0.14 : moving ? Math.abs(stride) * 0.05 : Math.sin(elapsed * 2.5) * 0.012;
    this.tailPivot.rotation.y = Math.sin(elapsed * 5) * 0.35;
    this.legs[0].rotation.x = stride * 0.55;
    this.legs[1].rotation.x = -stride * 0.55;
    this.legs[2].rotation.x = -stride * 0.55;
    this.legs[3].rotation.x = stride * 0.55;
  }
}

// ============================================================================
// 3. PANDA RIG — Iconic black-and-white bear with ear puffs & bamboo charm
// ============================================================================
export class PandaRig extends BaseAnimalRig {
  private armL = new THREE.Group();
  private armR = new THREE.Group();

  constructor(scale = 1.0) {
    super();
    const white = toonMat(0xf7f7f4);
    const black = toonMat(0x232428);

    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 14), white);
    torso.scale.set(1.04, 1.12, 0.96);
    torso.position.set(0, 0.34, 0);
    torso.castShadow = true;
    addInkOutline(torso, 1.07, true);
    const chestBand = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.225, 0.13, 14), black);
    chestBand.position.set(0, 0.44, 0);
    this.body.add(torso, chestBand);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.185, 16, 14), white);
    head.position.set(0, 0.64, 0.05);
    head.castShadow = true;
    addInkOutline(head, 1.07, true);
    this.body.add(head);

    [-0.14, 0.14].forEach((ex) => {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), black);
      ear.position.set(ex, 0.79, 0.02);
      addInkOutline(ear, 1.08, true);
      const patch = new THREE.Mesh(new THREE.SphereGeometry(0.056, 8, 8), black);
      patch.scale.set(0.85, 1.1, 0.45);
      patch.position.set(ex * 0.52, 0.66, 0.2);
      this.body.add(ear, patch);
    });
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), black);
    nose.position.set(0, 0.61, 0.235);
    this.body.add(nose);
    addExpressiveEyes(this.body, 0.072, 0.66, 0.215, 0.026);

    const buildArm = (side: number): THREE.Group => {
      const g = new THREE.Group();
      g.position.set(side * 0.22, 0.46, 0.04);
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.15, 6, 8), black);
      arm.position.y = -0.09;
      arm.castShadow = true;
      g.add(arm);
      return g;
    };
    this.armL = buildArm(-1);
    this.armR = buildArm(1);
    this.body.add(this.armL, this.armR);

    [-0.11, 0.11].forEach((lx) => {
      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.078, 10, 8), black);
      foot.scale.set(1, 0.72, 1.2);
      foot.position.set(lx, 0.08, 0.04);
      this.body.add(foot);
    });

    this.root.scale.setScalar(scale);
  }

  updateAnimation({ elapsed, moving, cheer }: AnimalAnimState): void {
    const bounce = cheer ? Math.abs(Math.sin(elapsed * 8)) * 0.13 : moving ? Math.abs(Math.sin(elapsed * 10)) * 0.05 : Math.sin(elapsed * 2.5) * 0.015;
    this.body.position.y = bounce;
    const wave = cheer ? 1.8 + Math.sin(elapsed * 14) * 0.45 : Math.sin(elapsed * 3) * 0.15;
    this.armL.rotation.z = wave * 0.6;
    this.armR.rotation.z = -wave * 0.6;
  }
}

// ============================================================================
// 4. FLAMINGO RIG — Coral-pink wading bird with S-curve neck & flapping wings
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

    // Tall slender legs
    [-0.055, 0.055].forEach((lx) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.014, 0.44, 8), deepPink);
      leg.position.set(lx, 0.22, 0);
      leg.castShadow = true;
      this.body.add(leg);
    });

    // Tear-drop feathered body
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 12), pink);
    torso.scale.set(0.88, 0.85, 1.32);
    torso.position.set(0, 0.46, 0);
    torso.castShadow = true;
    addInkOutline(torso, 1.07, true);
    this.body.add(torso);

    // Wings
    const buildWing = (side: number): THREE.Group => {
      const g = new THREE.Group();
      g.position.set(side * 0.13, 0.48, 0);
      const w = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), deepPink);
      w.scale.set(0.32, 0.72, 1.15);
      w.position.set(side * 0.03, -0.02, -0.02);
      g.add(w);
      return g;
    };
    this.wingL = buildWing(-1);
    this.wingR = buildWing(1);
    this.body.add(this.wingL, this.wingR);

    // Curved S-neck & hooked beak
    this.neckGroup.position.set(0, 0.52, 0.16);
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
    addExpressiveEyes(this.neckGroup, 0.048, 0.45, 0.115, 0.022);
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
// 5. OTTER RIG — Playful river otter with cream belly, whiskers & sleek tail
// ============================================================================
export class OtterRig extends BaseAnimalRig {
  private tailPivot = new THREE.Group();

  constructor(scale = 1.0) {
    super();
    const brown = toonMat(0x7c5032);
    const cream = toonMat(0xeed4ae);
    const noseMat = toonMat(0x281910);

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.28, 10, 12), brown);
    torso.rotation.x = Math.PI / 2;
    torso.position.set(0, 0.22, 0);
    torso.castShadow = true;
    addInkOutline(torso, 1.08, true);
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), cream);
    belly.scale.set(0.85, 0.65, 1.4);
    belly.position.set(0, 0.18, 0.02);
    this.body.add(torso, belly);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 12, 10), brown);
    head.position.set(0, 0.34, 0.2);
    addInkOutline(head, 1.08, true);
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8), cream);
    muzzle.position.set(0, 0.31, 0.3);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), noseMat);
    nose.position.set(0, 0.33, 0.36);
    this.body.add(head, muzzle, nose);
    addExpressiveEyes(this.body, 0.056, 0.37, 0.31, 0.026);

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
