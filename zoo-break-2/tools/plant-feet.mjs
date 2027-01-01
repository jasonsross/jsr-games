// Puts characters' feet on the ground.
//
// Measures the skin's lowest point through each clip and moves the whole character up (or tips
// it, if only its front or back half sinks). Idle and Walk always touch the ground; other clips
// may jump, but never sink. Swim and Float are left alone: they are in water.
//
// Running it again does nothing.
//
//   node tools/plant-feet.mjs            all characters
//   node tools/plant-feet.mjs lion.glb   one
import fs from 'node:fs';
import path from 'node:path';
import { addRows, readGlb, readRows, writeGlb } from './glb.mjs';
import { Skin } from './skin.mjs';

const root = path.resolve(import.meta.dirname, '..');
const dir = path.join(root, 'public/models/characters');
const assets = JSON.parse(fs.readFileSync(path.join(root, 'art/assets.json'), 'utf8'));
const only = process.argv.slice(2);
const ENOUGH = 0.004; // of the character's height
const MOST_TIP = (12 * Math.PI) / 180;

/** Evens out a curve a little; loops join up. */
const soften = (v, loop) => {
  const n = v.length - 1;
  const at = (i) => (loop ? v[((i % n) + n) % n] : v[Math.min(n, Math.max(0, i))]);
  return v.map((_, i) => (at(i - 1) + 2 * at(i) + at(i + 1)) / 4);
};

for (const name of fs.readdirSync(dir).filter((f) => f.endsWith('.glb'))) {
  if (only.length && !only.includes(name)) continue;
  const asset = assets.find((a) => a.file === `characters/${name}`);
  const file = path.join(dir, name);
  const glb = readGlb(file);
  const done = [];

  // Keepers' feet are placed by their own script.
  if (asset.group !== 'keeper') {
    const skin = new Skin(glb);
    for (const anim of glb.json.animations) {
      if (anim.name === 'Swim' || anim.name === 'Float') continue;
      const seconds = Math.max(...anim.samplers.map((s) => readRows(glb, s.input).at(-1)[0]));
      const frames = Math.round(seconds * 30);
      const loop = anim.name !== 'Action';
      const touching = anim.name === 'Idle' || anim.name === 'Walk';
      const times = Array.from({ length: frames + 1 }, (_, i) => (i / frames) * seconds);
      let lift = times.map(() => 0);
      let tip = times.map(() => 0);
      let worst = 0;
      // A second pass tidies up what tipping and softening left over.
      for (let pass = 0; pass < 3; pass++) {
        const need = times.map((t, i) => {
          const { front, back } = skin.lowest(anim, t, lift[i], tip[i]);
          const low = Math.min(front.y, back.y);
          if (pass === 0) worst = Math.max(worst, touching ? Math.abs(low) : -low);
          const apart = front.z - back.z > 0.3 * skin.height;
          const standing = apart && low < -ENOUGH * skin.height && Math.max(front.y, back.y) < 0.03 * skin.height;
          const level = Math.atan2(front.y - back.y, front.z - back.z);
          const room = MOST_TIP - Math.sign(level) * tip[i];
          const angle = pass < 2 && standing ? Math.sign(level) * Math.min(Math.abs(level), Math.max(0, room)) : 0;
          // Tipping by `angle` levels front and back; then lift what is still below the ground.
          const after = Math.min(...[front, back].map((p) => p.y * Math.cos(angle) - p.z * Math.sin(angle)));
          return { angle, up: touching ? -after : Math.max(0, -after) };
        });
        if (worst < ENOUGH * skin.height) break;
        const smooth = (v) => (pass < 2 ? soften(v, loop) : v);
        const dTip = smooth(need.map((n) => n.angle));
        const dLift = smooth(need.map((n) => n.up));
        // Apply the new tip about the ground at the character's middle, after what is already there.
        lift = lift.map((y, i) => y * Math.cos(dTip[i]) + dLift[i]);
        tip = tip.map((a, i) => a + dTip[i]);
      }
      if (worst < ENOUGH * skin.height) continue;
      skin.move(anim, times, lift, tip, addRows);
      done.push(`${anim.name} was off by ${((100 * worst) / skin.height).toFixed(1)}%, tipped up to ${Math.round((Math.max(...tip.map(Math.abs)) * 180) / Math.PI)}°`);
    }
  }
  if (done.length) {
    writeGlb(file, glb);
    console.log(`${name}: ${done.join('; ')}`);
  }
}
