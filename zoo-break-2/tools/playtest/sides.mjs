/**
 * Which models ever show the inside of a surface? `npm run playtest sides -- --level=bamboo-jungle`. Looks at every model from all
 * round and above, paints insides red, and counts. Keeps the highest share in src/insides.json: ModelLoader doesn't draw the
 * insides of models that hardly show any. Run it for each new level, and again after a model changes (take its line out first).
 */
import fs from 'node:fs';

const LIST = new URL('../../src/insides.json', import.meta.url);

export default async function ({ run }) {
  const r = await run(async () => {
    const THREE = await import('/src/level/three.ts');
    const L = window.__LEVEL__, R = L.renderer, gl = R.getContext(), N = 220;
    R.setPixelRatio(1); R.setSize(N, N, false);
    const found = {};
    const probe = new THREE.ShaderMaterial({ side: 2, vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'void main() { gl_FragColor = gl_FrontFacing ? vec4(0., 1., 0., 1.) : vec4(1., 0., 0., 1.); }' });
    const seen = new Set(), flipped = new Set(); const m4 = new THREE.Matrix4();
    const px = new Uint8Array(N * N * 4);
    const list = [];
    L.scene.traverse((o) => {
      if (!o.isMesh || Array.isArray(o.material) || !o.material.name || !o.geometry.index) return;
      const many = o.places; let turn = o.matrixWorld.determinant() < 0;
      if (many) { turn = false; for (let i = 0; i < many.length; i += 16) if (m4.fromArray(many, i).determinant() < 0) turn = true; if (turn) flipped.add(o.material.name); }
      const key = o.material.name + '|' + (o.geometry.index?.count ?? 0);
      if (seen.has(key)) return; seen.add(key); list.push(o);
    });
    for (const o of list) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', o.geometry.attributes.position); g.setIndex(o.geometry.index); g.computeBoundingSphere();
      const ball = g.boundingSphere, mesh = new THREE.Mesh(g, probe), s = new THREE.Scene(); mesh.matrixAutoUpdate = false;
      // As it stands in the level, turned but not moved
      const src = o.places ? m4.fromArray(o.places, 0).clone() : o.matrixWorld.clone(); mesh.matrix.copy(src); mesh.frustumCulled = false; s.add(mesh); s.background = new THREE.Color(0, 0, 0);
      const c = ball.center.clone().applyMatrix4(src), rad = ball.radius * src.getMaxScaleOnAxis();
      let red = 0, all = 0, worst = 0;
      for (const pitch of [12, 30, 42, 60, 85]) for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + 0.2, p = (pitch * Math.PI) / 180, cam = new THREE.OrthographicCamera(-rad, rad, rad, -rad, 0.01, rad * 6);
        cam.position.set(c.x + Math.cos(a) * Math.cos(p) * rad * 3, c.y + Math.sin(p) * rad * 3, c.z + Math.sin(a) * Math.cos(p) * rad * 3); cam.lookAt(c);
        R.render(s, cam); gl.readPixels(0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, px);
        let r1 = 0, g1 = 0; for (let i = 0; i < px.length; i += 4) { if (px[i] > 100) r1++; else if (px[i + 1] > 100) g1++; }
        red += r1; all += r1 + g1; worst = Math.max(worst, r1 / (r1 + g1 || 1));
      }
      const f = (found[o.material.name] ??= { share: 0, worst: 0, tris: 0 });
      f.share = Math.max(f.share, red / all); f.worst = Math.max(f.worst, worst); f.tris += o.geometry.index.count / 3;
    }
    return { found, flipped: [...flipped] };
  });
  const list = JSON.parse(fs.readFileSync(LIST, 'utf8'));
  for (const [n, f] of Object.entries(r.found)) list[n] = Math.max(list[n] ?? 0, +(f.worst * 100).toFixed(1));
  // Mirrored copies would lose their outsides instead
  for (const n of r.flipped) list[n] = 100;
  fs.writeFileSync(LIST, `${JSON.stringify(Object.fromEntries(Object.entries(list).sort()), null, 1)}\n`);
  console.log('mirrored copies:', r.flipped.join(' ') || 'none');
  for (const [n, f] of Object.entries(r.found).sort((a, b) => a[1].worst - b[1].worst)) console.log(n.replace('_BakedMat', ''), (f.share * 100).toFixed(2) + '%', 'at worst', (f.worst * 100).toFixed(1) + '%', Math.round(f.tris));
}
