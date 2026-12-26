import * as THREE from 'three';
import { addInkOutline } from '../materials';

export const EYE_DARK_MAT = new THREE.MeshBasicMaterial({ color: 0x1a110b });
export const EYE_GLINT_MAT = new THREE.MeshBasicMaterial({ color: 0xffffff });
export const EYE_SCLERA_MAT = new THREE.MeshBasicMaterial({ color: 0xfffdf6 });

export interface JointedLimb {
  hip: THREE.Group;
  knee: THREE.Group;
}

export interface JointedLimbConfig {
  x: number;
  y: number;
  z: number;
  upperLen: number;
  lowerLen: number;
  upperRTop: number;
  upperRBot: number;
  lowerRTop: number;
  lowerRBot: number;
  upperMat: THREE.Material;
  lowerMat?: THREE.Material;
  footMat?: THREE.Material;
  footSize?: [number, number, number];
  footOffsetZ?: number;
  outline?: number;
}

/**
 * Builds an anatomically tapered LatheGeometry mesh from [radius, y] control points.
 * Great for realistic curved torsos, deep chests, tucked waists, and hydrodynamic penguin bodies.
 */
export function buildLatheMesh(
  profile: [number, number][],
  mat: THREE.Material,
  radialSegments = 16,
  outline = 1.06
): THREE.Mesh {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(0.001, r), y));
  const geo = new THREE.LatheGeometry(pts, radialSegments);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  if (outline > 1) {
    addInkOutline(mesh, outline, true);
  }
  return mesh;
}

/**
 * Builds a true 2-segment articulated limb (hip/shoulder -> knee/elbow -> sculpted paw/hoof/boot).
 * Animating both hip.rotation.x and knee.rotation.x creates fluid, natural locomotion!
 */
export function buildJointedLimb(cfg: JointedLimbConfig): JointedLimb {
  const hip = new THREE.Group();
  hip.position.set(cfg.x, cfg.y, cfg.z);

  const ol = cfg.outline ?? 1.09;
  const lowerMat = cfg.lowerMat ?? cfg.upperMat;
  const footMat = cfg.footMat ?? lowerMat;

  const upperGeo = new THREE.CylinderGeometry(cfg.upperRTop, cfg.upperRBot, cfg.upperLen, 10);
  const upper = new THREE.Mesh(upperGeo, cfg.upperMat);
  upper.position.y = -cfg.upperLen * 0.5;
  upper.castShadow = true;
  addInkOutline(upper, ol, true);
  hip.add(upper);

  // Smooth joint cap at knee/elbow so bending never shows a gap
  const jointCap = new THREE.Mesh(new THREE.SphereGeometry(cfg.upperRBot * 1.04, 8, 8), lowerMat);
  jointCap.position.y = -cfg.upperLen;
  hip.add(jointCap);

  const knee = new THREE.Group();
  knee.position.y = -cfg.upperLen;

  const lowerGeo = new THREE.CylinderGeometry(cfg.lowerRTop, cfg.lowerRBot, cfg.lowerLen, 10);
  const lower = new THREE.Mesh(lowerGeo, lowerMat);
  lower.position.y = -cfg.lowerLen * 0.5;
  lower.castShadow = true;
  addInkOutline(lower, ol, true);
  knee.add(lower);

  const [fw, fh, fd] = cfg.footSize ?? [cfg.lowerRBot * 2.2, cfg.lowerRBot * 1.3, cfg.lowerRBot * 2.9];
  const foot = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), footMat);
  foot.scale.set(fw, fh, fd);
  foot.position.set(0, -cfg.lowerLen - fh * 0.28, cfg.footOffsetZ ?? fd * 0.18);
  foot.castShadow = true;
  addInkOutline(foot, 1.09, true);
  knee.add(foot);

  hip.add(knee);
  return { hip, knee };
}

/**
 * Adds expressive layered eyes (sclera + dark iris/pupil + white specular highlight + optional brow).
 */
export function addDetailedEyes(
  parent: THREE.Object3D,
  xOff: number,
  y: number,
  z: number,
  radius = 0.036,
  browMat?: THREE.Material
): void {
  [-xOff, xOff].forEach((ex) => {
    const sclera = new THREE.Mesh(new THREE.SphereGeometry(radius, 10, 10), EYE_SCLERA_MAT);
    sclera.scale.set(0.95, 1.08, 0.72);
    sclera.position.set(ex, y, z);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.76, 10, 10), EYE_DARK_MAT);
    pupil.scale.set(0.92, 1.05, 0.7);
    pupil.position.set(ex * 1.02, y, z + radius * 0.36);

    const glint = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.28, 8, 8), EYE_GLINT_MAT);
    glint.position.set(ex + radius * 0.26, y + radius * 0.26, z + radius * 0.85);

    parent.add(sclera, pupil, glint);

    if (browMat) {
      const brow = new THREE.Mesh(new THREE.CapsuleGeometry(radius * 0.22, radius * 1.1, 4, 6), browMat);
      brow.rotation.z = Math.PI / 2 + (ex > 0 ? -0.14 : 0.14);
      brow.position.set(ex, y + radius * 1.25, z + radius * 0.22);
      parent.add(brow);
    }
  });
}
