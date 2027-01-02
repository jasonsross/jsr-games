import * as THREE from 'three';

const bone = (root: THREE.Object3D, name: string) => root.getObjectByName(name) ?? root.getObjectByName(name.replace(':', ''));
const q = new THREE.Quaternion();
const turn = new THREE.Quaternion();
const a = new THREE.Vector3();
const b = new THREE.Vector3();

/** Turns a bone so that it points along `to` (a direction in the world), bringing everything further out along with it. */
function point(from: THREE.Object3D, tip: THREE.Object3D, to: THREE.Vector3): void {
  from.updateWorldMatrix(true, true);
  a.setFromMatrixPosition(from.matrixWorld);
  b.setFromMatrixPosition(tip.matrixWorld).sub(a).normalize();
  turn.setFromUnitVectors(b, to);
  from.parent!.getWorldQuaternion(q);
  // turn, seen from the parent: q⁻¹ · turn · q
  from.quaternion.premultiply(q.clone().invert().multiply(turn).multiply(q));
}

/** Arms up and waving, on top of whatever the animal is doing. Call after its motion has been worked out. */
export function armsUp(root: THREE.Object3D, yaw: number, time: number): void {
  for (const [side, name, flipper] of [[1, 'Left', 'Flipper_L'], [-1, 'Right', 'Flipper_R']] as const) {
    const wave = Math.sin(time * 12 + side) * 0.22;
    const up = new THREE.Vector3(side * (0.62 + wave), 1, 0.12).normalize().applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
    const arm = bone(root, `mixamorig:${name}Arm`);
    if (arm) {
      const fore = bone(root, `mixamorig:${name}ForeArm`)!;
      point(arm, fore, up);
      point(fore, bone(root, `mixamorig:${name}Hand`)!, up.lerp(THREE.Object3D.DEFAULT_UP, 0.35).normalize());
      continue;
    }
    // A flipper is one bone with nothing at its end: swing it up sideways.
    const wing = bone(root, flipper);
    if (!wing) continue;
    root.updateWorldMatrix(true, true);
    wing.parent!.getWorldQuaternion(q);
    const ahead = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    turn.setFromAxisAngle(ahead, side * (1.35 + wave));
    wing.quaternion.premultiply(q.clone().invert().multiply(turn).multiply(q));
  }
}
