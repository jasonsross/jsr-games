export const needsLevel = false;
/** One animal's clip, as a sheet: four moments, each from the side, the front and the game's height. The blue sheet is where the ground or water is. */
export default async function ({ page, shot, args: [animal, clip], url }) {
  await page.setViewportSize({ width: 1240, height: 930 });
  await page.route('**/motion-page', (r) => r.fulfill({ contentType: 'text/html', body: `<body style="margin:0"><canvas id="c"></canvas><script type="module">
    import * as T from '/node_modules/three/build/three.module.js';
    import { GLTFLoader } from '/node_modules/three/examples/jsm/loaders/GLTFLoader.js';
    const r = new T.WebGLRenderer({ canvas: c, antialias: true }); r.setSize(1240, 930); r.toneMapping = T.ACESFilmicToneMapping; r.setScissorTest(true);
    const s = new T.Scene(); s.background = new T.Color('#dfe8ea'); s.add(new T.HemisphereLight('#f3fbff', '#9fae7c', 1.3)); const d = new T.DirectionalLight('#fff0d2', 2.3); d.position.set(-3, 6, 4); s.add(d);
    const g = await new GLTFLoader().loadAsync('/art/models/characters/${animal}.glb'); const box = new T.Box3().setFromObject(g.scene); const size = box.getSize(new T.Vector3()).length(); g.scene.position.y -= box.min.y; s.add(g.scene);
    g.scene.traverse((o) => { o.frustumCulled = false; });
    const sheet = new T.Mesh(new T.PlaneGeometry(size * 2, size * 2).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: '#4aa3c9', transparent: true, opacity: 0.45, side: T.DoubleSide, depthWrite: false })); s.add(sheet);
    const m = new T.AnimationMixer(g.scene); const a = g.animations.find((x) => x.name === '${clip}'); m.clipAction(a).play();
    const cam = new T.PerspectiveCamera(30, 1, 0.01, 50);
    for (let i = 0; i < 4; i++) { m.setTime((a.duration * i) / 4); [[2.3, 0.35, 0], [0, 0.35, 2.3], [1.1, 1.75, 1.7]].forEach((v, j) => { cam.position.set(...v).multiplyScalar(size * 0.85); cam.lookAt(0, size * 0.12, 0); r.setViewport(i * 310, (2 - j) * 310, 310, 310); r.setScissor(i * 310, (2 - j) * 310, 310, 310); r.render(s, cam); }); }
    window.done = true;</script>` }));
  await page.goto(`${url}/motion-page`);
  await page.waitForFunction(() => window.done, null, { timeout: 30000 });
  await shot(`motion_${clip}`);
}
