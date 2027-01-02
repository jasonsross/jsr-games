// Check every model against art/assets.json and refresh docs/ASSETS.md.
// Fails (exit 1) on a missing/unlisted file, a missing clip, a loop that jumps,
// or a model over budget. Costs nothing to run, so run it after any asset change.
import fs from 'node:fs';
import path from 'node:path';
import { imageSize, loopGap, readGlb } from './glb.mjs';
import { fingerprint } from './pack/pack.mjs';

const root = path.resolve(import.meta.dirname, '..');
const models = path.join(root, 'art/models');
const packed = path.join(root, 'public/models');
const notes = JSON.parse(fs.readFileSync(path.join(packed, 'packed.json'), 'utf8'));
const LIMITS = { triangles: 20_000, texture: 2048, kilobytes: 900, loopDegrees: 2 };

// Name one model to check just that one, without rewriting the list.
const only = process.argv[2];
const assets = JSON.parse(fs.readFileSync(path.join(root, 'art/assets.json'), 'utf8'));
const problems = [];
const listed = new Set(assets.map((a) => a.file));
for (const file of fs.readdirSync(models, { recursive: true }).map((f) => f.replaceAll('\\', '/'))) {
  if (file.endsWith('.glb') && !listed.has(file)) problems.push(`${file}: not listed in art/assets.json`);
}

const rows = [];
for (const a of assets.filter((a) => !only || path.basename(a.file, '.glb') === only)) {
  const file = path.join(models, a.file);
  if (!fs.existsSync(file)) {
    problems.push(`${a.file}: listed but missing`);
    continue;
  }
  const say = (text) => problems.push(`${a.file}: ${text}`);
  if (!fs.existsSync(path.join(root, 'art/blender', a.source))) say(`source script ${a.source} not found`);
  const glb = readGlb(file);
  const { json } = glb;
  const triangles = json.meshes
    .flatMap((m) => m.primitives)
    .reduce((n, p) => n + json.accessors[p.indices ?? p.attributes.POSITION].count / 3, 0);
  const texture = Math.max(0, ...(json.images ?? []).filter((i) => i.mimeType !== 'image/jpeg').flatMap((i) => imageSize(glb, i)));
  // What players download: the packed model and its textures
  const stem = a.file.replace(/\.glb$/, '');
  const shipped = fs.readdirSync(path.join(packed, path.dirname(a.file))).filter((f) => f.startsWith(`${path.basename(stem)}.`));
  if (notes[a.file] !== fingerprint(a.file) || !shipped.length) say('changed since it was packed (run npm run pack)');
  const kb = Math.round(shipped.reduce((n, f) => n + fs.statSync(path.join(packed, path.dirname(a.file), f)).size, 0) / 1024);
  if (triangles > LIMITS.triangles) say(`${triangles} triangles (limit ${LIMITS.triangles})`);
  if (texture > LIMITS.texture) say(`${texture}px texture (limit ${LIMITS.texture})`);
  if (kb > LIMITS.kilobytes) say(`${kb} KB (limit ${LIMITS.kilobytes})`);
  const clips = json.animations ?? [];
  for (const need of a.clips ?? []) if (!clips.some((c) => c.name === need)) say(`missing clip ${need}`);
  for (const clip of clips.filter((c) => ['Idle', 'Walk', 'Run', 'Swim', 'Float', 'Curious', 'HoldNet', 'Dizzy'].includes(c.name))) {
    const gap = loopGap(glb, clip);
    if (gap > LIMITS.loopDegrees) say(`${clip.name} loop jumps ${gap.toFixed(1)}° (run tools/close-loops.mjs)`);
  }
  rows.push({ ...a, triangles, kb });
}

const n = (v) => v.toLocaleString('en-US');
let doc = `# Asset list

Generated from \`art/assets.json\` by \`npm run assets\`. Edit that file, not this one.

**Keep** = good to use. **Rebuild** = still in the game, but due to be replaced in Phase 3.
KB is what players download, packed. Raw files are in Drive \`gamedev/zoobreak/assets/\`; references are in \`gamedev/zoobreak/asset_references/\`.
`;
for (const [group, title] of [['playable', 'Playable animals'], ['keeper', 'Zookeepers'], ['exhibit', 'Exhibit animals'], ['courtyard', 'Courtyard'], ['coast', 'Rocky Coast'], ['jungle', 'Bamboo Jungle']]) {
  doc += `\n## ${title}\n\n| Asset | File | Status | Triangles | KB | Raw file | Reference | Notes |\n|---|---|---|---:|---:|---|---|---|\n`;
  for (const r of rows.filter((r) => r.group === group)) {
    doc += `| ${r.name} | \`${path.basename(r.file)}\` | ${r.status === 'keep' ? 'Keep' : '**Rebuild**'} | ${n(r.triangles)} | ${n(r.kb)} | ${r.raw ?? 'made in Blender'} | ${r.reference ?? '–'} | ${r.note ?? ''} |\n`;
  }
}
if (!only) fs.writeFileSync(path.join(root, 'docs/ASSETS.md'), doc);

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`${rows.length} models OK, ${(rows.reduce((s, r) => s + r.kb, 0) / 1024).toFixed(1)} MB.${only ? '' : ' docs/ASSETS.md updated.'}`);
