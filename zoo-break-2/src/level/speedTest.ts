import * as THREE from 'three';

/** What was tried, and how long a picture then took, in milliseconds. */
export interface Tried {
  name: string;
  ms: number;
  /** Compared with what: the whole picture, unless it says otherwise. */
  than?: number;
}
export interface Findings {
  /** Pictures as they really reach the screen. */
  screen: Tried[];
  /** The whole picture, timed by waiting for the graphics chip: at the start, and again at the end (higher if the phone got hot). */
  whole: number[];
  /** How long the page itself is busy asking for one picture, and working out one step of the game. */
  asking: number;
  thinking: number;
  /** Each with something left out or made simpler. */
  without: Tried[];
  triangles: number;
  draws: number;
}

interface Stage {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  draw: () => void;
  think: () => void;
  resize: () => void;
  sun: { skip: boolean; none: boolean };
  hud: HTMLElement;
}

const wait = (ms: number) => new Promise((next) => setTimeout(next, ms));
const middle = (all: number[]) => all.sort((a, b) => a - b)[all.length >> 1];

/**
 * Finds out what makes a picture slow on this very phone: draws the same moment again and again, each time with one thing left
 * out or made simpler. What that saves is what the thing costs. Computers that build the game have no such graphics chip.
 */
export async function speedTest({ renderer, scene, camera, draw, think, resize, sun, hud }: Stage, tell: (share: number) => void): Promise<Findings> {
  const gl = renderer.getContext();
  const dot = new Uint8Array(4);
  const time = async (one: () => void, rounds = 9) => {
    const all: number[] = [];
    for (let i = 0; i < rounds + 3; i++) {
      const from = performance.now();
      one();
      // Waiting for a dot to come back makes sure the chip has really finished
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, dot);
      // The first few also get new shaders ready
      if (i > 2) all.push(performance.now() - from);
      await wait(1);
    }
    return middle(all);
  };
  const screen = async (one: () => void) => {
    const gaps: number[] = [];
    let last = 0;
    for (let i = 0; i < 45; i++) {
      const now = await new Promise<number>(requestAnimationFrame);
      if (i > 5) gaps.push(now - last);
      last = now;
      one();
    }
    return gaps.reduce((a, b) => a + b) / gaps.length;
  };

  const kind = (o: THREE.Mesh) => {
    const m = o.material as THREE.Material;
    if (String(m.onBeforeCompile).includes('uCover')) return 'ground';
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) return 'animals and keepers';
    if (m.transparent) return 'water and see-through things';
    if (o.geometry.attributes.aRoot) return 'plants';
    return (o as THREE.InstancedMesh).isInstancedMesh ? 'walls, fences, stones' : 'houses, signs, single things';
  };
  const meshes: THREE.Mesh[] = [];
  scene.traverse((o) => (o as THREE.Mesh).isMesh && !Array.isArray((o as THREE.Mesh).material) && meshes.push(o as THREE.Mesh));
  const hide = (test: (o: THREE.Mesh) => boolean) => () => {
    const off = meshes.filter((o) => o.visible && test(o));
    for (const o of off) o.visible = false;
    return () => off.forEach((o) => (o.visible = true));
  };
  const geometries = new Set(meshes.map((o) => o.geometry));
  const size = (share: number) => () => {
    const { width, height } = renderer.domElement;
    const ratio = renderer.getPixelRatio();
    renderer.setPixelRatio(1);
    renderer.setSize(Math.max(8, Math.round(width * share)), Math.max(8, Math.round(height * share)), false);
    return () => {
      renderer.setPixelRatio(ratio);
      resize();
    };
  };
  const plain = (m: THREE.Material) => () => {
    scene.overrideMaterial = m;
    return () => (scene.overrideMaterial = null);
  };
  const shade = (on: boolean) => {
    for (const o of meshes) o.receiveShadow = on && shaded.has(o);
  };
  const shaded = new Set(meshes.filter((o) => o.receiveShadow));

  /** Changes every material, and puts it back. */
  const all = <K extends 'side' | 'normalMap' | 'vertexColors'>(key: K, to: THREE.MeshStandardMaterial[K]) => () => {
    const was = [...new Set(meshes.map((o) => o.material as THREE.MeshStandardMaterial))].filter((m) => m[key]).map((m) => [m, m[key]] as const);
    const set = (m: THREE.MeshStandardMaterial, v: THREE.MeshStandardMaterial[K]) => {
      m[key] = v;
      m.needsUpdate = true;
    };
    for (const [m] of was) set(m, to);
    return () => was.forEach(([m, v]) => set(m, v));
  };

  const tries: [string, () => () => void][] = [
    ...['ground', 'plants', 'walls, fences, stones', 'houses, signs, single things', 'animals and keepers', 'water and see-through things'].map((k): [string, () => () => void] => [`no ${k}`, hide((o) => kind(o) === k)]),
    ['moving shadows not redrawn', () => ((sun.skip = true), () => (sun.skip = false))],
    ['moving shadows wiped, none drawn', () => ((sun.none = true), () => (sun.none = false))],
    ['no insides of things', all('side', THREE.FrontSide)],
    ['no surface relief', all('normalMap', null)],
    ['no close-up patterns', all('vertexColors', false)],
    ['shadows not looked up', () => (shade(false), () => shade(true))],
    ['no light or textures at all', plain(new THREE.MeshBasicMaterial({ color: '#8a8' }))],
    ['light, but no textures', plain(new THREE.MeshStandardMaterial({ color: '#8a8' }))],
    ['hardly any dots', size(0.05)],
    [
      'hardly any triangles',
      () => {
        // Still asks for every draw, but each is one tiny triangle
        const was = [...geometries].map((g) => [g, g.drawRange.start, g.drawRange.count] as const);
        for (const g of geometries) g.setDrawRange(0, 3);
        return () => was.forEach(([g, start, count]) => g.setDrawRange(start, count));
      },
    ],
    ['nothing at all', () => ((scene.visible = false), (sun.skip = true), () => ((scene.visible = true), (sun.skip = false)))],
  ];

  const steps = tries.length + 7;
  let step = 0;
  const next = () => tell(++step / steps);

  const found: Findings = { screen: [], whole: [], asking: 0, thinking: 0, without: [], triangles: 0, draws: 0 };
  const onScreen = async (name: string, one: () => void) => (found.screen.push({ name, ms: await screen(one) }), next());
  await onScreen('as you play it', () => (think(), draw()));
  await onScreen('standing still', draw);
  hud.style.visibility = 'hidden';
  await onScreen('without the buttons', draw);
  hud.style.visibility = '';
  await onScreen('nothing drawn', () => {});

  const busy = (one: () => void) => {
    const from = performance.now();
    for (let i = 0; i < 8; i++) one();
    return (performance.now() - from) / 8;
  };
  found.thinking = busy(think);
  found.asking = busy(draw);
  Object.assign(found, { triangles: renderer.info.render.triangles, draws: renderer.info.render.calls });
  found.whole.push(await time(draw));
  next();
  for (const [name, change] of tries) {
    const undo = change();
    found.without.push({ name, ms: await time(draw) });
    undo();
    next();
  }
  // Smooth edges can't be turned off once the canvas is made, so compare two canvases that aren't shown
  const { width, height } = renderer.domElement;
  const edges: number[] = [];
  for (const samples of [4, 0]) {
    const t = new THREE.WebGLRenderTarget(width, height, { samples });
    const to = new Uint8Array(4);
    const all: number[] = [];
    for (let i = 0; i < 10; i++) {
      const from = performance.now();
      renderer.setRenderTarget(t);
      renderer.render(scene, camera);
      renderer.readRenderTargetPixels(t, 0, 0, 1, 1, to);
      if (i > 2) all.push(performance.now() - from);
      await wait(1);
    }
    renderer.setRenderTarget(null);
    t.dispose();
    edges.push(middle(all));
    next();
  }
  found.without.push({ name: 'jagged edges', ms: edges[1], than: edges[0] });
  found.whole.push(await time(draw));
  return found;
}

/** The findings as a page for a screenshot, dearest first. */
export function report(f: Findings, phone: string): string {
  const whole = f.whole[0];
  const row = (name: string, a: string, b = '') => `<tr><td>${name}</td><td>${a}</td><td>${b}</td></tr>`;
  const ms = (n: number) => n.toFixed(1);
  const saved = (t: Tried) => (t.than ?? whole) - t.ms;
  return `<h2>Speed test</h2><p>${phone}<br>${(f.triangles / 1e6).toFixed(2)}M triangles · ${f.draws} draws</p>
<table><tr><th>On the screen</th><th>ms</th><th>a second</th></tr>${f.screen.map((t) => row(t.name, ms(t.ms), String(Math.round(1000 / t.ms)))).join('')}</table>
<table><tr><th>One picture, timed</th><th>ms</th><th></th></tr>${row('whole, first and last', ms(f.whole[0]), ms(f.whole[1]))}${row('asking for it / game thinking', ms(f.asking), ms(f.thinking))}</table>
<table><tr><th>What if there were…</th><th>ms</th><th>saves</th></tr>${[...f.without].sort((a, b) => saved(b) - saved(a)).map((t) => row(t.name, ms(t.ms), ms(saved(t)))).join('')}</table>`;
}
