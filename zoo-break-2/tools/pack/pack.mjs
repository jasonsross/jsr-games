// Packs the finished models for players: art/models (full quality) -> public/models (small and quick).
//
//   npm run pack            everything that changed
//   npm run pack -- lion    just these
//
// Triangles too small to see are left out (trim.mjs), shapes and movements are rounded to what the eye can see, then compressed (meshopt). Each texture becomes a file
// of its own beside the model, in a format graphics chips read without unpacking it (KTX2), so that the game can
// start with the textures near the player and fetch the rest while it runs.
// First time: npm install --prefix tools/pack
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readGlb, writeGlb } from '../glb.mjs';
import { MOST, SIZES, trim } from './trim.mjs';

const root = path.resolve(import.meta.dirname, '../..');
const from = path.join(root, 'art/models');
const to = path.join(root, 'public/models');
const noteFile = path.join(to, 'packed.json');
/** Textures no bigger than this, for things that are never seen large. */
const SMALLER = { spruce_young: 512, spruce_snow_young: 512, outer_wall: 512, rock_c: 256, post: 256 };
/** Animals and keepers are about a hundred dots tall on a phone. */
const CHARACTER = 1024;
const QUALITY = { colour: 255, relief: 200 };

const limit = (file) => SMALLER[path.basename(file, '.glb')] ?? (file.startsWith('characters/') ? CHARACTER : 4096);
const hash = (...parts) => parts.reduce((h, p) => h.update(p), crypto.createHash('sha256')).digest('hex').slice(0, 16);
const pictures = (glb) => (glb.json.images ?? []).map((i) => glb.json.bufferViews[i.bufferView]).map((v) => glb.bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength));
/** What a packed file is made from: first its pictures, then everything. If either changes, pack it again. */
export const fingerprint = (file, folder = from) => {
  const whole = path.join(folder, file);
  return [hash(JSON.stringify([QUALITY, limit(file)]), ...pictures(readGlb(whole))), hash(JSON.stringify([6, SIZES[file] ? [MOST, SIZES[file]] : 0]), fs.readFileSync(whole))].join(' ');
};

/** `same`: only the shapes changed, so the textures that are there will do. Squeezing them takes nearly all the time. */
async function packOne(file, same) {
  const { NodeIO } = await import('@gltf-transform/core');
  const { ALL_EXTENSIONS } = await import('@gltf-transform/extensions');
  const { meshopt } = await import('@gltf-transform/functions');
  const { MeshoptDecoder, MeshoptEncoder } = await import('meshoptimizer');
  const { encodeToKTX2 } = await import('ktx2-encoder');
  const { default: sharp } = await import('sharp');
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
  const name = path.basename(file, '.glb');
  const dir = path.join(to, path.dirname(file));
  const doc = await io.read(path.join(from, file));
  if (SIZES[file]) await trim(doc, SIZES[file]);
  // Notes on close-up patterns (src/level/closeUp.ts): 16 bits place them to about a millimetre. Models without any need none
  for (const part of doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives())) {
    const note = part.getAttribute('_CLOSE');
    if (note?.getArray().some(Boolean)) note.setArray(Int16Array.from(note.getArray(), (v) => Math.round(v * 32767))).setNormalized(true);
    else if (note) part.setAttribute('_CLOSE', null);
  }
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 14 }));
  const glb = Buffer.from(await io.writeBinary(doc));

  // Take the pictures out of the file, and squeeze together what's left
  const jsonLength = glb.readUInt32LE(12);
  const json = JSON.parse(glb.toString('utf8', 20, 20 + jsonLength));
  const bin = glb.subarray(28 + jsonLength);
  const relief = new Set((json.materials ?? []).map((m) => json.textures?.[m.normalTexture?.index]).filter(Boolean).map(sourceOf));
  const plain = new Set((json.materials ?? []).map((m) => json.textures?.[m.pbrMetallicRoughness?.metallicRoughnessTexture?.index]).filter(Boolean).map(sourceOf));
  const old = same ? readGlb(path.join(dir, `${name}.glb`)).json.images : null;
  const drawn = new Set();
  for (const [i, image] of (json.images ?? []).entries()) {
    const view = json.bufferViews[image.bufferView];
    drawn.add(image.bufferView);
    if (old) {
      json.images[i] = old[i];
      continue;
    }
    const kind = relief.has(i) ? 'relief' : plain.has(i) ? 'shine' : 'colour';
    let picture = sharp(bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength)).removeAlpha();
    const { width, height } = await picture.metadata();
    const size = Math.min(width, limit(file));
    if (size < width) picture = picture.resize(size, Math.round((height * size) / width), { kernel: 'lanczos3' });
    const ready = await picture.png().toBuffer();
    const seen = kind === 'colour';
    const data = await encodeToKTX2(new Uint8Array(ready), {
      isUASTC: false, qualityLevel: kind === 'relief' ? QUALITY.relief : QUALITY.colour, compressionLevel: 1, isNormalMap: kind === 'relief', isPerceptual: seen, isSetKTX2SRGBTransferFunc: seen,
      generateMipmap: true, isKTX2File: true,
      imageDecoder: async (b) => {
        const { data, info } = await sharp(b).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
        return { width: info.width, height: info.height, data: new Uint8Array(data) };
      },
    });
    const uri = `${name}.${kind}.ktx2`;
    fs.writeFileSync(path.join(dir, uri), data);
    const { channels } = await sharp(ready).stats();
    json.images[i] = { name: image.name, uri, mimeType: 'image/ktx2', extras: { average: channels.slice(0, 3).map((c) => Math.round(c.mean)) } };
  }
  const moved = new Map();
  const views = [];
  const pieces = [];
  let at = 0;
  json.bufferViews.forEach((view, i) => {
    if (drawn.has(i)) return;
    const packed = view.extensions?.EXT_meshopt_compression;
    const place = packed ?? view;
    const start = place.byteOffset ?? 0;
    const piece = bin.subarray(start, start + place.byteLength);
    place.byteOffset = at;
    const pad = (8 - (piece.length % 8)) % 8;
    pieces.push(piece, Buffer.alloc(pad));
    at += piece.length + pad;
    moved.set(i, views.push(view) - 1);
  });
  json.bufferViews = views;
  for (const a of json.accessors) if (a.bufferView !== undefined) a.bufferView = moved.get(a.bufferView);
  json.buffers[0].byteLength = at;
  if (json.textures) {
    json.textures = json.textures.map((t) => ({ ...(t.sampler === undefined ? {} : { sampler: t.sampler }), extensions: { KHR_texture_basisu: { source: sourceOf(t) } } }));
    const without = (list) => (list ?? []).filter((e) => e !== 'EXT_texture_webp');
    json.extensionsUsed = [...without(json.extensionsUsed), 'KHR_texture_basisu'];
    json.extensionsRequired = [...without(json.extensionsRequired), 'KHR_texture_basisu'];
  }
  writeGlb(path.join(dir, `${name}.glb`), { json, bin: Buffer.concat(pieces) });
}
function sourceOf(t) {
  return t.extensions?.EXT_texture_webp?.source ?? t.source;
}

if (process.argv[2] === '--worker') {
  // The texture packer is chatty; only problems matter.
  const [file, same] = process.argv.slice(3);
  await packOne(file, same === 'same');
} else if (import.meta.filename === path.resolve(process.argv[1] ?? '')) {
  const only = process.argv.slice(2);
  const all = fs.readdirSync(from, { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => f.endsWith('.glb')).sort();
  const notes = fs.existsSync(noteFile) ? JSON.parse(fs.readFileSync(noteFile, 'utf8')) : {};
  const todo = all.filter((f) => (only.length ? only.includes(path.basename(f, '.glb')) : true) && (notes[f] !== fingerprint(f) || !fs.existsSync(path.join(to, f))));
  for (const d of new Set(all.map((f) => path.dirname(f)))) fs.mkdirSync(path.join(to, d), { recursive: true });
  const save = () => fs.writeFileSync(noteFile, `${JSON.stringify(Object.fromEntries(Object.entries(notes).filter(([f]) => all.includes(f)).sort()), null, 1)}\n`);
  let failed = false;
  // One model at a time on each processor, largest first
  todo.sort((a, b) => fs.statSync(path.join(from, b)).size - fs.statSync(path.join(from, a)).size);
  await Promise.all(Array.from({ length: Math.min(4, os.cpus().length) }, async () => {
    for (let file = todo.shift(); file; file = todo.shift()) {
      const code = await new Promise((done) => spawn(process.execPath, [import.meta.filename, '--worker', file, ...(notes[file]?.split(' ')[0] === fingerprint(file).split(' ')[0] && fs.existsSync(path.join(to, file)) ? ['same'] : [])], { stdio: ['ignore', 'ignore', 'inherit'] }).on('close', done));
      if (code) failed = console.error(`${file} failed`) ?? true;
      else {
        notes[file] = fingerprint(file);
        save();
      }
    }
  }));
  const size = (dir, test) => fs.readdirSync(dir, { recursive: true }).filter(test).reduce((n, f) => n + fs.statSync(path.join(dir, f)).size, 0) / 1e6;
  console.log(`art/models ${size(from, (f) => f.endsWith('.glb')).toFixed(1)} MB -> public/models: shapes ${size(to, (f) => f.endsWith('.glb')).toFixed(1)} MB, textures ${size(to, (f) => f.endsWith('.ktx2')).toFixed(1)} MB`);
  process.exit(failed ? 1 : 0);
}
