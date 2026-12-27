import { detectMobileTouch } from './layout';
import { PLAYABLE_ANIMALS, PlayableAnimalDef, PlayableAnimalId } from './animals/AnimalCatalog';
import type { BaseBiome, BiomeId } from './biomes/BaseBiome';
import type { ItemDef } from './items/ItemCatalog';
import { LEVELS, LevelDef } from './levels/LevelCatalog';
import { getBiomeById } from './biomes/AllBiomes';

export type QualityMode = 'auto' | 'high' | 'eco';
export type ZoomPreset = 'close' | 'med' | 'wide' | 'overview';
export type DifficultyMode = 'normal' | 'easy';

export interface InputState {
  dx: number;
  dz: number;
  hasDirectInput: boolean;
}

export interface HudCallbacks {
  onStartCampaign: () => void;
  onShowMenu: () => void;
  onPauseChange: (paused: boolean) => void;
  onRetry: () => void;
  onNextLevel: () => void;
  onDifficultyChange: (mode: DifficultyMode) => void;
  onQualityChange: (mode: QualityMode) => void;
  onZoomChange: (preset: ZoomPreset) => void;
  onAnimalSelect: (id: PlayableAnimalId) => void;
  onLevelSelect: (id: BiomeId) => void;
  onMuteToggle: () => boolean;
  onBreakFreeTap: () => void;
  onDashTrigger: () => void;
  onItemTrigger: () => void;
}

interface LevelRecord {
  bestSec: number;
  stars: number;
}

const ZOOM_ORDER: ZoomPreset[] = ['close', 'med', 'wide', 'overview'];
const ZOOM_LABELS: Record<ZoomPreset, string> = {
  close: '🔍 Close',
  med: '🔍 Med',
  wide: '🔍 Wide',
  overview: '🔍 Overview',
};

export class GameUI {
  private netsPill = document.getElementById('nets-pill')!;
  private keyPill = document.getElementById('key-pill')!;
  private timerScorePill = document.getElementById('timer-score-pill')!;
  private statusPill = document.getElementById('status-pill')!;
  private fpsPill = document.getElementById('fps-pill')!;
  private pauseBtn = document.getElementById('pause-btn') as HTMLButtonElement;
  private pauseModal = document.getElementById('pause-modal')!;
  private pauseCustomRow = document.getElementById('pause-custom-row')!;
  private pauseLevelBtn = document.getElementById('pause-level-btn') as HTMLButtonElement;
  private pauseAnimalBtn = document.getElementById('pause-animal-btn') as HTMLButtonElement;
  private difficultyBtn = document.getElementById('difficulty-btn') as HTMLButtonElement;
  private resumeBtn = document.getElementById('resume-btn') as HTMLButtonElement;
  private pauseRestartBtn = document.getElementById('pause-restart-btn') as HTMLButtonElement;
  private fpsToggleBtn = document.getElementById('fps-toggle-btn') as HTMLButtonElement;
  private menuBtn = document.getElementById('menu-btn') as HTMLButtonElement;
  private levelBtn = document.getElementById('level-btn') as HTMLButtonElement;
  private animalBtn = document.getElementById('animal-btn') as HTMLButtonElement;
  private zoomBtn = document.getElementById('zoom-btn') as HTMLButtonElement;
  private muteBtn = document.getElementById('mute-btn') as HTMLButtonElement;
  private qualityBtn = document.getElementById('quality-btn') as HTMLButtonElement;
  private splashScreen = document.getElementById('splash-screen')!;
  private splashAnimals = document.getElementById('splash-animals')!;
  private splashAnimalDesc = document.getElementById('splash-animal-desc')!;
  private splashStartBtn = document.getElementById('splash-start-btn') as HTMLButtonElement;
  private splashLevelsBtn = document.getElementById('splash-levels-btn') as HTMLButtonElement;
  private levelModal = document.getElementById('level-modal')!;
  private levelGrid = document.getElementById('level-grid')!;
  private levelCloseBtn = document.getElementById('level-close-btn') as HTMLButtonElement;
  private animalModal = document.getElementById('animal-modal')!;
  private animalGrid = document.getElementById('animal-grid')!;
  private animalCloseBtn = document.getElementById('animal-close-btn') as HTMLButtonElement;
  private breakfreeBanner = document.getElementById('breakfree-banner')!;
  private breakfreeBtn = document.getElementById('breakfree-btn') as HTMLButtonElement;
  private breakfreeFill = document.getElementById('breakfree-fill')!;
  private overlay = document.getElementById('overlay')!;
  private overlayBadge = document.getElementById('overlay-badge')!;
  private overlayTitle = document.getElementById('overlay-title')!;
  private overlayDesc = document.getElementById('overlay-desc')!;
  private overlayStats = document.getElementById('overlay-stats')!;
  private retryBtn = document.getElementById('retry-btn') as HTMLButtonElement;
  private nextBtn = document.getElementById('next-btn') as HTMLButtonElement;
  private joystick = document.getElementById('joystick')!;
  private joystickKnob = document.getElementById('joystick-knob')!;
  private dashBtn = document.getElementById('dash-btn') as HTMLButtonElement;
  private dashIcon = document.getElementById('dash-icon')!;
  private dashLabel = document.getElementById('dash-label')!;
  private itemBtn = document.getElementById('item-btn') as HTMLButtonElement;
  private itemIcon = document.getElementById('item-icon')!;
  private itemLabel = document.getElementById('item-label')!;
  private itemQueueBadge = document.getElementById('item-queue-badge')!;
  private popupLayer = document.getElementById('popup-layer')!;
  private compassArrow = document.getElementById('compass-arrow')!;
  private compassIcon = document.getElementById('compass-icon')!;
  private compassTip = document.getElementById('compass-tip')!;
  private parkToast = document.getElementById('park-toast')!;
  readonly minimapCanvas = document.getElementById('minimap') as HTMLCanvasElement;

  private keys = new Set<string>();
  private stickVec = { x: 0, z: 0 };
  private stickPointerId: number | null = null;
  private qualityMode: QualityMode = 'auto';
  private difficultyMode: DifficultyMode = 'normal';
  private zoomPreset: ZoomPreset = 'med';
  private currentAnimalId: PlayableAnimalId = 'monkey';
  private currentLevelId: BiomeId = 'savanna';
  private currentAbilityName = 'Peel';
  private campaignMode = true;
  private isMobileLayout = false;
  private records: Partial<Record<BiomeId, LevelRecord>> = {};
  private fpsAccum = 0;
  private fpsFrames = 0;
  private showFps = false;
  private toastTimeout: number | null = null;
  private callbacks: HudCallbacks;

  constructor(callbacks: HudCallbacks) {
    this.callbacks = callbacks;

    try {
      const savedZoom = window.localStorage.getItem('zb_zoom') as ZoomPreset | null;
      if (savedZoom && ZOOM_ORDER.includes(savedZoom)) this.zoomPreset = savedZoom;
      const savedDiff = window.localStorage.getItem('zb_difficulty') as DifficultyMode | null;
      if (savedDiff === 'easy' || savedDiff === 'normal') this.difficultyMode = savedDiff;
      const savedRecs = window.localStorage.getItem('zb_records');
      if (savedRecs) this.records = JSON.parse(savedRecs);
    } catch {
      // ignore storage errors
    }
    this.difficultyBtn.textContent = this.difficultyMode === 'easy' ? 'Difficulty: Easy' : 'Difficulty: Normal';

    this.syncDeviceLayout();
    window.addEventListener('resize', () => this.syncDeviceLayout());

    // Prevent iOS/iPadOS long-press magnifying glass, text selection, pinch-zoom, and double-tap zoom
    document.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('selectstart', (e) => e.preventDefault());
    document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
    document.addEventListener('gesturechange', (e) => e.preventDefault(), { passive: false });
    document.addEventListener('gestureend', (e) => e.preventDefault(), { passive: false });
    let lastTouchEnd = 0;
    document.addEventListener(
      'touchend',
      (e) => {
        const now = Date.now();
        if (now - lastTouchEnd <= 320) {
          const target = e.target as HTMLElement | null;
          if (!target || !target.closest('button')) {
            e.preventDefault();
          }
        }
        lastTouchEnd = now;
      },
      { passive: false }
    );

    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) {
        e.preventDefault();
      }
      if (!e.repeat) {
        if (!this.splashScreen.classList.contains('hidden')) {
          if (k === 'enter' || k === ' ') {
            this.hideSplash();
            this.callbacks.onStartCampaign();
          }
          return;
        }
        if (k === 'escape' || k === 'p') {
          if (!this.animalModal.classList.contains('hidden') || !this.levelModal.classList.contains('hidden')) {
            this.animalModal.classList.add('hidden');
            this.levelModal.classList.add('hidden');
            this.syncModalPause();
          } else if (this.overlay.classList.contains('hidden')) {
            this.togglePauseModal();
          }
          return;
        }
        if (this.isAnyModalOpen()) return;
        if (k === 'z') {
          this.cycleZoom();
          return;
        }
        if ([' ', 'shift', 'w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
          this.callbacks.onBreakFreeTap();
        }
        if (k === 'shift' || k === ' ') {
          this.callbacks.onDashTrigger();
        }
        if (k === 'e' || k === 'q') {
          this.callbacks.onItemTrigger();
        }
      }
      this.keys.add(k);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());

    this.splashStartBtn.addEventListener('click', () => {
      this.hideSplash();
      this.callbacks.onStartCampaign();
    });
    this.splashLevelsBtn.addEventListener('click', () => {
      this.renderLevelGrid();
      this.levelModal.classList.remove('hidden');
      this.syncModalPause();
    });

    this.pauseBtn.addEventListener('click', () => this.togglePauseModal());
    this.resumeBtn.addEventListener('click', () => this.closePauseModal());
    this.pauseModal.addEventListener('click', (e) => {
      if (e.target === this.pauseModal) this.closePauseModal();
    });
    this.pauseRestartBtn.addEventListener('click', () => {
      this.closePauseModal();
      this.hideOverlay();
      this.callbacks.onRetry();
    });
    this.menuBtn.addEventListener('click', () => {
      this.closePauseModal();
      this.hideOverlay();
      this.showSplash();
      this.callbacks.onShowMenu();
    });
    this.fpsToggleBtn.addEventListener('click', () => {
      this.showFps = !this.showFps;
      this.fpsPill.classList.toggle('hidden', !this.showFps);
      this.fpsToggleBtn.textContent = `FPS: ${this.showFps ? 'On' : 'Off'}`;
    });

    this.retryBtn.addEventListener('click', () => {
      this.hideOverlay();
      this.callbacks.onRetry();
    });
    this.nextBtn.addEventListener('click', () => {
      this.hideOverlay();
      this.callbacks.onNextLevel();
    });

    this.breakfreeBtn.addEventListener('click', () => this.callbacks.onBreakFreeTap());
    this.zoomBtn.addEventListener('click', () => this.cycleZoom());

    this.levelBtn.addEventListener('click', () => {
      if (this.campaignMode) return;
      this.renderLevelGrid();
      this.levelModal.classList.remove('hidden');
      this.syncModalPause();
    });
    this.levelCloseBtn.addEventListener('click', () => {
      this.levelModal.classList.add('hidden');
      this.syncModalPause();
    });
    this.levelModal.addEventListener('click', (e) => {
      if (e.target === this.levelModal) {
        this.levelModal.classList.add('hidden');
        this.syncModalPause();
      }
    });

    this.pauseLevelBtn.addEventListener('click', () => {
      if (this.campaignMode) return;
      this.pauseModal.classList.add('hidden');
      this.renderLevelGrid();
      this.levelModal.classList.remove('hidden');
      this.syncModalPause();
    });
    this.pauseAnimalBtn.addEventListener('click', () => {
      if (this.campaignMode) return;
      this.pauseModal.classList.add('hidden');
      this.renderAnimalGrid();
      this.animalModal.classList.remove('hidden');
      this.syncModalPause();
    });

    this.animalBtn.addEventListener('click', () => {
      if (this.campaignMode) return;
      this.renderAnimalGrid();
      this.animalModal.classList.remove('hidden');
      this.syncModalPause();
    });
    this.animalCloseBtn.addEventListener('click', () => {
      this.animalModal.classList.add('hidden');
      this.syncModalPause();
    });
    this.animalModal.addEventListener('click', (e) => {
      if (e.target === this.animalModal) {
        this.animalModal.classList.add('hidden');
        this.syncModalPause();
      }
    });

    this.muteBtn.addEventListener('click', () => {
      const muted = this.callbacks.onMuteToggle();
      this.muteBtn.textContent = muted ? '🔇 Sound: Off' : '🔊 Sound: On';
    });

    this.difficultyBtn.addEventListener('click', () => {
      this.difficultyMode = this.difficultyMode === 'normal' ? 'easy' : 'normal';
      this.difficultyBtn.textContent = this.difficultyMode === 'easy' ? 'Difficulty: Easy' : 'Difficulty: Normal';
      try {
        window.localStorage.setItem('zb_difficulty', this.difficultyMode);
      } catch {
        // ignore
      }
      this.callbacks.onDifficultyChange(this.difficultyMode);
    });

    this.qualityBtn.addEventListener('click', () => {
      const order: QualityMode[] = ['auto', 'high', 'eco'];
      this.qualityMode = order[(order.indexOf(this.qualityMode) + 1) % order.length];
      this.qualityBtn.textContent = `Quality: ${this.qualityMode[0].toUpperCase()}${this.qualityMode.slice(1)}`;
      this.callbacks.onQualityChange(this.qualityMode);
    });

    this.dashBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.dashBtn.classList.add('active');
      this.callbacks.onBreakFreeTap();
      this.callbacks.onDashTrigger();
    });
    const endDash = () => this.dashBtn.classList.remove('active');
    this.dashBtn.addEventListener('pointerup', endDash);
    this.dashBtn.addEventListener('pointercancel', endDash);
    this.dashBtn.addEventListener('pointerleave', endDash);

    this.itemBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.callbacks.onItemTrigger();
    });

    this.bindJoystick();
    document.body.classList.add('menu-open');
    this.renderSplashAnimals();
    this.renderAnimalGrid();
    this.renderLevelGrid();
  }

  private isAnyModalOpen(): boolean {
    return (
      !this.pauseModal.classList.contains('hidden') ||
      !this.levelModal.classList.contains('hidden') ||
      !this.animalModal.classList.contains('hidden')
    );
  }

  private syncModalPause(): void {
    const open = this.isAnyModalOpen();
    if (open) this.keys.clear();
    this.callbacks.onPauseChange(open);
  }

  private togglePauseModal(): void {
    if (this.pauseModal.classList.contains('hidden')) {
      this.pauseModal.classList.remove('hidden');
    } else {
      this.pauseModal.classList.add('hidden');
    }
    this.syncModalPause();
  }

  private closePauseModal(): void {
    this.pauseModal.classList.add('hidden');
    this.syncModalPause();
  }

  showSplash(): void {
    this.renderSplashAnimals();
    document.body.classList.add('menu-open');
    this.splashScreen.classList.remove('hidden');
    this.setCompass(false, 0, 0, 0, '🔑', false);
  }

  hideSplash(): void {
    document.body.classList.remove('menu-open');
    this.splashScreen.classList.add('hidden');
  }

  private syncDeviceLayout(): void {
    const isTouch = detectMobileTouch();
    const w = window.innerWidth;
    const isPhone = w <= 768;
    const isTablet = isTouch && w > 768 && w <= 1366;
    this.isMobileLayout = isPhone;
    document.body.classList.toggle('is-touch', isTouch);
    document.body.classList.toggle('is-mobile', isPhone);
    document.body.classList.toggle('is-tablet', isTablet);
    this.updateZoomLabel();
  }

  private updateZoomLabel(): void {
    this.zoomBtn.textContent = this.isMobileLayout ? '🔍' : ZOOM_LABELS[this.zoomPreset];
  }

  setRunMode(isCampaign: boolean): void {
    this.campaignMode = isCampaign;
    this.levelBtn.classList.toggle('locked-campaign', isCampaign);
    this.animalBtn.classList.toggle('locked-campaign', isCampaign);
    this.pauseCustomRow.classList.toggle('hidden', isCampaign);
    this.levelBtn.title = isCampaign ? 'Campaign run — progress sequentially' : 'Switch park (Custom Play)';
    this.animalBtn.title = isCampaign ? 'Animal locked for this campaign run' : 'Switch animal (Custom Play)';
  }

  private renderSplashAnimals(): void {
    this.splashAnimals.innerHTML = '';
    for (const animal of PLAYABLE_ANIMALS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `splash-animal-pill${animal.id === this.currentAnimalId ? ' selected' : ''}`;
      btn.innerHTML = `<span class="splash-animal-emoji">${animal.emoji}</span><span>${animal.name}</span>`;
      btn.addEventListener('click', () => {
        this.callbacks.onAnimalSelect(animal.id);
      });
      this.splashAnimals.appendChild(btn);
    }
    const cur = PLAYABLE_ANIMALS.find((a) => a.id === this.currentAnimalId) ?? PLAYABLE_ANIMALS[0];
    this.splashAnimalDesc.innerHTML = `<strong>${cur.abilityIcon} ${cur.abilityName}</strong> · ${cur.meta}`;
  }

  getZoomPreset(): ZoomPreset {
    return this.zoomPreset;
  }

  getDifficultyMode(): DifficultyMode {
    return this.difficultyMode;
  }

  private cycleZoom(): void {
    this.zoomPreset = ZOOM_ORDER[(ZOOM_ORDER.indexOf(this.zoomPreset) + 1) % ZOOM_ORDER.length];
    this.updateZoomLabel();
    try {
      window.localStorage.setItem('zb_zoom', this.zoomPreset);
    } catch {
      // ignore
    }
    this.callbacks.onZoomChange(this.zoomPreset);
  }

  recordLevelWin(id: BiomeId, elapsedSec: number, netsUsed: number): void {
    const stars = netsUsed === 0 ? 3 : netsUsed === 1 ? 2 : 1;
    const prev = this.records[id];
    this.records[id] = {
      bestSec: prev ? Math.min(prev.bestSec, elapsedSec) : elapsedSec,
      stars: prev ? Math.max(prev.stars, stars) : stars,
    };
    try {
      window.localStorage.setItem('zb_records', JSON.stringify(this.records));
    } catch {
      // ignore
    }
  }

  private renderLevelGrid(): void {
    this.levelGrid.innerHTML = '';
    for (const lvl of LEVELS) {
      const biome = getBiomeById(lvl.id);
      const rec = this.records[lvl.id];
      const starsStr = rec ? '★'.repeat(rec.stars) + '☆'.repeat(3 - rec.stars) : '☆☆☆';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `animal-card${lvl.id === this.currentLevelId ? ' selected' : ''}`;
      btn.innerHTML = `
        <div class="animal-card-head">
          <span>${biome.emoji} ${lvl.index + 1}. ${lvl.name}</span>
          <span class="animal-card-ability">${starsStr}</span>
        </div>
        <div class="animal-card-meta">🔑 ${lvl.keys.length} · 👮 ${lvl.keeperRoutes.length}${rec ? ` · ⏱ ${rec.bestSec.toFixed(1)}s` : ''}</div>
      `;
      btn.addEventListener('click', () => {
        this.levelModal.classList.add('hidden');
        this.hideSplash();
        this.hideOverlay();
        this.syncModalPause();
        this.callbacks.onLevelSelect(lvl.id);
      });
      this.levelGrid.appendChild(btn);
    }
  }

  private renderAnimalGrid(): void {
    this.animalGrid.innerHTML = '';
    for (const animal of PLAYABLE_ANIMALS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `animal-card${animal.id === this.currentAnimalId ? ' selected' : ''}`;
      btn.innerHTML = `
        <div class="animal-card-head">
          <span>${animal.emoji} ${animal.name}</span>
          <span class="animal-card-ability">${animal.abilityIcon} ${animal.abilityName}</span>
        </div>
        <div class="animal-card-meta">${animal.meta}</div>
      `;
      btn.addEventListener('click', () => {
        this.animalModal.classList.add('hidden');
        this.syncModalPause();
        this.callbacks.onAnimalSelect(animal.id);
      });
      this.animalGrid.appendChild(btn);
    }
  }

  setLevel(level: LevelDef, biome: BaseBiome): void {
    this.currentLevelId = level.id;
    this.levelBtn.textContent = `${biome.emoji} ${level.index + 1}/${LEVELS.length} ${level.name}`;
    this.levelBtn.classList.toggle('night', biome.lighting.lampsLit);
    this.renderLevelGrid();
  }

  showParkToast(level: LevelDef, biome: BaseBiome): void {
    if (this.toastTimeout !== null) {
      window.clearTimeout(this.toastTimeout);
      this.toastTimeout = null;
    }
    this.parkToast.innerHTML = `
      <div class="park-toast-title">${biome.emoji} Park ${level.index + 1}: ${level.name}</div>
      <div class="park-toast-sub">${level.subtitle} · 🔑 ${level.keys.length} Key${level.keys.length > 1 ? 's' : ''} · 👮 ${level.keeperRoutes.length} Keeper${level.keeperRoutes.length > 1 ? 's' : ''}</div>
    `;
    this.parkToast.classList.remove('hidden');
    this.toastTimeout = window.setTimeout(() => {
      this.parkToast.classList.add('hidden');
      this.toastTimeout = null;
    }, 3000);
  }

  spawnWorldPopup(screenX: number, screenY: number, text: string, color = '#ffe074'): void {
    if (screenX < -60 || screenX > window.innerWidth + 60 || screenY < -60 || screenY > window.innerHeight + 60) {
      return;
    }
    const el = document.createElement('div');
    el.className = 'world-popup';
    el.textContent = text;
    el.style.left = `${screenX.toFixed(1)}px`;
    el.style.top = `${screenY.toFixed(1)}px`;
    el.style.color = color;
    this.popupLayer.appendChild(el);
    window.setTimeout(() => el.remove(), 960);
  }

  setCompass(visible: boolean, x: number, y: number, angleRad: number, icon: string, isExit: boolean): void {
    if (!visible) {
      this.compassArrow.classList.add('hidden');
      return;
    }
    this.compassArrow.classList.remove('hidden');
    this.compassArrow.classList.toggle('exit-mode', isExit);
    this.compassArrow.style.left = `${x.toFixed(1)}px`;
    this.compassArrow.style.top = `${y.toFixed(1)}px`;
    this.compassIcon.textContent = icon;
    this.compassTip.style.transform = `rotate(${(angleRad + Math.PI / 2).toFixed(3)}rad)`;
  }

  setTimerScore(elapsedSec: number, score: number): void {
    const mins = Math.floor(elapsedSec / 60);
    const secs = Math.floor(elapsedSec % 60);
    const timeStr = `${mins}:${secs < 10 ? '0' : ''}${secs}`;
    this.timerScorePill.textContent = this.isMobileLayout ? timeStr : `${timeStr} · ★${score}`;
  }

  setAnimal(def: PlayableAnimalDef): void {
    this.currentAnimalId = def.id;
    this.currentAbilityName = def.abilityName;
    this.animalBtn.textContent = `${def.emoji} ${def.name}`;
    this.dashIcon.textContent = def.abilityIcon;
    this.dashLabel.textContent = def.abilityName;
    this.dashBtn.title = `${def.name} ${def.abilityName} (Shift / Space)`;
    this.renderSplashAnimals();
    this.renderAnimalGrid();
  }

  private bindJoystick(): void {
    const maxR = 32;

    const updateStick = (clientX: number, clientY: number) => {
      const rect = this.joystick.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let ox = clientX - cx;
      let oy = clientY - cy;
      const len = Math.hypot(ox, oy);
      if (len > maxR) {
        ox = (ox / len) * maxR;
        oy = (oy / len) * maxR;
      }
      this.joystickKnob.style.transform = `translate(${ox.toFixed(1)}px, ${oy.toFixed(1)}px)`;
      this.stickVec.x = ox / maxR;
      this.stickVec.z = oy / maxR;
    };

    const resetStick = () => {
      this.stickPointerId = null;
      this.stickVec.x = 0;
      this.stickVec.z = 0;
      this.joystickKnob.style.transform = 'translate(0px, 0px)';
    };

    this.joystick.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.stickPointerId = e.pointerId;
      this.joystick.setPointerCapture(e.pointerId);
      updateStick(e.clientX, e.clientY);
    });
    this.joystick.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.stickPointerId) return;
      updateStick(e.clientX, e.clientY);
    });
    this.joystick.addEventListener('pointerup', (e) => {
      if (e.pointerId === this.stickPointerId) resetStick();
    });
    this.joystick.addEventListener('pointercancel', (e) => {
      if (e.pointerId === this.stickPointerId) resetStick();
    });
  }

  getInput(): InputState {
    let dx = this.stickVec.x;
    let dz = this.stickVec.z;

    if (this.keys.has('w') || this.keys.has('arrowup')) dz -= 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) dz += 1;
    if (this.keys.has('a') || this.keys.has('arrowleft')) dx -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) dx += 1;

    const len = Math.hypot(dx, dz);
    if (len > 1) {
      dx /= len;
      dz /= len;
    }

    return { dx, dz, hasDirectInput: len > 0.08 };
  }

  setNets(used: number, max = 3): void {
    if (this.netsPill.children.length !== max) {
      this.netsPill.innerHTML = '';
      for (let i = 0; i < max; i++) {
        const span = document.createElement('span');
        span.className = 'net-slot';
        span.dataset.idx = String(i);
        this.netsPill.appendChild(span);
      }
    }
    const slots = this.netsPill.querySelectorAll('.net-slot');
    slots.forEach((slot, i) => {
      slot.classList.toggle('used', i < used);
    });
    this.netsPill.title = `${Math.max(0, max - used)} of ${max} net escapes left`;
  }

  setDashCooldown(remainingSec: number): void {
    const onCd = remainingSec > 0.05;
    this.dashBtn.classList.toggle('cooldown', onCd);
    this.dashLabel.textContent = onCd ? `${remainingSec.toFixed(1)}s` : this.currentAbilityName;
  }

  setHeldItemQueue(queue: ItemDef[], activeTimer: number): void {
    const item = queue[0] ?? null;
    this.itemBtn.classList.toggle('empty', !item && activeTimer <= 0);
    this.itemBtn.classList.toggle('active-disguise', activeTimer > 0);
    if (queue.length > 1) {
      this.itemQueueBadge.textContent = `×${queue.length}`;
      this.itemQueueBadge.classList.remove('hidden');
    } else {
      this.itemQueueBadge.classList.add('hidden');
    }
    if (activeTimer > 0) {
      this.itemLabel.textContent = `${activeTimer.toFixed(1)}s`;
    } else if (item) {
      this.itemIcon.textContent = item.emoji;
      this.itemLabel.textContent = `${item.name} (E)`;
    } else {
      this.itemIcon.textContent = '📦';
      this.itemLabel.textContent = 'Empty';
    }
  }

  setHeldItem(item: ItemDef | null, activeTimer: number): void {
    this.setHeldItemQueue(item ? [item] : [], activeTimer);
  }

  setBreakFree(active: boolean, progress = 0): void {
    this.breakfreeBanner.classList.toggle('hidden', !active);
    this.breakfreeFill.style.width = `${Math.round(Math.max(0, Math.min(1, progress)) * 100)}%`;
  }

  setKeys(collected: number, total: number): void {
    this.keyPill.innerHTML = `🔑 <span>${collected}/${total}</span>`;
  }

  setStatus(text: string, variant: 'default' | 'hidden' | 'alert' | 'open' | 'invuln'): void {
    this.statusPill.textContent = text;
    this.statusPill.className = 'pill pill-status';
    if (variant === 'default') this.statusPill.classList.add('neutral-state');
    if (variant === 'hidden') this.statusPill.classList.add('hidden-state');
    if (variant === 'alert') this.statusPill.classList.add('alert-state');
    if (variant === 'open') this.statusPill.classList.add('open-state');
    if (variant === 'invuln') this.statusPill.classList.add('invuln-state');
  }

  tickFps(dt: number): void {
    this.fpsAccum += dt;
    this.fpsFrames += 1;
    if (this.fpsAccum >= 0.45) {
      const fps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsPill.textContent = `${fps} fps`;
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }
  }

  getTotalCampaignStars(): number {
    let sum = 0;
    for (const lvl of LEVELS) {
      sum += this.records[lvl.id]?.stars ?? 0;
    }
    return sum;
  }

  showResult(
    won: boolean,
    elapsedSec: number,
    levelName: string,
    hiddenSec: number,
    netsUsed: number,
    maxNets = 3,
    score = 0,
    hasNextLevel = false
  ): void {
    this.setBreakFree(false, 0);
    this.setCompass(false, 0, 0, 0, '🔑', false);
    const isGrandFinale = won && !hasNextLevel;
    this.overlayBadge.textContent = isGrandFinale
      ? '🏆 GRAND ZOO ESCAPE COMPLETE!'
      : `${levelName} · Zoo Break`;
    this.overlayTitle.textContent = isGrandFinale
      ? 'You Escaped the Whole Zoo!'
      : won
        ? 'Escaped!'
        : 'Netted!';
    this.overlayDesc.textContent = isGrandFinale
      ? 'Every park cleared! You outwitted every keeper across all 6 biomes and led the great breakout to freedom.'
      : won
        ? 'You outsmarted the keepers, dodged the nets, and broke out through the brick archway!'
        : `Caught in the net ${maxNets} times! Use cover, fences, items, and your animal ability to slip past.`;
    const finaleChip = isGrandFinale
      ? `<span class="stat-chip">Campaign: ★ ${this.getTotalCampaignStars()} / ${LEVELS.length * 3}</span>`
      : '';
    this.overlayStats.innerHTML = `
      <span class="stat-chip">Score: ${score}</span>
      <span class="stat-chip">Time: ${elapsedSec.toFixed(1)}s</span>
      <span class="stat-chip">Stealth: ${hiddenSec.toFixed(1)}s</span>
      <span class="stat-chip">Nets: ${netsUsed} / ${maxNets}</span>
      ${finaleChip}
    `;
    const canAdvance = won && hasNextLevel;
    this.nextBtn.disabled = !canAdvance;
    this.nextBtn.classList.toggle('hidden', !canAdvance);
    this.retryBtn.textContent = won ? '↺ Replay' : '↺ Retry Park';
    this.overlay.classList.remove('hidden');
  }

  hideOverlay(): void {
    this.overlay.classList.add('hidden');
  }
}
