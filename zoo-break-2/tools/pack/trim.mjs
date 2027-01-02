// Takes out triangles too small to see. The camera never comes near: on a phone held upright, one dot is about 14 mm where
// the player stands. Chosen after comparing 0, 5 and 10 mm side by side.
import fs from 'node:fs';

/** How far a surface may move, in metres in the level. */
export const MOST = 0.01;
/** The largest each model is ever used, in metres for each of its own (`npm run playtest sizes`). Not in the list: not trimmed. */
export const SIZES = JSON.parse(fs.readFileSync(new URL('../../art/sizes.json', import.meta.url), 'utf8'));

export async function trim(doc, size) {
  const { compactPrimitive } = await import('@gltf-transform/functions');
  const { MeshoptSimplifier } = await import('meshoptimizer');
  await MeshoptSimplifier.ready;
  for (const part of doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives())) {
    const index = part.getIndices();
    const [position, normal, uv] = ['POSITION', 'NORMAL', 'TEXCOORD_0'].map((n) => part.getAttribute(n));
    if (!index || index.getCount() < 180 || !normal || !uv) continue;
    const n = position.getCount();
    const at = new Float32Array(n * 3);
    const more = new Float32Array(n * 5);
    const v = [];
    for (let i = 0; i < n; i++) {
      at.set(position.getElement(i, v).slice(0, 3), i * 3);
      more.set(normal.getElement(i, v).slice(0, 3), i * 5);
      more.set(uv.getElement(i, v).slice(0, 2), i * 5 + 3);
    }
    // As a share of the whole model, which is how the simplifier counts
    const error = MOST / size / MeshoptSimplifier.getScale(at, 3);
    // Turning a surface by 20 degrees, or shifting its picture by 0.4%, counts as much as moving it that far
    const weights = [error / 0.35, error / 0.35, error / 0.35, error / 0.004, error / 0.004];
    const [less] = MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(index.getArray()), at, 3, more, 5, weights, null, 0, error);
    part.setIndices(doc.createAccessor().setType('SCALAR').setArray(less).setBuffer(index.getBuffer()));
    compactPrimitive(part);
  }
}
