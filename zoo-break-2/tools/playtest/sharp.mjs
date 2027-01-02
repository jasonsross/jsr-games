/**
 * How sharp each model's picture is where it stands: `npm run playtest sharp -- --level=bamboo-jungle`. Texture dots for each metre; a
 * phone shows about 70 a metre where the player stands and a computer about 100, so anything under 70 is bound to look blurry.
 */
export default async function ({ run }) {
  const found = await run(async () => {
    const THREE = await import('/src/level/three.ts');
    const { scene } = window.__LEVEL__;
    scene.updateMatrixWorld(true);
    const out = {};
    const m = new THREE.Matrix4();
    const [a, b, c] = [0, 1, 2].map(() => new THREE.Vector3());
    const [p, q, r] = [0, 1, 2].map(() => new THREE.Vector2());
    scene.traverse((o) => {
      const file = o.isMesh && o.geometry.index?.name;
      const map = o.material?.map;
      if (!file || !map || out[file]) return;
      const g = o.geometry, { position: at, uv } = g.attributes, ix = g.index;
      const mat = o.places ? m.fromArray(o.places, 0) : o.matrixWorld;
      const parts = [];
      for (let i = 0; i < ix.count; i += 3) {
        [a, b, c].forEach((v, k) => v.fromBufferAttribute(at, ix.getX(i + k)).applyMatrix4(mat));
        [p, q, r].forEach((v, k) => v.fromBufferAttribute(uv, ix.getX(i + k)));
        const world = b.sub(a).cross(c.sub(a)).length() / 2;
        const flat = Math.abs((q.x - p.x) * (r.y - p.y) - (r.x - p.x) * (q.y - p.y)) / 2;
        if (world > 1e-9) parts.push([Math.sqrt((flat * map.image.width * map.image.height) / world), world]);
      }
      parts.sort((x, y) => x[0] - y[0]);
      const all = parts.reduce((n, x) => n + x[1], 0);
      let sum = 0;
      const mid = parts.find((x) => (sum += x[1]) > all / 2)[0];
      out[file] = { mid: Math.round(mid), area: +all.toFixed(1), size: map.image.width, relief: o.material.normalMap?.image.width ?? 0 };
    });
    return out;
  });
  const rows = Object.entries(found).sort((x, y) => x[1].mid - y[1].mid);
  for (const [f, v] of rows) console.log(`${v.mid}/m ${f.replace('.glb', '')} ${v.size}px relief ${v.relief} (${v.area} m²)`);
  const blurry = rows.filter(([, v]) => v.mid < 70).length;
  console.log(`${blurry} of ${rows.length} under 70 dots a metre`);
}
