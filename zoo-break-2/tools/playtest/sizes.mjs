/**
 * How large each model is used at most, kept in art/sizes.json: packing takes out only what's too small to see at that size.
 * Run it for each new level, and when something is placed larger than before; then `npm run pack`.
 */
import fs from 'node:fs';
import { readGlb } from '../glb.mjs';

const art = new URL('../../art/', import.meta.url);

export default async function ({ run }) {
  // The longest way across each model's largest part, as it stands in the level
  const across = await run(async () => {
    const THREE = await import('/src/level/three.ts');
    const { scene } = window.__LEVEL__;
    scene.updateMatrixWorld(true);
    const found = {};
    const m = new THREE.Matrix4();
    const wide = (b) => b.getSize(new THREE.Vector3()).length();
    scene.traverse((o) => {
      const file = o.isMesh && o.geometry.index?.name;
      if (!file) return;
      let size = o.matrixWorld.getMaxScaleOnAxis();
      if (o.places) for (let i = (size = 0); i < o.places.length; i += 16) size = Math.max(size, m.fromArray(o.places, i).getMaxScaleOnAxis());
      o.geometry.computeBoundingBox();
      if (o.isSkinnedMesh) o.computeBoundingBox();
      found[file] = Math.max(found[file] ?? 0, wide(o.isSkinnedMesh ? o.boundingBox : o.geometry.boundingBox) * size);
    });
    return found;
  });
  const list = JSON.parse(fs.readFileSync(new URL('sizes.json', art), 'utf8'));
  let larger = 0;
  for (const [file, now] of Object.entries(across)) {
    const { json } = readGlb(new URL(`models/${file}`, art).pathname);
    const raw = Math.max(...json.meshes.flatMap((x) => x.primitives).map((p) => json.accessors[p.attributes.POSITION]).map((a) => Math.hypot(...a.max.map((v, i) => v - a.min[i]))));
    // Animals are measured mid-movement: only a real change counts
    const size = Math.ceil((now / raw) * 20) / 20;
    if (size > (list[file] ?? 0) * 1.1) (list[file] = size), larger++;
  }
  fs.writeFileSync(new URL('sizes.json', art), `${JSON.stringify(Object.fromEntries(Object.entries(list).sort()), null, 1)}\n`);
  console.log(`${Object.keys(across).length} models here, ${larger} new or larger${larger ? ': now npm run pack' : ''}`);
}
