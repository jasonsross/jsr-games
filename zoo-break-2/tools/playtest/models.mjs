export const needsLevel = false;
/** Coast models in a row, in the game's light: as packed for players, or with --original, at full quality. */
const original = process.argv.includes('--original');
export default async function ({ page, shot, args, url }) {
  await page.route('**/models-page', (r) => r.fulfill({ contentType: 'text/html', body: `<body style="margin:0"><canvas id="c"></canvas><script type="module">
    import * as T from '/node_modules/three/build/three.module.js';
    import { ModelLoader } from '/src/ModelLoader.ts';
    const r = new T.WebGLRenderer({ canvas: c, antialias: true }); r.setPixelRatio(2); r.setSize(1100, 620); r.toneMapping = T.ACESFilmicToneMapping; r.shadowMap.enabled = true;
    const s = new T.Scene(); s.background = new T.Color('#a9c48a'); s.add(new T.HemisphereLight('#f3fbff', '#9fae7c', 1));
    const d = new T.DirectionalLight('#fff0d2', 2.3); d.castShadow = true; d.shadow.bias = -0.0005; d.shadow.normalBias = 0.04; d.shadow.mapSize.setScalar(2048); s.add(d, d.target);
    const g = new T.Mesh(new T.PlaneGeometry(80, 80).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ color: '#b9b08c' })); g.receiveShadow = true; s.add(g);
    const names = ${JSON.stringify(args)}; const loader = new ModelLoader(r); let x = 0; let high = 1;
    for (const n of names) { const m = (await loader.loadAsync((${original} ? '/art/models/' : '/models/') + (n.includes('/') ? n : 'coast/' + n) + '.glb')).scene; const b = new T.Box3().setFromObject(m); m.position.x = x - b.min.x; x += b.max.x - b.min.x + 0.5; high = Math.max(high, b.max.y); m.traverse((o) => { o.castShadow = o.receiveShadow = true; }); s.add(m); }
    const mid = x / 2 - 0.25; const half = Math.max(x, high * 2) * 0.75; d.target.position.set(mid, 0, 0); d.position.set(mid - 6, 12, 8).multiplyScalar(1); Object.assign(d.shadow.camera, { left: -half, right: half, top: half, bottom: -half, far: 60 });
    const cam = new T.PerspectiveCamera(30, 1100 / 620, 0.1, 200); const far = Math.max(x * 1.02, high * 2, 1.5); cam.position.set(mid, high * 0.42 + far * 0.55, far * 0.9); cam.lookAt(mid, high * 0.42, 0);
    r.render(s, cam); window.done = true;</script>` }));
  await page.goto(`${url}/models-page`);
  await page.waitForFunction(() => window.done, null, { timeout: 30000 });
  await shot(process.env.SHOT ?? 'models');
}
