import * as THREE from 'three';
import { addInkOutline, toonMat } from '../materials';
import { buildCardboardBox3D } from '../models';

export type ItemId =
  | 'espresso'
  | 'berry'
  | 'smoke'
  | 'whoopee'
  | 'duck'
  | 'airhorn'
  | 'box'
  | 'balloons';

export type ItemRarity = 'common' | 'uncommon' | 'rare';

export interface ItemDef {
  id: ItemId;
  name: string;
  emoji: string;
  instant: boolean;
  rarity: ItemRarity;
  weight: number;
  color: number;
  desc: string;
}

export const ITEMS: ItemDef[] = [
  { id: 'espresso', name: 'Espresso', emoji: '☕', instant: true, rarity: 'common', weight: 13, color: 0x6b3e26, desc: 'Instant 5s speed boost.' },
  { id: 'berry', name: 'Berries', emoji: '🍓', instant: true, rarity: 'common', weight: 13, color: 0xd94565, desc: '+250 score and short burst.' },
  { id: 'box', name: 'Box', emoji: '📦', instant: false, rarity: 'common', weight: 13, color: 0xc48f52, desc: 'Mobile disguise hiding you for 4.8s.' },
  { id: 'duck', name: 'Duck', emoji: '🦆', instant: false, rarity: 'common', weight: 12, color: 0xf2c11d, desc: 'Tosses a bouncy decoy that quacks & lures keepers.' },
  { id: 'whoopee', name: 'Whoopee', emoji: '💨', instant: false, rarity: 'uncommon', weight: 12, color: 0xe56aa8, desc: 'Plants a cushion trap that spins & stuns keepers.' },
  { id: 'smoke', name: 'Smoke', emoji: '🌫️', instant: false, rarity: 'uncommon', weight: 12, color: 0x7c8a96, desc: 'Drops a 4.5s cloud that blocks keeper Line-of-Sight.' },
  { id: 'airhorn', name: 'Airhorn', emoji: '📣', instant: false, rarity: 'rare', weight: 11, color: 0xe04f30, desc: 'Blasts nearby keepers into panic, making them flee!' },
  { id: 'balloons', name: 'Balloons', emoji: '🎈', instant: false, rarity: 'rare', weight: 12, color: 0xee5c84, desc: 'Floats you over fences & enclosures for 3.6s.' },
];

export function getItemDef(id: ItemId): ItemDef {
  return ITEMS.find((i) => i.id === id) ?? ITEMS[0];
}

export function pickWeightedItem(): ItemId {
  const total = ITEMS.reduce((s, i) => s + i.weight, 0);
  let r = Math.random() * total;
  for (const it of ITEMS) {
    r -= it.weight;
    if (r <= 0) return it.id;
  }
  return 'box';
}

export function buildItemPickup3D(id: ItemId): THREE.Group {
  if (id === 'box') return buildCardboardBox3D(0.54);

  const g = new THREE.Group();
  switch (id) {
    case 'espresso': {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.24, 12), toonMat(0xf7efe0));
      cup.position.y = 0.14;
      cup.castShadow = true;
      addInkOutline(cup, 1.1, true);
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.136, 0.125, 0.1, 12), toonMat(0x7c4b27));
      sleeve.position.y = 0.13;
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.145, 0.045, 12), toonMat(0x2e2520));
      lid.position.y = 0.27;
      g.add(cup, sleeve, lid);
      break;
    }
    case 'berry': {
      const berryMat = toonMat(0xd93b60);
      const leafMat = toonMat(0x4f9e3c);
      [
        [0, 0.14, 0],
        [-0.08, 0.11, 0.05],
        [0.08, 0.11, -0.04],
      ].forEach(([bx, by, bz]) => {
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), berryMat);
        b.position.set(bx, by, bz);
        b.castShadow = true;
        addInkOutline(b, 1.1, true);
        g.add(b);
      });
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.12, 6), leafMat);
      leaf.position.set(0, 0.25, 0);
      leaf.rotation.x = Math.PI;
      g.add(leaf);
      break;
    }
    case 'smoke': {
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), toonMat(0x52616e));
      orb.position.y = 0.16;
      orb.castShadow = true;
      addInkOutline(orb, 1.1, true);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.06, 8), toonMat(0xd4a446));
      cap.position.y = 0.33;
      const wisp = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), toonMat(0xe2edf5));
      wisp.position.set(0.04, 0.4, 0);
      g.add(orb, cap, wisp);
      break;
    }
    case 'whoopee': {
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.23, 0.07, 16), toonMat(0xe56aa8));
      pad.position.y = 0.06;
      pad.castShadow = true;
      addInkOutline(pad, 1.09, true);
      const nozzle = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, 0.11), toonMat(0xc9528e));
      nozzle.position.set(0, 0.06, 0.24);
      g.add(pad, nozzle);
      break;
    }
    case 'duck': {
      const yellow = toonMat(0xf5c82e);
      const orange = toonMat(0xee7e24);
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), yellow);
      body.scale.set(0.95, 0.85, 1.25);
      body.position.y = 0.12;
      body.castShadow = true;
      addInkOutline(body, 1.1, true);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), yellow);
      head.position.set(0, 0.24, 0.08);
      addInkOutline(head, 1.1, true);
      const beak = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.035, 0.09), orange);
      beak.position.set(0, 0.23, 0.18);
      g.add(body, head, beak);
      break;
    }
    case 'airhorn': {
      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.085, 0.24, 10), toonMat(0xe04f30));
      can.position.y = 0.12;
      can.castShadow = true;
      addInkOutline(can, 1.1, true);
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.22, 10), toonMat(0xf26444));
      horn.rotation.x = Math.PI / 2;
      horn.position.set(0, 0.26, 0.08);
      addInkOutline(horn, 1.1, true);
      g.add(can, horn);
      break;
    }
    case 'balloons': {
      const cols = [0xee5c84, 0xf7c948, 0x52b8e8];
      cols.forEach((col, i) => {
        const ang = (i / 3) * Math.PI * 2;
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), toonMat(col));
        b.scale.set(0.92, 1.15, 0.92);
        b.position.set(Math.cos(ang) * 0.09, 0.34 + (i % 2) * 0.05, Math.sin(ang) * 0.09);
        b.castShadow = true;
        addInkOutline(b, 1.09, true);
        g.add(b);
      });
      const str = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.24, 5), toonMat(0xeee7d8));
      str.position.y = 0.14;
      g.add(str);
      break;
    }
  }
  return g;
}
