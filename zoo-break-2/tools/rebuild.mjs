// Rebuild one character from its raw files and save before/after pictures.
//
//   npm run rebuild lion
//   npm run rebuild -- --check-raw     only check the raw files in art/raw
//
// Needs `pip install bpy pillow numpy` (set ZB2_PYTHON if that isn't `python3`) and the
// character's raw files from Drive in art/raw (or the folder in ZB2_RAW).
// If any step fails, the live model is put back.
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const rawDir = process.env.ZB2_RAW ?? path.join(root, 'art/raw');
const assets = JSON.parse(fs.readFileSync(path.join(root, 'art/assets.json'), 'utf8'));
const fingerprints = new Map(
  fs.readFileSync(path.join(root, 'art/raw.sha256'), 'utf8').trim().split('\n').map((l) => l.split(/\s+/).reverse()),
);

function rawProblem(file) {
  const full = path.join(rawDir, file);
  if (!fs.existsSync(full)) return `${file}: not in ${rawDir}. Download it from Drive gamedev/zoobreak/assets`;
  const want = fingerprints.get(file);
  if (!want) return `${file}: no fingerprint in art/raw.sha256`;
  const got = crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex');
  return got === want ? null : `${file}: differs from the version we built from (see "If Meshy makes a replacement" in docs/PIPELINE.md)`;
}

function stop(message) {
  console.error(message);
  process.exit(1);
}

const name = process.argv[2];
if (name === '--check-raw') {
  const files = fs.existsSync(rawDir) ? fs.readdirSync(rawDir).filter((f) => f.endsWith('.glb')) : [];
  const problems = files.map(rawProblem).filter(Boolean);
  if (problems.length) stop(problems.join('\n'));
  console.log(`${files.length} raw files match their fingerprints.`);
  process.exit(0);
}

const characters = assets.filter((a) => a.file.startsWith('characters/'));
const asset = characters.find((a) => a.file === `characters/${name}.glb`);
if (!asset) stop(`Name one of: ${characters.map((a) => path.basename(a.file, '.glb')).join(', ')}`);
const problems = asset.raw.split(', ').map(rawProblem).filter(Boolean);
if (problems.length) stop(problems.join('\n'));

const python = process.env.ZB2_PYTHON ?? 'python3';
const live = path.join(root, 'art/models', asset.file);
const previews = path.join(root, 'art/_previews');
const before = path.join(previews, `${name}_before.glb`);
const picture = path.join(previews, `${name}_compare.png`);
fs.mkdirSync(previews, { recursive: true });
fs.copyFileSync(live, before);

function run(label, command, args) {
  console.log(`- ${label}`);
  const r = spawnSync(command, args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status === 0) return;
  fs.copyFileSync(before, live);
  stop(`${r.error ?? ''}${r.stdout?.slice(-1500) ?? ''}${r.stderr?.slice(-3000) ?? ''}\n${label} failed; the live model was put back.`);
}

const started = Date.now();
run('Build in Blender', python, [path.join('art/blender', asset.source), '--', name]);
if (fs.statSync(live).mtimeMs < started - 1000) stop(`${asset.source} didn't write ${asset.file}`);
run('Compress textures', python, ['art/blender/optimize_glbs.py', live]);
run('Close loops', process.execPath, ['tools/close-loops.mjs', `${name}.glb`]);
run('Plant feet', process.execPath, ['tools/plant-feet.mjs', `${name}.glb`]);
run('Pack for players', process.execPath, ['tools/pack/pack.mjs', name]);
run('Check the model', process.execPath, ['tools/check-assets.mjs', name]);
run('Compare pictures', python, ['art/blender/compare.py', before, live, picture]);
console.log(`Done. Look at ${path.relative(root, picture)} (top: before, bottom: after) before you commit.`);
