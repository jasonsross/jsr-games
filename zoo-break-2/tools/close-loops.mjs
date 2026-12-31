// Repair Walk/Run clips whose last pose doesn't return to the first.
//
// Meshy's clips are 30 fps; exporting them at 24 fps cut off the final part-frame,
// so the loop jumped. This adds the first pose back as a closing key at the clip's
// real end (the next 1/30 s). Everything else in the file is unchanged, and running
// it again does nothing.
//
//   node tools/close-loops.mjs            all characters
//   node tools/close-loops.mjs lion.glb   one
import fs from 'node:fs';
import path from 'node:path';
import { addRows, loopGap, readGlb, readRows, writeGlb } from './glb.mjs';

const dir = path.resolve(import.meta.dirname, '../public/models/characters');
const only = process.argv.slice(2);

for (const name of fs.readdirSync(dir).filter((f) => f.endsWith('.glb'))) {
  if (only.length && !only.includes(name)) continue;
  const glb = readGlb(path.join(dir, name));
  const fixed = [];
  for (const anim of glb.json.animations ?? []) {
    if (!['Walk', 'Run'].includes(anim.name) || loopGap(glb, anim) < 2) continue;
    const before = loopGap(glb, anim);
    const end = Math.max(...anim.samplers.map((s) => readRows(glb, s.input).at(-1)[0]));
    const start = Math.min(...anim.samplers.map((s) => readRows(glb, s.input)[0][0]));
    const close = start + (Math.floor((end - start) * 30 + 1e-3) + 1) / 30;
    const times = new Map();
    for (const s of anim.samplers) {
      if (s.interpolation === 'CUBICSPLINE') throw new Error(`${name}: cubic keys are not supported`);
      const type = glb.json.accessors[s.output].type;
      const rows = readRows(glb, s.output);
      if (!times.has(s.input)) {
        times.set(s.input, addRows(glb, [...readRows(glb, s.input), [close]], 'SCALAR'));
      }
      s.input = times.get(s.input);
      s.output = addRows(glb, [...rows, rows[0]], type);
    }
    fixed.push(`${anim.name} ${before.toFixed(1)}° -> ${loopGap(glb, anim).toFixed(1)}°, ${(close - start).toFixed(3)}s`);
  }
  if (fixed.length) {
    writeGlb(path.join(dir, name), glb);
    console.log(`${name}: ${fixed.join('; ')}`);
  }
}
