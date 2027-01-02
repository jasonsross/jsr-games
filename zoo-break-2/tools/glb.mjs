// Minimal GLB reader/writer: enough to inspect models and edit animation keys
// without re-exporting (and so without touching mesh, skin or textures).
import fs from 'node:fs';

const SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

export function readGlb(file) {
  const buf = fs.readFileSync(file);
  if (buf.toString('latin1', 0, 4) !== 'glTF') throw new Error(`${file} is not a GLB`);
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
  const binStart = 20 + jsonLen;
  const bin = buf.subarray(binStart + 8, binStart + 8 + buf.readUInt32LE(binStart));
  return { json, bin, bytes: buf.length };
}

/** Float accessor as an array of rows. */
export function readRows({ json, bin }, index) {
  const acc = json.accessors[index];
  const view = json.bufferViews[acc.bufferView];
  if (acc.componentType !== 5126) throw new Error('only float accessors are supported');
  const n = SIZES[acc.type];
  const stride = view.byteStride ?? n * 4;
  const start = (view.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  return Array.from({ length: acc.count }, (_, i) =>
    Array.from({ length: n }, (_, k) => bin.readFloatLE(start + i * stride + k * 4))
  );
}

/** Append a float accessor and return its index. */
export function addRows(glb, rows, type) {
  const data = Buffer.from(new Float32Array(rows.flat()).buffer);
  const pad = (4 - (glb.bin.length % 4)) % 4;
  const byteOffset = glb.bin.length + pad;
  glb.bin = Buffer.concat([glb.bin, Buffer.alloc(pad), data]);
  glb.json.bufferViews.push({ buffer: 0, byteOffset, byteLength: data.length });
  const acc = { bufferView: glb.json.bufferViews.length - 1, componentType: 5126, count: rows.length, type };
  if (type === 'SCALAR') {
    acc.min = [Math.fround(Math.min(...rows.flat()))];
    acc.max = [Math.fround(Math.max(...rows.flat()))];
  }
  return glb.json.accessors.push(acc) - 1;
}

export function writeGlb(file, { json, bin }) {
  const binPad = Buffer.concat([bin, Buffer.alloc((4 - (bin.length % 4)) % 4)]);
  json.buffers[0].byteLength = binPad.length;
  let text = Buffer.from(JSON.stringify(json));
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const head = Buffer.alloc(20);
  head.write('glTF', 0, 'latin1');
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(28 + text.length + binPad.length, 8);
  head.writeUInt32LE(text.length, 12);
  head.writeUInt32LE(0x4e4f534a, 16);
  const binHead = Buffer.alloc(8);
  binHead.writeUInt32LE(binPad.length, 0);
  binHead.writeUInt32LE(0x004e4942, 4);
  fs.writeFileSync(file, Buffer.concat([head, text, binHead, binPad]));
}

const angle = (a, b) =>
  (2 * Math.acos(Math.min(1, Math.abs(a.reduce((s, v, i) => s + v * b[i], 0)))) * 180) / Math.PI;

/** Largest rotation difference, in degrees, between a clip's first and last pose. */
export function loopGap(glb, anim) {
  let gap = 0;
  for (const ch of anim.channels) {
    if (ch.target.path !== 'rotation') continue;
    const rows = readRows(glb, anim.samplers[ch.sampler].output);
    gap = Math.max(gap, angle(rows[0], rows[rows.length - 1]));
  }
  return gap;
}

/** Width and height of an embedded PNG or WebP. */
export function imageSize({ json, bin }, image) {
  const view = json.bufferViews[image.bufferView];
  const b = bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
  if (b.toString('latin1', 1, 4) === 'PNG') return [b.readUInt32BE(16), b.readUInt32BE(20)];
  const kind = b.toString('latin1', 12, 16);
  if (kind === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  if (kind === 'VP8L') {
    const bits = b.readUInt32LE(21);
    return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
  }
  if (kind === 'VP8X') return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
  throw new Error('unknown image format');
}
