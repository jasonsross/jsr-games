// How much there is to draw at places on the map, and which models cost the most over the whole level.
export const view = '?finished';
export default async function ({ run, args }) {
  const places = (args.length ? args : ['18,10', '30,13', '18,38', '6,22', '18,4']).map((a) => a.split(',').map(Number));
  for (const p of places) {
    const r = await run((m) => {
      const L = window.__LEVEL__;
      L.put(m);
      L.wait(1);
      L.draw();
      const { calls, triangles } = L.renderer.info.render;
      return { calls, triangles };
    }, p);
    console.log(p.join(','), `${r.calls} draws, ${Math.round(r.triangles / 1000)}k triangles`);
  }
  console.log(await run(() => {
    const sums = {};
    window.__LEVEL__.scene.traverse((o) => {
      if (!o.isMesh) return;
      const n = ((o.geometry.index ?? o.geometry.attributes.position).count / 3) * (o.isInstancedMesh ? o.count : 1);
      const k = (o.material.name || o.name || 'other').replace(/_BakedMat.*/, '');
      sums[k] = (sums[k] ?? 0) + n;
    });
    return Object.entries(sums).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, n]) => `${k} ${Math.round(n / 1000)}k`).join(', ');
  }));
}
