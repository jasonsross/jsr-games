import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { at, LEVEL } from './layout';
import { markerAt, towards } from './pointer';

/** The game's camera, standing behind this place. */
function cameraAt(x: number, z: number, w: number, h: number): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(34, w / h, 0.5, 220);
  cam.position.set(x, 0.5, z).addScaledVector(new THREE.Vector3(0, 13.8, 17.7), w < h ? 1.4 : 1);
  cam.lookAt(x, 0.5, z);
  cam.updateMatrixWorld();
  return cam;
}

describe('the pointer to the next key', () => {
  for (const [name, w, h] of [['upright phone', 400, 730], ['phone on its side', 844, 390], ['computer', 1400, 800]] as const) {
    it(`points the right way from everywhere (${name})`, () => {
      for (let mx = 4; mx <= 48; mx += 4) {
        for (let my = 4; my <= 76; my += 4) {
          const me = { ...at([mx, my]), y: 0.5 };
          const cam = cameraAt(me.x, me.z, w, h);
          const px = (v: THREE.Vector3) => [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h] as const;
          for (const k of LEVEL.keys) {
            const key = { ...at(k.at), y: 1.6 };
            const m = markerAt(w, h, px(new THREE.Vector3(me.x, me.y, me.z).project(cam)), px(towards(cam, me, key)));
            expect(m.x >= 62 && m.x <= w - 62 && m.y >= 92 && m.y <= h - 62).toBe(true);
            if (m.inView) continue;
            // Right on the screen is east, and down is south.
            const [ex, ez] = [key.x - me.x, key.z - me.z];
            const a = (m.turn * Math.PI) / 180;
            if (Math.abs(ex) > 6) expect(Math.sign(Math.cos(a))).toBe(Math.sign(ex));
            if (Math.abs(ez) > 9) expect(Math.sign(Math.sin(a))).toBe(Math.sign(ez));
          }
        }
      }
    });
  }
});
