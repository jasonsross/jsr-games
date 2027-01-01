import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { SoundFX } from './audio/SoundFX';
import { Phase0Entities } from './entities/CharacterController';
import './style.css';
import type { GameSettings, GameStatus, QualityTier } from './types';
import { HudController } from './ui/HudController';
import { buildCourtyardWorld } from './world/CourtyardBuilder';

const STORAGE_KEY = 'zoo_break_2_phase0_settings_v1';

function loadSettings(): GameSettings {
  const isCoarse = window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 768;
  const defaults: GameSettings = {
    volume: 0.7,
    muted: false,
    reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    quality: isCoarse ? 'mobile' : 'high',
  };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      volume: typeof parsed.volume === 'number' ? parsed.volume : defaults.volume,
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : defaults.muted,
      reducedMotion: typeof parsed.reducedMotion === 'boolean' ? parsed.reducedMotion : defaults.reducedMotion,
      quality: parsed.quality === 'high' || parsed.quality === 'mobile' ? parsed.quality : defaults.quality,
    };
  } catch {
    return defaults;
  }
}

function saveSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota errors
  }
}

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const settings = loadSettings();
  const sfx = new SoundFX();
  sfx.setSettings(settings.volume, settings.muted);

  let status: GameStatus = 'loading';
  let runElapsed = 0;

  // --- Three.js Renderer & Warm Golden-Afternoon Option C Atmosphere ---
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: settings.quality === 'high',
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#c8e2c4');
  scene.fog = new THREE.Fog('#d9e8cf', 40, 76);

  // Standard Option C Isometric Perspective Camera (~35° pitch, 45° yaw)
  const camera = new THREE.PerspectiveCamera(34, window.innerWidth / window.innerHeight, 0.5, 95);
  const camOffset = new THREE.Vector3(-12.5, 13.8, 12.5); // ~38° pitch, 45° yaw for crisp diorama sightlines
  const camTarget = new THREE.Vector3(-1.5, 0.5, 1.5);

  // Warm Storybook Golden-Afternoon Lighting
  const hemiLight = new THREE.HemisphereLight('#fff5dc', '#7ca16a', 0.92);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight('#fff0cf', 2.05);
  sunLight.position.set(-14, 22, 12);
  sunLight.castShadow = true;
  sunLight.shadow.camera.left = -19;
  sunLight.shadow.camera.right = 19;
  sunLight.shadow.camera.top = 19;
  sunLight.shadow.camera.bottom = -19;
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 55;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.03;
  scene.add(sunLight);

  // Gentle cool sky rim fill from opposite side so shadows stay luminous & warm
  const fillLight = new THREE.DirectionalLight('#cce4ff', 0.48);
  fillLight.position.set(14, 10, -14);
  scene.add(fillLight);

  const applyQuality = (tier: QualityTier) => {
    const maxDpr = tier === 'high' ? 2.0 : 1.25;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    const shadowRes = tier === 'high' ? 2048 : 1024;
    if (sunLight.shadow.mapSize.width !== shadowRes) {
      sunLight.shadow.mapSize.set(shadowRes, shadowRes);
      sunLight.shadow.map?.dispose();
      sunLight.shadow.map = null;
    }
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  };
  applyQuality(settings.quality);

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  });

  // --- HUD & Input Wiring ---
  let entities: Phase0Entities | null = null;
  let worldRef: Awaited<ReturnType<typeof buildCourtyardWorld>> | null = null;

  let prevNetEscapes = 3;
  const tipsShown = new Set<string>();
  const tip = (text: string) => {
    if (tipsShown.has(text)) return;
    tipsShown.add(text);
    hud.showToast(text);
  };

  const hud = new HudController(settings, {
    onSwitchAnimal: (target) => {
      sfx.unlock();
      if (status !== 'playing' || !entities) return;
      if (entities.switchAnimal(target)) {
        sfx.playSwitch();
      }
    },
    onAbility: () => {
      sfx.unlock();
      if (status !== 'playing' || !entities) return;
      entities.triggerAbility();
    },
    onEscapeTap: () => {
      sfx.unlock();
      if (status !== 'playing' || !entities) return;
      entities.tapEscape();
    },
    onPauseToggle: () => {
      if (status === 'playing') {
        status = 'paused';
        hud.setPaused(true);
      } else if (status === 'paused') {
        status = 'playing';
        hud.setPaused(false);
      }
    },
    onRestart: () => {
      if (!entities) return;
      runElapsed = 0;
      prevNetEscapes = 3;
      status = 'playing';
      hud.setPaused(false);
      hud.setWon(false);
      hud.setUnlockedAnimals(['monkey', 'penguin']);
      hud.setKeyCollected(false);
      entities.reset();
    },
    onSettingsChange: (next) => {
      Object.assign(settings, next);
      saveSettings(settings);
      sfx.setSettings(settings.volume, settings.muted);
      applyQuality(settings.quality);
      worldRef?.setReducedMotion(settings.reducedMotion);
    },
  });

  hud.setLoadingProgress(25);

  // Load Courtyard & Characters in parallel
  const gltfLoader = new GLTFLoader();
  const texLoader = new THREE.TextureLoader();

  const world = await buildCourtyardWorld(gltfLoader, texLoader);
  worldRef = world;
  world.setReducedMotion(settings.reducedMotion);
  scene.add(world.group);
  hud.setLoadingProgress(65);

  entities = await Phase0Entities.create(gltfLoader, world, {
    onKeyCollected: () => {
      hud.setKeyCollected(true);
      sfx.playKeyPickup();
    },
    onAnimalSwitched: (id) => {
      hud.setActiveAnimal(id);
    },
    onAnimalRescued: () => {
      hud.setUnlockedAnimals(entities!.unlockedAnimals, true);
      hud.showToast('🐘 Elephant broke free & joined your squad!');
      sfx.playKeyPickup();
    },
    onKeeperStateChange: (state) => {
      if (state === 'curious') sfx.playCurious();
      else if (state === 'chase') sfx.playChase();
    },
    onNetEscapesChanged: (rem, maxEscapes) => {
      hud.setNetEscapes(rem, maxEscapes);
      if (rem < prevNetEscapes) sfx.playNetEscape();
      prevNetEscapes = rem;
    },
    onTrappedChange: (trapped, taps, target) => {
      hud.setTrappedState(trapped, taps, target);
      if (trapped) sfx.playChase();
    },
    onEscapeTap: (taps, target) => {
      hud.setTrappedState(taps < target, taps, target);
      sfx.playSwitch();
    },
    onAbilityTriggered: (id) => {
      if (id === 'monkey') sfx.playPeelDrop();
      else sfx.playSlide();
    },
    onKeeperSlipped: () => {
      sfx.playSlipDizzy();
    },
    onNearBush: (fits) => {
      tip(fits ? '🌿 Push into a bush to hide!' : '🐘 Elephant is too big to hide. Switch animals!');
    },
    onHidingChange: (hidden, seen) => {
      sfx.playRustle();
      if (!hidden) return;
      tip(seen ? '👀 He saw you go in! Get out before he looks.' : '🤫 Hidden! Keepers walk right past.');
    },
    onWin: () => {
      status = 'won';
      sfx.playGateOpen();
      setTimeout(() => hud.setWon(true, runElapsed, entities?.elephantRescued ?? false), 900);
    },
  });
  scene.add(entities.group);
  hud.setUnlockedAnimals(entities.unlockedAnimals);
  hud.setLoadingProgress(100);

  const isInspectMode = new URLSearchParams(window.location.search).get('inspect') === '1';
  let orbit: OrbitControls | null = null;

  if (isInspectMode) {
    // Hide loading splash & gameplay HUD, show unobtrusive Park Inspector toolbar
    document.getElementById('loading-overlay')?.classList.remove('visible');
    document.getElementById('inspect-bar')?.classList.remove('hidden');

    entities.enableInspectShowcase();

    const resetInspectCamera = () => {
      const zoom = camera.aspect < 0.85 ? 1.45 : 1.08;
      camera.position.set(-14 * zoom, 15 * zoom, 14 * zoom);
      orbit?.target.set(0, 0.5, -0.5);
      orbit?.update();
    };

    orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = true;
    orbit.dampingFactor = 0.08;
    orbit.minDistance = 4.0;
    orbit.maxDistance = 48.0;
    orbit.maxPolarAngle = Math.PI * 0.485;
    orbit.screenSpacePanning = false;
    resetInspectCamera();

    document.getElementById('btn-inspect-reset')?.addEventListener('click', resetInspectCamera);
  } else {
    // Snap camera onto starting area & show live game
    const initAspectZoom = camera.aspect < 0.85 ? 1.38 : camera.aspect < 1.15 ? 1.15 : 1.0;
    camTarget.set(
      THREE.MathUtils.clamp(entities.playerPos.x * 0.72, -6.2, 6.2),
      0.55,
      THREE.MathUtils.clamp(entities.playerPos.z * 0.72, -5.8, 5.8)
    );
    camera.position.set(
      camTarget.x + camOffset.x * initAspectZoom,
      camTarget.y + camOffset.y * initAspectZoom,
      camTarget.z + camOffset.z * initAspectZoom
    );
    camera.lookAt(camTarget);

    status = 'playing';
    hud.showGame();
  }

  // Keyboard controls (screen-relative isometric mapping!)
  const keys = new Set<string>();
  window.addEventListener('keydown', (e) => {
    if (isInspectMode) return;
    sfx.unlock();
    const code = e.code;
    const keyLower = e.key.toLowerCase();
    if (
      ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(code) ||
      e.key === 'Tab' ||
      e.key === ' '
    ) {
      e.preventDefault();
      if (document.activeElement instanceof HTMLButtonElement) {
        document.activeElement.blur();
      }
    }
    if (code === 'Escape' || e.key === 'Escape') {
      if (status === 'playing') {
        status = 'paused';
        hud.setPaused(true);
      } else if (status === 'paused') {
        status = 'playing';
        hud.setPaused(false);
      }
      return;
    }
    if (status !== 'playing' || !entities) return;

    if (!e.repeat) {
      if (code === 'Space' || e.key === ' ') {
        entities.triggerAbility();
      } else if (code === 'Tab' || e.key === 'Tab' || code === 'KeyQ' || keyLower === 'q') {
        if (entities.switchAnimal()) sfx.playSwitch();
      } else if (code === 'Digit1' || e.key === '1') {
        if (entities.switchAnimal('monkey')) sfx.playSwitch();
      } else if (code === 'Digit2' || e.key === '2') {
        if (entities.switchAnimal('penguin')) sfx.playSwitch();
      } else if (code === 'Digit3' || e.key === '3') {
        if (entities.switchAnimal('elephant')) sfx.playSwitch();
      }
    }
    keys.add(code);
  });

  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
  });

  // Expose lightweight debug hook for automated smoke verification
  (window as unknown as Record<string, unknown>).__ZOO_BREAK_2__ = {
    getState: () => ({
      status: isInspectMode ? 'inspect' : status,
      activeAnimal: entities?.activeAnimal,
      unlockedAnimals: entities?.unlockedAnimals,
      elephantRescued: entities?.elephantRescued,
      hasKey: entities?.hasKey,
      keeperState: entities?.keeperState,
      playerPos: entities ? { x: entities.playerPos.x, y: entities.playerPos.y, z: entities.playerPos.z } : null,
    }),
    switchAnimal: (id: 'monkey' | 'penguin' | 'elephant') => entities?.switchAnimal(id),
    triggerAbility: () => entities?.triggerAbility(),
  };

  // --- Main Render Loop ---
  const clock = new THREE.Clock();
  let totalTime = 0;

  // Isometric camera basis vectors on XZ plane so "Up" moves visually up-screen!
  // Camera sits at (-12.5, +13.8, +12.5) looking toward (0, 0, 0):
  // Forward-screen (up) = normalize(+1, 0, -1); Right-screen = normalize(+1, 0, +1).
  const ISO_SQRT = Math.SQRT1_2;

  let needsPauseRender = true;

  function animate(): void {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    totalTime += dt;

    if (isInspectMode && orbit) {
      world.update(dt, totalTime);
      entities!.updateInspect(dt);
      orbit.update();
      renderer.render(scene, camera);
      return;
    }

    if (status === 'playing' || status === 'won') {
      needsPauseRender = true;
      if (status === 'playing') {
        runElapsed += dt;
      }

      // Compute screen-space input vector (inX: right+, inY: down+)
      let inX = hud.touchVector.x;
      let inY = hud.touchVector.y;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) inX -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) inX += 1;
      if (keys.has('KeyW') || keys.has('ArrowUp')) inY -= 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) inY += 1;

      // Convert screen input to isometric world XZ
      // Screen Right (+inX) -> (+X, +Z) * sqrt(1/2)
      // Screen Up    (-inY) -> (+X, -Z) * sqrt(1/2)
      const worldMoveX = (inX - inY) * ISO_SQRT;
      const worldMoveZ = (inX + inY) * ISO_SQRT;

      world.update(dt, totalTime);
      entities!.update(dt, totalTime, worldMoveX, worldMoveZ);
      hud.setAbilityCooldown(entities!.abilityCooldowns[entities!.activeAnimal]);

      // Smoothly follow hero while clearly framing the East Garden Rescue Pen across the bridge
      const desiredX = THREE.MathUtils.clamp(entities!.playerPos.x * 0.82, -7.5, 9.6);
      const desiredZ = THREE.MathUtils.clamp(entities!.playerPos.z * 0.82, -6.5, 7.8);
      camTarget.x += (desiredX - camTarget.x) * Math.min(1, dt * 4.5);
      camTarget.z += (desiredZ - camTarget.z) * Math.min(1, dt * 4.5);
      camTarget.y = 0.55;

      // Slightly pull camera back on portrait mobile so players see wide sightlines
      const aspectZoom = camera.aspect < 0.85 ? 1.38 : camera.aspect < 1.15 ? 1.15 : 1.0;
      camera.position.set(
        camTarget.x + camOffset.x * aspectZoom,
        camTarget.y + camOffset.y * aspectZoom,
        camTarget.z + camOffset.z * aspectZoom
      );
      camera.lookAt(camTarget);
      renderer.render(scene, camera);
    } else if (needsPauseRender) {
      needsPauseRender = false;
      renderer.render(scene, camera);
    }
  }

  animate();
}

bootstrap().catch((err) => {
  console.error('Zoo Break 2 bootstrap failed:', err);
  const sub = document.querySelector('#loading-overlay .subtitle');
  if (sub) sub.textContent = `Could not load assets: ${String(err)}`;
});
