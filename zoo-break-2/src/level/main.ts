import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ModelLoader } from '../ModelLoader';
import { KEEPER_HEIGHT_M, loadRig, type AnimatedRig } from '../entities/CharacterController';
import { levelPage, mapPage, picture, STOPS } from '../menu/campaign';
import { nextAfter, win } from '../menu/progress';
import '../ui.css';
import { ANIMAL_ROSTER } from '../types';
import { buildBlocks } from './blocks';
import { OnScreen } from './copies';
import { Game } from './Game';
import { Ground } from './Ground';
import { at, LEVEL, LEVEL_ID } from './layout';
import './level.css';
import { LevelHud } from './LevelHud';
import { LOOKS, moodOf } from './looks';
import { markerAt, type Marker } from './pointer';
import { Pace } from './pace';
import { Sun } from './shadows';
import { Sounds } from './Sounds';
import { Poses } from './poses';
import { SpeedDisplay } from './SpeedDisplay';
import { report, speedTest } from './speedTest';

const CAMERA = new THREE.Vector3(0, 13.8, 17.7);
/** Low enough for long, soft-edged afternoon shadows. */
const SUN = new THREE.Vector3(-15, 18.5, 9.5);

/** A picture of an animal, for the picker and bubbles. */
function portrait(renderer: THREE.WebGLRenderer, rig: AnimatedRig): string {
  const size = 256;
  const s = new THREE.Scene();
  s.add(new THREE.HemisphereLight('#ffffff', '#b9a98a', 2.4));
  const sun = new THREE.DirectionalLight('#fff3da', 2.4);
  sun.position.set(-2, 3, 4);
  s.add(sun, rig.root);
  rig.mixer.update(0.01);
  rig.root.rotation.y = 0.35;
  const cam = new THREE.PerspectiveCamera(24, 1, 0.1, 20);
  cam.position.set(0, rig.height * 0.75, rig.height * 2.9);
  cam.lookAt(0, rig.height * 0.52, 0);
  const pixels = renderer.getPixelRatio();
  renderer.setPixelRatio(1);
  renderer.setSize(size, size, false);
  renderer.setClearColor(0, 0);
  renderer.render(s, cam);
  const url = renderer.domElement.toDataURL();
  renderer.setPixelRatio(pixels);
  return url;
}

async function start(): Promise<void> {
  // For the speed display's download count: browsers only note the first 250 files otherwise.
  performance.setResourceTimingBufferSize(1000);
  const root = document.getElementById('app')!;
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));

  const scene = new THREE.Scene();
  const mood = moodOf(LOOKS[LEVEL_ID]);
  scene.background = new THREE.Color(mood.sky);
  if (mood.mist) scene.fog = new THREE.Fog(...mood.mist);
  scene.add(new THREE.HemisphereLight(mood.above, mood.below, 0.95));
  const sun = new Sun(renderer, mood.sun, 3.15, SUN, LEVEL.size[0] / 2, LEVEL.size[1] / 2);
  scene.add(sun.lights);
  const look = new THREE.Vector3();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.5, 220);

  const sfx = new Sounds();
  const volume = Number(localStorage.getItem('zb2_volume') ?? 0.7);
  sfx.setSettings(volume);

  // ?finished: walk round the whole level with both animals and no keepers. ?blocks: the game in plain shapes, for trying out layouts.
  const query = new URLSearchParams(location.search);
  const stroll = query.has('finished') || query.has('corner');

  document.querySelector('#curtain h1')!.textContent = LEVEL.name;
  (document.getElementById('place') as HTMLImageElement).src = picture(LEVEL_ID) ?? picture('monkey')!;
  document.title = `Zoo Break 2: ${LEVEL.name}`;
  const level = LOOKS[LEVEL_ID];
  const art = query.has('blocks') ? undefined : level?.art;

  const loader = new ModelLoader(renderer, true);
  const load = (name: string, height: number) => loadRig(loader, `./models/characters/${name}.glb`, height);
  const fill = document.getElementById('loader-fill')!;
  fill.innerHTML = `<img src="${picture('monkey')}" alt="">`;
  /** How far along each stage is, from 0 to 1, and how much of the bar it gets. */
  const stages = { rigs: 0, parts: 0, textures: 0 };
  const progress = (stage: keyof typeof stages, share: number) => {
    stages[stage] = share;
    fill.style.width = `${stages.rigs * 30 + stages.parts * 30 + stages.textures * 40}%`;
  };
  const KEEPERS = ['zookeeper', 'zookeeper_female', 'zookeeper_male_2', 'zookeeper_female', 'zookeeper_male_2', 'zookeeper'];
  let [done, all] = [0, 0];
  const counted = <T,>(p: Promise<T>) => (all++, p.then((v) => (progress('rigs', ++done / all), v)));
  const parts = art?.(loader, (share) => progress('parts', share));
  const penguinRig = counted(load('penguin', ANIMAL_ROSTER.penguin.targetHeight));
  const [monkey, penguin, cast, peel, ...keepers] = await Promise.all([
    counted(load('monkey', ANIMAL_ROSTER.monkey.targetHeight)),
    penguinRig,
    counted(level?.animals(loader, penguinRig) ?? Promise.resolve(undefined)),
    counted(loader.loadAsync('./models/courtyard/banana_peel.glb').then((g) => g.scene as THREE.Object3D)),
    ...LEVEL.keepers.routes.map((_, i) => counted(load(KEEPERS[i % KEEPERS.length], KEEPER_HEIGHT_M))),
  ] as const);
  // The peel isn't in the level until one is dropped, so nothing later would ask for its picture.
  await loader.textures([monkey.root, penguin.root, peel]);
  const pictures = { monkey: portrait(renderer, monkey), penguin: portrait(renderer, penguin) };

  const ground = new Ground();
  const scenery = parts ? (await parts)(ground) : buildBlocks(ground);
  let game: Game;
  const orbit = new OrbitControls(camera, canvas);
  Object.assign(orbit, { enabled: false, enableDamping: true, dampingFactor: 0.12, minDistance: 2, maxDistance: 75, maxPolarAngle: 1.5, screenSpacePanning: false });
  /** Free camera: look at the level from anywhere. The level carries on, but nobody chases you. */
  const setFree = (on: boolean) => {
    if (on && (game.busy || game.paused || picking)) return;
    orbit.enabled = game.hidden = on;
    hud.setFree(on);
    hud.stick.x = hud.stick.y = 0;
    if (on) {
      orbit.target.copy(look);
      orbit.update();
    }
    sun.setWide(on);
  };
  let picking = false;
  let testing = false;
  const test = async (tell: (share: number) => void = () => {}) => {
    testing = true;
    const { hidden } = game;
    game.hidden = true;
    const found = await speedTest({ renderer, scene, camera, draw: () => draw(), think: () => frame(1 / 60), resize, sun, hud: root }, tell);
    game.hidden = hidden;
    testing = false;
    return found;
  };
  /** Runs the speed test where you stand, and shows what it found until it's tapped away. */
  const showTest = async () => {
    if (testing) return;
    const page = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'lv-test', textContent: 'Testing… about 20 seconds. Keep the phone still.' }));
    const found = await test((share) => (page.textContent = `Testing… ${Math.round(share * 100)}%. Keep the phone still.`));
    const { width, height } = renderer.domElement;
    page.innerHTML = `${report(found, `${LEVEL.name} · ${width}×${height} · ${speed.chip.replace(/</g, '')}`)}<button class="text-btn">Close</button>`;
    page.querySelector('button')!.onclick = () => page.remove();
  };
  const setPicking = (on: boolean) => {
    if (on && (orbit.enabled || game.paused || game.won || game.team.length < 2)) return;
    picking = on;
    if (on) hud.openPicker(game.team, game.animal, (id) => game.canPlay(id));
    else hud.closePicker();
  };
  const setPaused = (on: boolean) => {
    if (game.won) return;
    setPicking(false);
    game.paused = on;
    hud.setPaused(on);
  };
  /** Off to another page, behind the curtain. */
  const leave = (page: string) => {
    document.getElementById('place')!.remove();
    document.querySelectorAll('#curtain > *').forEach((e) => e.remove());
    document.getElementById('curtain')!.classList.add('visible');
    setTimeout(() => (location.href = page), 460);
  };
  // Back to this page by the back button: start it afresh rather than show the closed curtain
  addEventListener('pageshow', (e) => e.persisted && location.reload());
  const hud = new LevelHud(root, {
    ability: () => (sfx.unlock(), !game.paused && !picking && game.act()),
    openPicker: () => (sfx.unlock(), setPicking(true)),
    closePicker: () => setPicking(false),
    pick: (id) => (setPicking(false), game.switchTo(id)),
    wriggle: () => !game.paused && game.wriggle(),
    freeCamera: () => setFree(!orbit.enabled),
    pause: setPaused,
    restart: () => {
      hud.setPaused(false);
      game.restart();
      game.paused = false;
    },
    speed: () => speed.show(!speed.on),
    speedTest: () => {
      setPaused(false);
      void showTest();
    },
    map: () => leave(mapPage()),
    next: () => leave(mapPage(STOPS.some((s) => s.id === LEVEL_ID) ? LEVEL_ID : undefined)),
    volume: (v) => {
      sfx.setSettings(v);
      localStorage.setItem('zb2_volume', String(v));
    },
  });
  game = new Game(ground, scenery, { monkey, penguin }, stroll ? [] : keepers, peel, hud, sfx, { stroll, cast });
  if (stroll) {
    hud.hideScore();
  }
  game.onWin = () => win(LEVEL_ID);
  scene.add(game.group);
  const spot = new THREE.Vector3();
  game.inView = (p) => {
    spot.copy(p).project(camera);
    return Math.abs(spot.x) < 1 && Math.abs(spot.y) < 1 && Math.abs(spot.z) < 1;
  };
  const speed = new SpeedDisplay(root.querySelector('.lv')!, renderer, () => [Math.round(game.pos.x + ground.halfX), Math.round(ground.halfZ - game.pos.z)], () => loader.memory, () => sfx.state);

  const resize = () => {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  resize();

  // Phones only allow sound once a finger has been lifted, and don't agree on which of these says so.
  for (const lifted of ['pointerup', 'touchend', 'click']) addEventListener(lifted, () => sfx.unlock(), { capture: true });

  const keys = new Set<string>();
  addEventListener('keydown', (e) => {
    sfx.unlock();
    if (orbit.enabled && e.code === 'Escape') return setFree(false);
    if (e.code === 'KeyC' && !e.repeat) return setFree(!orbit.enabled);
    if (e.code === 'Escape') return picking ? setPicking(false) : setPaused(!game.paused);
    if (picking) {
      if (e.code === 'Tab') e.preventDefault();
      const cards = [...document.querySelectorAll<HTMLButtonElement>('.lv-card:not(:disabled)')];
      const i = cards.indexOf(document.activeElement as HTMLButtonElement);
      const step = e.code === 'ArrowLeft' || e.code === 'KeyA' ? -1 : ['ArrowRight', 'KeyD', 'Tab'].includes(e.code) ? 1 : 0;
      if (step) cards[(i + step + cards.length) % cards.length]?.focus();
      return;
    }
    if (game.paused) return;
    if (/^(Arrow|Space|Tab)/.test(e.code)) e.preventDefault();
    if (e.repeat) return;
    if (orbit.enabled) {
      keys.add(e.code);
      return;
    }
    if (e.code === 'Space') game.act();
    else if (e.code === 'Tab' || e.code === 'KeyQ') setPicking(true);
    keys.add(e.code);
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());
  // The phone is put down, or shows something else: wait for them to come back
  document.addEventListener('visibilitychange', () => document.hidden && !orbit.enabled && !game.won && setPaused(true));

  const held = (...codes: string[]) => Number(codes.some((c) => keys.has(c)));
  const v = new THREE.Vector3();
  const pixels = (p: THREE.Vector3) => [((p.x + 1) / 2) * innerWidth, ((1 - p.y) / 2) * innerHeight] as const;
  const onScreen = (x: number, y: number, z: number) => pixels(v.set(x, y, z).project(camera));
  /** Who mustn't be hidden: the player, whoever the game is looking at, and keepers close enough to matter. */
  const important = () => [
    { pos: game.body.position, body: game.body },
    ...(game.focus.distanceTo(game.pos) > 2 ? [{ pos: game.focus }] : []),
    ...game.keepers.filter((k) => Math.hypot(k.pos.x - game.pos.x, k.pos.z - game.pos.z) < 8).map((k) => ({ pos: k.rig.root.position, body: k.rig.root })),
  ];

  /** Where you were and where the camera was heading, a picture ago. */
  const you = { x: 0, z: 0 };
  const heading = { x: 0, z: 0 };
  /**
   * Glides after something that went from `was` to `to` in this time. The sum is exact, so the camera trails you by the
   * same amount however long each picture took: otherwise you'd seem to shake against the ground.
   */
  const trail = (x: number, was: number, to: number, dt: number) => {
    const gap = (to - was) / dt / 10;
    return to - gap + (x - was + gap) * Math.exp(-10 * dt);
  };
  /** Twice, so the camera also speeds up and slows down gently: bumping along a fence or wobbling the stick doesn't shake the view. */
  const glide = (a: 'x' | 'z', to: number, dt: number) => {
    const was = heading[a];
    heading[a] = trail(was, you[a], to, dt);
    you[a] = to;
    look[a] = trail(look[a], was, heading[a], dt);
  };

  const aim = (dt: number) => {
    // Further back on tall screens, so there's as much to see to the sides.
    const zoom = camera.aspect < 0.85 ? 1.4 : camera.aspect < 1.15 ? 1.15 : 1;
    const close = THREE.MathUtils.smoothstep(game.party, 0, 1);
    const wide = Math.tan(THREE.MathUtils.degToRad(17)) * 22.4 * zoom * camera.aspect;
    const maxX = Math.max(0, ground.halfX + 1 - wide);
    glide('x', THREE.MathUtils.clamp(game.focus.x, -maxX, maxX), dt);
    glide('z', THREE.MathUtils.clamp(game.focus.z - 0.6, -ground.halfZ + 7 - close * 12, ground.halfZ - 6.5), dt);
    look.y = 0.5 + close * 0.4;
    camera.position.copy(look).addScaledVector(CAMERA, zoom * (1 - close * 0.58));
    camera.lookAt(look);
  };
  aim(1e3);

  // Everything you can see from the start gets its textures first; the rest follow while you play, nearest first.
  camera.updateMatrixWorld();
  const view = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const inView: THREE.Object3D[] = [monkey.root, penguin.root];
  const later: { o: THREE.Object3D; away: number }[] = [];
  const ball = new THREE.Sphere();
  const eyes = new THREE.Matrix4();
  scene.updateMatrixWorld();
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const many = mesh as THREE.InstancedMesh;
    if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
    ball.copy(many.isInstancedMesh ? many.boundingSphere! : mesh.geometry.boundingSphere!).applyMatrix4(mesh.matrixWorld);
    // A few steps beyond the edge of the screen
    ball.radius += 4;
    const away = ball.center.distanceTo(look) - ball.radius;
    if (away < 27 && view.intersectsSphere(ball)) inView.push(o);
    else later.push({ o, away });
  });
  const total = new Set(inView.flatMap((o) => loader.on(o))).size;
  let got = 0;
  await loader.textures(inView, () => progress('textures', ++got / total));
  hud.ready(pictures, volume, `<a class="text-btn" href="${levelPage(LEVEL_ID)}${stroll ? '' : '&finished'}">${stroll ? 'Play the level' : 'No keepers'}</a>`, !!nextAfter(LEVEL_ID));
  // Places are worked out once for both the shadows and the picture.
  scene.matrixWorldAutoUpdate = false;
  renderer.info.autoReset = false;
  // Bodies that bend can't be measured cheaply, so three.js always draws them. Skip whoever is well off the screen.
  const around = game.around.map((root) => {
    const parts: THREE.Object3D[] = [];
    root.traverse((o) => (o as THREE.Mesh).isMesh && parts.push(o));
    return { root, parts, seen: true };
  });
  const skipUnseen = () => {
    view.setFromProjectionMatrix(eyes.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const a of around) {
      ball.center.setFromMatrixPosition(a.root.matrixWorld);
      ball.radius = 4;
      const seen = view.intersectsSphere(ball);
      if (seen === a.seen) continue;
      a.seen = seen;
      for (const p of a.parts) p.layers.toggle(0);
    }
  };
  const onlySeen = new OnScreen(scene);
  const poses = new Poses(renderer, scene);
  const draw = (all = false) => {
    renderer.info.reset();
    if (all) onlySeen.everything();
    else onlySeen.update(camera);
    scene.updateMatrixWorld();
    if (!all) skipUnseen();
    poses.send(camera.layers);
    if (scene.fog && mood.mist) {
      // The mist starts beyond the player, however far back the camera stands: further on a phone held upright
      const back = Math.max(0, camera.position.distanceTo(orbit.enabled ? orbit.target : look) - CAMERA.length());
      Object.assign(scene.fog, { near: mood.mist[1] + back, far: mood.mist[2] + back });
    }
    sun.drawMoving(look, game.moving);
    renderer.render(scene, camera);
  };
  // Draw everything there is once, now, very small: what the graphics chip meets for the first time makes it stop and think.
  sun.drawStill(scene, game.moving);
  const undo = scenery.seeThrough.rehearse([monkey.root, penguin.root, ...keepers.map((k) => k.root)]);
  const culled: THREE.Object3D[] = [];
  const hidden: THREE.Object3D[] = [];
  scene.traverse((o) => {
    if (o.frustumCulled) culled.push(o);
    if (!o.visible) hidden.push(o);
    o.frustumCulled = false;
    o.visible = true;
  });
  renderer.setSize(64, 64, false);
  draw(true);
  for (const o of culled) o.frustumCulled = true;
  for (const o of hidden) o.visible = false;
  undo();
  resize();
  loader.paced = true;
  speed.ready();
  const allIn = loader.textures(later.sort((a, b) => a.away - b.away).map((l) => l.o), undefined, 4).then(() => speed.allIn());

  /** Keys slide the free camera along the ground, faster from further away. */
  const fly = (dt: number, mx: number, mz: number) => {
    const away = camera.position.clone().sub(orbit.target);
    const turn = Math.atan2(away.x, away.z);
    const speed = (4 + away.length() * 0.7) * dt;
    const from = orbit.target.clone();
    orbit.target.x = THREE.MathUtils.clamp(from.x + (mx * Math.cos(turn) + mz * Math.sin(turn)) * speed, -ground.halfX, ground.halfX);
    orbit.target.z = THREE.MathUtils.clamp(from.z + (mz * Math.cos(turn) - mx * Math.sin(turn)) * speed, -ground.halfZ, ground.halfZ);
    camera.position.add(orbit.target.clone().sub(from));
    orbit.update();
    camera.position.y = Math.max(camera.position.y, 0.6);
  };

  let time = 0;
  /** Where the marker is, when what it's for is out of sight. */
  let marker: Marker | null = null;
  const frame = (dt: number) => {
    time += dt;
    const mx = hud.stick.x + held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft');
    const mz = hud.stick.y + held('KeyS', 'ArrowDown') - held('KeyW', 'ArrowUp');
    const free = orbit.enabled;
    game.update(dt, time, free ? 0 : mx, free ? 0 : mz);
    if (free) fly(dt, mx, mz);
    else aim(dt);
    scenery.seeThrough.update(dt, free ? [] : important(), camera.position);
    camera.updateMatrixWorld();
    const g = game.goal();
    if (g && !game.speech) {
      const me = game.body.position;
      const here = onScreen(me.x, me.y + 0.4, me.z);
      const d = Math.hypot(g.thing.x - me.x, g.thing.z - me.z) || 1;
      const on = onScreen(me.x + (g.thing.x - me.x) / d, me.y + 0.4, me.z + (g.thing.z - me.z) / d);
      v.set(g.thing.x, g.high, g.thing.z).project(camera);
      marker = markerAt(innerWidth, innerHeight, here, v.z < 1 ? pixels(v) : null, Math.atan2(on[1] - here[1], on[0] - here[0]), hud.taken(), marker);
      hud.setGoal(g.p, marker);
    } else hud.setGoal(null, (marker = null));
    const s = game.speech;
    if (s) hud.setBubble(s.p, ...onScreen(s.at.x, s.at.y, s.at.z));
    else hud.setBubble(null);
  };
  /** When the last picture was due on the screen: steadier than asking a clock, which depends on how busy the phone is. */
  let due = 0;
  /** The still picture behind a menu is already on screen. */
  let drawn = false;
  addEventListener('resize', () => (drawn = false));
  // For the automatic play-through (tools and tests only).
  Object.assign(window, { __LEVEL__: { game, at, LEVEL, frame, orbit, setFree, stick: hud.stick, nav: (id: string) => (id === 'penguin' ? game.guide.swimming : game.guide.walking), marker: () => marker, scenery, scene, camera, renderer, draw, test, allIn, auto: false, still: false } });
  // ?test=18,14: straight to the speed test at that spot, once everything's in.
  const spotToTest = query.get('test')?.split(',').map(Number);
  if (spotToTest?.length === 2 && !spotToTest.some(Number.isNaN)) {
    void allIn.then(async () => {
      const p = at([spotToTest[0], spotToTest[1]]);
      game.standAt(p.x, p.z);
      await new Promise((next) => setTimeout(next, 2500));
      await showTest();
    });
  }
  const pace = new Pace();
  renderer.setAnimationLoop((now) => {
    if (!pace.due(now)) return;
    const dt = THREE.MathUtils.clamp((now - due) / 1000, 0.001, 0.05);
    due = now;
    loader.settle();
    const { auto: held, still: waiting } = (window as unknown as { __LEVEL__: { auto: boolean; still: boolean } }).__LEVEL__;
    if (waiting || testing) return;
    const still = game.paused || picking;
    if (still && drawn) return speed.rest();
    if (!still && !held) frame(dt);
    draw();
    speed.frame(now, pace.screen, !still && Math.hypot(hud.stick.x, hud.stick.y) > 0.3);
    drawn = still;
  });
}

start().catch((err) => {
  console.error(err);
  document.querySelector('#curtain .subtitle')!.textContent = `Something went wrong: ${err}`;
});
