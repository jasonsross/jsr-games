import fs from 'node:fs';
import path from 'node:path';

export const needsLevel = false;
/**
 * Makes the menus' pictures from the game's own models: a small island for each stop on the map, the animals' faces, and the title scene.
 * They go to src/menu/pictures, and the app's icon to public. Names after it make only those: `npm run playtest pictures rocky-coast title`.
 */
// What stands on each island: model, x, z (towards you), turn, and height in metres if not its own
const ISLANDS = {
  'bamboo-jungle': ['#7fa04a', [
    ['jungle/pagoda', 0.2, -1.2, 0.2, 5.6], ['jungle/bamboo_tall', -3.1, -1.9, 0, 5.2], ['jungle/bamboo_gold', 3, -2, 1, 4.4], ['jungle/bamboo_old', -2, -2.9, 2, 5], ['jungle/maple_a', 3.1, 0.3, 0, 2.5],
    ['jungle/tree_fern', -3.2, 0.5, 1, 2], ['jungle/azalea_pink', -1.9, 1.9, 0], ['jungle/azalea_white', 2.3, 2, 2], ['jungle/stone_lantern', 1.5, 1.5, 0, 1.1], ['characters/panda', -0.6, 2, 0.3, 1.6, 'Idle']]],
  'rocky-coast': ['#9fb08c', [
    ['coast/lighthouse', 0.5, -1.4, 0.3, 6], ['coast/spruce_snow', -2.8, -1.9, 0, 3.9], ['coast/spruce_snow_young', -3.6, 0, 1, 2.1], ['coast/pine_bent', 3.3, -1.1, 0, 2.9], ['coast/rock_a', 2.3, 0.7, 1, 1.1],
    ['coast/heather', 3.2, 1.3, 0], ['coast/thrift', -3, 1.5, 0], ['coast/snow_drift', -1.9, 0.9, 0], ['coast/boat', 1.6, 2.5, 0.35], ['characters/penguin', -1.2, 2, 0.25, 1.35, 'Idle'], ['characters/penguin', -2.2, 1.5, 0.6, 0.95, 'Idle']]],
  savanna: ['#d9b25a', [
    ['characters/giraffe', -1.3, -0.9, 0.5, 4.6, 'Idle'], ['characters/flamingo', 1.9, 1.3, -0.5, 1.7, 'Idle'], ['characters/flamingo', 2.9, 0.5, 0.4, 1.5, 'Idle'], ['coast/pine_bent', 2, -2, 1, 3.6], ['coast/rock_b', -3, 1, 1, 0.9],
    ['coast/marram', -2, 2, 0], ['coast/marram', 0.5, 2.5, 1], ['coast/marram', 3.3, -0.8, 2], ['coast/marram', -3.4, -0.5, 3]]],
  'big-cats': ['#c98553', [
    ['coast/rock_a', 0.9, -1.9, 0.4, 3.2], ['coast/rock_c', -1.9, -2, 2, 2.3], ['characters/lion', -0.5, 1.2, 0.45, 2.4, 'Idle'], ['coast/rock_c', -3.2, -0.3, 0, 1.3], ['coast/rock_b', 2.9, 0.2, 2, 1.5], ['coast/pine_bent', 3.1, -1.4, 3, 3.2], ['coast/marram', 2, 2.3, 0], ['coast/marram', -3, 1.5, 1]]],
  'tropical-house': ['#5f9a55', [
    ['jungle/climbing_tree', 0, -1.3, 0, 4.4], ['jungle/banana_plant', -2.8, -0.9, 0, 3.4], ['jungle/banana_plant', 3, -1, 2, 3], ['jungle/tree_fern', -2.6, 1.4, 0, 1.6], ['jungle/taro', 2.4, 1.5, 1, 1.2], ['jungle/ginger', 1, 2.3, 0, 1.2], ['jungle/orchid', -1, 2.3, 0]]],
  'front-plaza': ['#a9a07f', [
    ['courtyard/fountain', 0, 0.9, 0, 2.3], ['courtyard/gate_pillar', -2, -2.1, 0, 3.4], ['courtyard/gate_pillar', 2, -2.1, 0, 3.4], ['courtyard/tree_oak', -3.5, -0.9, 0, 3.4], ['courtyard/tree_oak', 3.6, -0.9, 2, 3.2], ['courtyard/lamp', 2.8, 1.4, 0, 2.3], ['courtyard/bush_flowering', -2.8, 1.5, 0]]],
};
/** Dotted about on the map. */
const TREES = { oak: 'courtyard/tree_oak', bush: 'courtyard/bush_round', blossom: 'courtyard/bush_flowering' };
const FACES = { monkey: 1.25, penguin: 1.1, elephant: 2, cheetah: 1.3, chameleon: 1 };

export default async function ({ page, args, url }) {
  const dir = path.resolve(import.meta.dirname, '../../src/menu/pictures');
  const want = (n) => !args.length || args.includes(n);
  const save = (name, data) => {
    const b = Buffer.from(data.split(',')[1], 'base64');
    fs.writeFileSync(path.join(dir, `${name}.webp`), b);
    console.log(`${name}: ${Math.round(b.length / 1024)} KB`);
  };
  await page.setViewportSize({ width: 300, height: 300 });
  await page.route('**/pictures-page', (r) => r.fulfill({ contentType: 'text/html', body: `<canvas id="c"></canvas><script type="module">
    import * as T from '/node_modules/three/build/three.module.js';
    import { ModelLoader } from '/src/ModelLoader.ts';
    import { loadRig } from '/src/entities/CharacterController.ts';
    const r = new T.WebGLRenderer({ canvas: c, antialias: true, alpha: true, preserveDrawingBuffer: true }); r.toneMapping = T.ACESFilmicToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap;
    const loader = new ModelLoader(r);
    const wait = (s) => { const all = []; s.traverse((o) => o.isMesh && all.push(o)); return loader.textures(all); };
    const light = (s, sun) => { s.add(new T.HemisphereLight('#f3fbff', '#b9a97c', 0.8)); const d = new T.DirectionalLight('#ffe0a8', 2.3); d.position.set(...sun); d.castShadow = true; d.shadow.normalBias = 0.05; d.shadow.mapSize.setScalar(2048); Object.assign(d.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, far: 50 }); s.add(d); };
    /** Richer colours, as the game's own warm light gives; cropped to what's there if asked. */
    const finish = (crop) => {
      const a = document.createElement('canvas'); a.width = c.width; a.height = c.height; const x = a.getContext('2d'); x.filter = 'saturate(1.5) contrast(1.06)'; x.drawImage(c, 0, 0);
      if (!crop) return a.toDataURL('image/webp', 0.86);
      const d = x.getImageData(0, 0, a.width, a.height).data; let [l, t, e, b] = [1e9, 1e9, 0, 0];
      for (let i = 3; i < d.length; i += 4) if (d[i] > 40) { const px = (i >> 2) % a.width; const py = Math.floor((i >> 2) / a.width); l = Math.min(l, px); e = Math.max(e, px); t = Math.min(t, py); b = Math.max(b, py); }
      const size = Math.max(e - l, b - t) * 1.04; const o = document.createElement('canvas'); o.width = o.height = 280; o.getContext('2d').drawImage(a, (l + e - size) / 2, (t + b - size) / 2, size, size, 0, 0, 280, 280);
      return o.toDataURL('image/webp', 0.86);
    };
    window.island = async (ground, things) => {
      const s = new T.Scene(); light(s, [-7, 11, 8]);
      // A wobbly lump of earth with a soft grassy edge
      const g = new T.CylinderGeometry(4.5, 3.5, 1.1, 90, 6); const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)]; const a = Math.atan2(z, x); const k = 1 + 0.05 * Math.sin(a * 3 + 1) + 0.035 * Math.sin(a * 7) + (y < 0.4 ? 0.02 * Math.sin(a * 17 + y * 9) : 0); p.setXYZ(i, x * k, y - 0.55, z * k * 0.86); }
      g.computeVertexNormals();
      const top = new T.MeshStandardMaterial({ color: ground, roughness: 1 }); const side = new T.MeshStandardMaterial({ color: '#a77b4f', roughness: 1 });
      const m = new T.Mesh(g, [side, top, side]); m.receiveShadow = true; s.add(m);
      const rim = new T.Mesh(new T.TorusGeometry(4.45, 0.17, 10, 90).rotateX(Math.PI / 2), top); const q = rim.geometry.attributes.position;
      for (let i = 0; i < q.count; i++) { const [x, z] = [q.getX(i), q.getZ(i)]; const a = Math.atan2(z, x); const k = 1 + 0.05 * Math.sin(a * 3 + 1) + 0.035 * Math.sin(a * 7); q.setXYZ(i, x * k, q.getY(i) - 0.14 + 0.05 * Math.sin(a * 23), z * k * 0.86); }
      rim.geometry.computeVertexNormals(); rim.receiveShadow = true; s.add(rim);
      for (const [n, x, z, turn, high, clip] of things) {
        let o;
        if (clip) { const rig = await loadRig(loader, '/models/' + n + '.glb', high); o = rig.root; rig.mixer.update(0.4); }
        else { o = (await loader.loadAsync('/models/' + n + '.glb')).scene; if (high) { const b = new T.Box3().setFromObject(o); o.scale.multiplyScalar(high / (b.max.y - b.min.y)); } const b = new T.Box3().setFromObject(o); o.position.y -= Math.min(0, b.min.y + 0.05); }
        const h = new T.Group(); h.add(o); h.position.set(x, 0, z); h.rotation.y = turn; h.traverse((e) => { e.castShadow = e.receiveShadow = true; }); s.add(h);
      }
      await wait(s);
      r.setSize(640, 640, false);
      const cam = new T.PerspectiveCamera(20, 1, 1, 100); cam.position.set(0, 2 + 15.5, 24.5); cam.lookAt(0, 1.55, 0); r.render(s, cam);
      return finish(false);
    };
    window.face = async (n, high) => {
      const s = new T.Scene(); light(s, [-3, 5, 7]); const rig = await loadRig(loader, '/models/characters/' + n + '.glb', high); rig.mixer.update(0.01); rig.root.rotation.y = 0.35; s.add(rig.root); await wait(s);
      const b = new T.Box3().setFromObject(rig.root); const m = b.getCenter(new T.Vector3()); const size = Math.max(b.max.y - b.min.y, b.max.x - b.min.x);
      r.setSize(560, 560, false); const cam = new T.PerspectiveCamera(20, 1, 0.1, 50); cam.position.set(m.x, m.y + size * 0.55, size * 3.6); cam.lookAt(m); r.render(s, cam);
      return finish(true);
    };
    window.tree = async (n) => {
      const s = new T.Scene(); light(s, [-5, 8, 7]); const o = (await loader.loadAsync('/models/' + n + '.glb')).scene; o.traverse((e) => { e.castShadow = e.receiveShadow = true; }); s.add(o); await wait(s);
      const b = new T.Box3().setFromObject(o); const m = b.getCenter(new T.Vector3()); const size = b.getSize(new T.Vector3()).length();
      r.setSize(560, 560, false); const cam = new T.PerspectiveCamera(20, 1, 0.1, 100); cam.position.set(m.x, m.y + size * 2, size * 2.8); cam.lookAt(m); r.render(s, cam);
      return finish(true);
    };
    window.ready = true;</script>` }));
  await page.goto(`${url}/pictures-page`);
  await page.waitForFunction(() => window.ready);
  for (const [n, [ground, things]] of Object.entries(ISLANDS)) if (want(n)) save(n, await page.evaluate(([g, t]) => window.island(g, t), [ground, things]));
  for (const [n, high] of Object.entries(FACES)) if (want(n)) save(n, await page.evaluate(([a, b]) => window.face(a, b), [n, high]));
  for (const [n, model] of Object.entries(TREES)) if (want(n)) save(n, await page.evaluate((m) => window.tree(m), model));
  if (want('icon')) for (const size of [192, 512]) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<body style="margin:0;background:radial-gradient(circle at 50% 42%,#a9d37a,#5d9148 75%);display:grid;place-items:center;height:100vh;overflow:hidden"><img style="width:72%" src="data:image/webp;base64,${fs.readFileSync(path.join(dir, 'monkey.webp')).toString('base64')}">`);
    await page.screenshot({ path: path.join(dir, `../../../public/icon-${size}.png`) });
  }
  if (!want('title') && !want('title-tall')) return;
  // The title: the monkey on the run from a keeper, in Bamboo Jungle
  await page.goto(`${url}/level.html?level=bamboo-jungle`);
  await page.waitForFunction(() => window.__LEVEL__, null, { timeout: 40000 });
  await page.evaluate(async () => { const L = window.__LEVEL__; L.still = true; await L.allIn; });
  for (const [name, w, h, fov, from] of [['title', 1800, 1000, 37, [-0.5, 2.3, 7.4]], ['title-tall', 900, 1500, 50, [-0.9, 2.6, 7.4]]]) {
    save(name, await page.evaluate(([w, h, fov, from]) => {
      const L = window.__LEVEL__; const g = L.game;
      const place = (rig, m, turn, clip, t) => { const p = L.at(m); rig.root.position.set(p.x, 0, p.z); rig.root.rotation.set(0, turn, 0); rig.root.visible = true; rig.playClip(clip, 0); rig.mixer.setTime(t); };
      const monkey = Object.values(g.rigs).find((r) => r.root === g.body);
      const wide = w > h;
      place(monkey, wide ? [14.9, 10.9] : [16, 10.9], wide ? 0.35 : 0.1, 'Run', 0.22);
      place(g.keepers[0].rig, wide ? [19.2, 11.7] : [18.5, 12.2], -0.75, 'Run', 0.3);
      for (const k of g.keepers.slice(1)) k.rig.root.visible = false;
      g.group.traverse((o) => { if (o.isMesh && o.material.transparent && !o.isSkinnedMesh) o.visible = false; });
      for (const r of [monkey, g.keepers[0].rig]) r.root.traverse((o) => o.layers.enable(0));
      const t = L.at([17.2, 12.2]); const cam = L.camera;
      L.renderer.setPixelRatio(1); L.renderer.setSize(w, h, false);
      cam.near = 4.2; cam.fov = fov; cam.aspect = w / h; cam.updateProjectionMatrix(); cam.position.set(t.x + from[0], from[1], t.z + from[2]); cam.lookAt(t.x, wide ? 1.75 : 1.5, t.z); cam.updateMatrixWorld();
      L.draw(true);
      return L.renderer.domElement.toDataURL('image/webp', 0.8);
    }, [w, h, fov, from]));
  }
}
